import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  atomicWriteJson,
  clearAuthFailures,
  createDefaultDb,
  getLanIpv4List,
  isAuthorized,
  isRateLimited,
  loadOrInitConfig,
  parseCookies,
  recordAuthFailure,
  redactPiiText,
  renderLoginHtml,
  safeNextRedirect,
  sanitizeDbForClient,
  SESSION_COOKIE_NAME,
  signSessionCookie,
  verifyPassword,
} from './server_lib.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.ico': 'image/x-icon',
};

function readRequestBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

function sendHtml(res, status, html, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(html);
}

async function extractTextFromPdfBuffer(buffer) {
  try {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      verbosity: 0,
    });
    const pdfDoc = await loadingTask.promise;
    const pageTexts = [];
    for (let i = 1; i <= pdfDoc.numPages; i++) {
      const page = await pdfDoc.getPage(i);
      const content = await page.getTextContent();
      const items = content.items || [];
      // Reconstruct lines using Y coordinate grouping for tabular medical reports
      const rows = [];
      let currentY = null;
      let currentLine = [];
      for (const item of items) {
        const str = String(item.str || '');
        if (!str.trim()) continue;
        const y = Array.isArray(item.transform) ? Math.round(item.transform[5] / 3) * 3 : 0;
        if (currentY !== null && Math.abs(y - currentY) > 4) {
          rows.push(currentLine.join('  '));
          currentLine = [];
        }
        currentY = y;
        currentLine.push(str.trim());
      }
      if (currentLine.length > 0) {
        rows.push(currentLine.join('  '));
      }
      pageTexts.push(rows.join('\n'));
    }
    return {
      text: pageTexts.join('\n\n'),
      pageCount: pdfDoc.numPages,
      error: null,
    };
  } catch (err) {
    return {
      text: '',
      pageCount: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function parseJsonFromLlmContent(rawContent = '') {
  const trimmed = String(rawContent).trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const startObj = candidate.indexOf('{');
    const endObj = candidate.lastIndexOf('}');
    if (startObj >= 0 && endObj > startObj) {
      return JSON.parse(candidate.slice(startObj, endObj + 1));
    }
    throw new Error('大模型返回格式非有效 JSON');
  }
}

async function callConfiguredLlm(aiConfig, { systemPrompt, userPrompt, imageDataUrls = [] }) {
  if (!aiConfig?.enabled) {
    throw new Error('AI 解析未开启，请在设置中启用并配置大模型接口。');
  }
  const provider = aiConfig.provider || 'openai_compat';
  const model = (aiConfig.model || '').trim();
  const apiKey = (aiConfig.apiKey || '').trim();
  const baseUrl = (aiConfig.baseUrl || '').trim().replace(/\/+$/, '');

  if (!model) throw new Error('未填写模型名称。');
  if (provider !== 'ollama' && !apiKey) throw new Error('未配置 API Key。');

  if (provider === 'gemini') {
    const endpointBase = baseUrl || 'https://generativelanguage.googleapis.com/v1beta';
    const url = `${endpointBase}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const parts = [{ text: `${systemPrompt}\n\n${userPrompt}` }];
    for (const dataUrl of imageDataUrls) {
      const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (m) {
        parts.push({ inline_data: { mime_type: m[1], data: m[2] } });
      }
    }
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { temperature: 0.1 },
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data?.error?.message || `Gemini 请求失败 (${resp.status})`);
    }
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
    return text;
  }

  // OpenAI-compatible & Ollama (/v1/chat/completions)
  const endpointBase = baseUrl || (provider === 'ollama' ? 'http://127.0.0.1:11434/v1' : 'https://api.openai.com/v1');
  const url = `${endpointBase}/chat/completions`;
  const userContent =
    imageDataUrls.length > 0
      ? [
          { type: 'text', text: userPrompt },
          ...imageDataUrls.map((imageUrl) => ({ type: 'image_url', image_url: { url: imageUrl } })),
        ]
      : userPrompt;

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const resp = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error?.message || `模型接口请求失败 (${resp.status})`);
  }
  return data?.choices?.[0]?.message?.content || '';
}

export function createHealthDietServerApp({
  appDir = __dirname,
  configOverrides = {},
} = {}) {
  const distDir = path.join(appDir, 'dist');
  const configPath = path.join(appDir, 'server_config.json');
  const dbPath = path.join(appDir, 'data', 'health_diet_db.json');
  const uploadsDir = path.join(appDir, 'data', 'uploads');

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });

  let runtimeConfig = loadOrInitConfig(configPath, configOverrides);
  const failMap = new Map();

  function readDb() {
    if (!fs.existsSync(dbPath)) {
      const init = createDefaultDb();
      atomicWriteJson(dbPath, init);
      return init;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
      const def = createDefaultDb();
      return {
        ...def,
        ...parsed,
        members: Array.isArray(parsed.members) && parsed.members.length > 0 ? parsed.members : def.members,
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        menus: Array.isArray(parsed.menus) ? parsed.menus : [],
        aiConfig: { ...def.aiConfig, ...(parsed.aiConfig || {}) },
      };
    } catch {
      return createDefaultDb();
    }
  }

  function writeDb(nextDb) {
    const stamped = {
      ...nextDb,
      updatedAt: new Date().toISOString(),
    };
    atomicWriteJson(dbPath, stamped);
    return stamped;
  }

  function serveStaticFile(res, urlPath) {
    if (!fs.existsSync(distDir)) {
      sendHtml(
        res,
        503,
        '<h1>尚未构建前端产物</h1><p>请在 <code>health_diet_app</code> 目录运行 <code>npm run build</code> 后刷新页面。</p>',
      );
      return;
    }
    const safePath = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
    let target = path.join(distDir, safePath === '/' ? 'index.html' : safePath);
    if (!target.startsWith(distDir) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      target = path.join(distDir, 'index.html');
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    fs.createReadStream(target).pipe(res);
  }

  function buildServerInfo(auth) {
    const lanUrls = getLanIpv4List().map((ip) => `http://${ip}:${runtimeConfig.port}`);
    return {
      port: runtimeConfig.port,
      externalPort: runtimeConfig.externalPort,
      lanUrls,
      accessPassword: runtimeConfig.accessPassword,
      localBypass: runtimeConfig.localBypass,
      lanBypass: runtimeConfig.lanBypass,
      sessionDays: runtimeConfig.sessionDays,
      viaLocalBypass: auth.viaLocalBypass,
      viaLanBypass: auth.viaLanBypass,
    };
  }

  function createRequestHandler({ isExternalPort = false } = {}) {
    return async (req, res) => {
      try {
        const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
        const pathname = parsedUrl.pathname;
        const clientIp = req.socket?.remoteAddress || 'unknown';

        if (pathname === '/health') {
          sendJson(res, 200, { ok: true, mode: isExternalPort ? 'external-strict' : 'lan' });
          return;
        }

        if (pathname === '/login') {
          if (req.method === 'GET') {
            const nextUrl = safeNextRedirect(parsedUrl.searchParams.get('next'));
            if (isAuthorized(req, runtimeConfig, { isExternalPort }).ok) {
              res.writeHead(302, { Location: nextUrl });
              res.end();
              return;
            }
            sendHtml(res, 200, renderLoginHtml({ nextUrl, isExternalPort }));
            return;
          }
          if (req.method === 'POST') {
            if (isRateLimited(failMap, clientIp)) {
              sendHtml(
                res,
                429,
                renderLoginHtml({
                  error: '连续输错密码次数过多，请 5 分钟后再试。',
                  nextUrl: '/',
                  isExternalPort,
                }),
              );
              return;
            }
            const raw = await readRequestBody(req, 32 * 1024);
            let password = '';
            let nextUrl = '/';
            if ((req.headers['content-type'] || '').includes('application/json')) {
              const parsed = JSON.parse(raw || '{}');
              password = parsed.password || '';
              nextUrl = safeNextRedirect(parsed.next);
            } else {
              const params = new URLSearchParams(raw);
              password = params.get('password') || '';
              nextUrl = safeNextRedirect(params.get('next'));
            }
            if (!verifyPassword(password, runtimeConfig.accessPassword)) {
              recordAuthFailure(failMap, clientIp);
              sendHtml(
                res,
                401,
                renderLoginHtml({
                  error: '访问密码不正确，请重试。',
                  nextUrl,
                  isExternalPort,
                }),
              );
              return;
            }
            clearAuthFailures(failMap, clientIp);
            const token = signSessionCookie(runtimeConfig.sessionSecret, runtimeConfig.sessionDays);
            const maxAge = runtimeConfig.sessionDays * 24 * 60 * 60;
            res.writeHead(302, {
              Location: nextUrl,
              'Set-Cookie': `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}`,
            });
            res.end();
            return;
          }
        }

        if (pathname === '/logout') {
          res.writeHead(302, {
            Location: '/login',
            'Set-Cookie': `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`,
          });
          res.end();
          return;
        }

        const auth = isAuthorized(req, runtimeConfig, { isExternalPort });
        if (!auth.ok) {
          if (pathname.startsWith('/api/') || pathname.startsWith('/uploads/')) {
            sendJson(res, 401, { error: 'Unauthorized' });
          } else {
            const nextParam = encodeURIComponent(pathname + parsedUrl.search);
            res.writeHead(302, { Location: `/login?next=${nextParam}` });
            res.end();
          }
          return;
        }

        // Protected upload files
        if (pathname.startsWith('/uploads/')) {
          const safeFile = path.basename(decodeURIComponent(pathname.slice('/uploads/'.length)));
          const fullPath = path.join(uploadsDir, safeFile);
          if (!fullPath.startsWith(uploadsDir) || !fs.existsSync(fullPath)) {
            sendJson(res, 404, { error: 'File not found' });
            return;
          }
          const ext = path.extname(fullPath).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Cache-Control': 'private, max-age=3600',
          });
          fs.createReadStream(fullPath).pipe(res);
          return;
        }

        if (pathname === '/api/bootstrap' && req.method === 'GET') {
          const db = readDb();
          sendJson(res, 200, {
            db: sanitizeDbForClient(db),
            serverInfo: buildServerInfo(auth),
            isExternalPort,
          });
          return;
        }

        if (pathname === '/api/members' && req.method === 'POST') {
          const body = JSON.parse(await readRequestBody(req, 256 * 1024) || '{}');
          const db = readDb();
          const now = new Date().toISOString();
          const member = {
            id: body.id || `member-${crypto.randomUUID().slice(0, 8)}`,
            name: String(body.name || '新成员').trim() || '新成员',
            relation: body.relation || 'family',
            gender: body.gender === 'female' ? 'female' : 'male',
            birthYear: Number(body.birthYear) || 1990,
            allergies: Array.isArray(body.allergies) ? body.allergies : [],
            dislikes: Array.isArray(body.dislikes) ? body.dislikes : [],
            goals: Array.isArray(body.goals) ? body.goals : [],
            notes: String(body.notes || ''),
            createdAt: body.createdAt || now,
          };
          const idx = db.members.findIndex((m) => m.id === member.id);
          if (idx >= 0) {
            db.members[idx] = { ...db.members[idx], ...member };
          } else {
            db.members.push(member);
          }
          const saved = writeDb(db);
          sendJson(res, 200, { member, db: sanitizeDbForClient(saved) });
          return;
        }

        if (pathname.startsWith('/api/members/') && req.method === 'DELETE') {
          const id = decodeURIComponent(pathname.slice('/api/members/'.length));
          const db = readDb();
          if (db.members.length <= 1) {
            sendJson(res, 400, { error: '至少保留一位家庭成员档案' });
            return;
          }
          db.members = db.members.filter((m) => m.id !== id);
          db.reports = db.reports.filter((r) => r.memberId !== id);
          const saved = writeDb(db);
          sendJson(res, 200, { db: sanitizeDbForClient(saved) });
          return;
        }

        if (pathname === '/api/reports' && req.method === 'POST') {
          const body = JSON.parse(await readRequestBody(req, 4 * 1024 * 1024) || '{}');
          const db = readDb();
          const now = new Date().toISOString();
          const report = {
            ...body,
            id: body.id || `rep-${crypto.randomUUID().slice(0, 8)}`,
            updatedAt: now,
            createdAt: body.createdAt || now,
          };
          const idx = db.reports.findIndex((r) => r.id === report.id);
          if (idx >= 0) {
            db.reports[idx] = report;
          } else {
            db.reports.push(report);
          }
          const saved = writeDb(db);
          sendJson(res, 200, { report, db: sanitizeDbForClient(saved) });
          return;
        }

        if (pathname.startsWith('/api/reports/') && req.method === 'DELETE') {
          const id = decodeURIComponent(pathname.slice('/api/reports/'.length));
          const db = readDb();
          db.reports = db.reports.filter((r) => r.id !== id);
          const saved = writeDb(db);
          sendJson(res, 200, { db: sanitizeDbForClient(saved) });
          return;
        }

        if (pathname === '/api/menus' && req.method === 'POST') {
          const body = JSON.parse(await readRequestBody(req, 4 * 1024 * 1024) || '{}');
          const db = readDb();
          const now = new Date().toISOString();
          const menu = {
            ...body,
            id: body.id || `menu-${crypto.randomUUID().slice(0, 8)}`,
            updatedAt: now,
            createdAt: body.createdAt || now,
          };
          const idx = db.menus.findIndex((m) => m.id === menu.id);
          if (idx >= 0) {
            db.menus[idx] = menu;
          } else {
            db.menus.unshift(menu);
          }
          const saved = writeDb(db);
          sendJson(res, 200, { menu, db: sanitizeDbForClient(saved) });
          return;
        }

        if (pathname.startsWith('/api/menus/') && req.method === 'DELETE') {
          const id = decodeURIComponent(pathname.slice('/api/menus/'.length));
          const db = readDb();
          db.menus = db.menus.filter((m) => m.id !== id);
          const saved = writeDb(db);
          sendJson(res, 200, { db: sanitizeDbForClient(saved) });
          return;
        }

        if (pathname === '/api/ai-config' && req.method === 'PUT') {
          const body = JSON.parse(await readRequestBody(req, 64 * 1024) || '{}');
          const db = readDb();
          const nextApiKey =
            body.apiKey === '__KEEP__'
              ? db.aiConfig.apiKey || ''
              : String(body.apiKey || '').trim();
          db.aiConfig = {
            enabled: Boolean(body.enabled),
            provider: body.provider || 'openai_compat',
            baseUrl: String(body.baseUrl || '').trim(),
            model: String(body.model || '').trim(),
            visionEnabled: body.visionEnabled !== false,
            apiKey: nextApiKey,
          };
          const saved = writeDb(db);
          sendJson(res, 200, { db: sanitizeDbForClient(saved) });
          return;
        }

        if (pathname === '/api/upload' && req.method === 'POST') {
          const body = JSON.parse(await readRequestBody(req, 22 * 1024 * 1024) || '{}');
          const rawBase64 = String(body.base64Data || '').replace(/^data:[^;]+;base64,/, '');
          if (!rawBase64) {
            sendJson(res, 400, { error: '缺少文件内容' });
            return;
          }
          const buffer = Buffer.from(rawBase64, 'base64');
          const extRaw = path.extname(String(body.fileName || '')).toLowerCase();
          const allowedExts = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
          const ext = allowedExts.has(extRaw) ? extRaw : body.mimeType === 'application/pdf' ? '.pdf' : '.png';
          const fileId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`;
          const targetPath = path.join(uploadsDir, fileId);
          fs.writeFileSync(targetPath, buffer);

          let extractedText = '';
          let pageCount = 0;
          let pdfError = null;
          if (ext === '.pdf') {
            const pdfResult = await extractTextFromPdfBuffer(buffer);
            extractedText = pdfResult.text;
            pageCount = pdfResult.pageCount;
            pdfError = pdfResult.error;
          }
          sendJson(res, 200, {
            fileId,
            url: `/uploads/${fileId}`,
            ext,
            sizeBytes: buffer.length,
            extractedText,
            pageCount,
            pdfError,
          });
          return;
        }

        if (pathname === '/api/ai/test' && req.method === 'POST') {
          const db = readDb();
          const reply = await callConfiguredLlm(db.aiConfig, {
            systemPrompt: '你是连通性测试助手，请仅回复 JSON: {"ok": true}',
            userPrompt: 'ping',
          });
          sendJson(res, 200, { ok: true, reply });
          return;
        }

        if (pathname === '/api/ai/extract-report' && req.method === 'POST') {
          const body = JSON.parse(await readRequestBody(req, 18 * 1024 * 1024) || '{}');
          const db = readDb();
          const sanitizedText = redactPiiText(body.text || '');
          const imageDataUrls = Array.isArray(body.imageDataUrls) ? body.imageDataUrls.slice(0, 4) : [];
          const systemPrompt = `你是专业体检报告结构化提取助手。请从用户提供的体检报告文字或图片中提取体检信息，严格输出如下 JSON，不要包含额外解释：
{
  "examDate": "YYYY-MM-DD（若只有年月则补01，找不到返回空字符串）",
  "hospital": "体检机构名称（若已脱敏或未提及返回空字符串）",
  "summaryFindings": ["B超/影像/总检结论关键词，如轻度脂肪肝、幽门螺杆菌阳性"],
  "readings": [
    {
      "rawName": "报告上的指标名称",
      "value": 数值（仅数字，无数值可跳过）,
      "unit": "单位",
      "referenceText": "参考范围原文如 3.1-5.2",
      "flag": "normal | high | low"
    }
  ]
}`;
          const userPrompt = sanitizedText
            ? `以下是经过隐私脱敏处理的体检报告内容，请提取结构化指标：\n\n${sanitizedText}`
            : '请识别图片中的体检指标数据并提取为标准 JSON。注意忽略个人姓名、身份证、手机号等隐私信息。';
          const content = await callConfiguredLlm(db.aiConfig, {
            systemPrompt,
            userPrompt,
            imageDataUrls,
          });
          const parsed = parseJsonFromLlmContent(content);
          sendJson(res, 200, { extracted: parsed, redactedPreview: sanitizedText.slice(0, 500) });
          return;
        }

        if (pathname === '/api/ai/extract-menu' && req.method === 'POST') {
          const body = JSON.parse(await readRequestBody(req, 18 * 1024 * 1024) || '{}');
          const db = readDb();
          const text = String(body.text || '').trim();
          const imageDataUrls = Array.isArray(body.imageDataUrls) ? body.imageDataUrls.slice(0, 4) : [];
          const systemPrompt = `你是餐饮菜单识别助手。食堂周菜单通常为多列二维表格（如 星期一~星期五 5 个竖列，每列包含「菜名 + 价格」，并分为 大荤/小荤/素菜/汤/特色菜/面浇 等分区）。
请严格按竖列对应关系识别每道菜所属的星期，忽略「价格」表头字样，提取每道菜的价格数字，并保留标题中的完整日期区间（如 12月21日至12月25日）。严格输出如下 JSON：
{
  "title": "包含餐次与完整日期区间的菜单标题，如 世纪餐厅一周菜单（午餐）（12月21日至12月25日）",
  "dishes": [
    {
      "day": "周一 | 周二 | 周三 | 周四 | 周五 | 周六 | 周日 | 通用",
      "meal": "早餐 | 午餐 | 晚餐 | 加餐",
      "name": "菜品名称",
      "section": "大荤 | 小荤 | 素菜 | 汤 | 特色菜 | 面浇（无则空字符串）",
      "price": 数字价格（无则省略）,
      "category": "主食 | 荤菜 | 素菜 | 汤粥 | 饮品小食",
      "ingredients": ["推测主要食材与做法关键词，如猪肉、油炸、高汤"]
    }
  ]
}`;
          const userPrompt = text
            ? `请整理以下本周菜单文本为结构化菜品列表：\n\n${text}`
            : '请识别图片中的本周菜单菜品列表并按天与餐次分类输出 JSON。';
          const content = await callConfiguredLlm(db.aiConfig, {
            systemPrompt,
            userPrompt,
            imageDataUrls,
          });
          const parsed = parseJsonFromLlmContent(content);
          sendJson(res, 200, { extracted: parsed });
          return;
        }

        if (pathname === '/api/export' && req.method === 'GET') {
          const db = readDb();
          sendJson(res, 200, sanitizeDbForClient(db));
          return;
        }

        if (pathname === '/api/import' && req.method === 'POST') {
          const incoming = JSON.parse(await readRequestBody(req, 10 * 1024 * 1024) || '{}');
          const current = readDb();
          if (!Array.isArray(incoming.members)) {
            sendJson(res, 400, { error: '备份格式无效：缺少 members 数组' });
            return;
          }
          const merged = {
            ...current,
            members: incoming.members,
            reports: Array.isArray(incoming.reports) ? incoming.reports : current.reports,
            menus: Array.isArray(incoming.menus) ? incoming.menus : current.menus,
          };
          const saved = writeDb(merged);
          sendJson(res, 200, { db: sanitizeDbForClient(saved) });
          return;
        }

        if (pathname === '/api/server-info') {
          if (req.method === 'GET') {
            sendJson(res, 200, buildServerInfo(auth));
            return;
          }
          if (req.method === 'POST') {
            const body = JSON.parse(await readRequestBody(req, 32 * 1024) || '{}');
            const updated = { ...runtimeConfig };
            if (typeof body.accessPassword === 'string') {
              const trimmed = body.accessPassword.trim();
              if (trimmed.length < 4) {
                sendJson(res, 400, { error: '密码长度至少需要 4 位' });
                return;
              }
              updated.accessPassword = trimmed;
            }
            if (typeof body.localBypass === 'boolean') updated.localBypass = body.localBypass;
            if (typeof body.lanBypass === 'boolean') updated.lanBypass = body.lanBypass;
            runtimeConfig = updated;
            atomicWriteJson(configPath, runtimeConfig);
            sendJson(res, 200, buildServerInfo(auth));
            return;
          }
        }

        serveStaticFile(res, pathname);
      } catch (err) {
        console.error('[health_diet server error]', err);
        sendJson(res, 500, { error: err instanceof Error ? err.message : 'Internal server error' });
      }
    };
  }

  return {
    getConfig: () => runtimeConfig,
    lanHandler: createRequestHandler({ isExternalPort: false }),
    externalHandler: createRequestHandler({ isExternalPort: true }),
  };
}

export async function startHealthDietServers(options = {}) {
  const app = createHealthDietServerApp(options);
  const cfg = app.getConfig();
  const lanPort = Number(process.env.PORT ?? cfg.port ?? 5180);
  const extPort = Number(process.env.EXTERNAL_PORT ?? cfg.externalPort ?? 5181);

  const lanServer = http.createServer(app.lanHandler);
  await new Promise((resolve) => lanServer.listen(lanPort, '0.0.0.0', resolve));

  let externalServer = null;
  if (extPort > 0 && extPort !== lanPort) {
    externalServer = http.createServer(app.externalHandler);
    await new Promise((resolve) => externalServer.listen(extPort, '0.0.0.0', resolve));
  }

  return {
    lanServer,
    externalServer,
    lanPort: lanServer.address().port,
    externalPort: externalServer ? externalServer.address().port : 0,
    config: cfg,
  };
}

const isEntrypoint = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  startHealthDietServers().then(({ lanPort, externalPort, config }) => {
    const lanIps = getLanIpv4List();
    console.log('======================================================');
    console.log('  衡膳 · 家庭健康饮食系统服务已启动');
    console.log(`  本机访问:     http://localhost:${lanPort}`);
    for (const ip of lanIps) {
      console.log(`  局域网手机:   http://${ip}:${lanPort}`);
    }
    if (externalPort > 0) {
      console.log(`  FRP 外网隔离: http://127.0.0.1:${externalPort} (强制口令认证)`);
    }
    console.log(`  访问密码:     ${config.accessPassword}`);
    console.log(`  本机免密:     ${config.localBypass ? '开启' : '关闭'} | 局域网免密: ${config.lanBypass ? '开启' : '关闭'}`);
    console.log('======================================================');
  });
}

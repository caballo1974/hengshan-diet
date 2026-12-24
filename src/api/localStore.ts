import { pruneExpiredMenus } from '@/engine/menuExpiry';
import { redactPiiText } from '@/engine/piiRedactor';
import type {
  AiConfigView,
  AppDatabase,
  FamilyMember,
  HealthReport,
  ServerInfo,
  WeeklyMenu,
} from '@/types/health';

export const STORAGE_KEY = 'hengshan_diet_db_v1';

interface StoredAiConfig {
  enabled: boolean;
  provider: 'openai_compat' | 'gemini' | 'ollama';
  baseUrl: string;
  model: string;
  visionEnabled: boolean;
  apiKey: string;
}

interface StoredDatabase {
  schemaVersion: number;
  updatedAt: string;
  members: FamilyMember[];
  reports: HealthReport[];
  menus: WeeklyMenu[];
  aiConfig: StoredAiConfig;
}

function makeShortId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

function maskKey(key: string): string {
  const s = String(key || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '****';
  return `${s.slice(0, 4)}****${s.slice(-4)}`;
}

function createEmptyDb(): StoredDatabase {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    updatedAt: now,
    members: [
      {
        id: 'member-self',
        name: '本人',
        relation: 'self',
        gender: 'male',
        birthYear: 1990,
        allergies: [],
        dislikes: [],
        goals: ['均衡饮食'],
        notes: '',
        createdAt: now,
      },
    ],
    reports: [],
    menus: [],
    aiConfig: {
      enabled: false,
      provider: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash',
      visionEnabled: true,
      apiKey: '',
    },
  };
}

function toClientDb(stored: StoredDatabase): AppDatabase {
  const ai = stored.aiConfig;
  const aiView: AiConfigView = {
    enabled: Boolean(ai.enabled),
    provider: ai.provider || 'gemini',
    baseUrl: ai.baseUrl || '',
    model: ai.model || '',
    visionEnabled: ai.visionEnabled !== false,
    hasApiKey: Boolean(ai.apiKey),
    apiKeyMasked: maskKey(ai.apiKey),
  };
  return {
    schemaVersion: stored.schemaVersion,
    updatedAt: stored.updatedAt,
    members: stored.members,
    reports: stored.reports,
    menus: stored.menus,
    aiConfig: aiView,
  };
}

function readStoredDb(): StoredDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const def = createEmptyDb();
      writeStoredDb(def);
      return def;
    }
    const parsed = JSON.parse(raw) as Partial<StoredDatabase>;
    const def = createEmptyDb();
    return {
      ...def,
      ...parsed,
      members: Array.isArray(parsed.members) && parsed.members.length > 0 ? parsed.members : def.members,
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
      menus: Array.isArray(parsed.menus) ? parsed.menus : [],
      aiConfig: { ...def.aiConfig, ...(parsed.aiConfig || {}) },
    };
  } catch {
    return createEmptyDb();
  }
}

function writeStoredDb(next: StoredDatabase): StoredDatabase {
  const stamped: StoredDatabase = {
    ...next,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stamped));
  } catch {
    throw new Error('手机浏览器本地存储空间已满，建议先导出 JSON 备份并清理部分旧记录。');
  }
  return stamped;
}

export const LOCAL_SERVER_INFO_STUB: ServerInfo = {
  port: 0,
  externalPort: 0,
  lanUrls: [],
  accessPassword: '',
  localBypass: true,
  lanBypass: false,
  sessionDays: 0,
  viaLocalBypass: true,
  viaLanBypass: false,
};

export function bootstrapLocal(): { db: AppDatabase; serverInfo: ServerInfo; isExternalPort: boolean } {
  const stored = readStoredDb();
  const { activeMenus, expiredMenus } = pruneExpiredMenus(stored.menus);
  if (expiredMenus.length > 0) {
    stored.menus = activeMenus;
    writeStoredDb(stored);
  }
  return {
    db: toClientDb(stored),
    serverInfo: LOCAL_SERVER_INFO_STUB,
    isExternalPort: false,
  };
}

export function saveMemberLocal(body: Partial<FamilyMember>): { member: FamilyMember; db: AppDatabase } {
  const db = readStoredDb();
  const now = new Date().toISOString();
  const member: FamilyMember = {
    id: body.id || makeShortId('member'),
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
  if (idx >= 0) db.members[idx] = { ...db.members[idx], ...member };
  else db.members.push(member);
  const saved = writeStoredDb(db);
  return { member, db: toClientDb(saved) };
}

export function deleteMemberLocal(id: string): { db: AppDatabase } {
  const db = readStoredDb();
  if (db.members.length <= 1) {
    throw new Error('至少保留一位家庭成员档案');
  }
  db.members = db.members.filter((m) => m.id !== id);
  db.reports = db.reports.filter((r) => r.memberId !== id);
  return { db: toClientDb(writeStoredDb(db)) };
}

export function saveReportLocal(body: Partial<HealthReport>): { report: HealthReport; db: AppDatabase } {
  const db = readStoredDb();
  const now = new Date().toISOString();
  // Never persist base64 images inside localStorage (iOS 5MB limit)
  const report: HealthReport = {
    ...(body as HealthReport),
    id: body.id || makeShortId('rep'),
    attachmentUrl: undefined,
    updatedAt: now,
    createdAt: body.createdAt || now,
  };
  const idx = db.reports.findIndex((r) => r.id === report.id);
  if (idx >= 0) db.reports[idx] = report;
  else db.reports.push(report);
  const saved = writeStoredDb(db);
  return { report, db: toClientDb(saved) };
}

export function deleteReportLocal(id: string): { db: AppDatabase } {
  const db = readStoredDb();
  db.reports = db.reports.filter((r) => r.id !== id);
  return { db: toClientDb(writeStoredDb(db)) };
}

export function saveMenuLocal(body: Partial<WeeklyMenu>): { menu: WeeklyMenu; db: AppDatabase } {
  const db = readStoredDb();
  const now = new Date().toISOString();
  const menu: WeeklyMenu = {
    ...(body as WeeklyMenu),
    id: body.id || makeShortId('menu'),
    attachmentUrl: undefined,
    updatedAt: now,
    createdAt: body.createdAt || now,
  };
  const idx = db.menus.findIndex((m) => m.id === menu.id);
  if (idx >= 0) db.menus[idx] = menu;
  else db.menus.unshift(menu);
  const saved = writeStoredDb(db);
  return { menu, db: toClientDb(saved) };
}

export function deleteMenuLocal(id: string): { db: AppDatabase } {
  const db = readStoredDb();
  db.menus = db.menus.filter((m) => m.id !== id);
  return { db: toClientDb(writeStoredDb(db)) };
}

export function saveAiConfigLocal(payload: {
  enabled: boolean;
  provider: 'openai_compat' | 'gemini' | 'ollama';
  baseUrl: string;
  model: string;
  visionEnabled: boolean;
  apiKey: string;
}): { db: AppDatabase } {
  const db = readStoredDb();
  const nextApiKey =
    payload.apiKey === '__KEEP__' ? db.aiConfig.apiKey || '' : String(payload.apiKey || '').trim();
  db.aiConfig = {
    enabled: Boolean(payload.enabled),
    provider: payload.provider || 'gemini',
    baseUrl: String(payload.baseUrl || '').trim(),
    model: String(payload.model || '').trim(),
    visionEnabled: payload.visionEnabled !== false,
    apiKey: nextApiKey,
  };
  return { db: toClientDb(writeStoredDb(db)) };
}

export function exportBackupLocal(): void {
  const data = JSON.stringify(toClientDb(readStoredDb()), null, 2);
  const blob = new Blob([data], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `hengshan-diet-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function importBackupLocal(incoming: unknown): { db: AppDatabase } {
  const obj = incoming as Partial<AppDatabase>;
  if (!obj || !Array.isArray(obj.members)) {
    throw new Error('备份格式无效：缺少 members 数组');
  }
  const current = readStoredDb();
  const merged: StoredDatabase = {
    ...current,
    members: obj.members,
    reports: Array.isArray(obj.reports) ? obj.reports : current.reports,
    menus: Array.isArray(obj.menus) ? obj.menus : current.menus,
  };
  return { db: toClientDb(writeStoredDb(merged)) };
}

export async function extractPdfTextInBrowser(base64Data: string): Promise<{
  text: string;
  pageCount: number;
  error: string | null;
}> {
  try {
    const clean = base64Data.replace(/^data:[^;]+;base64,/, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString();

    const pdfDoc = await pdfjsLib.getDocument({ data: bytes }).promise;
    const pageTexts: string[] = [];
    for (let i = 1; i <= pdfDoc.numPages; i++) {
      const page = await pdfDoc.getPage(i);
      const content = await page.getTextContent();
      const rows: string[] = [];
      let currentY: number | null = null;
      let currentLine: string[] = [];
      for (const rawItem of content.items) {
        if (!('str' in rawItem)) continue;
        const str = String(rawItem.str || '').trim();
        if (!str) continue;
        const y = Array.isArray(rawItem.transform) ? Math.round(rawItem.transform[5] / 3) * 3 : 0;
        if (currentY !== null && Math.abs(y - currentY) > 4) {
          rows.push(currentLine.join('  '));
          currentLine = [];
        }
        currentY = y;
        currentLine.push(str);
      }
      if (currentLine.length > 0) rows.push(currentLine.join('  '));
      pageTexts.push(rows.join('\n'));
    }
    return { text: pageTexts.join('\n\n'), pageCount: pdfDoc.numPages, error: null };
  } catch (err) {
    return {
      text: '',
      pageCount: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function parseJsonFromLlm(rawContent = ''): Record<string, unknown> {
  const trimmed = String(rawContent).trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const startObj = candidate.indexOf('{');
    const endObj = candidate.lastIndexOf('}');
    if (startObj >= 0 && endObj > startObj) {
      return JSON.parse(candidate.slice(startObj, endObj + 1)) as Record<string, unknown>;
    }
    throw new Error('大模型返回格式非有效 JSON');
  }
}

async function callBrowserLlm({
  systemPrompt,
  userPrompt,
  imageDataUrls = [],
}: {
  systemPrompt: string;
  userPrompt: string;
  imageDataUrls?: string[];
}): Promise<string> {
  const { aiConfig } = readStoredDb();
  if (!aiConfig?.enabled) {
    throw new Error('AI 识别未开启，请在「成员与设置」中启用并填写支持跨域（CORS）的模型接口。');
  }
  const provider = aiConfig.provider || 'gemini';
  const model = (aiConfig.model || '').trim();
  const apiKey = (aiConfig.apiKey || '').trim();
  const baseUrl = (aiConfig.baseUrl || '').trim().replace(/\/+$/, '');
  if (!model) throw new Error('未填写模型名称。');
  if (provider !== 'ollama' && !apiKey) throw new Error('未配置 API Key。');

  try {
    if (provider === 'gemini') {
      const endpointBase = baseUrl || 'https://generativelanguage.googleapis.com/v1beta';
      const url = `${endpointBase}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const parts: Array<Record<string, unknown>> = [{ text: `${systemPrompt}\n\n${userPrompt}` }];
      for (const dataUrl of imageDataUrls) {
        const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (m) parts.push({ inline_data: { mime_type: m[1], data: m[2] } });
      }
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts }], generationConfig: { temperature: 0.1 } }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error?.message || `Gemini 请求失败 (${resp.status})`);
      return (data?.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || '').join('\n');
    }

    const endpointBase = baseUrl || 'https://api.openai.com/v1';
    const url = `${endpointBase}/chat/completions`;
    const userContent =
      imageDataUrls.length > 0
        ? [
            { type: 'text', text: userPrompt },
            ...imageDataUrls.map((imageUrl) => ({ type: 'image_url', image_url: { url: imageUrl } })),
          ]
        : userPrompt;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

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
    if (!resp.ok) throw new Error(data?.error?.message || `模型接口请求失败 (${resp.status})`);
    return data?.choices?.[0]?.message?.content || '';
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/failed to fetch|networkerror|load failed/i.test(msg)) {
      throw new Error('网络请求被拦截（可能因该模型接口不支持浏览器跨域 CORS，请改用 Gemini 或支持 CORS 的中转接口）。');
    }
    throw err;
  }
}

export async function testAiLocal(): Promise<{ ok: boolean; reply: string }> {
  const reply = await callBrowserLlm({
    systemPrompt: '你是连通性测试助手，请仅回复 JSON: {"ok": true}',
    userPrompt: 'ping',
  });
  return { ok: true, reply };
}

export async function extractReportWithAiLocal(payload: {
  text?: string;
  imageDataUrls?: string[];
}): Promise<{ extracted: Record<string, unknown>; redactedPreview: string }> {
  const sanitizedText = redactPiiText(payload.text || '');
  const systemPrompt = `你是专业体检报告结构化提取助手。请从用户提供的体检报告文字或图片中提取体检信息，严格输出如下 JSON，不要包含额外解释：
{
  "examDate": "YYYY-MM-DD（若只有年月则补01，找不到返回空字符串）",
  "hospital": "体检机构名称（若已脱敏或未提及返回空字符串）",
  "summaryFindings": ["B超/影像/总检结论关键词，如轻度脂肪肝、幽门螺杆菌阳性"],
  "readings": [
    { "rawName": "报告上的指标名称", "value": 数值, "unit": "单位", "referenceText": "参考范围", "flag": "normal | high | low" }
  ]
}`;
  const userPrompt = sanitizedText
    ? `以下是经过隐私脱敏处理的体检报告内容，请提取结构化指标：\n\n${sanitizedText}`
    : '请识别图片中的体检指标数据并提取为标准 JSON。注意忽略个人姓名、身份证、手机号等隐私信息。';
  const content = await callBrowserLlm({
    systemPrompt,
    userPrompt,
    imageDataUrls: (payload.imageDataUrls || []).slice(0, 4),
  });
  return { extracted: parseJsonFromLlm(content), redactedPreview: sanitizedText.slice(0, 500) };
}

export async function extractMenuWithAiLocal(payload: {
  text?: string;
  imageDataUrls?: string[];
}): Promise<{ extracted: Record<string, unknown> }> {
  const text = String(payload.text || '').trim();
  const systemPrompt = `你是餐饮菜单识别助手。食堂周菜单通常为多列二维表格（如 星期一~星期五 5 个竖列，每列包含「菜名 + 价格」，并分为 大荤/小荤/素菜/汤/特色菜/面浇 等分区）。
请严格按竖列对应关系识别每道菜所属的星期，忽略「价格」表头字样，提取每道菜的价格数字，并保留标题中的完整日期区间（如 12月21日至12月25日）。严格输出如下 JSON：
{
  "title": "包含餐次与完整日期区间的菜单标题，如 世纪餐厅一周菜单（午餐）（12月21日至12月25日）",
  "dishes": [
    { "day": "周一 | 周二 | 周三 | 周四 | 周五 | 周六 | 周日 | 通用", "meal": "早餐 | 午餐 | 晚餐 | 加餐", "name": "菜品名称", "section": "大荤 | 小荤 | 素菜 | 汤 | 特色菜 | 面浇（无则空字符串）", "price": 数字价格（无则省略）, "category": "主食 | 荤菜 | 素菜 | 汤粥 | 饮品小食", "ingredients": ["主要食材与做法关键词"] }
  ]
}`;
  const userPrompt = text
    ? `请整理以下本周菜单文本为结构化菜品列表：\n\n${text}`
    : '请识别图片中的本周菜单菜品列表并按天与餐次分类输出 JSON。';
  const content = await callBrowserLlm({
    systemPrompt,
    userPrompt,
    imageDataUrls: (payload.imageDataUrls || []).slice(0, 4),
  });
  return { extracted: parseJsonFromLlm(content) };
}

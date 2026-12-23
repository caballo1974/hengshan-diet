import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SESSION_COOKIE_NAME = 'health_diet_session';
const FAIL_WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILS_PER_WINDOW = 10;

export function generateAccessPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return `HD-${code}`;
}

export function atomicWriteJson(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomInt(1000, 9999)}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function loadOrInitConfig(configPath, overrides = {}) {
  let cfg = {};
  if (fs.existsSync(configPath)) {
    try {
      cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    } catch {
      cfg = {};
    }
  }

  let changed = false;
  if (!cfg.port || typeof cfg.port !== 'number') {
    cfg.port = 5180;
    changed = true;
  }
  if (typeof cfg.externalPort !== 'number') {
    cfg.externalPort = 5181;
    changed = true;
  }
  if (!String(cfg.accessPassword || '').trim()) {
    cfg.accessPassword = generateAccessPassword();
    changed = true;
  }
  if (!String(cfg.sessionSecret || '').trim()) {
    cfg.sessionSecret = crypto.randomBytes(32).toString('hex');
    changed = true;
  }
  if (typeof cfg.sessionDays !== 'number' || cfg.sessionDays <= 0) {
    cfg.sessionDays = 14;
    changed = true;
  }
  if (typeof cfg.localBypass !== 'boolean') {
    cfg.localBypass = true;
    changed = true;
  }
  if (typeof cfg.lanBypass !== 'boolean') {
    cfg.lanBypass = false;
    changed = true;
  }

  if (changed) {
    atomicWriteJson(configPath, cfg);
  }

  return {
    ...cfg,
    ...overrides,
  };
}

export function verifyPassword(input, expected) {
  const a = crypto.createHash('sha256').update(String(input ?? ''), 'utf8').digest();
  const b = crypto.createHash('sha256').update(String(expected ?? ''), 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export function signSessionCookie(secret, ttlDays = 14, nowMs = Date.now()) {
  const exp = nowMs + ttlDays * 24 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ exp, nonce: crypto.randomBytes(8).toString('hex') })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionCookie(token, secret, nowMs = Date.now()) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof parsed.exp === 'number' && parsed.exp > nowMs;
  } catch {
    return false;
  }
}

export function parseCookies(cookieHeader = '') {
  const out = {};
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function isLoopbackAddress(remoteAddress = '', headers = {}) {
  if (headers['x-forwarded-for'] || headers['forwarded'] || headers['x-real-ip']) {
    return false;
  }
  const addr = String(remoteAddress).trim();
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

export function isPrivateLanAddress(remoteAddress = '', headers = {}) {
  if (headers['x-forwarded-for'] || headers['forwarded'] || headers['x-real-ip']) {
    return false;
  }
  const addr = String(remoteAddress).trim().replace(/^::ffff:/, '');
  if (addr === '127.0.0.1' || addr === '::1') return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(addr)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(addr)) return true;
  const m = addr.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (m) {
    const second = Number(m[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

export function isAuthorized(req, runtimeConfig, { isExternalPort = false } = {}) {
  if (!isExternalPort) {
    if (runtimeConfig.localBypass && isLoopbackAddress(req.socket?.remoteAddress, req.headers || {})) {
      return { ok: true, viaLocalBypass: true, viaLanBypass: false };
    }
    if (runtimeConfig.lanBypass && isPrivateLanAddress(req.socket?.remoteAddress, req.headers || {})) {
      return { ok: true, viaLocalBypass: false, viaLanBypass: true };
    }
  }
  const cookies = parseCookies(req.headers?.cookie || '');
  const token = cookies[SESSION_COOKIE_NAME];
  const valid = verifySessionCookie(token, runtimeConfig.sessionSecret);
  return { ok: valid, viaLocalBypass: false, viaLanBypass: false };
}

export function isRateLimited(failMap, ip, nowMs = Date.now()) {
  const entry = failMap.get(ip);
  if (!entry) return false;
  if (nowMs - entry.firstFailAt > FAIL_WINDOW_MS) {
    failMap.delete(ip);
    return false;
  }
  return entry.count >= MAX_FAILS_PER_WINDOW;
}

export function recordAuthFailure(failMap, ip, nowMs = Date.now()) {
  const entry = failMap.get(ip);
  if (!entry || nowMs - entry.firstFailAt > FAIL_WINDOW_MS) {
    failMap.set(ip, { count: 1, firstFailAt: nowMs });
    return;
  }
  entry.count += 1;
}

export function clearAuthFailures(failMap, ip) {
  failMap.delete(ip);
}

export function getLanIpv4List() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

export function safeNextRedirect(nextParam) {
  const val = String(nextParam || '/').trim();
  if (!val.startsWith('/') || val.startsWith('//')) {
    return '/';
  }
  return val;
}

export function maskApiKey(key) {
  const str = String(key || '').trim();
  if (!str) return '';
  if (str.length <= 8) return '****';
  return `${str.slice(0, 4)}****${str.slice(-4)}`;
}

export function redactPiiText(rawText = '') {
  let text = String(rawText || '');
  // 18-digit / 15-digit Chinese ID numbers
  text = text.replace(/\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g, '[身份证号已脱敏]');
  text = text.replace(/\b[1-9]\d{14}\b/g, '[身份证号已脱敏]');
  // Chinese mobile phone numbers (not surrounded by digits)
  text = text.replace(/(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)/g, '[手机号已脱敏]');
  // Fixed-line phone numbers
  text = text.replace(/(?<!\d)0\d{2,3}[- ]?\d{7,8}(?!\d)/g, '[电话已脱敏]');
  // Emails
  text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[邮箱已脱敏]');
  // Labeled fields: 姓名 / 患者 / 受检者 / 住址 / 地址 / 医保卡号 / 体检号 / 身份证
  text = text.replace(
    /((?:姓\s*名|受检者|体\s*检\s*人|患\s*者|联系人)\s*[：:]\s*)([^\s，,;；\r\n]{1,12})/g,
    '$1[姓名已脱敏]',
  );
  text = text.replace(
    /((?:家庭住址|联系地址|通信地址|住\s*址|地\s*址)\s*[：:]\s*)([^\r\n]{4,60})/g,
    '$1[地址已脱敏]',
  );
  text = text.replace(
    /((?:体检编号|体检号|档案号|住院号|门诊号|卡\s*号|医保号|条码号|登记号)\s*[：:]\s*)([A-Za-z0-9-]{4,30})/g,
    '$1[编号已脱敏]',
  );
  return text;
}

export function createDefaultDb() {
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
      provider: 'openai_compat',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '',
      model: 'gpt-4o-mini',
      visionEnabled: true,
    },
  };
}

export function sanitizeDbForClient(db) {
  const ai = db.aiConfig || {};
  return {
    ...db,
    aiConfig: {
      enabled: Boolean(ai.enabled),
      provider: ai.provider || 'openai_compat',
      baseUrl: ai.baseUrl || '',
      model: ai.model || '',
      visionEnabled: ai.visionEnabled !== false,
      hasApiKey: Boolean(ai.apiKey),
      apiKeyMasked: maskApiKey(ai.apiKey),
    },
  };
}

export function escapeHtml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderLoginHtml({ error = '', nextUrl = '/', isExternalPort = false } = {}) {
  const safeError = error ? `<div class="err" role="alert">${escapeHtml(error)}</div>` : '';
  const portLabel = isExternalPort
    ? '外网隔离端口已开启强制口令校验'
    : '请输入家庭健康饮食系统访问口令';
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>衡膳 · 访问验证</title>
  <style>
    :root {
      --bg: #FAF9F5; --surface: #FFFFFF; --subtle: #F4F2EC; --border: #E6E3DA;
      --text: #1A1917; --muted: #5C5952; --accent: #C15F3C; --accent-hover: #A84E2E;
      --danger: #B83A32; --danger-bg: rgba(184, 58, 50, 0.08);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #141413; --surface: #1C1C1A; --subtle: #242421; --border: #2E2D29;
        --text: #F0EFEA; --muted: #B5B2A8; --accent: #D97757; --accent-hover: #E5896B;
        --danger: #E06C65; --danger-bg: rgba(224, 108, 101, 0.14);
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
      padding: 20px; background: var(--bg); color: var(--text);
      font-family: "Inter", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
    }
    .card {
      width: 100%; max-width: 400px; background: var(--surface); border: 1px solid var(--border);
      border-radius: 14px; padding: 28px 24px; box-shadow: 0 8px 24px rgba(26,25,23,0.06);
    }
    .mark {
      width: 40px; height: 40px; border-radius: 10px; background: var(--subtle);
      border: 1px solid var(--border); display: inline-flex; align-items: center; justify-content: center;
      color: var(--accent); margin-bottom: 14px;
    }
    h1 {
      margin: 0 0 6px; font-size: 22px; font-weight: 600; letter-spacing: -0.02em;
      font-family: "Newsreader", "Noto Serif SC", Georgia, serif;
    }
    p { margin: 0 0 20px; font-size: 14px; color: var(--muted); line-height: 1.5; }
    label { display: block; font-size: 13px; font-weight: 500; margin-bottom: 6px; }
    input[type="password"] {
      width: 100%; height: 44px; padding: 0 12px; border-radius: 8px;
      border: 1px solid var(--border); background: var(--bg); color: var(--text);
      font-size: 15px; outline: none;
    }
    input[type="password"]:focus { border-color: var(--accent); outline: 2px solid var(--accent); outline-offset: 1px; }
    button {
      width: 100%; height: 44px; margin-top: 14px; border: 0; border-radius: 8px;
      background: var(--accent); color: #fff; font-size: 15px; font-weight: 500; cursor: pointer;
    }
    button:hover { background: var(--accent-hover); }
    .err {
      margin-bottom: 14px; padding: 10px 12px; border-radius: 8px; font-size: 13px;
      color: var(--danger); background: var(--danger-bg); border: 1px solid var(--danger);
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="mark" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
        <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
      </svg>
    </div>
    <h1>衡膳 · 健康饮食系统</h1>
    <p>${escapeHtml(portLabel)}</p>
    ${safeError}
    <form method="POST" action="/login">
      <input type="hidden" name="next" value="${escapeHtml(nextUrl)}" />
      <label for="password">访问密码</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required autofocus placeholder="输入访问密码（如 HD-XXXXXX）" />
      <button type="submit">验证并进入</button>
    </form>
  </main>
</body>
</html>`;
}

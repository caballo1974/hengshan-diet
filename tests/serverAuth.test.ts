import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startHealthDietServers } from '../server.mjs';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('dual-port auth isolation & API masking', () => {
  it('enforces strict password login on external FRP port even from 127.0.0.1 while allowing localBypass on LAN port', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hd-server-test-'));
    tempDirs.push(tmpDir);

    const srv = await startHealthDietServers({
      appDir: tmpDir,
      configOverrides: {
        port: 0,
        externalPort: 0,
        localBypass: true,
        lanBypass: false,
        accessPassword: 'HD-TEST99',
      },
    });

    // Manually spin up external server on ephemeral port via createHealthDietServerApp if externalPort=0 skipped it
    // Wait: in server.mjs extPort=0 skips external server, so let's pass distinct high ports or test directly:
    await new Promise<void>((resolve) => srv.lanServer.close(() => resolve()));
    if (srv.externalServer) {
      await new Promise<void>((resolve) => srv.externalServer!.close(() => resolve()));
    }

    const portA = 45180 + Math.floor(Math.random() * 500);
    const portB = portA + 1;
    const srv2 = await startHealthDietServers({
      appDir: tmpDir,
      configOverrides: {
        port: portA,
        externalPort: portB,
        localBypass: true,
        lanBypass: false,
        accessPassword: 'HD-TEST99',
      },
    });

    try {
      // 1. LAN port from localhost allows localBypass
      const lanResp = await fetch(`http://127.0.0.1:${srv2.lanPort}/api/bootstrap`);
      expect(lanResp.status).toBe(200);
      const lanData = await lanResp.json();
      expect(lanData.isExternalPort).toBe(false);

      // 2. External FRP port from 127.0.0.1 MUST reject unauthenticated requests
      const extUnauth = await fetch(`http://127.0.0.1:${srv2.externalPort}/api/bootstrap`);
      expect(extUnauth.status).toBe(401);

      // 3. Wrong password returns 401
      const wrongLogin = await fetch(`http://127.0.0.1:${srv2.externalPort}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'WRONG' }),
        redirect: 'manual',
      });
      expect(wrongLogin.status).toBe(401);

      // 4. Correct password sets HttpOnly session cookie and grants access
      const okLogin = await fetch(`http://127.0.0.1:${srv2.externalPort}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'HD-TEST99' }),
        redirect: 'manual',
      });
      expect(okLogin.status).toBe(302);
      const setCookie = okLogin.headers.get('set-cookie') || '';
      const cookieVal = setCookie.split(';')[0];
      expect(cookieVal).toContain('health_diet_session=');

      const extAuth = await fetch(`http://127.0.0.1:${srv2.externalPort}/api/bootstrap`, {
        headers: { Cookie: cookieVal },
      });
      expect(extAuth.status).toBe(200);
      const extData = await extAuth.json();
      expect(extData.isExternalPort).toBe(true);

      // 5. AI Key saved via PUT /api/ai-config is never echoed in plaintext
      const aiPut = await fetch(`http://127.0.0.1:${srv2.lanPort}/api/ai-config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: true,
          provider: 'openai_compat',
          baseUrl: 'https://api.example.com/v1',
          model: 'gpt-4o-mini',
          apiKey: 'sk-supersecretkey123456',
        }),
      });
      expect(aiPut.status).toBe(200);
      const aiPutJson = await aiPut.json();
      expect(aiPutJson.db.aiConfig.hasApiKey).toBe(true);
      expect(aiPutJson.db.aiConfig.apiKeyMasked).toBe('sk-s****3456');
      expect(JSON.stringify(aiPutJson)).not.toContain('sk-supersecretkey123456');
    } finally {
      await new Promise<void>((resolve) => srv2.lanServer.close(() => resolve()));
      if (srv2.externalServer) {
        await new Promise<void>((resolve) => srv2.externalServer!.close(() => resolve()));
      }
    }
  });
});

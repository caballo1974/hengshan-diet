import { beforeEach, describe, expect, it } from 'vitest';
import {
  bootstrapLocal,
  deleteMemberLocal,
  deleteMenuLocal,
  deleteReportLocal,
  importBackupLocal,
  saveAiConfigLocal,
  saveMemberLocal,
  saveMenuLocal,
  saveReportLocal,
  STORAGE_KEY,
} from '@/api/localStore';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => map.clear(),
  };
}

beforeEach(() => {
  const mem = createMemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: mem,
    configurable: true,
    writable: true,
  });
});

describe('localStore pure-frontend persistence', () => {
  it('initializes with a clean blank member and no personal reports or menus', () => {
    const res = bootstrapLocal();
    expect(res.db.members.length).toBe(1);
    expect(res.db.members[0].name).toBe('本人');
    expect(res.db.reports).toEqual([]);
    expect(res.db.menus).toEqual([]);
    expect(res.isExternalPort).toBe(false);
  });

  it('persists members, reports (stripping attachmentUrl), and menus cleanly', () => {
    const { member } = saveMemberLocal({ name: '朋友', gender: 'female', birthYear: 1995 });
    const { report } = saveReportLocal({
      memberId: member.id,
      examDate: '2025-06-01',
      examYear: 2025,
      hospital: '体检中心',
      sourceType: 'image',
      attachmentUrl: 'data:image/png;base64,HUGE_IMAGE_DATA',
      summaryFindings: [],
      readings: [],
    });
    expect(report.attachmentUrl).toBeUndefined();

    const { menu } = saveMenuLocal({
      title: '测试周菜单',
      weekLabel: '本周',
      sourceType: 'text',
      attachmentUrl: 'data:image/png;base64,HUGE_MENU_IMAGE',
      dishes: [],
    });
    expect(menu.attachmentUrl).toBeUndefined();

    const rawStored = globalThis.localStorage.getItem(STORAGE_KEY) || '';
    expect(rawStored).not.toContain('HUGE_IMAGE_DATA');
    expect(rawStored).not.toContain('HUGE_MENU_IMAGE');

    deleteReportLocal(report.id);
    deleteMenuLocal(menu.id);
    const afterDelete = deleteMemberLocal(member.id);
    expect(afterDelete.db.members.length).toBe(1);
    expect(afterDelete.db.reports.length).toBe(0);
    expect(afterDelete.db.menus.length).toBe(0);
  });

  it('masks apiKey on read and preserves existing key when __KEEP__ is passed', () => {
    const first = saveAiConfigLocal({
      enabled: true,
      provider: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash',
      visionEnabled: true,
      apiKey: 'AIzaSyTestKey123456',
    });
    expect(first.db.aiConfig.hasApiKey).toBe(true);
    expect(first.db.aiConfig.apiKeyMasked).toBe('AIza****3456');

    const second = saveAiConfigLocal({
      enabled: true,
      provider: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-pro',
      visionEnabled: true,
      apiKey: '__KEEP__',
    });
    expect(second.db.aiConfig.hasApiKey).toBe(true);
    expect(second.db.aiConfig.model).toBe('gemini-2.5-pro');
  });

  it('validates JSON backup format on import', () => {
    expect(() => importBackupLocal({})).toThrow('备份格式无效');
    const ok = importBackupLocal({
      members: [
        {
          id: 'm-1',
          name: '导入成员',
          relation: 'self',
          gender: 'male',
          birthYear: 1991,
          allergies: [],
          dislikes: [],
          goals: [],
          notes: '',
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
      reports: [],
      menus: [],
    });
    expect(ok.db.members[0].name).toBe('导入成员');
  });
});

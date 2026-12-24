import { describe, expect, it } from 'vitest';
import { buildSharedMenusPayload, parseSharedMenusPayload } from '@/api/sharedMenu';
import type { WeeklyMenu } from '@/types/health';

describe('sharedMenu payload builder & parser', () => {
  it('strips local attachmentUrl and marks exported menus with shared- prefix', () => {
    const sample: WeeklyMenu[] = [
      {
        id: 'menu-local-1',
        title: '本周菜单 12月21日至12月25日',
        weekLabel: '12月21日至12月25日',
        sourceType: 'image',
        attachmentUrl: '/uploads/secret-local-photo.png',
        dishes: [
          {
            id: 'd1',
            day: '周一',
            meal: '午餐',
            name: '清蒸鲈鱼',
            category: '荤菜',
            ingredients: [],
            tags: ['清淡少油'],
          },
        ],
        createdAt: new Date().toISOString(),
      },
    ];

    const payload = buildSharedMenusPayload(sample);
    expect(payload.schemaVersion).toBe(1);
    expect(payload.menus[0].id).toBe('shared-menu-local-1');
    expect(payload.menus[0].attachmentUrl).toBeUndefined();
    expect(JSON.stringify(payload)).not.toContain('secret-local-photo.png');
  });

  it('validates format and filters out expired shared menus', () => {
    expect(() => parseSharedMenusPayload({})).toThrow('共享菜单文件格式无效');

    const parsed = parseSharedMenusPayload({
      schemaVersion: 1,
      updatedAt: '2026-12-24T00:00:00Z',
      weekLabel: '',
      menus: [
        {
          id: 'old',
          title: '过期菜单 2020-01-01至2020-01-05',
          weekLabel: '2020-01-01至2020-01-05',
          sourceType: 'text',
          dishes: [],
          createdAt: '2020-01-01T00:00:00Z',
        },
        {
          id: 'future',
          title: '未来有效菜单 2099-12-21至2099-12-25',
          weekLabel: '2099-12-21至2099-12-25',
          sourceType: 'text',
          dishes: [],
          createdAt: '2099-12-21T00:00:00Z',
        },
      ],
    });
    expect(parsed.menus.map((m) => m.id)).toEqual(['future']);
  });
});

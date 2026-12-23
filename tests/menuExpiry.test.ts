import { describe, expect, it } from 'vitest';
import { extractMenuEndDate, isMenuExpired, pruneExpiredMenus } from '@/engine/menuExpiry';
import type { WeeklyMenu } from '@/types/health';

function makeMenu(id: string, title: string, createdAt: string, weekLabel = ''): WeeklyMenu {
  return {
    id,
    title,
    weekLabel,
    sourceType: 'text',
    dishes: [],
    createdAt,
  };
}

describe('menuExpiry', () => {
  it('parses Chinese month-day date range and expires after end-of-day', () => {
    const m = makeMenu('m1', '世纪餐厅一周菜单（午餐）12月21日至12月25日', '2026-12-21T08:00:00Z');
    const end = extractMenuEndDate(m);
    expect(end.getFullYear()).toBe(2026);
    expect(end.getMonth()).toBe(11);
    expect(end.getDate()).toBe(25);

    expect(isMenuExpired(m, new Date(2026, 11, 25, 22, 0, 0))).toBe(false);
    expect(isMenuExpired(m, new Date(2026, 11, 26, 0, 0, 1))).toBe(true);
  });

  it('handles year rollover ranges cleanly', () => {
    const m = makeMenu('m2', '跨年菜单 12月29日至1月3日', '2026-12-28T08:00:00Z');
    const end = extractMenuEndDate(m);
    expect(end.getFullYear()).toBe(2027);
    expect(end.getMonth()).toBe(0);
    expect(end.getDate()).toBe(3);
  });

  it('falls back to Sunday end-of-week of createdAt when title has no dates', () => {
    // 2026-12-23 is Wednesday -> Sunday is 2026-12-27
    const m = makeMenu('m3', '本周食堂菜单', '2026-12-23T08:00:00Z');
    const end = extractMenuEndDate(m);
    expect(end.getFullYear()).toBe(2026);
    expect(end.getMonth()).toBe(11);
    expect(end.getDate()).toBe(27);
  });

  it('prunes expired menus while keeping active ones', () => {
    const oldMenu = makeMenu('old', '上周菜单 12月14日-12月18日', '2026-12-14T08:00:00Z');
    const curMenu = makeMenu('cur', '本周菜单 12月21日-12月25日', '2026-12-21T08:00:00Z');
    const { activeMenus, expiredMenus } = pruneExpiredMenus(
      [oldMenu, curMenu],
      new Date(2026, 11, 23, 12, 0, 0),
    );
    expect(activeMenus.map((m) => m.id)).toEqual(['cur']);
    expect(expiredMenus.map((m) => m.id)).toEqual(['old']);
  });
});

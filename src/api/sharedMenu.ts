import { pruneExpiredMenus } from '@/engine/menuExpiry';
import type { WeeklyMenu } from '@/types/health';

export interface SharedMenusPayload {
  schemaVersion: number;
  updatedAt: string;
  weekLabel: string;
  menus: WeeklyMenu[];
}

export function buildSharedMenusPayload(menus: WeeklyMenu[]): SharedMenusPayload {
  const { activeMenus } = pruneExpiredMenus(menus);
  const targetMenus = activeMenus.length > 0 ? activeMenus : menus;
  const cleanMenus: WeeklyMenu[] = targetMenus.map((m) => ({
    id: m.id.startsWith('shared-') ? m.id : `shared-${m.id}`,
    title: m.title,
    weekLabel: m.weekLabel,
    sourceType: 'text',
    // Never include local attachment paths or member data in shared JSON
    attachmentUrl: undefined,
    dishes: m.dishes.map((d) => ({
      id: d.id,
      day: d.day,
      meal: d.meal,
      name: d.name,
      category: d.category,
      manualCategory: d.manualCategory,
      section: d.section,
      price: d.price,
      ingredients: d.ingredients || [],
      tags: d.tags || [],
    })),
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  }));

  const weekLabel = cleanMenus.find((m) => m.weekLabel)?.weekLabel || '';
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    weekLabel,
    menus: cleanMenus,
  };
}

export function parseSharedMenusPayload(raw: unknown): SharedMenusPayload {
  const obj = raw as Partial<SharedMenusPayload> | null;
  if (!obj || !Array.isArray(obj.menus)) {
    throw new Error('共享菜单文件格式无效（缺少 menus 数组）');
  }
  const validMenus: WeeklyMenu[] = obj.menus
    .filter((m): m is WeeklyMenu => Boolean(m && typeof m.title === 'string' && Array.isArray(m.dishes)))
    .map((m, idx) => ({
      id: String(m.id || `shared-menu-${idx}`),
      title: String(m.title),
      weekLabel: String(m.weekLabel || obj.weekLabel || ''),
      sourceType: 'text',
      attachmentUrl: undefined,
      dishes: m.dishes,
      createdAt: String(m.createdAt || obj.updatedAt || new Date().toISOString()),
    }));

  const { activeMenus } = pruneExpiredMenus(validMenus);
  return {
    schemaVersion: Number(obj.schemaVersion || 1),
    updatedAt: String(obj.updatedAt || new Date().toISOString()),
    weekLabel: String(obj.weekLabel || ''),
    menus: activeMenus,
  };
}

export async function fetchSharedMenus(): Promise<SharedMenusPayload> {
  const url = `./menus/latest.json?t=${Date.now()}`;
  const resp = await fetch(url, { cache: 'no-store' });
  if (!resp.ok) {
    throw new Error(`未能读取共享菜单（HTTP ${resp.status}）`);
  }
  const json = await resp.json();
  return parseSharedMenusPayload(json);
}

export function downloadSharedMenusJson(menus: WeeklyMenu[]): void {
  const payload = buildSharedMenusPayload(menus);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'latest.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

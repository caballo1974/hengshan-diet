import type { WeeklyMenu } from '@/types/health';

/**
 * Returns local end-of-day Date (23:59:59.999) for a given YYYY-MM-DD.
 */
function endOfLocalDay(year: number, month: number, day: number): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day, 23, 59, 59, 999);
  if (d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return d;
}

/**
 * Infers the expiration timestamp (end of final day) of a weekly menu from
 * its title / weekLabel. Falls back to the Sunday of createdAt's week.
 */
export function extractMenuEndDate(menu: WeeklyMenu): Date {
  const created = menu.createdAt ? new Date(menu.createdAt) : new Date();
  const baseYear = Number.isNaN(created.getTime()) ? new Date().getFullYear() : created.getFullYear();
  const text = `${menu.title || ''} ${menu.weekLabel || ''}`;

  // 1. Explicit full date range: 2026-12-21至2026-12-25 / 2026年12月21日-2026年12月25日
  const fullRange = text.match(
    /(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?\s*(?:至|到|~|—|-|–)\s*(?:(20\d{2})\s*[-/.年]\s*)?(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?/,
  );
  if (fullRange) {
    const startYear = Number(fullRange[1]);
    const startMonth = Number(fullRange[2]);
    const endYearRaw = fullRange[4] ? Number(fullRange[4]) : startYear;
    const endMonth = Number(fullRange[5]);
    const endDay = Number(fullRange[6]);
    const endYear = !fullRange[4] && endMonth < startMonth ? startYear + 1 : endYearRaw;
    const d = endOfLocalDay(endYear, endMonth, endDay);
    if (d) return d;
  }

  // 2. Chinese month-day range: 12月21日至12月25日 / 12月21日-25日
  const mdRange = text.match(
    /(\d{1,2})\s*月\s*(\d{1,2})\s*日?\s*(?:至|到|~|—|-|–)\s*(?:(\d{1,2})\s*月\s*)?(\d{1,2})\s*日?/,
  );
  if (mdRange) {
    const startMonth = Number(mdRange[1]);
    const endMonth = mdRange[3] ? Number(mdRange[3]) : startMonth;
    const endDay = Number(mdRange[4]);
    const endYear = endMonth < startMonth ? baseYear + 1 : baseYear;
    const d = endOfLocalDay(endYear, endMonth, endDay);
    if (d) return d;
  }

  // 3. Dot/slash month-day range: 12.21-12.25 / 12/21~12/25
  const shortRange = text.match(
    /(?<!\d)(\d{1,2})[./](\d{1,2})\s*(?:至|到|~|—|-|–)\s*(\d{1,2})[./](\d{1,2})(?!\d)/,
  );
  if (shortRange) {
    const startMonth = Number(shortRange[1]);
    const endMonth = Number(shortRange[3]);
    const endDay = Number(shortRange[4]);
    const endYear = endMonth < startMonth ? baseYear + 1 : baseYear;
    const d = endOfLocalDay(endYear, endMonth, endDay);
    if (d) return d;
  }

  // 4. Fallback: end of the week (Sunday 23:59:59) of createdAt
  const validCreated = Number.isNaN(created.getTime()) ? new Date() : created;
  const dayOfWeek = validCreated.getDay(); // 0=Sun..6=Sat
  const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
  const sunday = new Date(
    validCreated.getFullYear(),
    validCreated.getMonth(),
    validCreated.getDate() + daysUntilSunday,
    23,
    59,
    59,
    999,
  );
  return sunday;
}

export function isMenuExpired(menu: WeeklyMenu, now: Date = new Date()): boolean {
  return now.getTime() > extractMenuEndDate(menu).getTime();
}

export function pruneExpiredMenus(
  menus: WeeklyMenu[],
  now: Date = new Date(),
): { activeMenus: WeeklyMenu[]; expiredMenus: WeeklyMenu[] } {
  const activeMenus: WeeklyMenu[] = [];
  const expiredMenus: WeeklyMenu[] = [];
  for (const m of menus) {
    if (isMenuExpired(m, now)) expiredMenus.push(m);
    else activeMenus.push(m);
  }
  return { activeMenus, expiredMenus };
}

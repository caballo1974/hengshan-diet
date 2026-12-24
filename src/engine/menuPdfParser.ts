import { inferDishCategory, inferDishTags } from '@/engine/menuMatcher';
import type { DishCategory, MealSlot, MenuDish, WeekdayLabel } from '@/types/health';

export interface ParsedMenuPdfTable {
  title: string;
  weekLabel?: string;
  meal: MealSlot;
  dishes: MenuDish[];
}

interface PdfTextRun {
  str: string;
  x: number;
  y: number;
  w: number;
}

const WEEKDAY_MAP: Array<{ re: RegExp; label: WeekdayLabel }> = [
  { re: /^星期一$|^周一$/, label: '周一' },
  { re: /^星期二$|^周二$/, label: '周二' },
  { re: /^星期三$|^周三$/, label: '周三' },
  { re: /^星期四$|^周四$/, label: '周四' },
  { re: /^星期五$|^周五$/, label: '周五' },
  { re: /^星期六$|^周六$/, label: '周六' },
  { re: /^星期[日天]$|^周[日天]$/, label: '周日' },
];

const SECTION_CANONICAL: Array<{ re: RegExp; section: string }> = [
  { re: /^大荤$/, section: '大荤' },
  { re: /^小荤$/, section: '小荤' },
  { re: /^半荤$/, section: '半荤' },
  { re: /^荤菜$/, section: '荤菜' },
  { re: /^素菜$/, section: '素菜' },
  { re: /^汤$|^汤羹$|^汤品$|^汤粥$/, section: '汤' },
  { re: /^特色菜$/, section: '特色菜' },
  { re: /^面浇$|^面点$/, section: '面浇' },
  { re: /^主食$/, section: '主食' },
  { re: /^早餐$|^早点$/, section: '早餐' },
];

function compact(s: string): string {
  return s.replace(/\s+/g, '').trim();
}

function detectWeekdayExact(s: string): WeekdayLabel | null {
  const c = compact(s);
  for (const item of WEEKDAY_MAP) {
    if (item.re.test(c)) return item.label;
  }
  return null;
}

function detectSectionName(s: string): string | null {
  const c = compact(s);
  for (const item of SECTION_CANONICAL) {
    if (item.re.test(c)) return item.section;
  }
  return null;
}

function categoryFromSectionAndName(section: string | undefined, name: string): DishCategory {
  if (!section) return inferDishCategory(name);
  if (section === '大荤') {
    if (/汤$/.test(name)) return '汤粥';
    return '荤菜';
  }
  if (section === '素菜') return '素菜';
  if (section === '汤') return '汤粥';
  if (section === '小荤') {
    if (/冬瓜$|平菇$|山药$|地三鲜|云丝|千张|豆腐$/.test(name) && !/肉|虾|蛋|鸭血|火腿|腊肉/.test(name)) {
      return '素菜';
    }
    return inferDishCategory(name);
  }
  // 特色菜 / 面浇 / 主食 / 早餐: rely on upgraded dish-name classifier
  return inferDishCategory(name);
}

/**
 * Groups PDF text runs into horizontal rows sorted top-to-bottom (descending PDF Y),
 * and runs inside each row sorted left-to-right (ascending PDF X).
 */
function groupRunsIntoRows(runs: PdfTextRun[]): PdfTextRun[][] {
  const sorted = [...runs].sort((a, b) => (Math.abs(b.y - a.y) > 4 ? b.y - a.y : a.x - b.x));
  const rows: PdfTextRun[][] = [];
  for (const run of sorted) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow[0].y - run.y) <= 4.5) {
      lastRow.push(run);
    } else {
      rows.push([run]);
    }
  }
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
  }
  return rows;
}

/**
 * Merges tiny adjacent spacing fragments within the same column cell
 * (e.g. "大" + "荤", "青" + "菜(特价)", "素" + "鸡", "面" + "浇").
 */
function mergeAdjacentRuns(row: PdfTextRun[]): PdfTextRun[] {
  const out: PdfTextRun[] = [];
  for (const run of row) {
    const prev = out[out.length - 1];
    if (!prev) {
      out.push({ ...run });
      continue;
    }
    const gap = run.x - (prev.x + prev.w);
    const prevIsNum = /^\d+(?:\.\d+)?$/.test(compact(prev.str));
    const curIsNum = /^\d+(?:\.\d+)?$/.test(compact(run.str));
    const isPriceWord = /^价格$/.test(compact(run.str)) || /^价格$/.test(compact(prev.str));
    const bothSingleCjk = /^[\u4e00-\u9fa5]$/.test(compact(prev.str)) && /^[\u4e00-\u9fa5]$/.test(compact(run.str));
    // Merge closely spaced fragments inside the same cell (e.g. "大" + "荤", "素" + "菜", "面" + "浇")
    const maxGap = bothSingleCjk ? 20 : 10;
    if (gap >= -2 && gap <= maxGap && !prevIsNum && !curIsNum && !isPriceWord) {
      prev.str = `${prev.str}${run.str}`;
      prev.w = run.x + run.w - prev.x;
    } else {
      out.push({ ...run });
    }
  }
  return out;
}

/**
 * Parses multi-column canteen weekly menu PDFs (星期一..星期五 + section headers + price columns)
 * directly using PDF text item (x, y) coordinates. Returns null if the PDF is not a multi-column
 * weekday table so callers can fall back to plain text parsing.
 */
export function parseMenuRunsAsTable(runs: PdfTextRun[], titleHint = '本周菜单'): ParsedMenuPdfTable | null {
  const rawRows = groupRunsIntoRows(runs);
  const rows = rawRows.map(mergeAdjacentRuns);

  // 1. Find weekday header row (at least 3 distinct weekdays on the same row)
  let headerRowIdx = -1;
  let dayCols: Array<{ label: WeekdayLabel; xCenter: number; minX: number; maxX: number }> = [];

  for (let i = 0; i < rows.length; i++) {
    const found: Array<{ label: WeekdayLabel; xCenter: number }> = [];
    for (const r of rows[i]) {
      const label = detectWeekdayExact(r.str);
      if (label && !found.some((f) => f.label === label)) {
        found.push({ label, xCenter: r.x + r.w / 2 });
      }
    }
    if (found.length >= 3) {
      headerRowIdx = i;
      found.sort((a, b) => a.xCenter - b.xCenter);
      dayCols = found.map((col, idx) => {
        const leftMid = idx === 0 ? -Infinity : (found[idx - 1].xCenter + col.xCenter) / 2;
        const rightMid = idx === found.length - 1 ? Infinity : (col.xCenter + found[idx + 1].xCenter) / 2;
        return { ...col, minX: leftMid, maxX: rightMid };
      });
      break;
    }
  }

  if (headerRowIdx < 0 || dayCols.length < 3) {
    return null;
  }

  // 2. Extract title, meal slot, and week date range from rows above the weekday header
  const headerTopText = rows
    .slice(0, headerRowIdx)
    .map((row) => row.map((r) => r.str.trim()).join(' '))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  let meal: MealSlot = '午餐';
  if (/早餐|早点/.test(headerTopText)) meal = '早餐';
  else if (/晚餐|晚饭/.test(headerTopText)) meal = '晚餐';
  else if (/午餐|中餐/.test(headerTopText)) meal = '午餐';

  const dateMatch = headerTopText.match(
    /(?:20\d{2}\s*[-/.年]\s*)?\d{1,2}\s*[-/.月]\s*\d{1,2}\s*日?\s*(?:至|到|~|—|-|–)\s*(?:20\d{2}\s*[-/.年]\s*)?(?:\d{1,2}\s*[-/.月]\s*)?\d{1,2}\s*日?/,
  );
  const weekLabel = dateMatch ? dateMatch[0].trim() : undefined;
  const title = headerTopText || titleHint;

  // 3. Scan data rows below the weekday header
  const dishes: MenuDish[] = [];
  const seen = new Set<string>();
  let currentSection: string | undefined;

  const findColumnForX = (x: number): WeekdayLabel => {
    for (const col of dayCols) {
      if (x >= col.minX && x < col.maxX) return col.label;
    }
    return dayCols[0].label;
  };

  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.length === 0) continue;

    // Check if row is a centered single-banner section header (e.g. "特色菜", "面浇")
    const joinedRow = compact(row.map((r) => r.str).join(''));
    const bannerSection = detectSectionName(joinedRow);
    if (bannerSection) {
      currentSection = bannerSection;
      continue;
    }

    // Check if row is a repeated per-column sub-header (e.g. "大荤 价格 大荤 价格 ...")
    const nonPriceItems = row.filter((r) => !/^价格$/.test(compact(r.str)));
    const allSubHeaders =
      nonPriceItems.length > 0 && nonPriceItems.every((r) => detectSectionName(r.str) !== null);
    if (allSubHeaders) {
      currentSection = detectSectionName(nonPriceItems[0].str) || currentSection;
      continue;
    }

    // Group row items by weekday column
    const bucket = new Map<WeekdayLabel, PdfTextRun[]>();
    for (const item of row) {
      const text = compact(item.str);
      if (!text || text === '价格' || text === '单价') continue;
      const colLabel = findColumnForX(item.x + Math.min(item.w, 20) / 2);
      const list = bucket.get(colLabel) || [];
      list.push(item);
      bucket.set(colLabel, list);
    }

    for (const [day, items] of bucket.entries()) {
      let dishName = '';
      let price: number | undefined;
      for (const item of items) {
        const clean = item.str.replace(/\s+/g, ' ').trim();
        const compacted = compact(clean);
        if (!compacted) continue;
        if (/^\d+(?:\.\d+)?$/.test(compacted)) {
          const val = Number(compacted);
          if (val > 0 && val < 200) price = val;
        } else {
          // Strip stray trailing space inside 2-char Chinese names like "炒 素" / "生 菜" / "青 菜(特价)"
          const normalized =
            /^[\u4e00-\u9fa5]\s+[\u4e00-\u9fa5](?:[（(][^）)]*[）)])?$/.test(clean)
              ? clean.replace(/\s+/g, '')
              : clean;
          dishName = dishName ? `${dishName}${normalized}` : normalized;
        }
      }

      if (!dishName || dishName.length < 2) continue;
      if (detectSectionName(dishName)) continue;

      const dedupKey = `${day}__${meal}__${dishName}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      dishes.push({
        id: `pdf-dish-${dishes.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
        day,
        meal,
        name: dishName,
        category: categoryFromSectionAndName(currentSection, dishName),
        section: currentSection,
        price,
        ingredients: [],
        tags: inferDishTags(dishName),
      });
    }
  }

  if (dishes.length === 0) {
    return null;
  }

  return {
    title,
    weekLabel,
    meal,
    dishes,
  };
}

export async function parseMenuPdfTable(
  buffer: ArrayBuffer,
  titleHint = '本周菜单',
): Promise<ParsedMenuPdfTable | null> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();

  const pdfDoc = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
  const allDishes: MenuDish[] = [];
  let title = titleHint;
  let weekLabel: string | undefined;
  let meal: MealSlot = '午餐';

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const content = await page.getTextContent();
    const runs: PdfTextRun[] = [];
    for (const rawItem of content.items) {
      if (!('str' in rawItem)) continue;
      const str = String(rawItem.str || '').trim();
      if (!str) continue;
      const x = Array.isArray(rawItem.transform) ? rawItem.transform[4] : 0;
      const y = Array.isArray(rawItem.transform) ? rawItem.transform[5] : 0;
      const w = typeof rawItem.width === 'number' ? rawItem.width : str.length * 8;
      runs.push({ str, x, y, w });
    }
    const parsedPage = parseMenuRunsAsTable(runs, titleHint);
    if (parsedPage) {
      if (i === 1) {
        title = parsedPage.title;
        weekLabel = parsedPage.weekLabel;
        meal = parsedPage.meal;
      }
      allDishes.push(...parsedPage.dishes);
    }
  }

  if (allDishes.length === 0) return null;
  return { title, weekLabel, meal, dishes: allDishes };
}

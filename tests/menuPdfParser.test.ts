import { describe, expect, it } from 'vitest';
import { parseMenuRunsAsTable } from '@/engine/menuPdfParser';

describe('parseMenuRunsAsTable', () => {
  it('parses a multi-column weekday canteen menu with sections and prices accurately', () => {
    const runs = [
      // Title & date
      { str: '世纪餐厅一周菜单（午餐） （12月21日至12月25日）', x: 100, y: 780, w: 300 },
      // Weekday header
      { str: '星期一', x: 60, y: 740, w: 40 },
      { str: '星期二', x: 180, y: 740, w: 40 },
      { str: '星期三', x: 300, y: 740, w: 40 },
      // Sub-header
      { str: '大 荤', x: 50, y: 720, w: 30 },
      { str: '价格', x: 110, y: 720, w: 24 },
      { str: '大 荤', x: 170, y: 720, w: 30 },
      { str: '价格', x: 230, y: 720, w: 24 },
      { str: '大 荤', x: 290, y: 720, w: 30 },
      { str: '价格', x: 350, y: 720, w: 24 },
      // Row 1
      { str: '翡翠山药炒虾仁', x: 40, y: 700, w: 60 },
      { str: '12', x: 112, y: 700, w: 12 },
      { str: '孜然炒宁夏羊肉片', x: 160, y: 700, w: 62 },
      { str: '12', x: 232, y: 700, w: 12 },
      { str: '干煎玉秃鱼', x: 280, y: 700, w: 50 },
      { str: '10', x: 352, y: 700, w: 12 },
      // Banner section
      { str: '特色菜', x: 200, y: 670, w: 40 },
      // Row 2
      { str: '基围虾轻食套餐(荞麦面)', x: 40, y: 650, w: 65 },
      { str: '12', x: 112, y: 650, w: 12 },
      { str: '去骨鸡腿轻食套餐(荞麦面)', x: 160, y: 650, w: 65 },
      { str: '10', x: 232, y: 650, w: 12 },
      { str: '黄花鱼水饺', x: 280, y: 650, w: 50 },
      { str: '20', x: 352, y: 650, w: 12 },
    ];

    const parsed = parseMenuRunsAsTable(runs, 'fallback');
    expect(parsed).not.toBeNull();
    expect(parsed!.meal).toBe('午餐');
    expect(parsed!.weekLabel).toBe('12月21日至12月25日');
    expect(parsed!.dishes.length).toBe(6);

    const monShrimp = parsed!.dishes.find((d) => d.name === '翡翠山药炒虾仁')!;
    expect(monShrimp.day).toBe('周一');
    expect(monShrimp.section).toBe('大荤');
    expect(monShrimp.price).toBe(12);
    expect(monShrimp.category).toBe('荤菜');

    const wedDumpling = parsed!.dishes.find((d) => d.name === '黄花鱼水饺')!;
    expect(wedDumpling.day).toBe('周三');
    expect(wedDumpling.section).toBe('特色菜');
    expect(wedDumpling.price).toBe(20);
    expect(wedDumpling.category).toBe('主食');
  });

  it('returns null for non-tabular text PDFs so callers fall back cleanly', () => {
    const runs = [
      { str: '今日菜单', x: 40, y: 780, w: 60 },
      { str: '清蒸鲈鱼、蒜蓉西兰花', x: 40, y: 760, w: 120 },
    ];
    expect(parseMenuRunsAsTable(runs)).toBeNull();
  });
});

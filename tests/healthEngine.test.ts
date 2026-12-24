import { describe, expect, it } from 'vitest';
import { analyzeMemberHealth } from '@/engine/analyzer';
import { evaluateReadingFlag, findIndicatorDefinition } from '@/engine/indicators';
import {
  compareMenuAcrossMembers,
  evaluateDishForMember,
  generateDailyMealPlans,
  inferDishCategory,
  mergeMenusByLatestMeal,
  parseMenuTextLocal,
} from '@/engine/menuMatcher';
import { redactPiiText } from '@/engine/piiRedactor';
import { parseReportTextLocal } from '@/engine/reportParser';
import type { FamilyMember, HealthReport, WeeklyMenu } from '@/types/health';

describe('indicators & piiRedactor', () => {
  it('normalizes Chinese/English indicator aliases and gender-aware reference bounds', () => {
    const ua = findIndicatorDefinition('血尿酸(UA)');
    expect(ua?.id).toBe('ua');
    const femaleHigh = evaluateReadingFlag(ua, 380, 'female');
    const maleNormal = evaluateReadingFlag(ua, 380, 'male');
    expect(femaleHigh.flag).toBe('high');
    expect(maleNormal.flag).toBe('normal');
  });

  it('redacts sensitive personal fields before external AI usage', () => {
    const sample = `姓名：张三  性别：男  手机号：13812345678
身份证号：310101199001011234
家庭住址：上海市静安区南京西路100号
体检编号：TJ2026050199
血尿酸 485 μmol/L 208-428 ↑`;
    const redacted = redactPiiText(sample);
    expect(redacted).not.toContain('张三');
    expect(redacted).not.toContain('13812345678');
    expect(redacted).not.toContain('310101199001011234');
    expect(redacted).not.toContain('南京西路');
    expect(redacted).not.toContain('TJ2026050199');
    expect(redacted).toContain('血尿酸 485 μmol/L');
  });
});

describe('reportParser & multi-year analyzer', () => {
  const member: FamilyMember = {
    id: 'm1',
    name: '本人',
    relation: 'self',
    gender: 'male',
    birthYear: 1990,
    allergies: ['花生'],
    dislikes: ['香菜'],
    goals: ['减脂'],
    notes: '',
    createdAt: '2026-01-01T00:00:00Z',
  };

  it('parses text reports, excludes negated B-scan terms, and tracks longitudinal worsening vs recovery', () => {
    const r2024Parsed = parseReportTextLocal(
      `2024-05-12
血尿酸 440 μmol/L 208-428 ↑
甘油三酯 2.10 mmol/L 0.4-1.7 ↑
血压 122/78 mmHg
B超：未见脂肪肝，幽门螺杆菌阴性`,
      'male',
    );
    expect(r2024Parsed.examDate).toBe('2024-05-12');
    expect(r2024Parsed.summaryFindings).toEqual([]);
    expect(r2024Parsed.readings.find((r) => r.indicatorId === 'ua')?.flag).toBe('high');
    expect(r2024Parsed.readings.find((r) => r.indicatorId === 'sbp')?.value).toBe(122);

    const r2025Parsed = parseReportTextLocal(
      `2025-05-20
血尿酸 495 μmol/L 208-428 ↑
甘油三酯 1.45 mmol/L 0.4-1.7
B超：轻度脂肪肝`,
      'male',
    );
    expect(r2025Parsed.summaryFindings).toContain('脂肪肝');

    const reports: HealthReport[] = [
      {
        id: 'rep-2024',
        memberId: 'm1',
        examDate: r2024Parsed.examDate,
        examYear: 2024,
        hospital: 'A医院',
        sourceType: 'text',
        summaryFindings: r2024Parsed.summaryFindings,
        readings: r2024Parsed.readings,
        createdAt: '2024-05-12T00:00:00Z',
      },
      {
        id: 'rep-2025',
        memberId: 'm1',
        examDate: r2025Parsed.examDate,
        examYear: 2025,
        hospital: 'A医院',
        sourceType: 'text',
        summaryFindings: r2025Parsed.summaryFindings,
        readings: r2025Parsed.readings,
        createdAt: '2025-05-20T00:00:00Z',
      },
    ];

    const guidance = analyzeMemberHealth(member, reports);
    const uaTrend = guidance.trends.find((t) => t.indicatorId === 'ua');
    const tgTrend = guidance.trends.find((t) => t.indicatorId === 'tg');

    expect(uaTrend?.direction).toBe('worsening');
    expect(tgTrend?.direction).toBe('recovered');
    expect(guidance.activeRisks.some((r) => r.domain === 'purine')).toBe(true);
    expect(guidance.activeRisks.some((r) => r.domain === 'liver_gall')).toBe(true);
    expect(guidance.avoidFoods.some((f) => f.item.includes('内脏'))).toBe(true);
  });
});

describe('menuMatcher & family comparison', () => {
  const selfMember: FamilyMember = {
    id: 'm1',
    name: '本人',
    relation: 'self',
    gender: 'male',
    birthYear: 1990,
    allergies: ['花生'],
    dislikes: [],
    goals: ['低嘌呤控尿酸'],
    notes: '',
    createdAt: '2026-01-01T00:00:00Z',
  };

  const motherMember: FamilyMember = {
    id: 'm2',
    name: '母亲',
    relation: 'parent',
    gender: 'female',
    birthYear: 1964,
    allergies: [],
    dislikes: [],
    goals: ['平稳血糖'],
    notes: '',
    createdAt: '2026-01-01T00:00:00Z',
  };

  it('parses weekly text menu, flags purine/allergy dishes as red, and generates meal picks', () => {
    const parsed = parseMenuTextLocal(
      `周一
午餐：清蒸鲈鱼、老火排骨汤、蒜蓉西兰花、杂粮饭、花生拌菠菜、糖醋排骨`,
      '第1周食堂',
    );
    expect(parsed.dishes.length).toBe(6);

    const menu: WeeklyMenu = {
      id: 'menu-1',
      title: parsed.title,
      weekLabel: '本周',
      sourceType: 'text',
      dishes: parsed.dishes,
      createdAt: '2026-12-21T00:00:00Z',
    };

    const selfGuidance = analyzeMemberHealth(selfMember, []);
    const soupDish = parsed.dishes.find((d) => d.name === '老火排骨汤')!;
    const peanutDish = parsed.dishes.find((d) => d.name === '花生拌菠菜')!;
    const vegDish = parsed.dishes.find((d) => d.name === '蒜蓉西兰花')!;

    expect(evaluateDishForMember(soupDish, selfMember, selfGuidance).level).toBe('red');
    expect(evaluateDishForMember(peanutDish, selfMember, selfGuidance).level).toBe('red');
    expect(evaluateDishForMember(vegDish, selfMember, selfGuidance).level).toBe('green');

    const plans = generateDailyMealPlans(menu, selfMember, selfGuidance, 0);
    expect(plans[0].meals.map((m) => m.meal)).toEqual(['早餐', '午餐', '晚餐']);
    const lunchPick = plans[0].meals.find((m) => m.meal === '午餐')!;
    expect(lunchPick.dishes.some((x) => x.dish.name === '老火排骨汤')).toBe(false);

    const comp = compareMenuAcrossMembers(menu, [selfMember, motherMember], []);
    const sweetPork = comp.find((c) => c.dish.name === '糖醋排骨')!;
    expect(sweetPork.byMember[motherMember.id].level).toBe('red');
    expect(sweetPork.consensusGreen).toBe(false);
  });

  it('merges separate breakfast, lunch, and dinner menus into a full 3-meal daily plan', () => {
    const dinnerMenu: WeeklyMenu = {
      id: 'm-dinner',
      title: '晚餐菜单',
      weekLabel: '本周',
      sourceType: 'image',
      dishes: parseMenuTextLocal('周一\n晚餐：蒜子烧鮰鱼、水蒸蛋、荠菜豆腐羹').dishes,
      createdAt: '2026-12-21T03:00:00Z',
    };
    const lunchMenu: WeeklyMenu = {
      id: 'm-lunch',
      title: '午餐菜单',
      weekLabel: '本周',
      sourceType: 'image',
      dishes: parseMenuTextLocal('周一\n午餐：清蒸鲈鱼、蒜蓉西兰花、杂粮饭').dishes,
      createdAt: '2026-12-21T02:00:00Z',
    };
    const breakfastMenu: WeeklyMenu = {
      id: 'm-breakfast',
      title: '早餐菜单',
      weekLabel: '本周',
      sourceType: 'image',
      dishes: parseMenuTextLocal('周一\n早餐：全麦馒头、无糖豆浆、水煮蛋').dishes,
      createdAt: '2026-12-21T01:00:00Z',
    };

    const { mergedMenu, sourceTitles } = mergeMenusByLatestMeal([dinnerMenu, lunchMenu, breakfastMenu]);
    expect(sourceTitles).toEqual(['早餐菜单', '午餐菜单', '晚餐菜单']);
    expect(mergedMenu?.dishes.length).toBe(9);

    const selfGuidance = analyzeMemberHealth(selfMember, []);
    const plans = generateDailyMealPlans(mergedMenu!, selfMember, selfGuidance, 0);
    expect(plans[0].meals.map((m) => m.meal)).toEqual(['早餐', '午餐', '晚餐']);
    expect(plans[0].meals[0].dishes.length).toBeGreaterThan(0);
    expect(plans[0].meals[1].dishes.length).toBeGreaterThan(0);
    expect(plans[0].meals[2].dishes.length).toBeGreaterThan(0);
  });

  it('correctly classifies tricky Chinese dish names without keyword collisions', () => {
    expect(inferDishCategory('山药木耳肉片')).toBe('荤菜');
    expect(inferDishCategory('鸡毛菜')).toBe('素菜');
    expect(inferDishCategory('素鸡')).toBe('素菜');
    expect(inferDishCategory('小米椒炒肉')).toBe('荤菜');
    expect(inferDishCategory('鱼香茄子')).toBe('素菜');
    expect(inferDishCategory('玉米')).toBe('主食');
    expect(inferDishCategory('蒜花鸭血豆腐')).toBe('荤菜');
    expect(inferDishCategory('牛蛙')).toBe('荤菜');
    expect(inferDishCategory('鲅鱼水饺')).toBe('主食');
    expect(inferDishCategory('奥尔良烤全腿')).toBe('荤菜');
  });

  it('diversifies proteins and vegetables across multi-dish combos (avoids two fish dishes)', () => {
    const parsed = parseMenuTextLocal(
      `周一
午餐：清蒸鲈鱼、茄汁鱼柳、蚝油牛肉、蒜蓉西兰花、油麦菜、葱油冬瓜、上汤冬瓜、鲅鱼水饺`,
    );
    const menu: WeeklyMenu = {
      id: 'm-div',
      title: '测试菜单',
      weekLabel: '本周',
      sourceType: 'text',
      dishes: parsed.dishes,
      createdAt: '2026-12-21T00:00:00Z',
    };
    const memberNoGoals = { ...selfMember, goals: [] };
    const guidance = analyzeMemberHealth(memberNoGoals, []);
    const plans = generateDailyMealPlans(menu, memberNoGoals, guidance, 0, {
      meat: 2,
      veg: 2,
      staple: 0,
      soup: 1,
    });
    const lunch = plans[0].meals.find((m) => m.meal === '午餐')!;
    const meats = lunch.dishes.filter((d) => d.role === '荤菜').map((d) => d.dish.name);
    const vegs = lunch.dishes.filter((d) => d.role === '素菜').map((d) => d.dish.name);
    expect(meats).not.toContain('鲅鱼水饺');
    const fishCount = meats.filter((n) => n.includes('鱼')).length;
    expect(fishCount).toBe(1);
    expect(meats).toContain('蚝油牛肉');
    expect(vegs.length).toBe(2);
  });

  it('filters table header/price noise while preserving menu date range in title', () => {
    const parsed = parseMenuTextLocal(
      `世纪餐厅一周菜单（晚餐） （12月21日至12月25日）
周一
大荤  价格  小荤  价格
蒜子烧鮰鱼  12  山药木耳肉片  4  鸡毛菜  2`,
      '食堂菜单',
    );
    expect(parsed.detectedWeekLabel).toBe('12月21日至12月25日');
    expect(parsed.title).toContain('12月21日至12月25日');
    expect(parsed.dishes.map((d) => d.name)).toEqual(['蒜子烧鮰鱼', '山药木耳肉片', '鸡毛菜']);
  });

  it('supports custom 2-meat 2-veg combo configuration without duplicate dishes', () => {
    const parsed = parseMenuTextLocal(
      `周一
午餐：清蒸鲈鱼、蚝油牛肉、沙姜鸡、蒜蓉西兰花、鸡毛菜、葱油冬瓜、杂粮饭、番茄蛋汤`,
    );
    const menu: WeeklyMenu = {
      id: 'm-combo',
      title: '测试菜单',
      weekLabel: '本周',
      sourceType: 'text',
      dishes: parsed.dishes,
      createdAt: '2026-12-21T00:00:00Z',
    };
    const guidance = analyzeMemberHealth(
      { ...selfMember, goals: [] },
      [],
    );
    const plans = generateDailyMealPlans(menu, { ...selfMember, goals: [] }, guidance, 0, {
      meat: 2,
      veg: 2,
      staple: 0,
      soup: 0,
    });
    const lunch = plans[0].meals.find((m) => m.meal === '午餐')!;
    expect(lunch.summaryTitle).toBe('2荤 + 2素');
    expect(lunch.dishes.filter((d) => d.role === '荤菜').length).toBe(2);
    expect(lunch.dishes.filter((d) => d.role === '素菜').length).toBe(2);
    expect(new Set(lunch.dishes.map((d) => d.dish.id)).size).toBe(4);
  });
});

import { FINDING_KEYWORD_RULES, INDICATOR_CATALOG } from '@/engine/indicators';
import type {
  ActiveRisk,
  AdviceItem,
  DietaryGuidance,
  FamilyMember,
  HealthReport,
  IndicatorReading,
  IndicatorTrend,
  ReadingFlag,
  RiskDomainId,
  TrendDirection,
  TrendPoint,
} from '@/types/health';

const DOMAIN_METADATA: Record<
  RiskDomainId,
  {
    title: string;
    focus: string;
    recommended: Array<{ item: string; reason: string }>;
    moderate: Array<{ item: string; reason: string }>;
    avoid: Array<{ item: string; reason: string }>;
    habits: string[];
  }
> = {
  purine: {
    title: '控制血尿酸 / 低嘌呤饮食',
    focus: '减少外源性高嘌呤摄入并促进尿酸排泄（每日足量饮水 2000mL 以上）',
    recommended: [
      { item: '低脂牛奶、酸奶与鸡蛋', reason: '优质低嘌呤蛋白，有助于促进尿酸排泄' },
      { item: '冬瓜、黄瓜、生菜、油麦菜等高水分蔬菜', reason: '碱化尿液且几乎不含嘌呤，利于尿酸代谢' },
      { item: '樱桃、苹果、蓝莓等低果糖水果', reason: '富含维生素 C 与多酚，帮助平稳尿酸' },
    ],
    moderate: [
      { item: '鸡胸肉、猪瘦肉、普通淡水鱼', reason: '中等嘌呤肉类宜控制总量（每餐掌心大小），建议焯水后食用' },
      { item: '黄豆、豆腐、豆浆等植物蛋白', reason: '植物嘌呤吸收率较低，适量食用一般安全，但急性期减量' },
    ],
    avoid: [
      { item: '动物内脏（猪肝、肥肠、脑花）、老火浓肉汤', reason: '嘌呤高度浓缩溶于汤汁与内脏，极易诱发尿酸骤升' },
      { item: '贝壳类海鲜（生蚝、扇贝、蛤蜊）、沙丁鱼、凤尾鱼', reason: '极高嘌呤海产，应严格避开' },
      { item: '啤酒、黄酒与含果葡糖浆甜饮料', reason: '酒精与果糖均会抑制肾脏排泄尿酸' },
    ],
    habits: ['肉类先冷水焯水弃汤再烹调，不喝荤汤泡饭', '多喝白水或淡茶，少喝含糖奶茶果汁'],
  },
  lipid: {
    title: '降脂护血管 / 控制饱和脂肪',
    focus: '压低饱和脂肪与反式脂肪酸，提升可溶性膳食纤维与不饱和脂肪酸比例',
    recommended: [
      { item: '清蒸深海鱼或淡水鱼（鲈鱼、三文鱼、鳕鱼）', reason: '富含 Omega-3，有助降低甘油三酯' },
      { item: '燕麦、荞麦、黑木耳、菌菇、海带', reason: '可溶性膳食纤维与植物甾醇有助吸附肠道胆固醇' },
      { item: '嫩豆腐、凉拌毛豆、蒸蛋羹', reason: '低饱和脂肪蛋白替代红肉脂肪' },
    ],
    moderate: [
      { item: '去皮禽肉、瘦牛肉、鸡蛋（每日 1 个全蛋）', reason: '优先蒸煮炖，撇去表面浮油' },
      { item: '原味坚果（每日一小把 15g 左右）', reason: '健康脂肪有益血脂，但热量高需限量' },
    ],
    avoid: [
      { item: '油炸食品、五花肉、红烧肉、鸡皮鸭皮、动物奶油甜点', reason: '饱和脂肪与反式脂肪直接推高 LDL-C 与甘油三酯' },
      { item: '鱿鱼、蟹黄、猪脑、蛋黄派/酥皮点心', reason: '高胆固醇或高反式脂肪食物应尽量避开' },
    ],
    habits: ['优先选择清蒸、白灼、凉拌、少油快炒，避开红烧浓油勾芡', '主食中混入 1/3 杂粮替代精白米面'],
  },
  glucose: {
    title: '平稳餐后血糖 / 低 GI 搭配',
    focus: '控制精制碳水与隐形添加糖，注重每餐“蔬菜→蛋白→主食”的进餐顺序',
    recommended: [
      { item: '绿叶蔬菜、西兰花、西芹、苦瓜、番茄', reason: '高纤维延缓胃排空，有效削平餐后血糖峰值' },
      { item: '糙米饭、藜麦、荞麦面、玉米、杂豆饭', reason: '低升糖指数（GI）主食，饱腹感强' },
      { item: '去皮鸡肉、鱼虾、豆制品、水煮蛋', reason: '足量蛋白搭配主食可降低整餐升糖负荷' },
    ],
    moderate: [
      { item: '精白米饭、面条、土豆、山药、南瓜', reason: '薯类算作主食替换部分米饭，避免主食叠加过量' },
      { item: '低糖水果（柚子、草莓、猕猴桃）', reason: '建议两餐之间少量食用，避免饭后立刻吃水果' },
    ],
    avoid: [
      { item: '糖醋排骨、拔丝地瓜、甜品糕点、含糖饮料/果汁', reason: '游离糖与糖醋汁会引起血糖快速飙升' },
      { item: '长时间熬煮的精白稀粥、糯米制品（粽子、年糕）', reason: '糊化程度高、升糖速度极快' },
    ],
    habits: ['坚持“先吃半盘菜 → 再吃肉蛋 → 最后吃主食”', '少吃勾芡浓汤和甜咸酱汁菜肴'],
  },
  sodium_bp: {
    title: '控钠稳血压 / 高钾低盐饮食',
    focus: '严格控制隐形盐与重口调味酱，适当补充高钾深色蔬果与低脂乳制品',
    recommended: [
      { item: '菠菜、空心菜、口蘑、香蕉、毛豆', reason: '富含钾离子，有助于拮抗钠潴留、辅助稳压' },
      { item: '清蒸、白灼、葱姜蒜/柠檬醋调味菜品', reason: '保留食材原味的同时大幅降低钠摄入' },
    ],
    moderate: [
      { item: '常规酱油炒菜、家常汤羹', reason: '汤中溶盐较多，建议吃菜少喝汤、少蘸额外料碟' },
    ],
    avoid: [
      { item: '咸菜、腊肉香肠、咸鸭蛋、腐乳、重盐卤味', reason: '高钠加工食品直接导致血压波动并加重肾脏负担' },
      { item: '川湘重辣重油麻酱火锅、方便面汤包', reason: '极易单餐突破全天 5g 食盐建议上限' },
    ],
    habits: ['餐盘多汤汁时用温水或清汤涮去多余油盐', '避免把咸汤拌入米饭食用'],
  },
  liver_gall: {
    title: '护肝利胆 / 清淡易消化',
    focus: '戒酒减脂，减轻肝脏脂肪沉积与胆囊收缩负担',
    recommended: [
      { item: '优质低脂蛋白（鱼虾、鸡蛋白、嫩豆腐）', reason: '促进肝细胞修复且不增加脂质负担' },
      { item: '深色绿叶菜、胡萝卜、冬瓜、燕麦', reason: '丰富维生素与膳食纤维帮助肝脏代谢脂质' },
    ],
    moderate: [
      { item: '瘦肉、蛋黄（有胆结石者每次不超过 1 个）', reason: '胆囊疾病人群需避免一次性高脂刺激胆囊剧烈收缩' },
    ],
    avoid: [
      { item: '各类酒精饮品、油炸肥腻肉类、烧烤宵夜', reason: '酒精与过量油脂直接加重肝细胞损伤与胆绞痛风险' },
      { item: '过量动物内脏、蛋黄酱、起酥面包', reason: '高胆固醇高脂饮食不利于脂肪肝与胆囊休养' },
    ],
    habits: ['规律吃早餐，避免长期空腹导致胆汁淤积', '晚餐七分饱，睡前 3 小时不再进食'],
  },
  anemia: {
    title: '补铁造血 / 促进铁吸收',
    focus: '补充血红素铁与优质蛋白，搭配维 C 蔬果提高吸收率',
    recommended: [
      { item: '瘦牛肉、猪瘦肉、鸭血、猪肝（无高尿酸/高血脂冲突时适量）', reason: '血红素铁吸收率高达 15%-35%' },
      { item: '彩椒、西兰花、猕猴桃、橙子', reason: '富含维生素 C，可显著提升食物中铁的吸收' },
    ],
    moderate: [
      { item: '菠菜、黑木耳等植物性含铁蔬菜', reason: '需与维 C 同食以提高非血红素铁利用率' },
    ],
    avoid: [
      { item: '饭后立即饮用浓茶或黑咖啡', reason: '鞣酸与多酚会抑制铁质吸收，建议间隔 1 小时以上' },
    ],
    habits: ['荤素搭配并用彩椒、番茄等富含维 C 的配菜佐餐'],
  },
  stomach: {
    title: '养胃护黏膜 / 温和低刺激',
    focus: '规律温软饮食，减少辛辣、过酸、过烫及亚硝酸盐刺激',
    recommended: [
      { item: '蒸蛋羹、山药排骨清汤、嫩豆腐、软烂时蔬', reason: '质地温和易消化，减少胃黏膜机械与化学摩擦' },
      { item: '猴头菇、秋葵、南瓜、小米粥', reason: '富含黏液蛋白或可溶性果胶，对胃壁更友好' },
    ],
    moderate: [
      { item: '微辣或蒜蓉炒菜、适量粗粮', reason: '胃部不适期减少生硬粗纤维摄入' },
    ],
    avoid: [
      { item: '重辣重麻、腌制酸菜咸菜、烟熏烧烤、冰饮浓咖啡', reason: '强烈刺激胃酸分泌并损伤胃黏膜屏障' },
    ],
    habits: ['细嚼慢咽、温度适中、公筷分餐（幽门螺杆菌人群尤其注意）'],
  },
  thyroid: {
    title: '甲状腺友好 / 平衡碘与硒摄入',
    focus: '保持规律作息与适量硒元素摄入，海带紫菜按甲功状态适度调整',
    recommended: [
      { item: '富含硒的蘑菇、鸡蛋、鸡肉、芦笋', reason: '硒元素有助维持甲状腺激素正常转化' },
      { item: '新鲜十字花科蔬菜煮熟食用', reason: '充分加热后安全健康，无需过度忌口' },
    ],
    moderate: [
      { item: '海带、紫菜、海鱼等富碘海产', reason: '若伴甲亢需严格低碘，若伴甲减或结节日常适量即可' },
    ],
    avoid: [
      { item: '长期大量单吃高碘紫菜/海带制品或未煮熟生十字花科菜', reason: '避免碘摄入剧烈波动刺激甲状腺' },
    ],
    habits: ['关注体检中甲功（TSH/FT3/FT4）变化，按医嘱决定是否用无碘盐'],
  },
  bone_vitd: {
    title: '强骨补钙 / 维生素 D 协同',
    focus: '保障每日钙质与维 D 来源，少喝高盐浓咖啡防止钙流失',
    recommended: [
      { item: '牛奶、无糖酸奶、卤水豆腐、小油菜、芥蓝', reason: '钙含量高且吸收率优秀' },
      { item: '蛋黄、三文鱼、晒干香菇', reason: '天然膳食维生素 D 辅助钙沉积' },
    ],
    moderate: [
      { item: '咖啡（每日不超过 1-2 杯）', reason: '过量咖啡因可能增加尿钙排出' },
    ],
    avoid: [
      { item: '过咸腌制品与碳酸磷酸可乐饮料', reason: '高钠与高磷均会加速骨钙流失' },
    ],
    habits: ['每天适度日照 15-20 分钟，配合抗阻或快走运动'],
  },
  weight: {
    title: '健康减脂 / 控油高蛋白',
    focus: '制造温和热量缺口，高蛋白高纤维提升饱腹感',
    recommended: [
      { item: '清蒸鱼虾、去皮鸡胸肉、绿叶菜、魔芋菌菇', reason: '能量密度低而营养密度高，利于减脂保肌' },
    ],
    moderate: [
      { item: '全谷物主食（每餐约 1 拳头）', reason: '稳定代谢，避免极端断碳导致暴食反弹' },
    ],
    avoid: [
      { item: '油炸面点、甜饮料、肥肉浓酱、夜宵', reason: '隐形油脂与游离糖是体重反弹主因' },
    ],
    habits: ['多吃原型食物少吃超加工食品，控制晚餐主食份量'],
  },
};

function isAbnormalFlag(flag: ReadingFlag): boolean {
  return flag === 'high' || flag === 'low' || flag === 'borderline_high' || flag === 'borderline_low';
}

function classifyTrendDirection(points: TrendPoint[]): { direction: TrendDirection; label: string } {
  if (points.length === 0) {
    return { direction: 'stable_normal', label: '暂无数据' };
  }
  const latest = points[points.length - 1];
  if (points.length === 1) {
    return isAbnormalFlag(latest.flag)
      ? { direction: 'new_abnormal', label: '本次偏离参考范围' }
      : { direction: 'stable_normal', label: '单次正常' };
  }
  const prev = points[points.length - 2];
  const latestBad = isAbnormalFlag(latest.flag);
  const prevBad = isAbnormalFlag(prev.flag);

  if (!latestBad && prevBad) {
    return { direction: 'recovered', label: '已恢复正常' };
  }
  if (latestBad && !prevBad) {
    return { direction: 'new_abnormal', label: '今年新出现异常' };
  }
  if (!latestBad && !prevBad) {
    return { direction: 'stable_normal', label: '历年保持正常' };
  }

  // Both abnormal: compare distance from reference midpoint/limit
  if (latest.flag === 'high' || latest.flag === 'borderline_high') {
    if (latest.value > prev.value * 1.02) {
      return { direction: 'worsening', label: '较上次继续升高' };
    }
    if (latest.value < prev.value * 0.98) {
      return { direction: 'improving', label: '较上次有所回落（仍偏高）' };
    }
    return { direction: 'persistent_abnormal', label: '连续多年持续偏高' };
  }

  if (latest.value < prev.value * 0.98) {
    return { direction: 'worsening', label: '较上次继续降低' };
  }
  if (latest.value > prev.value * 1.02) {
    return { direction: 'improving', label: '较上次有所回升（仍偏低）' };
  }
  return { direction: 'persistent_abnormal', label: '连续多年持续偏低' };
}

export function buildIndicatorTrends(reports: HealthReport[]): IndicatorTrend[] {
  const sorted = [...reports].sort((a, b) => a.examDate.localeCompare(b.examDate));
  const grouped = new Map<string, { meta: IndicatorReading; points: TrendPoint[] }>();

  for (const rep of sorted) {
    for (const r of rep.readings) {
      const point: TrendPoint = {
        reportId: rep.id,
        examDate: rep.examDate,
        examYear: rep.examYear || Number(rep.examDate.slice(0, 4)) || new Date().getFullYear(),
        value: r.value,
        unit: r.unit,
        flag: r.flag,
        refMin: r.refMin,
        refMax: r.refMax,
      };
      const existing = grouped.get(r.indicatorId);
      if (existing) {
        existing.points.push(point);
        existing.meta = r;
      } else {
        grouped.set(r.indicatorId, { meta: r, points: [point] });
      }
    }
  }

  const trends: IndicatorTrend[] = [];
  for (const [indicatorId, { meta, points }] of grouped.entries()) {
    const latest = points[points.length - 1];
    const previous = points.length >= 2 ? points[points.length - 2] : undefined;
    const deltaFromPrevious =
      previous !== undefined ? Number((latest.value - previous.value).toFixed(2)) : undefined;
    const deltaPercent =
      previous !== undefined && previous.value !== 0
        ? Number((((latest.value - previous.value) / previous.value) * 100).toFixed(1))
        : undefined;
    const { direction, label } = classifyTrendDirection(points);

    trends.push({
      indicatorId,
      displayName: meta.displayName,
      category: meta.category,
      unit: latest.unit || meta.unit,
      points,
      latest,
      previous,
      deltaFromPrevious,
      deltaPercent,
      direction,
      summaryLabel: label,
    });
  }

  // Put abnormal / worsening trends first
  const priorityScore = (t: IndicatorTrend): number => {
    if (t.direction === 'worsening') return 0;
    if (t.direction === 'persistent_abnormal') return 1;
    if (t.direction === 'new_abnormal') return 2;
    if (t.direction === 'improving') return 3;
    if (t.direction === 'recovered') return 4;
    return 5;
  };
  return trends.sort((a, b) => priorityScore(a) - priorityScore(b));
}

export function analyzeMemberHealth(
  member: FamilyMember,
  allReports: HealthReport[],
): DietaryGuidance {
  const memberReports = allReports
    .filter((r) => r.memberId === member.id)
    .sort((a, b) => a.examDate.localeCompare(b.examDate));

  const trends = buildIndicatorTrends(memberReports);
  const domainMap = new Map<RiskDomainId, { severity: 'high' | 'moderate'; evidence: Set<string> }>();

  const addRisk = (domain: RiskDomainId, severity: 'high' | 'moderate', evidenceText: string) => {
    const existing = domainMap.get(domain);
    if (existing) {
      if (severity === 'high') existing.severity = 'high';
      existing.evidence.add(evidenceText);
    } else {
      domainMap.set(domain, { severity, evidence: new Set([evidenceText]) });
    }
  };

  const catalogById = new Map(INDICATOR_CATALOG.map((d) => [d.id, d]));

  // 1. Evaluate latest & persistent indicator trends
  for (const trend of trends) {
    const def = catalogById.get(trend.indicatorId);
    if (!def) continue;
    const latestFlag = trend.latest.flag;
    const anyHistoricalHigh = trend.points.some((p) => p.flag === 'high');
    const yearTag = trend.latest.examYear;

    if ((latestFlag === 'high' || latestFlag === 'borderline_high') && def.riskTagHigh) {
      const sev = latestFlag === 'high' ? 'high' : 'moderate';
      addRisk(
        def.riskTagHigh as RiskDomainId,
        sev,
        `${yearTag}年 ${trend.displayName} ${trend.latest.value}${trend.unit ? ` ${trend.unit}` : ''}（${trend.summaryLabel}）`,
      );
    } else if ((latestFlag === 'low' || latestFlag === 'borderline_low') && def.riskTagLow) {
      const sev = latestFlag === 'low' ? 'high' : 'moderate';
      addRisk(
        def.riskTagLow as RiskDomainId,
        sev,
        `${yearTag}年 ${trend.displayName} ${trend.latest.value}${trend.unit ? ` ${trend.unit}` : ''}（偏低）`,
      );
    } else if (trend.direction === 'recovered' && anyHistoricalHigh && def.riskTagHigh) {
      addRisk(
        def.riskTagHigh as RiskDomainId,
        'moderate',
        `历史曾出现 ${trend.displayName} 偏高（已改善，需持续巩固饮食习惯）`,
      );
    }
  }

  // 2. Evaluate latest report summary findings (plus recent 2 reports for chronic findings)
  const recentReports = memberReports.slice(-2);
  for (const rep of recentReports) {
    for (const finding of rep.summaryFindings || []) {
      for (const rule of FINDING_KEYWORD_RULES) {
        if (finding.includes(rule.label) || rule.patterns.some((p) => p.test(finding))) {
          addRisk(rule.riskDomain, 'high', `${rep.examYear}年结论：${finding}`);
        }
      }
    }
  }

  // 3. Evaluate member personal health goals
  for (const goal of member.goals || []) {
    if (/尿酸|嘌呤/.test(goal)) addRisk('purine', 'moderate', `个人目标：${goal}`);
    if (/控糖|降糖|血糖/.test(goal)) addRisk('glucose', 'moderate', `个人目标：${goal}`);
    if (/血脂|胆固醇|清淡/.test(goal)) addRisk('lipid', 'moderate', `个人目标：${goal}`);
    if (/血压|低盐|控钠/.test(goal)) addRisk('sodium_bp', 'moderate', `个人目标：${goal}`);
    if (/减脂|减重|瘦身/.test(goal)) addRisk('weight', 'moderate', `个人目标：${goal}`);
    if (/养胃|护胃/.test(goal)) addRisk('stomach', 'moderate', `个人目标：${goal}`);
    if (/护肝|脂肪肝/.test(goal)) addRisk('liver_gall', 'moderate', `个人目标：${goal}`);
    if (/补铁|贫血/.test(goal)) addRisk('anemia', 'moderate', `个人目标：${goal}`);
  }

  const activeRisks: ActiveRisk[] = Array.from(domainMap.entries())
    .map(([domain, info]) => ({
      domain,
      title: DOMAIN_METADATA[domain].title,
      severity: info.severity,
      evidence: Array.from(info.evidence),
    }))
    .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'high' ? -1 : 1));

  const recMap = new Map<string, AdviceItem>();
  const modMap = new Map<string, AdviceItem>();
  const avoidMap = new Map<string, AdviceItem>();
  const habitSet = new Set<string>();
  const focusAreas: string[] = [];

  for (const risk of activeRisks) {
    const meta = DOMAIN_METADATA[risk.domain];
    focusAreas.push(meta.focus);
    for (const r of meta.recommended) {
      const prev = recMap.get(r.item);
      if (prev) prev.domains.push(risk.domain);
      else recMap.set(r.item, { item: r.item, reason: r.reason, domains: [risk.domain] });
    }
    for (const m of meta.moderate) {
      const prev = modMap.get(m.item);
      if (prev) prev.domains.push(risk.domain);
      else modMap.set(m.item, { item: m.item, reason: m.reason, domains: [risk.domain] });
    }
    for (const a of meta.avoid) {
      const prev = avoidMap.get(a.item);
      if (prev) prev.domains.push(risk.domain);
      else avoidMap.set(a.item, { item: a.item, reason: a.reason, domains: [risk.domain] });
    }
    for (const h of meta.habits) {
      habitSet.add(h);
    }
  }

  // Always add allergy/dislike reminders in avoidFoods if set
  if (member.allergies.length > 0) {
    avoidMap.set(`过敏原严格避开：${member.allergies.join('、')}`, {
      item: `过敏原严格避开：${member.allergies.join('、')}`,
      reason: '成员档案已标注过敏原，所有含相关食材菜品将自动标红拦截',
      domains: [],
    });
  }

  if (focusAreas.length === 0) {
    focusAreas.push('当前未发现明显代谢异常，保持“半盘蔬菜 + 四分之一优质蛋白 + 四分之一全谷主食”均衡膳食即可');
    habitSet.add('每天保证 300g 以上深色蔬菜、适量鱼禽蛋豆与足量饮水');
  }

  const latestReport = memberReports[memberReports.length - 1];

  return {
    memberId: member.id,
    latestReportDate: latestReport?.examDate,
    reportCount: memberReports.length,
    activeRisks,
    focusAreas: Array.from(new Set(focusAreas)).slice(0, 5),
    recommendedFoods: Array.from(recMap.values()),
    moderateFoods: Array.from(modMap.values()),
    avoidFoods: Array.from(avoidMap.values()),
    cookingHabits: Array.from(habitSet),
    trends,
  };
}

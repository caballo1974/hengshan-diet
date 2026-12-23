import type { Gender, IndicatorDefinition, ReadingFlag, RiskDomainId } from '@/types/health';

export const INDICATOR_CATALOG: IndicatorDefinition[] = [
  // 尿酸与肾功能
  {
    id: 'ua',
    name: '血尿酸',
    shortName: '尿酸',
    category: '尿酸与肾功能',
    aliases: ['尿酸', '血尿酸', 'ua', 'uric acid'],
    unit: 'μmol/L',
    maleRange: [208, 428],
    femaleRange: [155, 357],
    higherIsRisk: true,
    riskTagHigh: 'purine',
  },
  {
    id: 'crea',
    name: '血肌酐',
    shortName: '肌酐',
    category: '尿酸与肾功能',
    aliases: ['肌酐', '血肌酐', 'cr', 'crea', 'creatinine'],
    unit: 'μmol/L',
    maleRange: [57, 97],
    femaleRange: [41, 73],
    higherIsRisk: true,
    riskTagHigh: 'sodium_bp',
  },
  {
    id: 'bun',
    name: '尿素氮',
    shortName: '尿素氮',
    category: '尿酸与肾功能',
    aliases: ['尿素氮', '尿素', 'bun', 'urea'],
    unit: 'mmol/L',
    maleRange: [3.1, 8.0],
    femaleRange: [2.6, 7.5],
    higherIsRisk: true,
  },
  // 血糖代谢
  {
    id: 'fpg',
    name: '空腹血糖',
    shortName: '空腹血糖',
    category: '血糖代谢',
    aliases: ['空腹血糖', '血糖', '葡萄糖', 'fpg', 'glu', 'glucose'],
    unit: 'mmol/L',
    maleRange: [3.9, 6.1],
    femaleRange: [3.9, 6.1],
    borderlineHigh: 5.6,
    higherIsRisk: true,
    lowerIsRisk: true,
    riskTagHigh: 'glucose',
  },
  {
    id: 'hba1c',
    name: '糖化血红蛋白',
    shortName: 'HbA1c',
    category: '血糖代谢',
    aliases: ['糖化血红蛋白', '糖化', 'hba1c', 'a1c'],
    unit: '%',
    maleRange: [4.0, 6.0],
    femaleRange: [4.0, 6.0],
    borderlineHigh: 5.7,
    higherIsRisk: true,
    riskTagHigh: 'glucose',
  },
  {
    id: 'pbg',
    name: '餐后2小时血糖',
    shortName: '餐后血糖',
    category: '血糖代谢',
    aliases: ['餐后血糖', '餐后2小时血糖', '2hpg'],
    unit: 'mmol/L',
    maleRange: [3.9, 7.8],
    femaleRange: [3.9, 7.8],
    higherIsRisk: true,
    riskTagHigh: 'glucose',
  },
  // 血脂与心血管
  {
    id: 'tc',
    name: '总胆固醇',
    shortName: '总胆固醇',
    category: '血脂与心血管',
    aliases: ['总胆固醇', '胆固醇', 'tc', 'chol'],
    unit: 'mmol/L',
    maleRange: [2.8, 5.2],
    femaleRange: [2.8, 5.2],
    higherIsRisk: true,
    riskTagHigh: 'lipid',
  },
  {
    id: 'tg',
    name: '甘油三酯',
    shortName: '甘油三酯',
    category: '血脂与心血管',
    aliases: ['甘油三酯', '三酰甘油', 'tg', 'trig'],
    unit: 'mmol/L',
    maleRange: [0.4, 1.7],
    femaleRange: [0.4, 1.7],
    higherIsRisk: true,
    riskTagHigh: 'lipid',
  },
  {
    id: 'ldl',
    name: '低密度脂蛋白胆固醇',
    shortName: 'LDL-C',
    category: '血脂与心血管',
    aliases: ['低密度脂蛋白胆固醇', '低密度脂蛋白', 'ldl', 'ldl-c', 'ldlc'],
    unit: 'mmol/L',
    maleRange: [0.0, 3.37],
    femaleRange: [0.0, 3.37],
    borderlineHigh: 3.1,
    higherIsRisk: true,
    riskTagHigh: 'lipid',
  },
  {
    id: 'hdl',
    name: '高密度脂蛋白胆固醇',
    shortName: 'HDL-C',
    category: '血脂与心血管',
    aliases: ['高密度脂蛋白胆固醇', '高密度脂蛋白', 'hdl', 'hdl-c', 'hdlc'],
    unit: 'mmol/L',
    maleRange: [1.04, 2.2],
    femaleRange: [1.15, 2.2],
    lowerIsRisk: true,
    riskTagLow: 'lipid',
  },
  {
    id: 'sbp',
    name: '收缩压',
    shortName: '收缩压',
    category: '血脂与心血管',
    aliases: ['收缩压', '高压', 'sbp'],
    unit: 'mmHg',
    maleRange: [90, 139],
    femaleRange: [90, 139],
    borderlineHigh: 130,
    higherIsRisk: true,
    riskTagHigh: 'sodium_bp',
  },
  {
    id: 'dbp',
    name: '舒张压',
    shortName: '舒张压',
    category: '血脂与心血管',
    aliases: ['舒张压', '低压', 'dbp'],
    unit: 'mmHg',
    maleRange: [60, 89],
    femaleRange: [60, 89],
    borderlineHigh: 85,
    higherIsRisk: true,
    riskTagHigh: 'sodium_bp',
  },
  {
    id: 'hcy',
    name: '同型半胱氨酸',
    shortName: 'HCY',
    category: '血脂与心血管',
    aliases: ['同型半胱氨酸', 'hcy', 'homocysteine'],
    unit: 'μmol/L',
    maleRange: [0, 15],
    femaleRange: [0, 15],
    higherIsRisk: true,
    riskTagHigh: 'sodium_bp',
  },
  // 肝胆功能
  {
    id: 'alt',
    name: '谷丙转氨酶',
    shortName: 'ALT',
    category: '肝胆功能',
    aliases: ['谷丙转氨酶', '丙氨酸氨基转移酶', 'alt', 'gpt'],
    unit: 'U/L',
    maleRange: [9, 50],
    femaleRange: [7, 40],
    higherIsRisk: true,
    riskTagHigh: 'liver_gall',
  },
  {
    id: 'ast',
    name: '谷草转氨酶',
    shortName: 'AST',
    category: '肝胆功能',
    aliases: ['谷草转氨酶', '天门冬氨酸氨基转移酶', 'ast', 'got'],
    unit: 'U/L',
    maleRange: [15, 40],
    femaleRange: [13, 35],
    higherIsRisk: true,
    riskTagHigh: 'liver_gall',
  },
  {
    id: 'ggt',
    name: 'γ-谷氨酰转移酶',
    shortName: 'GGT',
    category: '肝胆功能',
    aliases: ['谷氨酰转肽酶', 'γ-谷氨酰转移酶', 'γ-谷氨酰转肽酶', 'ggt'],
    unit: 'U/L',
    maleRange: [10, 60],
    femaleRange: [7, 45],
    higherIsRisk: true,
    riskTagHigh: 'liver_gall',
  },
  {
    id: 'tbil',
    name: '总胆红素',
    shortName: '总胆红素',
    category: '肝胆功能',
    aliases: ['总胆红素', 'tbil', 'tb'],
    unit: 'μmol/L',
    maleRange: [3.4, 20.5],
    femaleRange: [3.4, 20.5],
    higherIsRisk: true,
    riskTagHigh: 'liver_gall',
  },
  // 血常规与铁代谢
  {
    id: 'hb',
    name: '血红蛋白',
    shortName: '血红蛋白',
    category: '血常规与铁代谢',
    aliases: ['血红蛋白', '血色素', 'hb', 'hgb'],
    unit: 'g/L',
    maleRange: [130, 175],
    femaleRange: [115, 150],
    lowerIsRisk: true,
    riskTagLow: 'anemia',
  },
  {
    id: 'ferritin',
    name: '血清铁蛋白',
    shortName: '铁蛋白',
    category: '血常规与铁代谢',
    aliases: ['铁蛋白', '血清铁蛋白', 'ferritin', 'fer'],
    unit: 'ng/mL',
    maleRange: [30, 400],
    femaleRange: [13, 150],
    lowerIsRisk: true,
    riskTagLow: 'anemia',
  },
  {
    id: 'wbc',
    name: '白细胞计数',
    shortName: 'WBC',
    category: '血常规与铁代谢',
    aliases: ['白细胞计数', '白细胞', 'wbc'],
    unit: '10^9/L',
    maleRange: [3.5, 9.5],
    femaleRange: [3.5, 9.5],
  },
  {
    id: 'plt',
    name: '血小板计数',
    shortName: 'PLT',
    category: '血常规与铁代谢',
    aliases: ['血小板计数', '血小板', 'plt'],
    unit: '10^9/L',
    maleRange: [125, 350],
    femaleRange: [125, 350],
  },
  // 甲状腺与骨骼
  {
    id: 'tsh',
    name: '促甲状腺激素',
    shortName: 'TSH',
    category: '甲状腺与骨骼',
    aliases: ['促甲状腺激素', 'tsh'],
    unit: 'mIU/L',
    maleRange: [0.35, 4.94],
    femaleRange: [0.35, 4.94],
    higherIsRisk: true,
    lowerIsRisk: true,
    riskTagHigh: 'thyroid',
    riskTagLow: 'thyroid',
  },
  {
    id: 'vitd',
    name: '25-羟维生素D',
    shortName: '维生素D',
    category: '甲状腺与骨骼',
    aliases: ['维生素d', '25-羟维生素d', '25(oh)d', 'vitd'],
    unit: 'ng/mL',
    maleRange: [20, 100],
    femaleRange: [20, 100],
    lowerIsRisk: true,
    riskTagLow: 'bone_vitd',
  },
  {
    id: 'ca',
    name: '血清钙',
    shortName: '血钙',
    category: '甲状腺与骨骼',
    aliases: ['血钙', '血清钙', '钙', 'ca'],
    unit: 'mmol/L',
    maleRange: [2.11, 2.52],
    femaleRange: [2.11, 2.52],
    lowerIsRisk: true,
    riskTagLow: 'bone_vitd',
  },
  // 体格指标
  {
    id: 'bmi',
    name: '体重指数',
    shortName: 'BMI',
    category: '体格指标',
    aliases: ['体重指数', '身体质量指数', 'bmi'],
    unit: 'kg/m²',
    maleRange: [18.5, 23.9],
    femaleRange: [18.5, 23.9],
    higherIsRisk: true,
    riskTagHigh: 'weight',
  },
  {
    id: 'waist',
    name: '腰围',
    shortName: '腰围',
    category: '体格指标',
    aliases: ['腰围', 'wc'],
    unit: 'cm',
    maleRange: [60, 89.9],
    femaleRange: [60, 84.9],
    higherIsRisk: true,
    riskTagHigh: 'weight',
  },
];

export interface FindingKeywordRule {
  label: string;
  patterns: RegExp[];
  riskDomain: RiskDomainId;
}

export const FINDING_KEYWORD_RULES: FindingKeywordRule[] = [
  {
    label: '脂肪肝',
    patterns: [/(?:轻度|中度|重度)?脂肪肝/],
    riskDomain: 'liver_gall',
  },
  {
    label: '胆囊结石/息肉',
    patterns: [/胆囊(?:结石|息肉|壁毛糙|炎)/],
    riskDomain: 'liver_gall',
  },
  {
    label: '高尿酸血症',
    patterns: [/高尿酸血症|痛风/],
    riskDomain: 'purine',
  },
  {
    label: '高脂血症',
    patterns: [/高脂血症|混合型高脂|血脂异常/],
    riskDomain: 'lipid',
  },
  {
    label: '糖耐量异常/血糖偏高',
    patterns: [/糖尿病|糖耐量异常|空腹血糖受损/],
    riskDomain: 'glucose',
  },
  {
    label: '高血压',
    patterns: [/高血压/],
    riskDomain: 'sodium_bp',
  },
  {
    label: '幽门螺杆菌/胃炎',
    patterns: [/幽门螺杆菌(?:阳性|\+|提示)|(?:浅表性|慢性|糜烂性)?胃炎|反流性食管炎/],
    riskDomain: 'stomach',
  },
  {
    label: '甲状腺结节/异常',
    patterns: [/甲状腺结节|桥本甲状腺炎|甲状腺功能(?:减退|亢进)/],
    riskDomain: 'thyroid',
  },
  {
    label: '骨量减少/骨质疏松',
    patterns: [/骨量减少|骨质疏松/],
    riskDomain: 'bone_vitd',
  },
];

function cleanAliasToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[\s:：_*·•]+/g, '')
    .trim();
}

export function findIndicatorDefinition(rawName: string): IndicatorDefinition | undefined {
  const cleaned = cleanAliasToken(rawName);
  if (!cleaned) return undefined;

  // Exact match on alias or canonical name first
  for (const def of INDICATOR_CATALOG) {
    if (cleanAliasToken(def.name) === cleaned || cleanAliasToken(def.shortName) === cleaned) {
      return def;
    }
    for (const alias of def.aliases) {
      if (cleanAliasToken(alias) === cleaned) {
        return def;
      }
    }
  }

  // Substring fallback (prefer longest Chinese/English alias match)
  let best: { def: IndicatorDefinition; len: number } | null = null;
  for (const def of INDICATOR_CATALOG) {
    for (const alias of [def.name, ...def.aliases]) {
      const a = cleanAliasToken(alias);
      if (a.length >= 2 && cleaned.includes(a)) {
        if (!best || a.length > best.len) {
          best = { def, len: a.length };
        }
      }
    }
  }
  return best?.def;
}

export function parseReferenceBounds(refText = ''): { refMin?: number; refMax?: number } {
  const text = String(refText || '').replace(/,/g, '').trim();
  if (!text) return {};
  const rangeMatch = text.match(/(\d+(?:\.\d+)?)\s*[-~—至到]\s*(\d+(?:\.\d+)?)/);
  if (rangeMatch) {
    return { refMin: Number(rangeMatch[1]), refMax: Number(rangeMatch[2]) };
  }
  const ltMatch = text.match(/^[<≤＜]\s*(\d+(?:\.\d+)?)/);
  if (ltMatch) {
    return { refMin: 0, refMax: Number(ltMatch[1]) };
  }
  const gtMatch = text.match(/^[>≥＞]\s*(\d+(?:\.\d+)?)/);
  if (gtMatch) {
    return { refMin: Number(gtMatch[1]) };
  }
  return {};
}

export function evaluateReadingFlag(
  def: IndicatorDefinition | undefined,
  value: number,
  gender: Gender,
  refMin?: number,
  refMax?: number,
): { flag: ReadingFlag; refMin?: number; refMax?: number } {
  const defaultRange = def ? (gender === 'female' ? def.femaleRange : def.maleRange) : undefined;
  const minVal = refMin ?? defaultRange?.[0];
  const maxVal = refMax ?? defaultRange?.[1];

  if (maxVal !== undefined && value > maxVal) {
    return { flag: 'high', refMin: minVal, refMax: maxVal };
  }
  if (minVal !== undefined && value < minVal) {
    return { flag: 'low', refMin: minVal, refMax: maxVal };
  }
  if (def?.borderlineHigh !== undefined && value >= def.borderlineHigh) {
    return { flag: 'borderline_high', refMin: minVal, refMax: maxVal };
  }
  return { flag: 'normal', refMin: minVal, refMax: maxVal };
}

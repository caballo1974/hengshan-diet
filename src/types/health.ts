export type Gender = 'male' | 'female';

export type RelationType = 'self' | 'spouse' | 'parent' | 'child' | 'family';

export interface FamilyMember {
  id: string;
  name: string;
  relation: RelationType;
  gender: Gender;
  birthYear: number;
  allergies: string[];
  dislikes: string[];
  goals: string[];
  notes: string;
  createdAt: string;
}

export type ReadingFlag = 'normal' | 'borderline_high' | 'high' | 'borderline_low' | 'low';

export interface IndicatorReading {
  id: string;
  indicatorId: string;
  rawName: string;
  displayName: string;
  category: string;
  value: number;
  unit: string;
  referenceText: string;
  refMin?: number;
  refMax?: number;
  flag: ReadingFlag;
}

export interface HealthReport {
  id: string;
  memberId: string;
  examDate: string; // YYYY-MM-DD
  examYear: number;
  hospital: string;
  sourceType: 'pdf' | 'image' | 'text' | 'manual';
  attachmentUrl?: string;
  summaryFindings: string[];
  readings: IndicatorReading[];
  rawNotes?: string;
  createdAt: string;
  updatedAt?: string;
}

export type IndicatorCategory =
  | '血脂与心血管'
  | '血糖代谢'
  | '尿酸与肾功能'
  | '肝胆功能'
  | '血常规与铁代谢'
  | '甲状腺与骨骼'
  | '体格指标';

export interface IndicatorDefinition {
  id: string;
  name: string;
  shortName: string;
  category: IndicatorCategory;
  aliases: string[];
  unit: string;
  maleRange: [number, number];
  femaleRange: [number, number];
  borderlineHigh?: number;
  higherIsRisk?: boolean;
  lowerIsRisk?: boolean;
  riskTagHigh?: string;
  riskTagLow?: string;
}

export type TrendDirection =
  | 'improving'
  | 'worsening'
  | 'persistent_abnormal'
  | 'new_abnormal'
  | 'recovered'
  | 'stable_normal';

export interface TrendPoint {
  reportId: string;
  examDate: string;
  examYear: number;
  value: number;
  unit: string;
  flag: ReadingFlag;
  refMin?: number;
  refMax?: number;
}

export interface IndicatorTrend {
  indicatorId: string;
  displayName: string;
  category: string;
  unit: string;
  points: TrendPoint[];
  latest: TrendPoint;
  previous?: TrendPoint;
  deltaFromPrevious?: number;
  deltaPercent?: number;
  direction: TrendDirection;
  summaryLabel: string;
}

export type RiskDomainId =
  | 'purine'
  | 'lipid'
  | 'glucose'
  | 'sodium_bp'
  | 'liver_gall'
  | 'anemia'
  | 'stomach'
  | 'thyroid'
  | 'bone_vitd'
  | 'weight';

export interface ActiveRisk {
  domain: RiskDomainId;
  title: string;
  severity: 'high' | 'moderate';
  evidence: string[];
}

export interface AdviceItem {
  item: string;
  reason: string;
  domains: RiskDomainId[];
}

export interface DietaryGuidance {
  memberId: string;
  latestReportDate?: string;
  reportCount: number;
  activeRisks: ActiveRisk[];
  focusAreas: string[];
  recommendedFoods: AdviceItem[];
  moderateFoods: AdviceItem[];
  avoidFoods: AdviceItem[];
  cookingHabits: string[];
  trends: IndicatorTrend[];
}

export type WeekdayLabel =
  | '周一'
  | '周二'
  | '周三'
  | '周四'
  | '周五'
  | '周六'
  | '周日'
  | '通用';

export type MealSlot = '早餐' | '午餐' | '晚餐' | '加餐';

export type DishCategory = '主食' | '荤菜' | '素菜' | '汤粥' | '饮品小食';

export interface MenuDish {
  id: string;
  day: WeekdayLabel;
  meal: MealSlot;
  name: string;
  category: DishCategory;
  manualCategory?: boolean;
  section?: string;
  price?: number;
  ingredients: string[];
  tags: string[];
}

export interface WeeklyMenu {
  id: string;
  title: string;
  weekLabel: string;
  sourceType: 'image' | 'text' | 'manual';
  attachmentUrl?: string;
  dishes: MenuDish[];
  createdAt: string;
  updatedAt?: string;
}

export type TrafficLevel = 'green' | 'yellow' | 'red';

export interface DishEvaluation {
  dishId: string;
  level: TrafficLevel;
  score: number; // 0-100
  reasons: string[];
  triggeredIndicators: string[];
  tips: string[];
}

export interface MealComboConfig {
  meat: number;
  veg: number;
  staple: number;
  soup: number;
}

export interface MealPick {
  meal: MealSlot;
  summaryTitle?: string;
  dishes: Array<{
    dish: MenuDish;
    evaluation: DishEvaluation;
    role?: string;
  }>;
  note: string;
}

export interface DayMealPlan {
  day: WeekdayLabel;
  meals: MealPick[];
}

export interface AiConfigView {
  enabled: boolean;
  provider: 'openai_compat' | 'gemini' | 'ollama';
  baseUrl: string;
  model: string;
  visionEnabled: boolean;
  hasApiKey: boolean;
  apiKeyMasked: string;
}

export interface AppDatabase {
  schemaVersion: number;
  updatedAt: string;
  members: FamilyMember[];
  reports: HealthReport[];
  menus: WeeklyMenu[];
  aiConfig: AiConfigView;
}

export interface ServerInfo {
  port: number;
  externalPort: number;
  lanUrls: string[];
  accessPassword: string;
  localBypass: boolean;
  lanBypass: boolean;
  sessionDays: number;
  viaLocalBypass: boolean;
  viaLanBypass: boolean;
}

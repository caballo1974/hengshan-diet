import type {
  DayMealPlan,
  DietaryGuidance,
  DishCategory,
  DishEvaluation,
  FamilyMember,
  HealthReport,
  MealComboConfig,
  MealPick,
  MealSlot,
  MenuDish,
  RiskDomainId,
  TrafficLevel,
  WeekdayLabel,
  WeeklyMenu,
} from '@/types/health';

export const DEFAULT_MEAL_COMBO: MealComboConfig = {
  meat: 1,
  veg: 1,
  staple: 1,
  soup: 1,
};
import { analyzeMemberHealth } from '@/engine/analyzer';

const WEEKDAYS: WeekdayLabel[] = ['周一', '周二', '周三', '周四', '周五', '周六', '周日', '通用'];
const MEALS: MealSlot[] = ['早餐', '午餐', '晚餐', '加餐'];

function makeDishId(): string {
  return `dish-${Math.random().toString(36).slice(2, 9)}`;
}

function detectWeekday(line: string): WeekdayLabel | null {
  if (/周一|星期一|礼拜一|\bMon\b/i.test(line)) return '周一';
  if (/周二|星期二|礼拜二|\bTue\b/i.test(line)) return '周二';
  if (/周三|星期三|礼拜三|\bWed\b/i.test(line)) return '周三';
  if (/周四|星期四|礼拜四|\bThu\b/i.test(line)) return '周四';
  if (/周五|星期五|礼拜五|\bFri\b/i.test(line)) return '周五';
  if (/周六|星期六|礼拜六|\bSat\b/i.test(line)) return '周六';
  if (/周日|周天|星期日|星期天|礼拜天|\bSun\b/i.test(line)) return '周日';
  return null;
}

function detectMealSlot(line: string): MealSlot | null {
  if (/早餐|早点|早饭/.test(line)) return '早餐';
  if (/午餐|中餐|午饭|中饭/.test(line)) return '午餐';
  if (/晚餐|晚饭/.test(line)) return '晚餐';
  if (/加餐|夜宵|下午茶|点心/.test(line)) return '加餐';
  return null;
}

export function inferDishCategory(name: string): DishCategory {
  const n = name.trim();
  // 1. Condiments & drinks/desserts first
  if (/^(?:辣酱|辣椒酱|香油|醋|酱油|蒜泥|蘸料|老干妈|小料|价格)$/.test(n)) {
    return '饮品小食';
  }
  if (/蛋糕|甜甜圈|蛋挞|榴莲酥|千层|曲奇|饼干|布丁|甜品|奶茶|可乐|果汁|酸奶|牛奶|咖啡|豆浆|水果/.test(n)) {
    return '饮品小食';
  }

  // 2. Strip misleading vegetable/spice/mock-meat substrings before checking meat/soup/staple
  const cleaned = n
    .replace(/素鸡|素鸭|素肉|素火腿|素肠|素丸|素鱼|素虾/g, '')
    .replace(/鱼香|鸡毛菜|鸭梨|鸡头米|虎皮青椒|蚂蚁上树/g, '')
    .replace(/小米椒|野山椒|泡椒|红枣/g, '');

  const meatPattern =
    /肉|鸡|鸭|鹅|牛|羊|排骨|大排|猪|鱼|虾|蟹|贝|蛤|蛎|螺|鳗|鳝|鱿|墨鱼|章鱼|海参|干贝|鲍鱼|肝|肠|肚|肾|脑|血|毛血旺|牛蛙|田鸡|狮子头|腊|火腿|培根|丸|扣肉|东坡|肉糜|肉末|肉丝|肉片|五花|里脊|叉烧|蹄髈|蹄膀|猪蹄|牛腩|牛腱|牛柳|鸡翅|翅根|翅中|烤翅|全腿|鸡腿|鸭腿|琵琶腿|手枪腿|卤腿|鸡爪|凤爪|鸭掌|鸭脖|鸭头|扎肉|大肉|白肉|护心肉|腊味|咸蹄|蛋/;

  // 3. Explicit staple / standalone combo meals
  if (/米饭|杂粮饭|糙米|紫米|面条|挂面|拌面|拉面|刀削面|泡面|土豆粉|馒头|花卷|刀切|菜包|肉包|大包|小笼包|生煎包|水煎包|叉烧包|豆沙包|黑洋酥包|菠萝包|牛角包|餐包|灌汤包|奶黄包|包子|水饺|蒸饺|煎饺|饺子|馄饨|混沌|锅贴|炒饭|盖饭|拌饭|米粉|河粉|鸡蛋饼|油条|油饼|南瓜饼|烧饼|手抓饼|煎饼|吐司|面包|三明治|饭团|糯米糕|轻食套餐|套餐/.test(cleaned)) {
    return '主食';
  }

  // 4. Soup / porridge (checked after removing 小米椒!)
  if (/汤|粥|羹|银耳|绿豆|小米|八宝|老鸭煲|排骨煲/.test(cleaned)) {
    return '汤粥';
  }

  // 5. Real meat / seafood / egg (so 山药木耳肉片 / 玉米炒虾仁 / 小米椒炒肉 correctly become 荤菜!)
  if (meatPattern.test(cleaned)) {
    return '荤菜';
  }

  // 6. Plain staple root/grain vegetables only when NOT stir-fried with other veggies
  if (/^(?:蒸|煮|烤)?(?:玉米|红薯|紫薯|山药|芋头|贝贝南瓜|南瓜)$/.test(cleaned)) {
    return '主食';
  }
  if (/饼/.test(cleaned) && !/鱼饼|豆饼|虾饼|肉饼/.test(cleaned)) {
    return '主食';
  }

  return '素菜';
}

export function getEffectiveDishCategory(dish: MenuDish): DishCategory {
  return dish.manualCategory ? dish.category : inferDishCategory(dish.name);
}

function isCondimentDish(name: string): boolean {
  return /^(?:辣酱|辣椒酱|香油|醋|酱油|蒜泥|蘸料|老干妈|小料|咸菜|榨菜)$/.test(name.trim());
}

function isStandaloneComboDish(name: string): boolean {
  return /轻食套餐|套餐|拌饭|盖饭|炒饭|泡面|土豆粉|刀削面|牛肉面|红汤面|葱油拌面|挂面|拉面|酸辣粉/.test(name);
}

function isEggOrDairyProtein(name: string): boolean {
  return /白煮蛋|水煮蛋|茶叶蛋|荷包蛋|蒸蛋|蛋羹|水蒸蛋|鸡蛋|牛奶|豆浆|酸奶/.test(name);
}

function isCleanDrinkOrDairy(name: string): boolean {
  return /^(?:无糖)?豆浆$|^咸豆浆$|^牛奶$|^低脂牛奶$|^脱脂牛奶$|酸奶|美式咖啡/.test(name.trim());
}

function getSubGroupKey(name: string, effCat: DishCategory): string {
  if (effCat === '荤菜') {
    if (/鱼|鮰|鲈|黄鱼|带鱼|三文鱼|鳕|鲫|鲤|鳗|鱼柳|鱼片|鱼块/.test(name)) return 'meat:fish';
    if (/虾|蟹|贝|蛤|蛎|鱿|墨鱼|章鱼|海参|干贝|鲍鱼|蟹柳/.test(name)) return 'meat:seafood';
    if (/鸡|鸭|鹅|鸽|禽/.test(name)) return 'meat:poultry';
    if (/牛|羊/.test(name)) return 'meat:beef_lamb';
    if (/猪|排骨|五花|肉丝|肉片|肉末|肉糜|里脊|扣肉|狮子头|腊|火腿|培根|肠|蹄|大排/.test(name)) return 'meat:pork';
    if (/蛋/.test(name)) return 'meat:egg';
    return 'meat:other';
  }
  if (effCat === '素菜') {
    if (/菠菜|油麦|生菜|青菜|白菜|小白菜|杭白菜|鸡毛菜|空心菜|芥蓝|菜心|太湖菜|菜苔|西兰花|芹菜|韭菜|蒜苔|时蔬|荠菜/.test(name)) return 'veg:leafy';
    if (/豆腐|豆干|千张|腐竹|毛豆|素鸡|素鸭|黄豆|百叶/.test(name)) return 'veg:soy';
    if (/香菇|平菇|杏鲍菇|金针菇|口蘑|木耳|银耳|菌|蘑菇/.test(name)) return 'veg:mushroom';
    if (/冬瓜|黄瓜|丝瓜|苦瓜|南瓜|西葫芦|茄子|番茄|西红柿|彩椒|青椒/.test(name)) return 'veg:gourd';
    if (/萝卜|土豆|藕|山药|芋头|胡萝卜|莴笋/.test(name)) return 'veg:root';
    return 'veg:other';
  }
  return effCat;
}

function getSharedIngredientTokens(name: string): string[] {
  const tokens = [
    '冬瓜', '萝卜', '土豆', '番茄', '西红柿', '菠菜', '白菜', '豆腐', '鸡蛋',
    '木耳', '香菇', '西兰花', '芹菜', '海带', '紫菜', '黄瓜', '茄子', '鱼', '虾',
    '鸡', '鸭', '牛', '羊', '猪', '排骨',
  ];
  return tokens.filter((t) => name.includes(t));
}

function isPureCarbPorridge(name: string): boolean {
  return /^(?:白粥|白米粥|大米粥|稀粥|稀饭)$/.test(name.trim());
}

export function inferDishTags(name: string, ingredients: string[] = []): string[] {
  const text = `${name} ${ingredients.join(' ')}`;
  const tags = new Set<string>();

  if (/肝|肠|肥肠|腰花|猪肚|鸡胗|鸭胗|脑花|内脏|血旺|毛血旺|鸭血|猪血/.test(text)) tags.add('内脏动物血');
  if (/蛤|蚬|生蚝|扇贝|鲍鱼|鱿鱼|沙丁鱼|凤尾鱼|蟹黄|海鲜拼盘|花甲|蛏子/.test(text)) tags.add('极高嘌呤海产');
  if (/基围虾|明虾|虾仁|海虾|海鱼|带鱼|黄鱼|三文鱼|鳕鱼|鲈鱼|鲫鱼/.test(text)) tags.add('鱼虾水产');
  if (/老火汤|浓汤|骨头汤|鸡汤|鸭汤|排骨汤|羊肉汤|火锅底料|猪蹄汤|酸菜鱼汤/.test(text)) tags.add('浓肉汤高嘌呤');
  if (/油炸|炸鸡|鸡排|猪排|天妇罗|锅包肉|糖醋里脊|酥肉|油条|油饼|春卷|薯条|拔丝|干煸|干锅|煎饺/.test(text)) tags.add('油炸高油');
  if (/五花肉|红烧肉|东坡肉|扣肉|梅菜扣肉|肥牛|肥羊|猪蹄|蹄膀|鸡皮|鸭皮|烤鸭|叉烧/.test(text)) tags.add('高脂红肉');
  if (/糖醋|拔丝|红烧|蜜汁|奶茶|蛋糕|甜点|蛋挞|冰糖|可乐|果汁|布丁|甜汤|八宝饭/.test(text)) tags.add('高糖高GI');
  if (/稀粥|白粥|白米粥|糯米|粽子|汤圆|年糕/.test(text)) tags.add('高GI精碳水');
  if (/咸菜|榨菜|酸菜|雪菜|腊肉|香肠|火腿|培根|咸蛋|咸鱼|卤味|盐水|椒盐|泡椒|豆瓣|麻辣烫|水煮肉|水煮鱼|火锅|毛血旺/.test(text)) tags.add('高盐重口味');
  if (/辣椒|麻辣|水煮|酸辣|泡椒|干锅|烧烤|串串|重辣/.test(text)) tags.add('辛辣刺激');
  if (/清蒸|白灼|水煮蛋|蒸蛋|凉拌|清炒|白切|清炖|蒜蓉/.test(text)) tags.add('清淡少油');
  if (/西兰花|菜心|菠菜|油麦菜|生菜|空心菜|芥蓝|小白菜|大白菜|黄瓜|冬瓜|苦瓜|番茄|西红柿|芹菜|木耳|香菇|口蘑|金针菇|海带|秋葵/.test(text)) tags.add('高纤时蔬');
  if (/杂粮|糙米|燕麦|藜麦|荞麦|玉米|紫薯|红薯|全麦/.test(text)) tags.add('全谷杂粮');
  if (/豆腐|豆干|毛豆|腐竹|豆浆|千张/.test(text)) tags.add('豆制品');
  if (/啤酒|红酒|白酒|黄酒|酒/.test(text)) tags.add('酒精');
  if (/牛奶|酸奶|奶酪/.test(text)) tags.add('乳制品');
  if (/鸡胸|瘦牛|牛腱|里脊|虾仁|鲈鱼|鳕鱼|蛋白/.test(text)) tags.add('优质低脂蛋白');

  return Array.from(tags);
}

const MENU_NOISE_TOKEN_RE =
  /^(?:价格|单价|金额|菜名|菜品|名称|备注|大荤|小荤|半荤|全荤|荤菜|素菜|热菜|凉菜|汤羹|汤品|汤粥|主食|配菜|点心|饮品|早餐|午餐|中餐|晚餐|早点|加餐|合计|小计|序号|\d+(?:\.\d+)?元?|[¥￥]\d+(?:\.\d+)?)$/;

function extractDateRangeLabel(text: string): string {
  const m = text.match(
    /(?:20\d{2}\s*[-/.年]\s*)?\d{1,2}\s*[-/.月]\s*\d{1,2}\s*日?\s*(?:至|到|~|—|-|–)\s*(?:20\d{2}\s*[-/.年]\s*)?(?:\d{1,2}\s*[-/.月]\s*)?\d{1,2}\s*日?/,
  );
  return m ? m[0].trim() : '';
}

export function parseMenuTextLocal(
  rawText: string,
  titleHint = '本周菜单',
): { title: string; detectedWeekLabel?: string; dishes: MenuDish[] } {
  const fullText = String(rawText || '');
  const detectedWeekLabel = extractDateRangeLabel(fullText);
  const lines = fullText.split(/\r?\n/);
  let currentDay: WeekdayLabel = '通用';
  let currentMeal: MealSlot = '午餐';
  const dishes: MenuDish[] = [];
  const seen = new Set<string>();

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) continue;

    // Skip pure menu header / title lines (dates are already captured in detectedWeekLabel)
    if (/(?:一周菜单|本周菜单|周食谱|餐厅.*菜单|食堂.*菜单)/.test(line)) {
      const mealFromHeader = detectMealSlot(line);
      if (mealFromHeader) currentMeal = mealFromHeader;
      continue;
    }

    const detectedDay = detectWeekday(line);
    if (detectedDay) {
      currentDay = detectedDay;
      line = line.replace(/(?:周一|周二|周三|周四|周五|周六|周日|周天|星期[一二三四五六日天]|礼拜[一二三四五六日天])\s*[：:|-]?\s*/g, '').trim();
    }
    const detectedMeal = detectMealSlot(line);
    if (detectedMeal) {
      currentMeal = detectedMeal;
      line = line.replace(/(?:早餐|早点|早饭|午餐|中餐|午饭|中饭|晚餐|晚饭|加餐|夜宵|下午茶)\s*[：:|-]?\s*/g, '').trim();
    }
    if (!line) continue;

    // Strip category prefixes like "荤菜：" "素菜："
    line = line.replace(/^(?:主食|荤菜|大荤|小荤|素菜|半荤|汤品|汤羹|汤粥|配菜|凉菜|热菜)\s*[：:]\s*/g, '');

    const parts = line
      .split(/[、，,;/|｜\t]+|\s{2,}/)
      .map((s) => s.replace(/^\d+[.、)\s]+/, '').trim())
      .filter((s) => {
        if (s.length < 2 || s.length > 24) return false;
        if (MENU_NOISE_TOKEN_RE.test(s)) return false;
        if (/^[（(]?[\d月日年./~至到—–\s-]+[）)]?$/.test(s)) return false;
        return true;
      });

    for (const part of parts) {
      const dedupKey = `${currentDay}__${currentMeal}__${part}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      const category = inferDishCategory(part);
      const tags = inferDishTags(part);
      dishes.push({
        id: makeDishId(),
        day: currentDay,
        meal: currentMeal,
        name: part,
        category,
        ingredients: [],
        tags,
      });
    }
  }

  const baseTitle = titleHint.trim() || '本周菜单';
  const finalTitle =
    detectedWeekLabel && !baseTitle.includes(detectedWeekLabel)
      ? `${baseTitle}（${detectedWeekLabel}）`
      : baseTitle;

  return {
    title: finalTitle,
    detectedWeekLabel: detectedWeekLabel || undefined,
    dishes,
  };
}

interface TagPenaltyRule {
  tag: string;
  domain: RiskDomainId;
  level: 'red' | 'yellow';
  penalty: number;
  reason: string;
  tip: string;
}

const DISH_PENALTY_RULES: TagPenaltyRule[] = [
  // Purine
  { tag: '内脏动物血', domain: 'purine', level: 'red', penalty: 65, reason: '内脏与动物血属于极高嘌呤食材，易诱发血尿酸升高', tip: '建议直接避开，改选鸡蛋、豆腐或清淡瘦肉' },
  { tag: '极高嘌呤海产', domain: 'purine', level: 'red', penalty: 65, reason: '贝壳及部分海产嘌呤含量极高', tip: '尿酸偏高人群建议避开，勿蘸海鲜汁' },
  { tag: '浓肉汤高嘌呤', domain: 'purine', level: 'red', penalty: 55, reason: '长时间熬煮的肉汤中溶出大量游离嘌呤', tip: '只吃少量肉块且不喝汤，优先改选清淡素汤' },
  { tag: '酒精', domain: 'purine', level: 'red', penalty: 65, reason: '酒精会抑制肾脏对尿酸的排泄', tip: '建议完全戒除酒精饮品' },
  { tag: '鱼虾水产', domain: 'purine', level: 'yellow', penalty: 24, reason: '常规鱼虾含中等嘌呤，非急性期可限量吃', tip: '控制食用量（约半掌心），不喝烹饪汤汁' },
  { tag: '豆制品', domain: 'purine', level: 'yellow', penalty: 10, reason: '豆制品含植物嘌呤但吸收率低，日常适量即可', tip: '避免一次性吃过多浓缩豆制品即可' },

  // Lipid & Liver/Gall
  { tag: '油炸高油', domain: 'lipid', level: 'red', penalty: 55, reason: '油炸或干煸裹油较多，增加 LDL-C 与甘油三酯负担', tip: '如不得不吃，务必去除炸衣脆壳并沥油' },
  { tag: '高脂红肉', domain: 'lipid', level: 'red', penalty: 50, reason: '肥肉与畜禽皮饱和脂肪含量高，不利于控制血脂', tip: '去皮去肥肉只吃极少量瘦肉部分，或改选清蒸鱼' },
  { tag: '高糖高GI', domain: 'lipid', level: 'yellow', penalty: 28, reason: '过量添加糖会在肝脏转化为甘油三酯', tip: '浅尝辄止，避免把糖醋汁拌饭吃' },
  { tag: '油炸高油', domain: 'liver_gall', level: 'red', penalty: 55, reason: '高脂油炸菜品加重脂肪肝代谢负担并刺激胆囊', tip: '改选清蒸、白灼或水煮做法' },
  { tag: '高脂红肉', domain: 'liver_gall', level: 'red', penalty: 50, reason: '高饱和脂肪易诱发胆囊剧烈收缩及肝脏脂质堆积', tip: '去皮去肥油，仅取瘦肉部分' },
  { tag: '酒精', domain: 'liver_gall', level: 'red', penalty: 70, reason: '酒精直接加重肝细胞负担，脂肪肝/转氨酶异常人群应戒酒', tip: '切勿饮酒' },
  { tag: '高脂红肉', domain: 'weight', level: 'red', penalty: 45, reason: '脂肪热量密度高，不利于减脂期热量控制', tip: '去皮去肥油，优先低脂高蛋白菜品' },
  { tag: '油炸高油', domain: 'weight', level: 'red', penalty: 48, reason: '煎炸吸油极多，隐形热量易超标', tip: '去除外层炸衣或换清淡菜品' },

  // Glucose
  { tag: '高糖高GI', domain: 'glucose', level: 'red', penalty: 55, reason: '含糖酱汁或甜点会引起餐后血糖迅速上升', tip: '控糖期间建议避开；若吃几口需相应减少主食' },
  { tag: '高GI精碳水', domain: 'glucose', level: 'yellow', penalty: 28, reason: '精白稀粥与糯米升糖指数较高', tip: '先吃足量蔬菜与蛋白再喝少半碗，避免单独喝白粥' },
  { tag: '油炸高油', domain: 'glucose', level: 'yellow', penalty: 26, reason: '高油高碳组合会延长餐后高血糖持续时间', tip: '控制份量并搭配高纤绿叶菜' },

  // Sodium & Blood Pressure
  { tag: '高盐重口味', domain: 'sodium_bp', level: 'red', penalty: 52, reason: '腌腊卤制及重口汤菜钠含量偏高，不利于平稳血压', tip: '过水涮去表面咸汁后再吃，不喝汤汁' },
  { tag: '浓肉汤高嘌呤', domain: 'sodium_bp', level: 'yellow', penalty: 26, reason: '浓汤往往同时伴随较高盐分', tip: '吃汤中食材少喝汤' },

  // Stomach
  { tag: '辛辣刺激', domain: 'stomach', level: 'red', penalty: 50, reason: '重辣重麻易刺激胃黏膜并引发反酸不适', tip: '胃部敏感人群建议避开，改选温和蒸炖菜' },
  { tag: '高盐重口味', domain: 'stomach', level: 'yellow', penalty: 25, reason: '腌制与高盐菜品对胃黏膜不友好', tip: '减少腌菜摄入' },

  // Bone / Anemia
  { tag: '高盐重口味', domain: 'bone_vitd', level: 'yellow', penalty: 22, reason: '高钠饮食会增加尿钙排出，不利于骨量保持', tip: '注意清淡少盐' },
];

export function evaluateDishForMember(
  dish: MenuDish,
  member: FamilyMember,
  guidance: DietaryGuidance,
): DishEvaluation {
  const tags = dish.tags?.length ? dish.tags : inferDishTags(dish.name, dish.ingredients);
  const fullDishText = `${dish.name} ${(dish.ingredients || []).join(' ')}`.toLowerCase();

  const reasons: string[] = [];
  const triggeredIndicators = new Set<string>();
  const tips = new Set<string>();
  let score = 92;
  let worstLevel: TrafficLevel = 'green';

  // 1. Check strict allergies
  for (const allergy of member.allergies || []) {
    const cleanAllergy = allergy.trim().toLowerCase();
    if (cleanAllergy && fullDishText.includes(cleanAllergy)) {
      return {
        dishId: dish.id,
        level: 'red',
        score: 0,
        reasons: [`命中个人过敏原「${allergy}」`],
        triggeredIndicators: [`过敏原：${allergy}`],
        tips: ['严格避开此菜，切勿误食'],
      };
    }
  }

  // 2. Check personal dislikes
  for (const dislike of member.dislikes || []) {
    const cleanDislike = dislike.trim().toLowerCase();
    if (cleanDislike && fullDishText.includes(cleanDislike)) {
      score -= 30;
      worstLevel = 'yellow';
      reasons.push(`包含个人忌口/不喜欢食材「${dislike}」`);
      tips.add(`如点选可提前备注免放「${dislike}」`);
    }
  }

  // 3. Evaluate active health risk domains
  const activeRiskMap = new Map(guidance.activeRisks.map((r) => [r.domain, r]));

  for (const rule of DISH_PENALTY_RULES) {
    const risk = activeRiskMap.get(rule.domain);
    if (!risk) continue;
    if (!tags.includes(rule.tag)) continue;

    score -= rule.penalty;
    if (rule.level === 'red') {
      worstLevel = 'red';
    } else if (worstLevel !== 'red') {
      worstLevel = 'yellow';
    }
    reasons.push(rule.reason);
    tips.add(rule.tip);
    for (const ev of risk.evidence.slice(0, 2)) {
      triggeredIndicators.add(ev);
    }
  }

  // 4. Positive bonuses for healthy cooking & fiber/grain/protein
  if (tags.includes('高纤时蔬')) {
    score += 6;
    if (reasons.length === 0) reasons.push('富含膳食纤维与维生素，适合优先搭配');
  }
  if (tags.includes('清淡少油')) {
    score += 6;
    if (reasons.length === 0) reasons.push('清淡少油烹调方式，对代谢指标友好');
  }
  if (tags.includes('全谷杂粮')) {
    score += 6;
    if (reasons.length === 0) reasons.push('全谷物慢消化碳水，有助平稳血糖血脂');
  }
  if (tags.includes('优质低脂蛋白')) {
    score += 5;
    if (reasons.length === 0) reasons.push('优质低脂蛋白来源，饱腹感强');
  }

  if (reasons.length === 0) {
    reasons.push('与当前体检指标无明显冲突，正常适量食用即可');
  }

  const clampedScore = Math.max(5, Math.min(100, score));
  if (worstLevel === 'green' && clampedScore < 72) {
    worstLevel = 'yellow';
  }

  return {
    dishId: dish.id,
    level: worstLevel,
    score: clampedScore,
    reasons: Array.from(new Set(reasons)),
    triggeredIndicators: Array.from(triggeredIndicators),
    tips: Array.from(tips),
  };
}

const CORE_MEALS: MealSlot[] = ['早餐', '午餐', '晚餐'];

/**
 * Combines separately imported menus (e.g. breakfast, lunch, dinner posted as
 * separate canteen schedules) by taking the newest menu covering each meal slot.
 */
export function mergeMenusByLatestMeal(menus: WeeklyMenu[]): {
  mergedMenu: WeeklyMenu | undefined;
  sourceTitles: string[];
} {
  if (!menus || menus.length === 0) {
    return { mergedMenu: undefined, sourceTitles: [] };
  }
  if (menus.length === 1) {
    return { mergedMenu: menus[0], sourceTitles: [menus[0].title] };
  }

  const combinedDishes: MenuDish[] = [];
  const sourceTitleSet = new Set<string>();
  const seenKey = new Set<string>();

  for (const meal of MEALS) {
    const owner = menus.find((m) => m.dishes.some((d) => d.meal === meal));
    if (!owner) continue;
    sourceTitleSet.add(owner.title);
    for (const dish of owner.dishes) {
      if (dish.meal !== meal) continue;
      const key = `${dish.day}__${dish.meal}__${dish.name}`;
      if (seenKey.has(key)) continue;
      seenKey.add(key);
      combinedDishes.push(dish);
    }
  }

  if (combinedDishes.length === 0) {
    return { mergedMenu: menus[0], sourceTitles: [menus[0].title] };
  }

  const sourceTitles = Array.from(sourceTitleSet);
  return {
    mergedMenu: {
      ...menus[0],
      id: '__merged__',
      title: sourceTitles.join(' · '),
      dishes: combinedDishes,
    },
    sourceTitles,
  };
}

export function generateDailyMealPlans(
  menu: WeeklyMenu,
  member: FamilyMember,
  guidance: DietaryGuidance,
  seedOffset = 0,
  comboConfig: MealComboConfig = DEFAULT_MEAL_COMBO,
): DayMealPlan[] {
  const evalById = new Map<string, DishEvaluation>();
  for (const d of menu.dishes) {
    evalById.set(d.id, evaluateDishForMember(d, member, guidance));
  }

  const daysPresent = WEEKDAYS.filter((day) => menu.dishes.some((d) => d.day === day));
  const targetDays: WeekdayLabel[] = daysPresent.length > 0 ? daysPresent : ['通用'];

  return targetDays.map((day) => {
    const dayDishes = menu.dishes.filter((d) => d.day === day);
    const hasSnack = dayDishes.some((d) => d.meal === '加餐');
    const mealSlots: MealSlot[] = hasSnack ? [...CORE_MEALS, '加餐'] : [...CORE_MEALS];

    const meals: MealPick[] = mealSlots.map((meal) => {
      const rawSlotDishes = dayDishes.filter((d) => d.meal === meal);
      if (rawSlotDishes.length === 0) {
        return {
          meal,
          dishes: [],
          note: `暂未导入${day === '通用' ? '' : day}${meal}菜单`,
        };
      }

      const slotItems = rawSlotDishes
        .filter((d) => !isCondimentDish(d.name))
        .map((dish) => ({
          dish,
          effCat: getEffectiveDishCategory(dish),
          evaluation: evalById.get(dish.id)!,
        }))
        .filter((x) => x.evaluation.level !== 'red')
        .sort((a, b) => b.evaluation.score - a.evaluation.score);

      const picks: Array<{ dish: MenuDish; evaluation: DishEvaluation; role?: string }> = [];
      const usedSubGroups = new Set<string>();
      const usedIngredients = new Set<string>();
      const notPicked = (x: { dish: MenuDish }) => !picks.some((p) => p.dish.id === x.dish.id);
      const pickMultipleFrom = (
        predicate: (x: { dish: MenuDish; effCat: DishCategory; evaluation: DishEvaluation }) => boolean,
        role: string,
        count: number,
        priority?: (x: { dish: MenuDish; effCat: DishCategory; evaluation: DishEvaluation }) => number,
      ): number => {
        if (count <= 0) return 0;
        let pickedCount = 0;
        for (let i = 0; i < count; i++) {
          const candidates = slotItems.filter((x) => notPicked(x) && predicate(x));
          if (candidates.length === 0) break;

          // Score diversity first: avoid repeating the same protein/veggie subtype or main ingredient
          const scoreDiversity = (x: { dish: MenuDish; effCat: DishCategory }) => {
            const sg = getSubGroupKey(x.dish.name, x.effCat);
            let bonus = usedSubGroups.has(sg) ? -40 : 20;
            const toks = getSharedIngredientTokens(x.dish.name);
            const overlap = toks.filter((t) => usedIngredients.has(t)).length;
            bonus -= overlap * 25;
            return bonus;
          };

          const sorted = [...candidates].sort((a, b) => {
            const da = scoreDiversity(a);
            const db = scoreDiversity(b);
            if (da !== db) return db - da;
            const pa = priority ? priority(a) : 0;
            const pb = priority ? priority(b) : 0;
            if (pa !== pb) return pb - pa;
            return b.evaluation.score - a.evaluation.score;
          });

          // Only rotate within candidates sharing the best diversity tier so we never break balance
          const bestDiv = scoreDiversity(sorted[0]);
          const topTier = sorted.filter((x) => scoreDiversity(x) >= bestDiv - 10);
          const windowSize = Math.min(Math.max(3, count + 1), topTier.length);
          const chosen = topTier[(seedOffset + i) % windowSize];
          picks.push({ dish: chosen.dish, evaluation: chosen.evaluation, role });
          usedSubGroups.add(getSubGroupKey(chosen.dish.name, chosen.effCat));
          for (const t of getSharedIngredientTokens(chosen.dish.name)) {
            usedIngredients.add(t);
          }
          pickedCount++;
        }
        return pickedCount;
      };
      const pickFrom = (
        predicate: (x: { dish: MenuDish; effCat: DishCategory; evaluation: DishEvaluation }) => boolean,
        role: string,
        priority?: (x: { dish: MenuDish; effCat: DishCategory; evaluation: DishEvaluation }) => number,
      ) => pickMultipleFrom(predicate, role, 1, priority) > 0;

      let summaryTitle = '';
      let extraNote = '';

      if (meal === '早餐') {
        summaryTitle = '主食 + 优质蛋白 + 奶豆/蔬果';
        pickFrom(
          (x) => x.effCat === '主食' && !/油条|油饼|锅贴|糯米糕|黑洋酥|豆沙/.test(x.dish.name),
          '主食',
          (x) => (/全麦|玉米|红薯|紫薯|杂粮|燕麦/.test(x.dish.name) ? 20 : 0),
        );
        pickFrom(
          (x) =>
            isEggOrDairyProtein(x.dish.name) &&
            !/牛奶|豆浆|酸奶/.test(x.dish.name) &&
            !/烤肠|咸蛋|咸菜/.test(x.dish.name),
          '优质蛋白',
          (x) => (/白煮蛋|水煮蛋|蒸蛋|茶叶蛋/.test(x.dish.name) ? 20 : 0),
        ) ||
          pickFrom(
            (x) => x.effCat === '荤菜' && !/烤肠|咸蛋|咸菜/.test(x.dish.name),
            '优质蛋白',
          );
        pickFrom(
          (x) => isCleanDrinkOrDairy(x.dish.name),
          '奶豆饮品',
          (x) => (/无糖|低脂|牛奶|豆浆/.test(x.dish.name) ? 15 : 0),
        ) ||
          pickFrom(
            (x) => x.effCat === '素菜' && !/小菜|辣酱|咸菜/.test(x.dish.name),
            '清爽蔬果',
          ) ||
          pickFrom(
            (x) => x.effCat === '汤粥' && !isPureCarbPorridge(x.dish.name),
            '杂粮汤粥',
          );
      } else {
        const parts: string[] = [];
        if (comboConfig.meat > 0) parts.push(`${comboConfig.meat}荤`);
        if (comboConfig.veg > 0) parts.push(`${comboConfig.veg}素`);
        if (comboConfig.staple > 0) parts.push(`${comboConfig.staple}主食`);
        if (comboConfig.soup > 0) parts.push(`${comboConfig.soup}汤`);
        summaryTitle = parts.length > 0 ? parts.join(' + ') : '自定义搭配';

        const isDefaultSingle =
          comboConfig.meat === 1 && comboConfig.veg === 1 && comboConfig.staple <= 1 && comboConfig.soup <= 1;
        const standaloneLight = slotItems.filter(
          (x) => /轻食套餐/.test(x.dish.name) && x.evaluation.level === 'green',
        );
        const useStandalone = isDefaultSingle && standaloneLight.length > 0 && seedOffset % 4 === 3;

        if (useStandalone) {
          summaryTitle = '轻食完整套餐 + 配菜/清汤';
          const chosen = standaloneLight[seedOffset % standaloneLight.length];
          picks.push({ dish: chosen.dish, evaluation: chosen.evaluation, role: '完整套餐' });
          pickFrom((x) => x.effCat === '素菜' && !isStandaloneComboDish(x.dish.name), '配菜');
          pickFrom((x) => x.effCat === '汤粥' && !/浓汤|老火/.test(x.dish.name), '汤品');
          extraNote = '已选择完整轻食套餐，避免再叠加额外大荤';
        } else {
          const gotMeat = pickMultipleFrom(
            (x) => x.effCat === '荤菜' && !isStandaloneComboDish(x.dish.name) && !/咸菜|红油|烤鸡架/.test(x.dish.name),
            '荤菜',
            comboConfig.meat,
            (x) => (/蒸|白灼|虾|鱼|鸡胸|牛肉|瘦/.test(x.dish.name) ? 15 : 0),
          );
          const gotVeg = pickMultipleFrom(
            (x) => x.effCat === '素菜' && !isStandaloneComboDish(x.dish.name) && !/咸菜|酸辣海带/.test(x.dish.name),
            '素菜',
            comboConfig.veg,
            (x) => (/西兰花|冬瓜|白菜|菠菜|青菜|太湖菜|时蔬|木耳|豆腐|炒素/.test(x.dish.name) ? 15 : 0),
          );
          const gotStaple = pickMultipleFrom(
            (x) =>
              x.effCat === '主食' &&
              !isStandaloneComboDish(x.dish.name) &&
              !/拌饭|盖饭|炒饭|面|粉|包|油条/.test(x.dish.name),
            '主食',
            comboConfig.staple,
            (x) => (/杂粮|糙米|紫米|燕麦/.test(x.dish.name) ? 20 : 0),
          );
          const gotSoup = pickMultipleFrom(
            (x) => x.effCat === '汤粥' && !isPureCarbPorridge(x.dish.name),
            '汤品',
            comboConfig.soup,
            (x) => (/豆腐|冬瓜|紫菜|蛋汤|蔬菜|罗宋/.test(x.dish.name) ? 15 : 0),
          );

          const requestedTotal = comboConfig.meat + comboConfig.veg + comboConfig.staple + comboConfig.soup;
          const shortages: string[] = [];
          if (gotMeat < comboConfig.meat) shortages.push(`荤菜${gotMeat}/${comboConfig.meat}`);
          if (gotVeg < comboConfig.veg) shortages.push(`素菜${gotVeg}/${comboConfig.veg}`);
          if (gotSoup < comboConfig.soup) shortages.push(`汤品${gotSoup}/${comboConfig.soup}`);
          if (comboConfig.staple > 0 && gotStaple === 0) {
            extraNote = '菜单未单列主食时，建议配半碗至一拳头杂粮饭或米饭';
          } else if (picks.length < requestedTotal && shortages.length > 0) {
            extraNote = `该餐符合条件的菜品略少（${shortages.join('、')}），已尽量配齐`;
          }
        }
      }

      const hasYellow = picks.some((p) => p.evaluation.level === 'yellow');
      const note =
        picks.length === 0
          ? '本餐可选菜品均触及避开条件，建议自备清淡餐食或改选其他餐次'
          : extraNote
            ? extraNote
            : hasYellow
              ? '已优先避开红灯菜品；含黄灯菜品请参考下方改良吃法'
              : '结构均衡且均为绿灯推荐菜品';

      return { meal, summaryTitle, dishes: picks, note };
    });

    return { day, meals };
  });
}

export interface FamilyDishComparisonRow {
  dish: MenuDish;
  byMember: Record<string, DishEvaluation>;
  consensusGreen: boolean;
}

export function compareMenuAcrossMembers(
  menu: WeeklyMenu,
  members: FamilyMember[],
  reports: HealthReport[],
): FamilyDishComparisonRow[] {
  const guidanceByMember = new Map<string, DietaryGuidance>();
  for (const m of members) {
    guidanceByMember.set(m.id, analyzeMemberHealth(m, reports));
  }

  return menu.dishes.map((dish) => {
    const byMember: Record<string, DishEvaluation> = {};
    let allGreen = true;
    for (const m of members) {
      const ev = evaluateDishForMember(dish, m, guidanceByMember.get(m.id)!);
      byMember[m.id] = ev;
      if (ev.level !== 'green') allGreen = false;
    }
    return {
      dish,
      byMember,
      consensusGreen: allGreen,
    };
  });
}

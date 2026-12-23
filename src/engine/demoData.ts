import { parseMenuTextLocal } from '@/engine/menuMatcher';
import { parseReportTextLocal } from '@/engine/reportParser';
import type { FamilyMember, HealthReport, WeeklyMenu } from '@/types/health';

export function buildDemoBundle(currentMember: FamilyMember): {
  membersToCreate: FamilyMember[];
  reports: HealthReport[];
  menu: WeeklyMenu;
} {
  const fatherMember: FamilyMember = {
    id: 'member-father-demo',
    name: '父亲',
    relation: 'parent',
    gender: 'male',
    birthYear: 1962,
    allergies: ['花生'],
    dislikes: ['香菜'],
    goals: ['平稳血糖', '控盐稳血压'],
    notes: '血压与空腹血糖偏高，忌重盐腌菜',
    createdAt: new Date().toISOString(),
  };

  const rep2024 = parseReportTextLocal(
    `2024-05-18 体检报告
血尿酸 442 μmol/L 208-428 ↑
甘油三酯 1.95 mmol/L 0.4-1.7 ↑
低密度脂蛋白胆固醇 3.45 mmol/L 0-3.37 ↑
空腹血糖 5.45 mmol/L 3.9-6.1
谷丙转氨酶 42 U/L 9-50
B超提示：轻度脂肪肝`,
    currentMember.gender,
  );

  const rep2025 = parseReportTextLocal(
    `2025-05-22 体检报告
血尿酸 488 μmol/L 208-428 ↑
甘油三酯 1.78 mmol/L 0.4-1.7 ↑
低密度脂蛋白胆固醇 3.22 mmol/L 0-3.37
空腹血糖 5.72 mmol/L 3.9-6.1
谷丙转氨酶 36 U/L 9-50
B超提示：轻度脂肪肝`,
    currentMember.gender,
  );

  const fatherRep2025 = parseReportTextLocal(
    `2025-06-10 体检报告
空腹血糖 6.65 mmol/L 3.9-6.1 ↑
糖化血红蛋白 6.4 % 4.0-6.0 ↑
血压 144/90 mmHg
总胆固醇 5.38 mmol/L 2.8-5.2 ↑
血尿酸 355 μmol/L 208-428`,
    'male',
  );

  const reports: HealthReport[] = [
    {
      id: `rep-demo-${currentMember.id}-2024`,
      memberId: currentMember.id,
      examDate: rep2024.examDate,
      examYear: 2024,
      hospital: '示例体检中心（2024）',
      sourceType: 'text',
      summaryFindings: rep2024.summaryFindings,
      readings: rep2024.readings,
      createdAt: new Date().toISOString(),
    },
    {
      id: `rep-demo-${currentMember.id}-2025`,
      memberId: currentMember.id,
      examDate: rep2025.examDate,
      examYear: 2025,
      hospital: '示例体检中心（2025）',
      sourceType: 'text',
      summaryFindings: rep2025.summaryFindings,
      readings: rep2025.readings,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'rep-demo-father-2025',
      memberId: fatherMember.id,
      examDate: fatherRep2025.examDate,
      examYear: 2025,
      hospital: '社区医院体检（2025）',
      sourceType: 'text',
      summaryFindings: fatherRep2025.summaryFindings,
      readings: fatherRep2025.readings,
      createdAt: new Date().toISOString(),
    },
  ];

  const menuText = `周一
早餐：全麦馒头、无糖豆浆、水煮蛋、清炒油麦菜
午餐：清蒸鲈鱼、红烧五花肉、蒜蓉西兰花、老火排骨汤、杂粮饭
晚餐：去皮鸡胸炒彩椒、干锅肥肠、清炒生菜、小米粥

周二
早餐：玉米、低脂牛奶、蒸蛋羹
午餐：白灼基围虾、糖醋排骨、凉拌黑木耳、冬瓜海带汤、米饭
晚餐：番茄炖牛腩、辣子鸡丁、白灼菜心、糙米饭

周三
早餐：杂粮包、燕麦粥、水煮蛋
午餐：青椒炒猪肝、清炖狮子头、清炒菠菜、紫菜蛋汤、杂粮饭
晚餐：香煎三文鱼、炸鸡排、蒜蓉空心菜、白粥`;

  const parsedMenu = parseMenuTextLocal(menuText, '本周食堂样例菜单');

  const menu: WeeklyMenu = {
    id: 'menu-demo-week',
    title: parsedMenu.title,
    weekLabel: '样例周（周一至周三）',
    sourceType: 'text',
    dishes: parsedMenu.dishes,
    createdAt: new Date().toISOString(),
  };

  return {
    membersToCreate: [fatherMember],
    reports,
    menu,
  };
}

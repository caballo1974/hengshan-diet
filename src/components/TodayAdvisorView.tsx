import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChefHat,
  CloudDownload,
  FileText,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Utensils,
} from 'lucide-react';
import {
  DEFAULT_MEAL_COMBO,
  generateDailyMealPlans,
  mergeMenusByLatestMeal,
} from '@/engine/menuMatcher';
import { StandardsNote } from '@/components/StandardsNote';
import type {
  DietaryGuidance,
  FamilyMember,
  HealthReport,
  MealComboConfig,
  TrafficLevel,
  WeekdayLabel,
  WeeklyMenu,
} from '@/types/health';

const COMBO_STORAGE_KEY = 'hd_meal_combo_v1';

const COMBO_PRESETS: Array<{ label: string; config: MealComboConfig }> = [
  { label: '1荤1素', config: { meat: 1, veg: 1, staple: 1, soup: 1 } },
  { label: '2荤2素', config: { meat: 2, veg: 2, staple: 1, soup: 1 } },
  { label: '3荤3素', config: { meat: 3, veg: 3, staple: 1, soup: 1 } },
];

function loadSavedCombo(): MealComboConfig {
  try {
    const raw = localStorage.getItem(COMBO_STORAGE_KEY);
    if (!raw) return DEFAULT_MEAL_COMBO;
    const p = JSON.parse(raw) as Partial<MealComboConfig>;
    return {
      meat: Math.min(4, Math.max(0, Number(p.meat ?? DEFAULT_MEAL_COMBO.meat))),
      veg: Math.min(4, Math.max(0, Number(p.veg ?? DEFAULT_MEAL_COMBO.veg))),
      staple: Math.min(2, Math.max(0, Number(p.staple ?? DEFAULT_MEAL_COMBO.staple))),
      soup: Math.min(2, Math.max(0, Number(p.soup ?? DEFAULT_MEAL_COMBO.soup))),
    };
  } catch {
    return DEFAULT_MEAL_COMBO;
  }
}

function formatComboLabel(c: MealComboConfig): string {
  const parts: string[] = [];
  if (c.meat > 0) parts.push(`${c.meat}荤`);
  if (c.veg > 0) parts.push(`${c.veg}素`);
  if (c.staple > 0) parts.push(`${c.staple}主食`);
  if (c.soup > 0) parts.push(`${c.soup}汤`);
  return parts.length > 0 ? parts.join('') : '自定义搭配';
}

interface TodayAdvisorViewProps {
  member: FamilyMember;
  reports: HealthReport[];
  guidance: DietaryGuidance;
  menus: WeeklyMenu[];
  onNavigate: (tab: 'today' | 'menu' | 'reports' | 'settings') => void;
  onLoadDemo: () => Promise<void>;
  loadingDemo: boolean;
  onSyncSharedMenus: () => Promise<string>;
  syncingMenus: boolean;
}

const WEEKDAY_ORDER: WeekdayLabel[] = ['周一', '周二', '周三', '周四', '周五', '周六', '周日', '通用'];

function getTodayWeekdayLabel(): WeekdayLabel {
  const day = new Date().getDay();
  const map: Record<number, WeekdayLabel> = {
    1: '周一',
    2: '周二',
    3: '周三',
    4: '周四',
    5: '周五',
    6: '周六',
    0: '周日',
  };
  return map[day] || '周一';
}

function trafficBadge(level: TrafficLevel) {
  if (level === 'green') {
    return {
      label: '推荐',
      className: 'bg-[var(--cd-success-soft)] text-success border border-success/30',
    };
  }
  if (level === 'yellow') {
    return {
      label: '适量',
      className: 'bg-[var(--cd-warning-soft)] text-warning border border-warning/30',
    };
  }
  return {
    label: '避开',
    className: 'bg-[var(--cd-danger-soft)] text-danger border border-danger/30',
  };
}

export function TodayAdvisorView({
  member,
  reports,
  guidance,
  menus,
  onNavigate,
  onLoadDemo,
  loadingDemo,
  onSyncSharedMenus,
  syncingMenus,
}: TodayAdvisorViewProps) {
  const [seedOffset, setSeedOffset] = useState(0);
  const [selectedDay, setSelectedDay] = useState<WeekdayLabel>(getTodayWeekdayLabel);
  const [comboConfig, setComboConfig] = useState<MealComboConfig>(loadSavedCombo);
  const [showComboEditor, setShowComboEditor] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');

  const updateCombo = (next: MealComboConfig) => {
    setComboConfig(next);
    try {
      localStorage.setItem(COMBO_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const { mergedMenu, sourceTitles } = useMemo(() => mergeMenusByLatestMeal(menus), [menus]);

  const plans = useMemo(() => {
    if (!mergedMenu) return [];
    return generateDailyMealPlans(mergedMenu, member, guidance, seedOffset, comboConfig);
  }, [mergedMenu, member, guidance, seedOffset, comboConfig]);

  const availableDays = useMemo(() => {
    return plans.map((p) => p.day).sort((a, b) => WEEKDAY_ORDER.indexOf(a) - WEEKDAY_ORDER.indexOf(b));
  }, [plans]);

  const activePlan = useMemo(() => {
    if (plans.length === 0) return undefined;
    return plans.find((p) => p.day === selectedDay) || plans[0];
  }, [plans, selectedDay]);

  const todayLabel = getTodayWeekdayLabel();
  const currentHour = new Date().getHours();

  const visibleMeals = useMemo(() => {
    if (!activePlan) return [];
    if (activePlan.day !== todayLabel) return activePlan.meals;
    return activePlan.meals.filter((m) => {
      if (m.meal === '早餐' && currentHour >= 9) return false;
      if (m.meal === '午餐' && currentHour >= 13) return false;
      return true;
    });
  }, [activePlan, todayLabel, currentHour]);

  const hiddenPastMealsCount = activePlan ? activePlan.meals.length - visibleMeals.length : 0;

  const memberReports = reports.filter((r) => r.memberId === member.id);
  const abnormalCount = guidance.trends.filter((t) => t.latest.flag !== 'normal').length;

  return (
    <div className="space-y-6">
      {/* Quiet Editorial Overview Header */}
      <section className="rounded-xl border border-border-hairline bg-surface p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wider text-ink-muted uppercase">
              健康饮食工作台 · {member.name}
            </p>
            <h1 className="mt-1 font-serif text-2xl font-medium tracking-tight text-ink sm:text-[28px]">
              {memberReports.length > 0
                ? `${member.name}的历年体检饮食与本周选菜建议`
                : `为${member.name}建立第一份健康饮食档案`}
            </h1>
            <p className="mt-1.5 text-sm text-ink-secondary">
              {guidance.activeRisks.length > 0
                ? `已综合历年 ${memberReports.length} 份体检记录，重点关注 ${guidance.activeRisks.map((r) => r.title).slice(0, 3).join('、')}。`
                : '导入历年体检报告与本周菜单后，将自动生成个性化红绿灯挑菜建议。'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {memberReports.length === 0 && !mergedMenu && (
              <button
                type="button"
                onClick={onLoadDemo}
                disabled={loadingDemo}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-border-strong bg-surface-subtle px-3.5 text-sm font-medium text-ink transition-colors hover:bg-border-hairline/50 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
                {loadingDemo ? '正在载入...' : '一键加载体验样例'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('menu')}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
            >
              <Utensils className="h-4 w-4" aria-hidden="true" />
              {mergedMenu ? '查看本周菜单匹配' : '导入本周菜单'}
            </button>
          </div>
        </div>

        {/* Hairline KPI Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-border-hairline pt-4 sm:grid-cols-4 sm:gap-0 sm:divide-x sm:divide-border-hairline">
          <div className="sm:pr-4">
            <div className="text-xs text-ink-muted">历年体检档案</div>
            <div className="mt-0.5 font-mono text-xl font-semibold text-ink tabular-nums">
              {memberReports.length} <span className="text-xs font-normal text-ink-muted">份</span>
            </div>
          </div>
          <div className="sm:px-4">
            <div className="text-xs text-ink-muted">需关注异常指标</div>
            <div className="mt-0.5 font-mono text-xl font-semibold text-ink tabular-nums">
              {abnormalCount} <span className="text-xs font-normal text-ink-muted">项</span>
            </div>
          </div>
          <div className="sm:px-4">
            <div className="text-xs text-ink-muted">活跃饮食干预维度</div>
            <div className="mt-0.5 font-mono text-xl font-semibold text-ink tabular-nums">
              {guidance.activeRisks.length} <span className="text-xs font-normal text-ink-muted">类</span>
            </div>
          </div>
          <div className="sm:pl-4">
            <div className="text-xs text-ink-muted">本周汇总菜单菜品</div>
            <div className="mt-0.5 font-mono text-xl font-semibold text-ink tabular-nums">
              {mergedMenu ? mergedMenu.dishes.length : 0}{' '}
              <span className="text-xs font-normal text-ink-muted">道</span>
            </div>
          </div>
        </div>
      </section>

      {/* Today's Smart Meal Pick */}
      <section className="rounded-xl border border-border-hairline bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CalendarDays className="h-5 w-5 text-accent" aria-hidden="true" />
            <div>
              <h2 className="font-serif text-lg font-medium text-ink">今日优选搭配方案</h2>
              <p className="text-xs text-ink-muted">
                {sourceTitles.length > 0
                  ? `来源：${sourceTitles.join(' / ')}`
                  : '尚未导入本周菜单'}
              </p>
            </div>
          </div>

          {mergedMenu && (
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-border-hairline bg-surface-subtle p-1">
                {availableDays.map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`min-h-[34px] flex-1 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors sm:flex-none ${
                      activePlan?.day === day
                        ? 'bg-surface text-ink shadow-xs border border-border-hairline'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {day}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowComboEditor((v) => !v)}
                  aria-expanded={showComboEditor}
                  className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors sm:flex-none ${
                    showComboEditor
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border-hairline bg-surface text-ink-secondary hover:text-ink'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatComboLabel(comboConfig)}
                </button>
                <button
                  type="button"
                  onClick={() => setSeedOffset((n) => n + 1)}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle sm:flex-none"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  换一换
                </button>
              </div>
            </div>
          )}
        </div>

        {showComboEditor && mergedMenu && (
          <div className="mt-3 space-y-3 rounded-lg border border-border-hairline bg-surface-subtle p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-ink">午 / 晚餐搭配数量设置（早餐自动均衡搭配）</span>
              <div className="flex flex-wrap gap-1.5">
                {COMBO_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => updateCombo(preset.config)}
                    className="min-h-[30px] rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-ink hover:bg-canvas"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {([
                { key: 'meat', label: '荤菜', max: 4 },
                { key: 'veg', label: '素菜', max: 4 },
                { key: 'staple', label: '主食', max: 2 },
                { key: 'soup', label: '汤品', max: 2 },
              ] as const).map(({ key, label, max }) => (
                <div
                  key={key}
                  className="flex items-center justify-between rounded-md border border-border-hairline bg-surface px-2.5 py-1.5"
                >
                  <span className="text-ink-secondary">{label}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`减少${label}`}
                      onClick={() =>
                        updateCombo({ ...comboConfig, [key]: Math.max(0, comboConfig[key] - 1) })
                      }
                      className="flex h-7 w-7 items-center justify-center rounded border border-border-hairline bg-canvas font-mono text-sm text-ink hover:bg-surface-subtle"
                    >
                      -
                    </button>
                    <span className="w-4 text-center font-mono font-semibold text-ink tabular-nums">
                      {comboConfig[key]}
                    </span>
                    <button
                      type="button"
                      aria-label={`增加${label}`}
                      onClick={() =>
                        updateCombo({ ...comboConfig, [key]: Math.min(max, comboConfig[key] + 1) })
                      }
                      className="flex h-7 w-7 items-center justify-center rounded border border-border-hairline bg-canvas font-mono text-sm text-ink hover:bg-surface-subtle"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!mergedMenu || !activePlan ? (
          <div className="mt-4 rounded-lg border border-dashed border-border-strong bg-surface-subtle p-6 text-center">
            <p className="text-sm text-ink-secondary">
              可直接在线获取已发布的本周共享菜单，或自行导入菜单截图/Excel/文字。
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                disabled={syncingMenus}
                onClick={async () => {
                  try {
                    const msg = await onSyncSharedMenus();
                    setSyncNotice(msg);
                  } catch (err) {
                    setSyncNotice(err instanceof Error ? err.message : '获取失败');
                  }
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-60"
              >
                <CloudDownload className="h-4 w-4" aria-hidden="true" />
                {syncingMenus ? '正在获取...' : '在线获取本周菜单'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('menu')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-canvas"
              >
                前往手动导入
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {syncNotice && <p className="mt-2.5 text-xs text-ink-secondary">{syncNotice}</p>}
          </div>
        ) : (
          <>
            {hiddenPastMealsCount > 0 && (
              <p className="mt-3 text-xs text-ink-muted">
                已按当前时间自动隐藏今日已过时段餐次（9:00 后隐藏早餐，13:00 后隐藏午餐；切换其他星期可查看全天）。
              </p>
            )}
            <div
              className={`mt-4 grid gap-4 ${
                visibleMeals.length === 1
                  ? 'md:grid-cols-1 max-w-md'
                  : visibleMeals.length === 2
                    ? 'md:grid-cols-2'
                    : 'md:grid-cols-3'
              }`}
            >
              {visibleMeals.map((mealPick) => (
              <div
                key={mealPick.meal}
                className="flex flex-col rounded-lg border border-border-hairline bg-canvas p-4"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline pb-2">
                  <div>
                    <span className="text-sm font-semibold text-ink">{mealPick.meal}</span>
                    {mealPick.summaryTitle && (
                      <div className="text-xs text-ink-muted">{mealPick.summaryTitle}</div>
                    )}
                  </div>
                  <span className="font-mono text-xs text-ink-muted tabular-nums">
                    {(() => {
                      const totalPrice = mealPick.dishes.reduce(
                        (sum, x) => sum + (x.dish.price ?? 0),
                        0,
                      );
                      const hasPrice = mealPick.dishes.some((x) => x.dish.price !== undefined);
                      return `${mealPick.dishes.length} 道推荐${hasPrice ? ` · 约 ¥${Number(totalPrice.toFixed(1))}` : ''}`;
                    })()}
                  </span>
                </div>
                {mealPick.dishes.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed border-border-hairline bg-surface p-4 text-center">
                    <p className="text-xs text-ink-muted">{mealPick.note}</p>
                    <button
                      type="button"
                      onClick={() => onNavigate('menu')}
                      className="mt-2.5 inline-flex min-h-[34px] items-center gap-1 rounded-md border border-border-strong bg-surface-subtle px-2.5 text-xs font-medium text-ink hover:bg-border-hairline/40"
                    >
                      去补充导入
                    </button>
                  </div>
                ) : (
                  <ul className="flex-1 space-y-2.5">
                    {mealPick.dishes.map(({ dish, evaluation, role }) => {
                      const badge = trafficBadge(evaluation.level);
                      return (
                        <li key={dish.id} className="rounded-md border border-border-hairline bg-surface p-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-sm font-medium text-ink">{dish.name}</span>
                              {dish.price !== undefined && (
                                <span className="ml-1.5 font-mono text-xs text-ink-secondary tabular-nums">
                                  ¥{dish.price}
                                </span>
                              )}
                              {role && (
                                <span className="ml-1.5 inline-block rounded bg-surface-subtle px-1.5 py-0.5 text-xs text-ink-secondary">
                                  {role}
                                </span>
                              )}
                            </div>
                            <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${badge.className}`}>
                              {badge.label}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                            {evaluation.tips[0] || evaluation.reasons[0]}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <p className="mt-3 border-t border-border-hairline pt-2 text-xs text-ink-muted">
                  {mealPick.note}
                </p>
              </div>
            ))}
            </div>
          </>
        )}
      </section>

      {/* Dietary Precautions Summary */}
      <section className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-border-hairline bg-surface p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-lg font-medium text-ink">体检饮食干预重点</h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              体检档案
            </button>
          </div>

          {guidance.activeRisks.length === 0 ? (
            <p className="mt-3 text-sm text-ink-secondary">
              {memberReports.length === 0
                ? '暂未导入体检报告。请点击“体检档案”上传 PDF 或拍照截图。'
                : '各项指标处于参考范围内，继续保持清淡均衡饮食即可。'}
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {guidance.activeRisks.map((risk) => (
                <div
                  key={risk.domain}
                  className="rounded-lg border border-border-hairline bg-surface-subtle p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink">{risk.title}</span>
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-medium ${
                        risk.severity === 'high'
                          ? 'bg-[var(--cd-danger-soft)] text-danger'
                          : 'bg-[var(--cd-warning-soft)] text-warning'
                      }`}
                    >
                      {risk.severity === 'high' ? '重点管理' : '日常注意'}
                    </span>
                  </div>
                  <ul className="mt-1.5 space-y-1 text-xs text-ink-secondary">
                    {risk.evidence.map((ev) => (
                      <li key={ev} className="font-mono tabular-nums">
                        · {ev}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {guidance.cookingHabits.length > 0 && (
            <div className="mt-4 border-t border-border-hairline pt-4">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink">
                <ChefHat className="h-4 w-4 text-domain" aria-hidden="true" />
                烹饪与进餐习惯建议
              </div>
              <ul className="space-y-1.5 text-xs leading-relaxed text-ink-secondary">
                {guidance.cookingHabits.map((h) => (
                  <li key={h}>· {h}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Red / Yellow / Green Food Lists */}
        <div className="rounded-xl border border-border-hairline bg-surface p-5 lg:col-span-7">
          <h2 className="font-serif text-lg font-medium text-ink">食材宜忌速查清单</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-border-hairline bg-canvas p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-success">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                建议优先多吃
              </div>
              <ul className="space-y-2.5 text-xs">
                {guidance.recommendedFoods.length === 0 ? (
                  <li className="text-ink-muted">深色绿叶菜、鱼禽蛋奶、全谷物</li>
                ) : (
                  guidance.recommendedFoods.slice(0, 5).map((f) => (
                    <li key={f.item}>
                      <div className="font-medium text-ink">{f.item}</div>
                      <div className="text-ink-secondary">{f.reason}</div>
                    </li>
                  ))
                )}
              </ul>
            </div>

            <div className="rounded-lg border border-border-hairline bg-canvas p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-warning">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                适量控制食用
              </div>
              <ul className="space-y-2.5 text-xs">
                {guidance.moderateFoods.length === 0 ? (
                  <li className="text-ink-muted">精白米面、常规瘦肉适量即可</li>
                ) : (
                  guidance.moderateFoods.slice(0, 5).map((f) => (
                    <li key={f.item}>
                      <div className="font-medium text-ink">{f.item}</div>
                      <div className="text-ink-secondary">{f.reason}</div>
                    </li>
                  ))
                )}
              </ul>
            </div>

            <div className="rounded-lg border border-border-hairline bg-canvas p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-danger">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                建议严格避开
              </div>
              <ul className="space-y-2.5 text-xs">
                {guidance.avoidFoods.length === 0 ? (
                  <li className="text-ink-muted">高糖饮料、油炸食品、重盐腌制</li>
                ) : (
                  guidance.avoidFoods.slice(0, 5).map((f) => (
                    <li key={f.item}>
                      <div className="font-medium text-ink">{f.item}</div>
                      <div className="text-ink-secondary">{f.reason}</div>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>
          <p className="mt-4 text-xs text-ink-muted">
            提示：本系统基于历年体检趋势与营养规则提供日常选餐参考，不能替代临床医生面诊或个体化营养处方。
          </p>
        </div>
      </section>

      <StandardsNote />
    </div>
  );
}

import { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  Download,
  FileSpreadsheet,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
import { api, fileToBase64DataUrl, IS_PAGES_MODE } from '@/api/client';
import { downloadSharedMenusJson } from '@/api/sharedMenu';
import { detectDocumentKind, extractDocumentText } from '@/engine/documentExtractor';
import { parseMenuPdfTable } from '@/engine/menuPdfParser';
import {
  compareMenuAcrossMembers,
  evaluateDishForMember,
  getEffectiveDishCategory,
  inferDishCategory,
  inferDishTags,
  mergeMenusByLatestMeal,
  parseMenuTextLocal,
} from '@/engine/menuMatcher';
import type {
  AiConfigView,
  DietaryGuidance,
  DishCategory,
  FamilyMember,
  HealthReport,
  MealSlot,
  MenuDish,
  TrafficLevel,
  WeekdayLabel,
  WeeklyMenu,
} from '@/types/health';

interface WeeklyMenuViewProps {
  member: FamilyMember;
  members: FamilyMember[];
  reports: HealthReport[];
  guidance: DietaryGuidance;
  menus: WeeklyMenu[];
  aiConfig: AiConfigView;
  onSyncSharedMenus: () => Promise<string>;
  syncingMenus: boolean;
  onSaveMenu: (menu: Partial<WeeklyMenu>) => Promise<WeeklyMenu>;
  onDeleteMenu: (id: string) => Promise<void>;
}

const WEEKDAYS: WeekdayLabel[] = ['周一', '周二', '周三', '周四', '周五', '周六', '周日', '通用'];
const MEALS: MealSlot[] = ['早餐', '午餐', '晚餐', '加餐'];
const DISH_CATEGORIES: DishCategory[] = ['主食', '荤菜', '素菜', '汤粥', '饮品小食'];

function levelBadge(level: TrafficLevel) {
  if (level === 'green') {
    return { text: '绿灯 · 推荐', cls: 'bg-[var(--cd-success-soft)] text-success border border-success/30' };
  }
  if (level === 'yellow') {
    return { text: '黄灯 · 适量', cls: 'bg-[var(--cd-warning-soft)] text-warning border border-warning/30' };
  }
  return { text: '红灯 · 避开', cls: 'bg-[var(--cd-danger-soft)] text-danger border border-danger/30' };
}

export function WeeklyMenuView({
  member,
  members,
  reports,
  guidance,
  menus,
  aiConfig,
  onSyncSharedMenus,
  syncingMenus,
  onSaveMenu,
  onDeleteMenu,
}: WeeklyMenuViewProps) {
  const [syncNotice, setSyncNotice] = useState('');
  const [showImporter, setShowImporter] = useState(menus.length === 0);
  const [menuTitle, setMenuTitle] = useState('本周食堂菜单');
  const [rawText, setRawText] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [draftDishes, setDraftDishes] = useState<MenuDish[]>([]);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [selectedMenuId, setSelectedMenuId] = useState<string>(menus.length > 1 ? '__merged__' : menus[0]?.id || '');
  const [dayFilter, setDayFilter] = useState<string>('全部');
  const [mealFilter, setMealFilter] = useState<string>('全部');
  const [levelFilter, setLevelFilter] = useState<'all' | TrafficLevel>('all');
  const [familyCompareMode, setFamilyCompareMode] = useState(false);
  const [expandedDishId, setExpandedDishId] = useState<string | null>(null);

  // Quick manual dish add inside draft
  const [newDishName, setNewDishName] = useState('');
  const [newDishDay, setNewDishDay] = useState<WeekdayLabel>('周一');
  const [newDishMeal, setNewDishMeal] = useState<MealSlot>('午餐');

  const { mergedMenu } = useMemo(() => mergeMenusByLatestMeal(menus), [menus]);

  const activeMenu = useMemo(() => {
    if (selectedMenuId === '__merged__' && menus.length > 1 && mergedMenu) {
      return mergedMenu;
    }
    return menus.find((m) => m.id === selectedMenuId) || mergedMenu || menus[0];
  }, [menus, selectedMenuId, mergedMenu]);

  const [detectedWeekLabel, setDetectedWeekLabel] = useState('');

  const handleUpdateSavedDishCategory = async (dishId: string, nextCategory: DishCategory) => {
    const owner = menus.find((m) => m.dishes.some((d) => d.id === dishId));
    if (!owner) return;
    const updatedDishes = owner.dishes.map((d) =>
      d.id === dishId ? { ...d, category: nextCategory, manualCategory: true } : d,
    );
    await onSaveMenu({ ...owner, dishes: updatedDishes });
  };

  const handleDocumentSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const cleanName = file.name.replace(/\.[^.]+$/, '').trim();
      const kind = detectDocumentKind(file);

      // Prefer coordinate-based multi-column table parser for weekly canteen PDFs
      if (kind === 'pdf') {
        const buf = await file.arrayBuffer();
        const tableParsed = await parseMenuPdfTable(buf, cleanName || menuTitle);
        if (tableParsed && tableParsed.dishes.length > 0) {
          setMenuTitle(tableParsed.title);
          setDetectedWeekLabel(tableParsed.weekLabel || '');
          setDraftDishes(tableParsed.dishes);
          setRawText('');
          return;
        }
      }

      const extracted = await extractDocumentText(file);
      if (extracted.isScannedPdf) {
        setErrorMsg(extracted.warning || '未检测到可选中文字，请上传图片并使用 AI 识别或粘贴文字。');
        return;
      }
      setRawText(extracted.text);
      const nextTitle = cleanName || menuTitle;
      const parsed = parseMenuTextLocal(extracted.text, nextTitle);
      setMenuTitle(parsed.title);
      setDetectedWeekLabel(parsed.detectedWeekLabel || '');
      setDraftDishes(parsed.dishes);
      if (parsed.dishes.length === 0) {
        setErrorMsg('已提取文档内容，但未自动拆出菜品，请检查文字格式后点「本地文字解析」。');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '文档读取失败');
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (detectDocumentKind(file)) {
      await handleDocumentSelect(e);
      return;
    }
    setErrorMsg('');
    try {
      const dataUrl = await fileToBase64DataUrl(file);
      setImagePreview(dataUrl);
      const uploaded = await api.uploadFile({
        fileName: file.name,
        mimeType: file.type,
        base64Data: dataUrl,
      });
      setAttachmentUrl(uploaded.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '图片上传失败');
    }
  };

  const handleLocalParse = () => {
    setErrorMsg('');
    const parsed = parseMenuTextLocal(rawText, menuTitle);
    if (parsed.dishes.length === 0) {
      setErrorMsg('未能从文字中拆出菜品，请确认菜名之间使用换行或逗号/顿号分隔。');
      return;
    }
    setMenuTitle(parsed.title);
    setDetectedWeekLabel(parsed.detectedWeekLabel || '');
    setDraftDishes(parsed.dishes);
  };

  const handleAiParse = async () => {
    setErrorMsg('');
    setParsing(true);
    try {
      const res = await api.extractMenuWithAi({
        text: rawText.trim() || undefined,
        imageDataUrls: imagePreview ? [imagePreview] : undefined,
      });
      const ext = res.extracted as {
        title?: string;
        dishes?: Array<{
          day?: string;
          meal?: string;
          name?: string;
          section?: string;
          price?: number | string;
          category?: string;
          ingredients?: string[];
        }>;
      };
      const mapped: MenuDish[] = (ext.dishes || [])
        .filter((d) => String(d?.name || '').trim())
        .map((d, idx) => {
          const name = String(d.name).trim();
          const day = WEEKDAYS.includes(d.day as WeekdayLabel) ? (d.day as WeekdayLabel) : '通用';
          const meal = MEALS.includes(d.meal as MealSlot) ? (d.meal as MealSlot) : '午餐';
          const category = (['主食', '荤菜', '素菜', '汤粥', '饮品小食'].includes(d.category || '')
            ? d.category
            : inferDishCategory(name)) as DishCategory;
          const ingredients = Array.isArray(d.ingredients) ? d.ingredients.map(String) : [];
          const priceNum = Number(d.price);
          const price = Number.isFinite(priceNum) && priceNum > 0 && priceNum < 200 ? priceNum : undefined;
          const section = String(d.section || '').trim() || undefined;
          return {
            id: `ai-dish-${Date.now()}-${idx}`,
            day,
            meal,
            name,
            category,
            section,
            price,
            ingredients,
            tags: inferDishTags(name, ingredients),
          };
        });
      if (mapped.length === 0) {
        throw new Error('AI 未识别出有效菜品，可尝试补充清晰图片或文本。');
      }
      if (ext.title) setMenuTitle(ext.title);
      setDraftDishes(mapped);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI 识别失败');
    } finally {
      setParsing(false);
    }
  };

  const handleAddDraftDish = () => {
    const clean = newDishName.trim();
    if (!clean) return;
    setDraftDishes((prev) => [
      ...prev,
      {
        id: `manual-dish-${Date.now()}`,
        day: newDishDay,
        meal: newDishMeal,
        name: clean,
        category: inferDishCategory(clean),
        ingredients: [],
        tags: inferDishTags(clean),
      },
    ]);
    setNewDishName('');
  };

  const handleSaveMenu = async () => {
    if (draftDishes.length === 0) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const saved = await onSaveMenu({
        title: menuTitle.trim() || '本周菜单',
        weekLabel: detectedWeekLabel || `${new Date().toISOString().slice(0, 10)} 导入`,
        sourceType: imagePreview ? 'image' : 'text',
        attachmentUrl: attachmentUrl || undefined,
        dishes: draftDishes,
      });
      setSelectedMenuId(saved.id);
      setDraftDishes([]);
      setRawText('');
      setDetectedWeekLabel('');
      setImagePreview('');
      setAttachmentUrl('');
      setShowImporter(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '保存菜单失败');
    } finally {
      setSaving(false);
    }
  };

  const evaluatedRows = useMemo(() => {
    if (!activeMenu) return [];
    return activeMenu.dishes
      .map((dish) => ({
        dish,
        evaluation: evaluateDishForMember(dish, member, guidance),
      }))
      .filter((row) => (dayFilter === '全部' ? true : row.dish.day === dayFilter))
      .filter((row) => (mealFilter === '全部' ? true : row.dish.meal === mealFilter))
      .filter((row) => (levelFilter === 'all' ? true : row.evaluation.level === levelFilter));
  }, [activeMenu, member, guidance, dayFilter, mealFilter, levelFilter]);

  const familyComparisonRows = useMemo(() => {
    if (!activeMenu || !familyCompareMode) return [];
    return compareMenuAcrossMembers(activeMenu, members, reports)
      .filter((row) => (dayFilter === '全部' ? true : row.dish.day === dayFilter))
      .filter((row) => (mealFilter === '全部' ? true : row.dish.meal === mealFilter));
  }, [activeMenu, familyCompareMode, members, reports, dayFilter, mealFilter]);

  const summaryCounts = useMemo(() => {
    if (!activeMenu) return { green: 0, yellow: 0, red: 0 };
    let green = 0;
    let yellow = 0;
    let red = 0;
    for (const dish of activeMenu.dishes) {
      const ev = evaluateDishForMember(dish, member, guidance);
      if (ev.level === 'green') green++;
      else if (ev.level === 'yellow') yellow++;
      else red++;
    }
    return { green, yellow, red };
  }, [activeMenu, member, guidance]);

  const availableDays = useMemo(() => {
    if (!activeMenu) return [];
    return WEEKDAYS.filter((d) => activeMenu.dishes.some((dish) => dish.day === d));
  }, [activeMenu]);

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-medium text-ink">本周菜单导入与红绿灯匹配</h1>
          <p className="text-sm text-ink-secondary">
            当前评估对象：<span className="font-medium text-ink">{member.name}</span>（支持微信截图拍照或文字粘贴）
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingMenus}
            onClick={async () => {
              setSyncNotice('');
              try {
                const msg = await onSyncSharedMenus();
                setSyncNotice(msg);
                setShowImporter(false);
              } catch (err) {
                setSyncNotice(err instanceof Error ? err.message : '获取失败');
              }
            }}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle disabled:opacity-60"
          >
            <CloudDownload className="h-4 w-4 text-domain" aria-hidden="true" />
            {syncingMenus ? '获取中...' : '在线获取本周菜单'}
          </button>
          <button
            type="button"
            onClick={() => setShowImporter((v) => !v)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {showImporter ? '收起导入面板' : '导入本周菜单'}
          </button>
        </div>
      </div>

      {syncNotice && (
        <div className="rounded-lg border border-border-hairline bg-surface-subtle px-3.5 py-2 text-xs text-ink-secondary">
          {syncNotice}
        </div>
      )}

      {/* Importer Panel */}
      {showImporter && (
        <section className="rounded-xl border border-border-hairline bg-surface p-5">
          <h2 className="font-serif text-lg font-medium text-ink">导入周菜单（手机拍照 / 截图 / 文字）</h2>
          <div className="mt-4 grid gap-5 lg:grid-cols-2">
            <div className="space-y-3">
              <div>
                <label htmlFor="menu-title-input" className="mb-1 block text-xs font-medium text-ink-secondary">
                  菜单标题
                </label>
                <input
                  id="menu-title-input"
                  value={menuTitle}
                  onChange={(e) => setMenuTitle(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border-hairline bg-canvas px-3 text-sm text-ink"
                  placeholder="例如：第 52 周公司食堂菜单"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                  方式 A：手机拍照或上传微信菜单截图
                </label>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface-subtle px-3.5 text-sm font-medium text-ink hover:bg-border-hairline/40">
                    <Camera className="h-4 w-4 text-accent" aria-hidden="true" />
                    拍照 / 选菜单图
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleImageSelect}
                      className="sr-only"
                    />
                  </label>
                  <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-border-hairline bg-surface px-3.5 text-sm text-ink-secondary hover:text-ink">
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    从相册/文件选择
                    <input type="file" accept="image/*" onChange={handleImageSelect} className="sr-only" />
                  </label>
                  <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-domain hover:bg-surface-subtle">
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                    导入 PDF/Excel/Word（免 API）
                    <input
                      type="file"
                      accept=".pdf,.xlsx,.xls,.csv,.docx,.txt,application/pdf"
                      onChange={handleDocumentSelect}
                      className="sr-only"
                    />
                  </label>
                </div>
                {imagePreview && (
                  <div className="mt-2.5 overflow-hidden rounded-lg border border-border-hairline bg-canvas p-2">
                    <img src={imagePreview} alt="待识别菜单预览" className="max-h-48 w-full object-contain" />
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="menu-raw-text" className="mb-1 block text-xs font-medium text-ink-secondary">
                  方式 B：直接粘贴微信群或文档里的文字菜单
                </label>
                <textarea
                  id="menu-raw-text"
                  rows={6}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder={'示例：\n周一\n午餐：清蒸鲈鱼、红烧肉、蒜蓉西兰花、老火排骨汤、杂粮饭\n晚餐：白灼菜心、干锅肥肠、小米粥'}
                  className="w-full rounded-lg border border-border-hairline bg-canvas p-3 text-sm text-ink"
                />
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-danger/40 bg-[var(--cd-danger-soft)] px-3 py-2 text-xs text-danger">
                  {errorMsg}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleLocalParse}
                  disabled={!rawText.trim()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-ink hover:bg-surface-subtle disabled:opacity-50"
                >
                  <Wand2 className="h-4 w-4 text-domain" aria-hidden="true" />
                  本地文字解析
                </button>
                <button
                  type="button"
                  onClick={handleAiParse}
                  disabled={parsing || (!rawText.trim() && !imagePreview)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {parsing ? 'AI 正在识别...' : aiConfig.enabled ? 'AI 智能识图/整理' : 'AI 识别（需先在设置开启）'}
                </button>
              </div>
            </div>

            {/* Draft Review Column */}
            <div className="flex flex-col rounded-lg border border-border-hairline bg-canvas p-4">
              <div className="flex items-center justify-between border-b border-border-hairline pb-2.5">
                <span className="text-sm font-semibold text-ink">
                  待确认菜品清单（{draftDishes.length} 道）
                </span>
                {draftDishes.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSaveMenu}
                    disabled={saving}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-success px-3 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    {saving ? '保存中...' : '确认保存到本周菜单'}
                  </button>
                )}
              </div>

              {/* Manual quick add row */}
              <div className="mt-3 flex flex-wrap gap-2">
                <select
                  aria-label="菜品星期"
                  value={newDishDay}
                  onChange={(e) => setNewDishDay(e.target.value as WeekdayLabel)}
                  className="h-9 rounded-md border border-border-hairline bg-surface px-2 text-xs text-ink"
                >
                  {WEEKDAYS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                <select
                  aria-label="菜品餐次"
                  value={newDishMeal}
                  onChange={(e) => setNewDishMeal(e.target.value as MealSlot)}
                  className="h-9 rounded-md border border-border-hairline bg-surface px-2 text-xs text-ink"
                >
                  {MEALS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                <input
                  value={newDishName}
                  onChange={(e) => setNewDishName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddDraftDish()}
                  placeholder="手动补加菜名后回车"
                  className="h-9 flex-1 min-w-[130px] rounded-md border border-border-hairline bg-surface px-2.5 text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={handleAddDraftDish}
                  className="inline-flex h-9 items-center rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-ink hover:bg-surface-subtle"
                >
                  添加
                </button>
              </div>

              <div className="mt-3 max-h-[290px] flex-1 space-y-1.5 overflow-y-auto pr-1">
                {draftDishes.length === 0 ? (
                  <div className="py-10 text-center text-xs text-ink-muted">
                    在左侧点击「本地文字解析」或「AI 智能识图/整理」，或上方手动补加菜品。
                  </div>
                ) : (
                  draftDishes.map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-border-hairline bg-surface px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-medium text-ink">{d.name}</span>
                        {d.price !== undefined && (
                          <span className="ml-1.5 font-mono text-ink-secondary tabular-nums">¥{d.price}</span>
                        )}
                        <span className="ml-2 text-ink-muted">
                          {d.day} · {d.meal}{d.section ? ` · ${d.section}` : ''}
                        </span>
                      </div>
                      <select
                        aria-label={`${d.name} 分类`}
                        value={d.category}
                        onChange={(e) => {
                          const nextCat = e.target.value as DishCategory;
                          setDraftDishes((prev) =>
                            prev.map((x) =>
                              x.id === d.id ? { ...x, category: nextCat, manualCategory: true } : x,
                            ),
                          );
                        }}
                        className="h-7 rounded border border-border-hairline bg-canvas px-1.5 text-xs text-ink"
                      >
                        {DISH_CATEGORIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        aria-label={`移除 ${d.name}`}
                        onClick={() => setDraftDishes((prev) => prev.filter((x) => x.id !== d.id))}
                        className="rounded p-1 text-ink-muted hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Active Menu Workbench */}
      {activeMenu && (
        <section className="space-y-4 rounded-xl border border-border-hairline bg-surface p-5">
          {/* Menu Selector + Counts */}
          <div className="flex flex-col gap-3 border-b border-border-hairline pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="切换已保存的周菜单"
                value={activeMenu.id}
                onChange={(e) => setSelectedMenuId(e.target.value)}
                className="h-10 max-w-full rounded-lg border border-border-strong bg-canvas px-3 text-sm font-medium text-ink"
              >
                {menus.length > 1 && mergedMenu && (
                  <option value="__merged__">
                    汇总查看：早/中/晚最新菜单（{mergedMenu.dishes.length}道）
                  </option>
                )}
                {menus.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}（{m.dishes.length}道）
                  </option>
                ))}
              </select>
              {activeMenu.id !== '__merged__' && (
                <button
                  type="button"
                  onClick={() => onDeleteMenu(activeMenu.id)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-border-hairline px-2.5 text-xs text-ink-muted hover:border-danger/40 hover:text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  删除菜单
                </button>
              )}
              {!IS_PAGES_MODE && menus.length > 0 && (
                <button
                  type="button"
                  onClick={() => downloadSharedMenusJson(menus)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-border-strong bg-surface-subtle px-2.5 text-xs font-medium text-domain hover:bg-border-hairline/40"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  导出 latest.json
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-md bg-[var(--cd-success-soft)] px-2.5 py-1 font-medium text-success tabular-nums">
                推荐 {summaryCounts.green}
              </span>
              <span className="rounded-md bg-[var(--cd-warning-soft)] px-2.5 py-1 font-medium text-warning tabular-nums">
                适量 {summaryCounts.yellow}
              </span>
              <span className="rounded-md bg-[var(--cd-danger-soft)] px-2.5 py-1 font-medium text-danger tabular-nums">
                避开 {summaryCounts.red}
              </span>
              {members.length > 1 && (
                <button
                  type="button"
                  onClick={() => setFamilyCompareMode((v) => !v)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                    familyCompareMode
                      ? 'border-domain bg-domain text-white'
                      : 'border-border-strong bg-surface-subtle text-ink hover:bg-border-hairline/40'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  {familyCompareMode ? '退出家人同桌对比' : '家人同桌对比'}
                </button>
              )}
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-border-hairline bg-surface-subtle p-1">
              {['全部', ...availableDays].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDayFilter(d)}
                  className={`min-h-[34px] whitespace-nowrap rounded-md px-3 text-xs font-medium ${
                    dayFilter === d ? 'bg-surface text-ink border border-border-hairline' : 'text-ink-secondary'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-border-hairline bg-surface-subtle p-1">
              {['全部', '早餐', '午餐', '晚餐'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMealFilter(m)}
                  className={`min-h-[34px] whitespace-nowrap rounded-md px-2.5 text-xs font-medium ${
                    mealFilter === m ? 'bg-surface text-ink border border-border-hairline' : 'text-ink-secondary'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {!familyCompareMode && (
              <div className="flex items-center gap-1 rounded-lg border border-border-hairline bg-surface-subtle p-1">
                {[
                  { id: 'all', label: '全部等级' },
                  { id: 'green', label: '仅看推荐' },
                  { id: 'yellow', label: '仅看适量' },
                  { id: 'red', label: '仅看避开' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLevelFilter(opt.id as 'all' | TrafficLevel)}
                    className={`min-h-[34px] rounded-md px-2.5 text-xs font-medium ${
                      levelFilter === opt.id
                        ? 'bg-surface text-ink border border-border-hairline'
                        : 'text-ink-secondary'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Single-Member List vs Family Table Comparison */}
          {familyCompareMode ? (
            <div className="overflow-x-auto rounded-lg border border-border-hairline">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border-hairline bg-surface-subtle text-ink-secondary">
                    <th className="px-3 py-2.5 font-medium">菜品</th>
                    <th className="px-3 py-2.5 font-medium">时段</th>
                    {members.map((m) => (
                      <th key={m.id} className="px-3 py-2.5 font-medium">
                        {m.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {familyComparisonRows.map((row) => (
                    <tr key={row.dish.id} className="hover:bg-surface-subtle/50">
                      <td className="px-3 py-2.5 font-medium text-ink">
                        {row.dish.name}
                        {row.consensusGreen && (
                          <span className="ml-2 rounded bg-[var(--cd-success-soft)] px-1.5 py-0.5 text-xs text-success">
                            全家适宜
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-ink-muted">
                        {row.dish.day} {row.dish.meal}
                      </td>
                      {members.map((m) => {
                        const ev = row.byMember[m.id];
                        const badge = levelBadge(ev.level);
                        return (
                          <td key={m.id} className="px-3 py-2.5 align-top">
                            <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${badge.cls}`}>
                              {badge.text}
                            </span>
                            <div className="mt-1 text-ink-secondary">{ev.tips[0] || ev.reasons[0]}</div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {evaluatedRows.map(({ dish, evaluation }) => {
                const badge = levelBadge(evaluation.level);
                const isOpen = expandedDishId === dish.id;
                return (
                  <div
                    key={dish.id}
                    className="rounded-lg border border-border-hairline bg-canvas p-3.5 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-ink">{dish.name}</span>
                          {dish.price !== undefined && (
                            <span className="font-mono text-xs text-ink-secondary tabular-nums">
                              ¥{dish.price}
                            </span>
                          )}
                          <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-xs text-ink-muted">
                            {dish.day} · {dish.meal}{dish.section ? ` · ${dish.section}` : ''}
                          </span>
                          <select
                            aria-label={`修改 ${dish.name} 分类`}
                            value={getEffectiveDishCategory(dish)}
                            onChange={(e) =>
                              handleUpdateSavedDishCategory(dish.id, e.target.value as DishCategory)
                            }
                            className="h-6 rounded border border-border-hairline bg-surface px-1.5 text-xs text-ink-secondary hover:text-ink"
                          >
                            {DISH_CATEGORIES.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                          {evaluation.reasons[0]}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${badge.cls}`}>
                        {badge.text}
                      </span>
                    </div>

                    {(evaluation.tips.length > 0 || evaluation.triggeredIndicators.length > 0) && (
                      <div className="mt-2.5 border-t border-border-hairline pt-2">
                        <button
                          type="button"
                          onClick={() => setExpandedDishId(isOpen ? null : dish.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-domain hover:underline"
                        >
                          {isOpen ? '收起吃法与体检依据' : '查看吃法建议与体检依据'}
                          {isOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>

                        {isOpen && (
                          <div className="mt-2 space-y-1.5 text-xs text-ink-secondary">
                            {evaluation.tips.length > 0 && (
                              <div>
                                <span className="font-medium text-ink">吃法建议：</span>
                                {evaluation.tips.join('；')}
                              </div>
                            )}
                            {evaluation.triggeredIndicators.length > 0 && (
                              <div className="font-mono text-ink-muted tabular-nums">
                                <span className="font-sans font-medium text-ink">关联指标：</span>
                                {evaluation.triggeredIndicators.join('；')}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

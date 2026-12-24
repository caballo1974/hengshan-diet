import { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  FileHeart,
  Moon,
  Settings,
  Sun,
  UserCheck,
  UtensilsCrossed,
} from 'lucide-react';
import { api } from '@/api/client';
import { fetchSharedMenus } from '@/api/sharedMenu';
import { HealthReportsView } from '@/components/HealthReportsView';
import { IosInstallBanner } from '@/components/IosInstallBanner';
import { SettingsView } from '@/components/SettingsView';
import { TodayAdvisorView } from '@/components/TodayAdvisorView';
import { WeeklyMenuView } from '@/components/WeeklyMenuView';
import { analyzeMemberHealth } from '@/engine/analyzer';
import { buildDemoBundle } from '@/engine/demoData';
import { pruneExpiredMenus } from '@/engine/menuExpiry';
import type { AppDatabase, ServerInfo } from '@/types/health';

type TabKey = 'today' | 'menu' | 'reports' | 'settings';
type FontScale = 'normal' | 'large' | 'xlarge';

const FONT_SCALE_PX: Record<FontScale, string> = {
  normal: '15px',
  large: '17px',
  xlarge: '19px',
};

const FONT_SCALE_LABEL: Record<FontScale, string> = {
  normal: 'A',
  large: 'A+',
  xlarge: 'A++',
};

const NEXT_FONT_SCALE: Record<FontScale, FontScale> = {
  normal: 'large',
  large: 'xlarge',
  xlarge: 'normal',
};

export function App() {
  const [tab, setTab] = useState<TabKey>('today');
  const [db, setDb] = useState<AppDatabase | null>(null);
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [isExternalPort, setIsExternalPort] = useState(false);
  const [activeMemberId, setActiveMemberId] = useState<string>(() => {
    return localStorage.getItem('hd_active_member_id') || '';
  });
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    return (localStorage.getItem('hd_theme') as 'light' | 'dark') || 'light';
  });
  const [fontScale, setFontScale] = useState<FontScale>(() => {
    const saved = localStorage.getItem('hd_font_scale');
    return saved === 'large' || saved === 'xlarge' ? saved : 'normal';
  });
  const [loading, setLoading] = useState(true);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [syncingMenus, setSyncingMenus] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [prunedNotice, setPrunedNotice] = useState('');

  const handleSyncSharedMenus = async (): Promise<string> => {
    setSyncingMenus(true);
    try {
      const payload = await fetchSharedMenus();
      if (payload.menus.length === 0) {
        return '仓库暂未发布本周有效菜单，请稍后再试或自行手动导入本周菜单';
      }
      const existing = db?.menus || [];
      let totalDishes = 0;
      let latestDb = db;
      for (const incoming of payload.menus) {
        // Deduplicate by shared ID or exact title so tapping twice updates instead of duplicating
        const matched = existing.find((m) => m.id === incoming.id || m.title === incoming.title);
        const res = await api.saveMenu({
          ...incoming,
          id: matched ? matched.id : incoming.id,
        });
        latestDb = res.db;
        totalDishes += incoming.dishes.length;
      }
      if (latestDb) setDb(latestDb);
      return `已同步 ${payload.menus.length} 份共享菜单（共 ${totalDishes} 道菜）`;
    } finally {
      setSyncingMenus(false);
    }
  };

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('hd_theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.style.fontSize = FONT_SCALE_PX[fontScale];
    localStorage.setItem('hd_font_scale', fontScale);
  }, [fontScale]);

  useEffect(() => {
    let mounted = true;
    api
      .bootstrap()
      .then(async (res) => {
        if (!mounted) return;
        const { activeMenus, expiredMenus } = pruneExpiredMenus(res.db.menus);
        let nextDb = res.db;
        if (expiredMenus.length > 0) {
          for (const em of expiredMenus) {
            try {
              const delRes = await api.deleteMenu(em.id);
              nextDb = delRes.db;
            } catch {
              // ignore individual delete error
            }
          }
          nextDb = { ...nextDb, menus: activeMenus };
          if (mounted) {
            setPrunedNotice(`已自动清理 ${expiredMenus.length} 份过期周菜单`);
          }
        }
        setDb(nextDb);
        setServerInfo(res.serverInfo);
        setIsExternalPort(res.isExternalPort);
        const firstId = nextDb.members[0]?.id || '';
        setActiveMemberId((prev) =>
          nextDb.members.some((m) => m.id === prev) ? prev : firstId,
        );
      })
      .catch((err) => {
        if (!mounted) return;
        setLoadError(err instanceof Error ? err.message : '加载数据失败');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (activeMemberId) {
      localStorage.setItem('hd_active_member_id', activeMemberId);
    }
  }, [activeMemberId]);

  const activeMember = useMemo(() => {
    if (!db) return null;
    return db.members.find((m) => m.id === activeMemberId) || db.members[0] || null;
  }, [db, activeMemberId]);

  const guidance = useMemo(() => {
    if (!db || !activeMember) return null;
    return analyzeMemberHealth(activeMember, db.reports);
  }, [db, activeMember]);

  const handleLoadDemo = async () => {
    if (!activeMember) return;
    setLoadingDemo(true);
    try {
      const demo = buildDemoBundle(activeMember);
      for (const m of demo.membersToCreate) {
        await api.saveMember(m);
      }
      for (const r of demo.reports) {
        await api.saveReport(r);
      }
      const menuRes = await api.saveMenu(demo.menu);
      setDb(menuRes.db);
    } finally {
      setLoadingDemo(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-ink-secondary">
        正在加载健康饮食档案...
      </div>
    );
  }

  if (loadError || !db || !activeMember || !guidance || !serverInfo) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
        <div className="max-w-md rounded-xl border border-border-hairline bg-surface p-6 text-center">
          <p className="text-sm text-danger">{loadError || '服务暂不可用'}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 inline-flex min-h-[40px] items-center rounded-lg bg-accent px-4 text-sm font-medium text-white"
          >
            重新加载
          </button>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: TabKey; label: string; icon: typeof CalendarCheck }> = [
    { id: 'today', label: '选菜建议', icon: CalendarCheck },
    { id: 'menu', label: '本周菜单', icon: UtensilsCrossed },
    { id: 'reports', label: '体检档案', icon: FileHeart },
    { id: 'settings', label: '成员与设置', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-canvas text-ink pb-20 md:pb-10">
      {/* Quiet Editorial Top Bar (56px) */}
      <header className="sticky top-0 z-30 border-b border-border-hairline bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-hairline bg-surface-subtle text-accent">
              <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <div className="font-serif text-base font-semibold tracking-tight text-ink">
                衡膳
              </div>
              <div className="hidden text-xs text-ink-muted sm:block">
                家庭体检饮食与选菜助手
              </div>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav
            aria-label="主导航"
            className="hidden items-center gap-1 rounded-lg border border-border-hairline bg-surface-subtle p-1 md:flex"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors ${
                    active
                      ? 'border border-border-hairline bg-surface text-ink'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Member Switcher + Theme Toggle */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-border-hairline bg-surface-subtle px-2.5 py-1">
              <UserCheck className="h-3.5 w-3.5 text-domain" aria-hidden="true" />
              <select
                aria-label="切换家庭成员"
                value={activeMember.id}
                onChange={(e) => setActiveMemberId(e.target.value)}
                className="bg-transparent text-xs font-medium text-ink outline-none"
              >
                {db.members.map((m) => (
                  <option key={m.id} value={m.id} className="bg-surface text-ink">
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setFontScale((s) => NEXT_FONT_SCALE[s])}
              aria-label={`切换字号大小（当前 ${FONT_SCALE_LABEL[fontScale]}）`}
              title={`切换字号（标准 / 大号 / 超大）`}
              className="inline-flex h-9 min-w-[36px] items-center justify-center rounded-lg border border-border-hairline bg-surface px-2 font-mono text-xs font-semibold text-ink-secondary hover:text-ink"
            >
              {FONT_SCALE_LABEL[fontScale]}
            </button>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              aria-label={theme === 'light' ? '切换到深色模式' : '切换到浅色模式'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border-hairline bg-surface text-ink-secondary hover:text-ink"
            >
              {theme === 'light' ? (
                <Moon className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Sun className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-7">
        <IosInstallBanner />
        {prunedNotice && (
          <div className="mb-4 flex items-center justify-between rounded-lg border border-border-hairline bg-surface-subtle px-3.5 py-2 text-xs text-ink-secondary">
            <span>{prunedNotice}</span>
            <button
              type="button"
              onClick={() => setPrunedNotice('')}
              className="font-medium text-ink hover:underline"
            >
              知道了
            </button>
          </div>
        )}
        {tab === 'today' && (
          <TodayAdvisorView
            member={activeMember}
            reports={db.reports}
            guidance={guidance}
            menus={db.menus}
            onNavigate={setTab}
            onLoadDemo={handleLoadDemo}
            loadingDemo={loadingDemo}
            onSyncSharedMenus={handleSyncSharedMenus}
            syncingMenus={syncingMenus}
          />
        )}

        {tab === 'menu' && (
          <WeeklyMenuView
            member={activeMember}
            members={db.members}
            reports={db.reports}
            guidance={guidance}
            menus={db.menus}
            aiConfig={db.aiConfig}
            onSyncSharedMenus={handleSyncSharedMenus}
            syncingMenus={syncingMenus}
            onSaveMenu={async (menu) => {
              const res = await api.saveMenu(menu);
              setDb(res.db);
              return res.menu;
            }}
            onDeleteMenu={async (id) => {
              const res = await api.deleteMenu(id);
              setDb(res.db);
            }}
          />
        )}

        {tab === 'reports' && (
          <HealthReportsView
            member={activeMember}
            reports={db.reports}
            guidance={guidance}
            aiConfig={db.aiConfig}
            onSaveReport={async (rep) => {
              const res = await api.saveReport(rep);
              setDb(res.db);
              return res.report;
            }}
            onDeleteReport={async (id) => {
              const res = await api.deleteReport(id);
              setDb(res.db);
            }}
          />
        )}

        {tab === 'settings' && (
          <SettingsView
            members={db.members}
            activeMemberId={activeMember.id}
            aiConfig={db.aiConfig}
            serverInfo={serverInfo}
            isExternalPort={isExternalPort}
            onSelectMember={setActiveMemberId}
            onSaveMember={async (m) => {
              const res = await api.saveMember(m);
              setDb(res.db);
              return res.member;
            }}
            onDeleteMember={async (id) => {
              const res = await api.deleteMember(id);
              setDb(res.db);
            }}
            onSaveAiConfig={async (cfg) => {
              const res = await api.saveAiConfig(cfg);
              setDb(res.db);
            }}
            onUpdateServerInfo={async (payload) => {
              const updated = await api.updateServerInfo(payload);
              setServerInfo(updated);
            }}
            onImportBackup={async (data) => {
              const res = await api.importBackup(data);
              setDb(res.db);
            }}
          />
        )}
      </main>

      <footer className="mx-auto max-w-6xl px-4 pb-6 pt-2 text-center text-xs text-ink-muted sm:px-6">
        © 2026 小明和小丽 · 衡膳
      </footer>

      {/* Mobile Bottom Navigation Bar (<= 768px) */}
      <nav
        aria-label="移动端底部导航"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border-hairline bg-surface/95 backdrop-blur-sm md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="grid grid-cols-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-xs font-medium ${
                  active ? 'text-accent' : 'text-ink-secondary'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
export default App;

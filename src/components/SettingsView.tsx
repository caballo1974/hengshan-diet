import { useState } from 'react';
import {
  Check,
  Download,
  KeyRound,
  Plus,
  Server,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { api, IS_PAGES_MODE } from '@/api/client';
import type { AiConfigView, FamilyMember, Gender, RelationType, ServerInfo } from '@/types/health';

interface SettingsViewProps {
  members: FamilyMember[];
  activeMemberId: string;
  aiConfig: AiConfigView;
  serverInfo: ServerInfo;
  isExternalPort: boolean;
  onSelectMember: (id: string) => void;
  onSaveMember: (member: Partial<FamilyMember>) => Promise<FamilyMember>;
  onDeleteMember: (id: string) => Promise<void>;
  onSaveAiConfig: (cfg: {
    enabled: boolean;
    provider: 'openai_compat' | 'gemini' | 'ollama';
    baseUrl: string;
    model: string;
    visionEnabled: boolean;
    apiKey: string;
  }) => Promise<void>;
  onUpdateServerInfo: (payload: {
    accessPassword?: string;
    localBypass?: boolean;
    lanBypass?: boolean;
  }) => Promise<void>;
  onImportBackup: (data: unknown) => Promise<void>;
}

const GOAL_PRESETS = ['低嘌呤控尿酸', '平稳血糖', '降血脂清淡', '低盐稳血压', '减脂减重', '养胃护肝'];

const AI_PRESETS = [
  {
    label: 'DeepSeek',
    provider: 'openai_compat' as const,
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  {
    label: '通义千问 VL',
    provider: 'openai_compat' as const,
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-vl-plus',
  },
  {
    label: 'Kimi (Moonshot)',
    provider: 'openai_compat' as const,
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k-vision-preview',
  },
  {
    label: 'OpenAI',
    provider: 'openai_compat' as const,
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  {
    label: 'Gemini',
    provider: 'gemini' as const,
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
  },
  {
    label: '本地 Ollama',
    provider: 'ollama' as const,
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5vl:7b',
  },
];

export function SettingsView({
  members,
  activeMemberId,
  aiConfig,
  serverInfo,
  isExternalPort,
  onSelectMember,
  onSaveMember,
  onDeleteMember,
  onSaveAiConfig,
  onUpdateServerInfo,
  onImportBackup,
}: SettingsViewProps) {
  // Member editor state
  const [editingMember, setEditingMember] = useState<FamilyMember | null>(
    members.find((m) => m.id === activeMemberId) || members[0] || null,
  );
  const [memberName, setMemberName] = useState(editingMember?.name || '');
  const [relation, setRelation] = useState<RelationType>(editingMember?.relation || 'self');
  const [gender, setGender] = useState<Gender>(editingMember?.gender || 'male');
  const [birthYear, setBirthYear] = useState(String(editingMember?.birthYear || 1990));
  const [allergiesText, setAllergiesText] = useState((editingMember?.allergies || []).join('、'));
  const [dislikesText, setDislikesText] = useState((editingMember?.dislikes || []).join('、'));
  const [goals, setGoals] = useState<string[]>(editingMember?.goals || []);
  const [memberSavedMsg, setMemberSavedMsg] = useState('');

  // AI config state
  const [aiEnabled, setAiEnabled] = useState(aiConfig.enabled);
  const [aiProvider, setAiProvider] = useState<'openai_compat' | 'gemini' | 'ollama'>(aiConfig.provider);
  const [aiBaseUrl, setAiBaseUrl] = useState(aiConfig.baseUrl);
  const [aiModel, setAiModel] = useState(aiConfig.model);
  const [aiKey, setAiKey] = useState(aiConfig.hasApiKey ? '__KEEP__' : '');
  const [aiStatusMsg, setAiStatusMsg] = useState('');
  const [testingAi, setTestingAi] = useState(false);

  // Server security state
  const [newPassword, setNewPassword] = useState(serverInfo.accessPassword);
  const [localBypass, setLocalBypass] = useState(serverInfo.localBypass);
  const [lanBypass, setLanBypass] = useState(serverInfo.lanBypass);
  const [serverMsg, setServerMsg] = useState('');

  const loadMemberIntoEditor = (m: FamilyMember | null) => {
    setEditingMember(m);
    if (m) {
      setMemberName(m.name);
      setRelation(m.relation);
      setGender(m.gender);
      setBirthYear(String(m.birthYear));
      setAllergiesText(m.allergies.join('、'));
      setDislikesText(m.dislikes.join('、'));
      setGoals(m.goals);
    } else {
      setMemberName('');
      setRelation('family');
      setGender('male');
      setBirthYear('1990');
      setAllergiesText('');
      setDislikesText('');
      setGoals([]);
    }
    setMemberSavedMsg('');
  };

  const splitChips = (text: string) =>
    text
      .split(/[、，,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSaveMemberForm = async () => {
    if (!memberName.trim()) return;
    const saved = await onSaveMember({
      id: editingMember?.id,
      name: memberName.trim(),
      relation,
      gender,
      birthYear: Number(birthYear) || 1990,
      allergies: splitChips(allergiesText),
      dislikes: splitChips(dislikesText),
      goals,
    });
    loadMemberIntoEditor(saved);
    onSelectMember(saved.id);
    setMemberSavedMsg('成员档案已保存');
  };

  const handleSaveAi = async (forceEnable = false) => {
    setAiStatusMsg('');
    const hasUsableKey = aiProvider === 'ollama' || Boolean(aiKey.trim());
    const nextEnabled = forceEnable || (aiEnabled ? true : hasUsableKey && aiKey !== '__KEEP__');
    if (nextEnabled !== aiEnabled) {
      setAiEnabled(nextEnabled);
    }
    await onSaveAiConfig({
      enabled: nextEnabled,
      provider: aiProvider,
      baseUrl: aiBaseUrl,
      model: aiModel,
      visionEnabled: true,
      apiKey: aiKey,
    });
    setAiStatusMsg(nextEnabled ? '大模型接口配置已保存并启用' : '大模型接口配置已保存（未启用）');
  };

  const handleTestAi = async () => {
    setTestingAi(true);
    setAiStatusMsg('');
    try {
      await handleSaveAi(true);
      await api.testAiConnection();
      setAiStatusMsg('连通性测试成功，模型接口响应正常。');
    } catch (err) {
      setAiStatusMsg(err instanceof Error ? `测试失败：${err.message}` : '连通性测试失败');
    } finally {
      setTestingAi(false);
    }
  };

  const handleSaveServerSecurity = async () => {
    setServerMsg('');
    try {
      await onUpdateServerInfo({
        accessPassword: newPassword,
        localBypass,
        lanBypass,
      });
      setServerMsg('访问安全配置已保存');
    } catch (err) {
      setServerMsg(err instanceof Error ? err.message : '保存失败');
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = JSON.parse(text);
    await onImportBackup(parsed);
    setServerMsg('备份数据已导入并合并');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-medium text-ink">家庭成员、AI 模型与手机端同步设置</h1>
        <p className="text-sm text-ink-secondary">
          管理个人与家人禁忌标签、配置可选大模型识图接口、查看手机端局域网与 FRP 安全访问地址
        </p>
      </div>

      {/* 1. Family Members */}
      <section className="rounded-xl border border-border-hairline bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-lg font-medium text-ink">家庭成员与个人禁忌</h2>
          <button
            type="button"
            onClick={() => loadMemberIntoEditor(null)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-border-strong bg-surface-subtle px-3 text-xs font-medium text-ink hover:bg-border-hairline/40"
          >
            <UserPlus className="h-4 w-4 text-accent" aria-hidden="true" />
            新增家人档案
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {members.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => loadMemberIntoEditor(m)}
              className={`min-h-[38px] rounded-lg border px-3 text-sm font-medium transition-colors ${
                editingMember?.id === m.id
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border-hairline bg-canvas text-ink-secondary hover:text-ink'
              }`}
            >
              {m.name}
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-4 rounded-lg border border-border-hairline bg-canvas p-4 sm:grid-cols-2">
          <div>
            <label htmlFor="m-name" className="mb-1 block text-xs font-medium text-ink-secondary">
              称呼 / 姓名
            </label>
            <input
              id="m-name"
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder="如：本人、母亲、伴侣"
              className="h-10 w-full rounded-lg border border-border-hairline bg-surface px-3 text-sm text-ink"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor="m-rel" className="mb-1 block text-xs font-medium text-ink-secondary">
                关系
              </label>
              <select
                id="m-rel"
                value={relation}
                onChange={(e) => setRelation(e.target.value as RelationType)}
                className="h-10 w-full rounded-lg border border-border-hairline bg-surface px-2 text-xs text-ink"
              >
                <option value="self">本人</option>
                <option value="spouse">伴侣</option>
                <option value="parent">父母</option>
                <option value="child">子女</option>
                <option value="family">其他家人</option>
              </select>
            </div>
            <div>
              <label htmlFor="m-gender" className="mb-1 block text-xs font-medium text-ink-secondary">
                性别（参考值匹配）
              </label>
              <select
                id="m-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender)}
                className="h-10 w-full rounded-lg border border-border-hairline bg-surface px-2 text-xs text-ink"
              >
                <option value="male">男</option>
                <option value="female">女</option>
              </select>
            </div>
            <div>
              <label htmlFor="m-year" className="mb-1 block text-xs font-medium text-ink-secondary">
                出生年
              </label>
              <input
                id="m-year"
                type="number"
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
                className="h-10 w-full rounded-lg border border-border-hairline bg-surface px-2 font-mono text-xs text-ink"
              />
            </div>
          </div>

          <div>
            <label htmlFor="m-allergies" className="mb-1 block text-xs font-medium text-ink-secondary">
              严格过敏原（顿号或逗号分隔，命中即自动红灯拦截）
            </label>
            <input
              id="m-allergies"
              value={allergiesText}
              onChange={(e) => setAllergiesText(e.target.value)}
              placeholder="如：花生、芒果、海鲜"
              className="h-10 w-full rounded-lg border border-border-hairline bg-surface px-3 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="m-dislikes" className="mb-1 block text-xs font-medium text-ink-secondary">
              个人忌口 / 不喜欢的食材
            </label>
            <input
              id="m-dislikes"
              value={dislikesText}
              onChange={(e) => setDislikesText(e.target.value)}
              placeholder="如：香菜、折耳根、羊汤"
              className="h-10 w-full rounded-lg border border-border-hairline bg-surface px-3 text-sm text-ink"
            />
          </div>

          <div className="sm:col-span-2">
            <div className="mb-1.5 text-xs font-medium text-ink-secondary">叠加健康目标标签</div>
            <div className="flex flex-wrap gap-1.5">
              {GOAL_PRESETS.map((g) => {
                const active = goals.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() =>
                      setGoals((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]))
                    }
                    className={`min-h-[34px] rounded-md border px-2.5 text-xs font-medium ${
                      active
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border-hairline bg-surface text-ink-secondary'
                    }`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveMemberForm}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-white hover:bg-accent-hover"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                {editingMember ? '保存成员修改' : '创建家庭成员'}
              </button>
              {editingMember && members.length > 1 && (
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteMember(editingMember.id);
                    const next = members.find((m) => m.id !== editingMember.id) || null;
                    loadMemberIntoEditor(next);
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-border-hairline px-3 text-xs text-danger hover:bg-[var(--cd-danger-soft)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  删除成员
                </button>
              )}
            </div>
            {memberSavedMsg && <span className="text-xs text-success">{memberSavedMsg}</span>}
          </div>
        </div>
      </section>

      {/* 2. Optional AI Model Config */}
      <section className="rounded-xl border border-border-hairline bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-accent" aria-hidden="true" />
            <div>
              <h2 className="font-serif text-lg font-medium text-ink">可选大模型识别引擎（拍照体检单 / 菜单截图）</h2>
              <p className="text-xs text-ink-muted">
                不配置时所有文字 PDF 解析、历年趋势与 40+ 饮食规则仍可完全离线使用
              </p>
            </div>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-ink">
            <input
              type="checkbox"
              checked={aiEnabled}
              onChange={(e) => setAiEnabled(e.target.checked)}
              className="h-4 w-4 accent-[var(--cd-accent)]"
            />
            启用 AI 识图与解析
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {AI_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setAiProvider(preset.provider);
                setAiBaseUrl(preset.baseUrl);
                setAiModel(preset.model);
                setAiEnabled(true);
              }}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-border-hairline bg-surface-subtle px-2.5 text-xs text-ink-secondary hover:border-border-strong hover:text-ink"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              {preset.label}
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="ai-provider" className="mb-1 block text-xs text-ink-secondary">
              接口协议类型
            </label>
            <select
              id="ai-provider"
              value={aiProvider}
              onChange={(e) => setAiProvider(e.target.value as 'openai_compat' | 'gemini' | 'ollama')}
              className="h-10 w-full rounded-lg border border-border-hairline bg-canvas px-3 text-sm text-ink"
            >
              <option value="openai_compat">OpenAI 兼容格式（DeepSeek / Qwen / Kimi / GPT）</option>
              <option value="gemini">Google Gemini 原生接口</option>
              <option value="ollama">本地 Ollama 服务（隐私不出本机）</option>
            </select>
          </div>
          <div>
            <label htmlFor="ai-model" className="mb-1 block text-xs text-ink-secondary">
              模型名称（支持视觉模型以识别图片）
            </label>
            <input
              id="ai-model"
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value)}
              placeholder="例如：qwen-vl-plus / gpt-4o-mini"
              className="h-10 w-full rounded-lg border border-border-hairline bg-canvas px-3 font-mono text-xs text-ink"
            />
          </div>
          <div>
            <label htmlFor="ai-baseurl" className="mb-1 block text-xs text-ink-secondary">
              API Base URL
            </label>
            <input
              id="ai-baseurl"
              value={aiBaseUrl}
              onChange={(e) => setAiBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1"
              className="h-10 w-full rounded-lg border border-border-hairline bg-canvas px-3 font-mono text-xs text-ink"
            />
          </div>
          <div>
            <label htmlFor="ai-key" className="mb-1 block text-xs text-ink-secondary">
              {IS_PAGES_MODE
                ? 'API Key（仅存在本机浏览器，直连调用前自动脱敏）'
                : 'API Key（服务端存储，不向网页明文回传）'}
            </label>
            <input
              id="ai-key"
              type="password"
              value={aiKey}
              onChange={(e) => setAiKey(e.target.value)}
              placeholder={aiConfig.hasApiKey ? `已保存 (${aiConfig.apiKeyMasked})` : '输入 API Key'}
              className="h-10 w-full rounded-lg border border-border-hairline bg-canvas px-3 font-mono text-xs text-ink"
            />
          </div>
        </div>

        {IS_PAGES_MODE && (
          <p className="mt-3 text-xs text-ink-muted">
            提示：纯前端版无后台代理，若启用 AI 拍照识图请使用支持浏览器跨域（CORS）的模型接口（如 Gemini 或支持 CORS 的中转地址）。
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSaveAi()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-white hover:bg-accent-hover"
          >
            保存模型配置
          </button>
          <button
            type="button"
            onClick={handleTestAi}
            disabled={testingAi || !aiModel.trim() || (aiProvider !== 'ollama' && !aiKey.trim())}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-ink hover:bg-surface-subtle disabled:opacity-50"
          >
            {testingAi ? '测试中...' : '测试连通性'}
          </button>
          {aiStatusMsg && <span className="text-xs text-ink-secondary">{aiStatusMsg}</span>}
        </div>
      </section>

      {/* 3. Mobile LAN / FRP Dual-Port Security & Backup (or Local Privacy Storage in Pages Mode) */}
      <section className="rounded-xl border border-border-hairline bg-surface p-5">
        <div className="flex items-center gap-2">
          {IS_PAGES_MODE ? (
            <Shield className="h-5 w-5 text-domain" aria-hidden="true" />
          ) : (
            <Server className="h-5 w-5 text-domain" aria-hidden="true" />
          )}
          <h2 className="font-serif text-lg font-medium text-ink">
            {IS_PAGES_MODE ? '本地隐私存储、主屏幕安装与数据备份' : '手机端访问地址、双端口隔离与数据备份'}
          </h2>
        </div>

        {IS_PAGES_MODE ? (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-border-hairline bg-canvas p-4 text-xs leading-relaxed text-ink-secondary">
              <div className="font-semibold text-ink">数据完全保存在你的手机浏览器中</div>
              <p className="mt-1.5">
                本版本为纯前端独立版，所有家庭成员、历年体检指标与本周菜单均保存在当前设备的浏览器本地存储（不上传到任何共享服务器），不同朋友之间的数据完全隔离。
              </p>
              <p className="mt-1.5 text-ink-muted">
                如需在 iPhone 桌面生成 App 图标：使用 Safari 打开本页 → 轻点底部「共享」→ 选择「添加到主屏幕」。
              </p>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-lg border border-border-hairline bg-canvas p-4 text-xs">
              <div className="text-ink-secondary">
                <div className="font-semibold text-ink">建议定期备份</div>
                <p className="mt-1">
                  清理浏览器缓存或更换手机前，请先导出 JSON 备份文件，在新设备上点击「恢复备份」即可迁移全部历年记录。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => api.exportBackup()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  导出 JSON 备份
                </button>
                <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  恢复备份
                  <input type="file" accept="application/json" onChange={handleImportJson} className="sr-only" />
                </label>
              </div>
              {serverMsg && <div className="text-success">{serverMsg}</div>}
            </div>
          </div>
        ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-border-hairline bg-canvas p-4 text-xs">
            <div className="font-semibold text-ink">同 Wi-Fi 手机访问地址（内网端口 {serverInfo.port}）</div>
            <ul className="mt-2 space-y-1 font-mono text-domain">
              <li>http://localhost:{serverInfo.port}</li>
              {serverInfo.lanUrls.map((url) => (
                <li key={url}>{url}</li>
              ))}
            </ul>
            {serverInfo.externalPort > 0 && (
              <div className="mt-3 border-t border-border-hairline pt-2.5 text-ink-secondary">
                <div className="flex items-center gap-1 font-medium text-ink">
                  <Shield className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  FRP 外网隔离端口：{serverInfo.externalPort}
                </div>
                <p className="mt-1">
                  将 `frpc.toml` 中的 `localPort` 指向 <span className="font-mono">{serverInfo.externalPort}</span>，
                  公网访问将强制校验访问口令{isExternalPort ? '（当前正通过隔离端口访问）' : ''}。
                </p>
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-lg border border-border-hairline bg-canvas p-4 text-xs">
            <div>
              <label htmlFor="access-pwd" className="mb-1 flex items-center gap-1 font-medium text-ink">
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                访问密码（至少 4 位）
              </label>
              <input
                id="access-pwd"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-9 w-full rounded-md border border-border-hairline bg-surface px-2.5 font-mono text-xs text-ink"
              />
            </div>

            <label className="flex items-center gap-2 text-ink-secondary">
              <input
                type="checkbox"
                checked={localBypass}
                onChange={(e) => setLocalBypass(e.target.checked)}
                className="h-4 w-4 accent-[var(--cd-accent)]"
              />
              本机 localhost 访问免输密码（仅限内网端口）
            </label>

            <label className="flex items-center gap-2 text-ink-secondary">
              <input
                type="checkbox"
                checked={lanBypass}
                onChange={(e) => setLanBypass(e.target.checked)}
                className="h-4 w-4 accent-[var(--cd-accent)]"
              />
              同 Wi-Fi 局域网手机免输密码（内网端口）
            </label>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleSaveServerSecurity}
                className="inline-flex min-h-[36px] items-center rounded-md bg-domain px-3 text-xs font-medium text-white hover:opacity-90"
              >
                更新安全设置
              </button>
              <button
                type="button"
                onClick={() => api.exportBackup()}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                导出 JSON 备份
              </button>
              <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                恢复备份
                <input type="file" accept="application/json" onChange={handleImportJson} className="sr-only" />
              </label>
            </div>
            {serverMsg && <div className="text-success">{serverMsg}</div>}
          </div>
        </div>
        )}
      </section>
    </div>
  );
}

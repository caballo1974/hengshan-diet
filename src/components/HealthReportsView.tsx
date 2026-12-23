import { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  FileText,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  Wand2,
} from 'lucide-react';
import { api, fileToBase64DataUrl, renderPdfPagesToDataUrls } from '@/api/client';
import { detectDocumentKind, extractDocumentText } from '@/engine/documentExtractor';
import { PrivacyMaskCanvas } from '@/components/PrivacyMaskCanvas';
import { TrendChart } from '@/components/TrendChart';
import {
  evaluateReadingFlag,
  FINDING_KEYWORD_RULES,
  findIndicatorDefinition,
  INDICATOR_CATALOG,
} from '@/engine/indicators';
import { redactPiiText } from '@/engine/piiRedactor';
import { normalizeAiExtractedReport, parseReportTextLocal } from '@/engine/reportParser';
import type {
  AiConfigView,
  DietaryGuidance,
  FamilyMember,
  HealthReport,
  IndicatorReading,
  ReadingFlag,
} from '@/types/health';

interface HealthReportsViewProps {
  member: FamilyMember;
  reports: HealthReport[];
  guidance: DietaryGuidance;
  aiConfig: AiConfigView;
  onSaveReport: (report: Partial<HealthReport>) => Promise<HealthReport>;
  onDeleteReport: (id: string) => Promise<void>;
}

function flagPill(flag: ReadingFlag) {
  if (flag === 'high') {
    return { text: '偏高 ↑', cls: 'bg-[var(--cd-danger-soft)] text-danger' };
  }
  if (flag === 'borderline_high') {
    return { text: '临界偏高', cls: 'bg-[var(--cd-warning-soft)] text-warning' };
  }
  if (flag === 'low' || flag === 'borderline_low') {
    return { text: '偏低 ↓', cls: 'bg-[var(--cd-warning-soft)] text-warning' };
  }
  return { text: '正常', cls: 'bg-[var(--cd-success-soft)] text-success' };
}

export function HealthReportsView({
  member,
  reports,
  guidance,
  aiConfig,
  onSaveReport,
  onDeleteReport,
}: HealthReportsViewProps) {
  const memberReports = useMemo(
    () =>
      reports
        .filter((r) => r.memberId === member.id)
        .sort((a, b) => b.examDate.localeCompare(a.examDate)),
    [reports, member.id],
  );

  const [showImporter, setShowImporter] = useState(memberReports.length === 0);
  const [rawText, setRawText] = useState('');
  const [sourceType, setSourceType] = useState<'pdf' | 'image' | 'text' | 'manual'>('text');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [maskedImageUrl, setMaskedImageUrl] = useState('');
  const [uploadStatus, setUploadStatus] = useState('');
  const [parsingAi, setParsingAi] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Editable draft state
  const [examDate, setExamDate] = useState(new Date().toISOString().slice(0, 10));
  const [hospital, setHospital] = useState('');
  const [summaryFindings, setSummaryFindings] = useState<string[]>([]);
  const [draftReadings, setDraftReadings] = useState<IndicatorReading[]>([]);

  // Manual add reading row
  const [addIndicatorId, setAddIndicatorId] = useState(INDICATOR_CATALOG[0].id);
  const [addValue, setAddValue] = useState('');

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setUploadStatus('正在本地读取并解析文件...');

    try {
      const docKind = detectDocumentKind(file);
      if (docKind) {
        setSourceType(docKind === 'pdf' ? 'pdf' : 'text');
        const extracted = await extractDocumentText(file);

        if (docKind === 'pdf' && extracted.isScannedPdf) {
          setUploadStatus('检测到扫描版 PDF（无内嵌文字层），正在渲染页面图片...');
          const pageImages = await renderPdfPagesToDataUrls(file, 3);
          setImageUrls(pageImages);
          setMaskedImageUrl(pageImages[0] || '');
          setUploadStatus(
            `已渲染前 ${pageImages.length} 页为图片，可使用 AI 视觉识别或对照图片手动录入。`,
          );
          return;
        }

        const cleanText = redactPiiText(extracted.text);
        setRawText(cleanText);
        const parsed = parseReportTextLocal(cleanText, member.gender);
        setExamDate(parsed.examDate);
        setSummaryFindings(parsed.summaryFindings);
        setDraftReadings(parsed.readings);
        setImageUrls([]);
        const labelMap = {
          pdf: `PDF（共 ${extracted.pageCount} 页）`,
          excel: `Excel/CSV（共 ${extracted.pageCount} 个表）`,
          docx: 'Word 文档',
          text: '文本文件',
        };
        setUploadStatus(
          `已离线提取 ${labelMap[docKind]} 文字，自动匹配出 ${parsed.readings.length} 项核心指标。`,
        );
        return;
      }

      const dataUrl = await fileToBase64DataUrl(file);
      setSourceType('image');
      const uploaded = await api.uploadFile({
        fileName: file.name,
        mimeType: file.type,
        base64Data: dataUrl,
      });
      setAttachmentUrl(uploaded.url);
      setImageUrls([dataUrl]);
      setMaskedImageUrl(dataUrl);
      setUploadStatus('图片已上传，可点击开启隐私遮罩涂抹姓名/身份证后再调用 AI 识别，或直接对照下方手动录入。');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '文件处理失败');
      setUploadStatus('');
    }
  };

  const handleLocalParseText = () => {
    setErrorMsg('');
    const clean = redactPiiText(rawText);
    setRawText(clean);
    const parsed = parseReportTextLocal(clean, member.gender);
    setExamDate(parsed.examDate);
    setSummaryFindings(parsed.summaryFindings);
    setDraftReadings(parsed.readings);
    if (parsed.readings.length === 0 && parsed.summaryFindings.length === 0) {
      setErrorMsg('本地规则未能识别出常见指标，可尝试调整格式、使用 AI 识别或在右侧手动添加。');
    }
  };

  const handleAiExtract = async () => {
    setErrorMsg('');
    setParsingAi(true);
    try {
      const payloadImages =
        maskedImageUrl
          ? [maskedImageUrl, ...imageUrls.slice(1)]
          : imageUrls;
      const res = await api.extractReportWithAi({
        text: rawText.trim() || undefined,
        imageDataUrls: payloadImages.length > 0 ? payloadImages : undefined,
      });
      const draft = normalizeAiExtractedReport(res.extracted as Record<string, unknown>, member.gender);
      setExamDate(draft.examDate);
      setHospital(draft.hospital);
      setSummaryFindings(draft.summaryFindings);
      setDraftReadings(draft.readings);
      setUploadStatus(`AI 已提取 ${draft.readings.length} 项指标，请核对数值后保存。`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI 识别失败');
    } finally {
      setParsingAi(false);
    }
  };

  const handleAddManualReading = () => {
    const num = Number(addValue);
    if (!Number.isFinite(num)) return;
    const def = INDICATOR_CATALOG.find((d) => d.id === addIndicatorId);
    if (!def) return;
    const evalRes = evaluateReadingFlag(def, num, member.gender);
    const refText =
      evalRes.refMin !== undefined && evalRes.refMax !== undefined
        ? `${evalRes.refMin}-${evalRes.refMax}`
        : '';

    const reading: IndicatorReading = {
      id: `manual-${Date.now()}`,
      indicatorId: def.id,
      rawName: def.name,
      displayName: def.name,
      category: def.category,
      value: num,
      unit: def.unit,
      referenceText: refText,
      refMin: evalRes.refMin,
      refMax: evalRes.refMax,
      flag: evalRes.flag,
    };
    setDraftReadings((prev) => {
      const filtered = prev.filter((r) => r.indicatorId !== def.id);
      return [...filtered, reading];
    });
    setAddValue('');
  };

  const handleUpdateReadingValue = (id: string, nextValStr: string) => {
    const val = Number(nextValStr);
    if (!Number.isFinite(val)) return;
    setDraftReadings((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const def = findIndicatorDefinition(r.indicatorId) || findIndicatorDefinition(r.displayName);
        const evalRes = evaluateReadingFlag(def, val, member.gender, r.refMin, r.refMax);
        return { ...r, value: val, flag: evalRes.flag };
      }),
    );
  };

  const toggleFinding = (label: string) => {
    setSummaryFindings((prev) =>
      prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label],
    );
  };

  const handleSaveReport = async () => {
    if (draftReadings.length === 0 && summaryFindings.length === 0) {
      setErrorMsg('请至少录入 1 项体检指标或选择 1 项体检结论。');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const examYear = Number(examDate.slice(0, 4)) || new Date().getFullYear();
      await onSaveReport({
        memberId: member.id,
        examDate,
        examYear,
        hospital: hospital.trim() || '体检报告',
        sourceType,
        attachmentUrl: attachmentUrl || undefined,
        summaryFindings,
        readings: draftReadings,
      });
      setDraftReadings([]);
      setSummaryFindings([]);
      setRawText('');
      setImageUrls([]);
      setMaskedImageUrl('');
      setAttachmentUrl('');
      setUploadStatus('');
      setShowImporter(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '保存体检报告失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-medium text-ink">{member.name} · 历年体检档案与趋势</h1>
          <p className="text-sm text-ink-secondary">
            支持上传历年 PDF 报告或手机拍照/微信截图，对比跨年指标变化并自动更新饮食建议
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowImporter((v) => !v)}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-white hover:bg-accent-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {showImporter ? '收起导入面板' : '导入历年体检报告'}
        </button>
      </div>

      {/* Report Importer */}
      {showImporter && (
        <section className="rounded-xl border border-border-hairline bg-surface p-5">
          <h2 className="font-serif text-lg font-medium text-ink">导入体检报告（PDF / 拍照截图 / 文本核对）</h2>
          <div className="mt-4 grid gap-6 lg:grid-cols-12">
            {/* Left: File / Text Input */}
            <div className="space-y-3 lg:col-span-5">
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface-subtle px-3.5 text-sm font-medium text-ink hover:bg-border-hairline/40">
                  <Upload className="h-4 w-4 text-accent" aria-hidden="true" />
                  上传 PDF / Excel / Word / 图片报告
                  <input
                    type="file"
                    accept="application/pdf,.pdf,.xlsx,.xls,.csv,.docx,.txt,image/*"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>
                <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-border-hairline bg-surface px-3.5 text-sm text-ink-secondary hover:text-ink">
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  手机拍照录入
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>

              {uploadStatus && (
                <div className="rounded-lg border border-domain/30 bg-surface-subtle px-3 py-2 text-xs text-ink-secondary">
                  {uploadStatus}
                </div>
              )}

              {imageUrls.length > 0 && (
                <PrivacyMaskCanvas
                  imageDataUrl={imageUrls[0]}
                  onChangeMaskedUrl={setMaskedImageUrl}
                />
              )}

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="report-raw-text" className="text-xs font-medium text-ink-secondary">
                    报告文字内容（已自动执行姓名/身份证/手机号脱敏）
                  </label>
                  <span className="inline-flex items-center gap-1 text-xs text-domain">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    隐私保护
                  </span>
                </div>
                <textarea
                  id="report-raw-text"
                  rows={6}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder={'粘贴体检文字或由 PDF 自动提取，例如：\n2025-06-15\n血尿酸 476 μmol/L 208-428 ↑\n空腹血糖 6.32 mmol/L 3.9-6.1 ↑\n轻度脂肪肝'}
                  className="w-full rounded-lg border border-border-hairline bg-canvas p-3 font-mono text-xs text-ink"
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
                  onClick={handleLocalParseText}
                  disabled={!rawText.trim()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-ink hover:bg-surface-subtle disabled:opacity-50"
                >
                  <Wand2 className="h-4 w-4 text-domain" aria-hidden="true" />
                  本地规则解析
                </button>
                <button
                  type="button"
                  onClick={handleAiExtract}
                  disabled={parsingAi || (!rawText.trim() && imageUrls.length === 0)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {parsingAi ? 'AI 识别中...' : aiConfig.enabled ? 'AI 智能提取' : 'AI 提取（需开启配置）'}
                </button>
              </div>
            </div>

            {/* Right: Editable Verification Draft */}
            <div className="flex flex-col rounded-lg border border-border-hairline bg-canvas p-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline pb-3">
                <span className="text-sm font-semibold text-ink">指标核对与补录表</span>
                <button
                  type="button"
                  onClick={handleSaveReport}
                  disabled={saving}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-success px-3.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {saving ? '保存中...' : '确认入库并重新分析'}
                </button>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="exam-date-input" className="mb-1 block text-xs text-ink-secondary">
                    体检日期（用于历年对比排序）
                  </label>
                  <input
                    id="exam-date-input"
                    type="date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="h-9 w-full rounded-md border border-border-hairline bg-surface px-2.5 font-mono text-xs text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="hospital-input" className="mb-1 block text-xs text-ink-secondary">
                    体检机构 / 备注年份
                  </label>
                  <input
                    id="hospital-input"
                    value={hospital}
                    onChange={(e) => setHospital(e.target.value)}
                    placeholder="例如：年度职工体检"
                    className="h-9 w-full rounded-md border border-border-hairline bg-surface px-2.5 text-xs text-ink"
                  />
                </div>
              </div>

              {/* Clinical Summary Findings Checkboxes */}
              <div className="mt-3">
                <div className="mb-1.5 text-xs text-ink-secondary">B超 / 总检重要结论标签（点击勾选）</div>
                <div className="flex flex-wrap gap-1.5">
                  {FINDING_KEYWORD_RULES.map((rule) => {
                    const active = summaryFindings.includes(rule.label);
                    return (
                      <button
                        key={rule.label}
                        type="button"
                        onClick={() => toggleFinding(rule.label)}
                        className={`min-h-[32px] rounded-md border px-2.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-border-hairline bg-surface text-ink-secondary hover:text-ink'
                        }`}
                      >
                        {rule.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Manual Add Indicator */}
              <div className="mt-3 flex flex-wrap gap-2 border-t border-border-hairline pt-3">
                <select
                  aria-label="选择常见体检指标"
                  value={addIndicatorId}
                  onChange={(e) => setAddIndicatorId(e.target.value)}
                  className="h-9 flex-1 min-w-[160px] rounded-md border border-border-hairline bg-surface px-2.5 text-xs text-ink"
                >
                  {INDICATOR_CATALOG.map((ind) => (
                    <option key={ind.id} value={ind.id}>
                      {ind.name}（{ind.unit}）
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="any"
                  value={addValue}
                  onChange={(e) => setAddValue(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddManualReading()}
                  placeholder="输入数值"
                  className="h-9 w-28 rounded-md border border-border-hairline bg-surface px-2.5 font-mono text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={handleAddManualReading}
                  className="inline-flex h-9 items-center rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle"
                >
                  添加指标
                </button>
              </div>

              {/* Editable Readings Table */}
              <div className="mt-3 max-h-[260px] overflow-y-auto rounded-md border border-border-hairline bg-surface">
                {draftReadings.length === 0 ? (
                  <div className="p-6 text-center text-xs text-ink-muted">
                    暂无指标行。请通过左侧解析提取，或使用上方下拉框手动添加重点异常指标。
                  </div>
                ) : (
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border-hairline bg-surface-subtle text-ink-secondary">
                        <th className="px-2.5 py-2 font-medium">项目</th>
                        <th className="px-2.5 py-2 font-medium">实测值</th>
                        <th className="px-2.5 py-2 font-medium">参考范围</th>
                        <th className="px-2.5 py-2 font-medium">状态</th>
                        <th className="px-2.5 py-2 font-medium">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-hairline">
                      {draftReadings.map((r) => {
                        const pill = flagPill(r.flag);
                        return (
                          <tr key={r.id}>
                            <td className="px-2.5 py-2 font-medium text-ink">{r.displayName}</td>
                            <td className="px-2.5 py-2">
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  step="any"
                                  aria-label={`${r.displayName} 数值`}
                                  value={r.value}
                                  onChange={(e) => handleUpdateReadingValue(r.id, e.target.value)}
                                  className="h-7 w-20 rounded border border-border-hairline bg-canvas px-1.5 font-mono text-xs text-ink tabular-nums"
                                />
                                <span className="text-ink-muted">{r.unit}</span>
                              </div>
                            </td>
                            <td className="px-2.5 py-2 font-mono text-ink-muted tabular-nums">
                              {r.referenceText || '—'}
                            </td>
                            <td className="px-2.5 py-2">
                              <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${pill.cls}`}>
                                {pill.text}
                              </span>
                            </td>
                            <td className="px-2.5 py-2">
                              <button
                                type="button"
                                aria-label={`删除 ${r.displayName}`}
                                onClick={() => setDraftReadings((prev) => prev.filter((x) => x.id !== r.id))}
                                className="text-ink-muted hover:text-danger"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Multi-Year Indicator Trends */}
      {guidance.trends.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-lg font-medium text-ink">历年核心指标变化趋势</h2>
            <span className="text-xs text-ink-muted">浅绿底带为参考正常区间（优先采用报告原件标准）</span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {guidance.trends.map((trend) => {
              const pill = flagPill(trend.latest.flag);
              const isBadTrend = trend.direction === 'worsening' || trend.direction === 'persistent_abnormal';
              return (
                <div
                  key={trend.indicatorId}
                  className="rounded-xl border border-border-hairline bg-surface p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-ink">{trend.displayName}</div>
                      <div className="text-xs text-ink-muted">{trend.category}</div>
                    </div>
                    <span className={`rounded px-2 py-0.5 text-xs font-medium ${pill.cls}`}>
                      {pill.text}
                    </span>
                  </div>

                  <div className="mt-2 flex items-baseline justify-between">
                    <div className="font-mono text-xl font-semibold text-ink tabular-nums">
                      {trend.latest.value}{' '}
                      <span className="text-xs font-normal text-ink-muted">{trend.unit}</span>
                    </div>
                    <div
                      className={`inline-flex items-center gap-1 text-xs font-medium ${
                        isBadTrend ? 'text-danger' : 'text-ink-secondary'
                      }`}
                    >
                      {trend.deltaFromPrevious !== undefined && trend.deltaFromPrevious > 0 && (
                        <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {trend.deltaFromPrevious !== undefined && trend.deltaFromPrevious < 0 && (
                        <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{trend.summaryLabel}</span>
                    </div>
                  </div>

                  <div className="mt-2">
                    <TrendChart trend={trend} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Chronological Report List */}
      <section className="space-y-3">
        <h2 className="font-serif text-lg font-medium text-ink">
          已归档体检报告（{memberReports.length} 份）
        </h2>
        {memberReports.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-strong bg-surface p-8 text-center text-sm text-ink-secondary">
            暂无已归档报告。点击右上角「导入历年体检报告」即可上传 PDF 或拍照截图。
          </div>
        ) : (
          <div className="space-y-3">
            {memberReports.map((rep) => {
              const abnormalList = rep.readings.filter((r) => r.flag !== 'normal');
              return (
                <div
                  key={rep.id}
                  className="rounded-xl border border-border-hairline bg-surface p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-hairline bg-surface-subtle text-domain">
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                            {rep.examDate}
                          </span>
                          <span className="text-sm font-medium text-ink">{rep.hospital}</span>
                          {rep.attachmentUrl && (
                            <a
                              href={rep.attachmentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-accent hover:underline"
                            >
                              查看原件
                            </a>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                          <span className="text-ink-muted">
                            共 {rep.readings.length} 项指标，{abnormalList.length} 项异常
                          </span>
                          {rep.summaryFindings.map((f) => (
                            <span
                              key={f}
                              className="rounded bg-accent-soft px-2 py-0.5 font-medium text-accent"
                            >
                              {f}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteReport(rep.id)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-border-hairline px-2.5 text-xs text-ink-muted hover:border-danger/40 hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      删除
                    </button>
                  </div>

                  {rep.readings.length > 0 && (
                    <div className="mt-3 grid gap-2 border-t border-border-hairline pt-3 sm:grid-cols-2 lg:grid-cols-3">
                      {rep.readings.map((r) => {
                        const pill = flagPill(r.flag);
                        return (
                          <div
                            key={r.id}
                            className="flex items-center justify-between rounded-md border border-border-hairline bg-canvas px-3 py-2 text-xs"
                          >
                            <div>
                              <div className="font-medium text-ink">{r.displayName}</div>
                              <div className="font-mono text-ink-muted tabular-nums">
                                参考 {r.referenceText || '—'}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-mono font-semibold text-ink tabular-nums">
                                {r.value} {r.unit}
                              </div>
                              <span className={`inline-block rounded px-1.5 py-0.5 text-xs ${pill.cls}`}>
                                {pill.text}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

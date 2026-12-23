import {
  evaluateReadingFlag,
  FINDING_KEYWORD_RULES,
  findIndicatorDefinition,
  parseReferenceBounds,
} from '@/engine/indicators';
import type { Gender, IndicatorReading, ReadingFlag } from '@/types/health';

export interface ParsedReportDraft {
  examDate: string;
  hospital: string;
  summaryFindings: string[];
  readings: IndicatorReading[];
}

function makeReadingId(prefix = 'rd'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function extractExamDate(text: string): string {
  const fullMatch = text.match(/(20\d{2})[-/.年](1[0-2]|0?[1-9])[-/.月](3[01]|[12]\d|0?[1-9])日?(?!\d)/);
  if (fullMatch) {
    const year = fullMatch[1];
    const m = String(Number(fullMatch[2])).padStart(2, '0');
    const d = String(Number(fullMatch[3])).padStart(2, '0');
    return `${year}-${m}-${d}`;
  }
  const ymMatch = text.match(/(20\d{2})[-/.年](1[0-2]|0?[1-9])月?(?!\d)/);
  if (ymMatch) {
    return `${ymMatch[1]}-${String(Number(ymMatch[2])).padStart(2, '0')}-01`;
  }
  return new Date().toISOString().slice(0, 10);
}

export function extractSummaryFindings(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const found = new Set<string>();

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    for (const rule of FINDING_KEYWORD_RULES) {
      for (const pattern of rule.patterns) {
        const match = trimmed.match(pattern);
        if (!match) continue;
        const idx = match.index ?? 0;
        const contextBefore = trimmed.slice(Math.max(0, idx - 8), idx);
        const contextAfter = trimmed.slice(idx, Math.min(trimmed.length, idx + match[0].length + 6));
        if (/(?:未见|无明显|排除|阴性|正常)/.test(contextBefore + contextAfter)) {
          continue;
        }
        found.add(rule.label);
      }
    }
  }
  return Array.from(found);
}

function buildReadingFromDef(
  rawName: string,
  value: number,
  unitOverride: string,
  refText: string,
  explicitFlag: ReadingFlag | undefined,
  gender: Gender,
): IndicatorReading {
  const def = findIndicatorDefinition(rawName);
  const parsedBounds = parseReferenceBounds(refText);
  const evalResult = evaluateReadingFlag(
    def,
    value,
    gender,
    parsedBounds.refMin,
    parsedBounds.refMax,
  );
  const finalFlag = explicitFlag && explicitFlag !== 'normal' ? explicitFlag : evalResult.flag;
  const fallbackRef =
    evalResult.refMin !== undefined && evalResult.refMax !== undefined
      ? `${evalResult.refMin}-${evalResult.refMax}`
      : '';

  return {
    id: makeReadingId(),
    indicatorId: def?.id || `custom:${rawName.trim()}`,
    rawName: rawName.trim(),
    displayName: def?.name || rawName.trim(),
    category: def?.category || '其他指标',
    value,
    unit: unitOverride.trim() || def?.unit || '',
    referenceText: refText.trim() || fallbackRef,
    refMin: evalResult.refMin,
    refMax: evalResult.refMax,
    flag: finalFlag,
  };
}

export function parseReportTextLocal(rawText: string, gender: Gender = 'male'): ParsedReportDraft {
  const text = String(rawText || '');
  const examDate = extractExamDate(text);
  const summaryFindings = extractSummaryFindings(text);
  const readingsMap = new Map<string, IndicatorReading>();

  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length < 3) continue;

    // Special case: blood pressure e.g. 血压 138/88 mmHg
    const bpMatch = line.match(/(?:血压|BP)[^\d]{0,10}(\d{2,3})\s*[/／]\s*(\d{2,3})/i);
    if (bpMatch) {
      const sbpVal = Number(bpMatch[1]);
      const dbpVal = Number(bpMatch[2]);
      if (sbpVal >= 60 && sbpVal <= 260 && dbpVal >= 30 && dbpVal <= 160) {
        readingsMap.set('sbp', buildReadingFromDef('收缩压', sbpVal, 'mmHg', '90-139', undefined, gender));
        readingsMap.set('dbp', buildReadingFromDef('舒张压', dbpVal, 'mmHg', '60-89', undefined, gender));
        continue;
      }
    }

    // Standard row: <Name> [separator] <Number> [Unit] [RefRange] [Arrow/Flag]
    const rowMatch = line.match(
      /^([A-Za-z0-9\u4e00-\u9fa5γ（）()/_-]{2,28}?)\s*[：:\t\s]+\s*(\d+(?:\.\d+)?)\s*([a-zA-Zμ/%^0-9·*]*)\s*(?:\(?(\d+(?:\.\d+)?\s*[-~—至到]\s*\d+(?:\.\d+)?|[<≤>≥]\s*\d+(?:\.\d+)?)\)?)?\s*([↑↓HhLl]|偏高|偏低|高|低)?/,
    );
    if (!rowMatch) continue;

    const [, rawName, numStr, unitStr = '', refText = '', flagToken = ''] = rowMatch;
    const def = findIndicatorDefinition(rawName);
    if (!def) continue;

    const value = Number(numStr);
    if (!Number.isFinite(value)) continue;

    let explicitFlag: ReadingFlag | undefined;
    if (/^(↑|H|h|偏高|高)$/.test(flagToken)) explicitFlag = 'high';
    if (/^(↓|L|l|偏低|低)$/.test(flagToken)) explicitFlag = 'low';

    const reading = buildReadingFromDef(rawName, value, unitStr, refText, explicitFlag, gender);
    if (!readingsMap.has(reading.indicatorId)) {
      readingsMap.set(reading.indicatorId, reading);
    }
  }

  return {
    examDate,
    hospital: '',
    summaryFindings,
    readings: Array.from(readingsMap.values()),
  };
}

export function normalizeAiExtractedReport(
  payload: {
    examDate?: string;
    hospital?: string;
    summaryFindings?: unknown;
    readings?: Array<{
      rawName?: string;
      value?: number | string;
      unit?: string;
      referenceText?: string;
      flag?: string;
    }>;
  },
  gender: Gender = 'male',
): ParsedReportDraft {
  const rawReadings = Array.isArray(payload?.readings) ? payload.readings : [];
  const readingsMap = new Map<string, IndicatorReading>();

  for (const item of rawReadings) {
    const rawName = String(item?.rawName || '').trim();
    const val = Number(item?.value);
    if (!rawName || !Number.isFinite(val)) continue;
    let explicitFlag: ReadingFlag | undefined;
    if (item?.flag === 'high') explicitFlag = 'high';
    else if (item?.flag === 'low') explicitFlag = 'low';

    const reading = buildReadingFromDef(
      rawName,
      val,
      String(item?.unit || ''),
      String(item?.referenceText || ''),
      explicitFlag,
      gender,
    );
    if (!readingsMap.has(reading.indicatorId)) {
      readingsMap.set(reading.indicatorId, reading);
    }
  }

  const findings = Array.isArray(payload?.summaryFindings)
    ? payload.summaryFindings.map((f) => String(f || '').trim()).filter(Boolean)
    : [];

  return {
    examDate: String(payload?.examDate || '').match(/^\d{4}-\d{2}-\d{2}$/)
      ? String(payload.examDate)
      : new Date().toISOString().slice(0, 10),
    hospital: String(payload?.hospital || '').trim(),
    summaryFindings: Array.from(new Set(findings)),
    readings: Array.from(readingsMap.values()),
  };
}

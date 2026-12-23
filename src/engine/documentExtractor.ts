export type DocumentKind = 'pdf' | 'excel' | 'docx' | 'text';

export interface ExtractedDocument {
  kind: DocumentKind;
  text: string;
  pageCount: number;
  isScannedPdf: boolean;
  warning?: string;
}

const EXCEL_EXTS = ['.xlsx', '.xls', '.csv'];

export function detectDocumentKind(file: File): DocumentKind | null {
  const name = (file.name || '').toLowerCase();
  const type = (file.type || '').toLowerCase();
  if (type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (
    EXCEL_EXTS.some((ext) => name.endsWith(ext)) ||
    type.includes('spreadsheet') ||
    type === 'text/csv' ||
    type === 'application/vnd.ms-excel'
  ) {
    return 'excel';
  }
  if (name.endsWith('.docx') || type.includes('wordprocessingml')) return 'docx';
  if (name.endsWith('.txt') || type === 'text/plain') return 'text';
  return null;
}

export async function extractPdfTextFromArrayBuffer(buffer: ArrayBuffer): Promise<{
  text: string;
  pageCount: number;
}> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();

  const pdfDoc = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
  const pageTexts: string[] = [];
  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const content = await page.getTextContent();
    const rows: string[] = [];
    let currentY: number | null = null;
    let currentLine: string[] = [];
    for (const rawItem of content.items) {
      if (!('str' in rawItem)) continue;
      const str = String(rawItem.str || '').trim();
      if (!str) continue;
      const y = Array.isArray(rawItem.transform) ? Math.round(rawItem.transform[5] / 3) * 3 : 0;
      if (currentY !== null && Math.abs(y - currentY) > 4) {
        rows.push(currentLine.join('  '));
        currentLine = [];
      }
      currentY = y;
      currentLine.push(str);
    }
    if (currentLine.length > 0) rows.push(currentLine.join('  '));
    pageTexts.push(rows.join('\n'));
  }
  return {
    text: pageTexts.join('\n\n'),
    pageCount: pdfDoc.numPages,
  };
}

async function extractExcelText(file: File): Promise<{ text: string; sheetCount: number }> {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: 'array' });
  const sheetTexts: string[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<Array<string | number | boolean | null>>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    const lines: string[] = [];
    for (const row of rows) {
      const cells = row
        .map((c) => String(c ?? '').replace(/\s+/g, ' ').trim())
        .filter((c) => c.length > 0);
      if (cells.length > 0) {
        lines.push(cells.join('\t'));
      }
    }
    if (lines.length > 0) {
      if (workbook.SheetNames.length > 1) {
        sheetTexts.push(`${sheetName}\n${lines.join('\n')}`);
      } else {
        sheetTexts.push(lines.join('\n'));
      }
    }
  }

  return {
    text: sheetTexts.join('\n\n'),
    sheetCount: workbook.SheetNames.length,
  };
}

async function extractDocxText(file: File): Promise<string> {
  const mammoth = await import('mammoth');
  const buf = await file.arrayBuffer();
  const res = await mammoth.extractRawText({ arrayBuffer: buf });
  return String(res.value || '').trim();
}

export async function extractDocumentText(file: File): Promise<ExtractedDocument> {
  const kind = detectDocumentKind(file);
  if (!kind) {
    throw new Error('不支持的文档格式，请选择 PDF、Excel (.xlsx/.xls/.csv)、Word (.docx) 或 TXT 文件。');
  }

  if (kind === 'pdf') {
    const buf = await file.arrayBuffer();
    const { text, pageCount } = await extractPdfTextFromArrayBuffer(buf);
    const trimmed = text.trim();
    return {
      kind: 'pdf',
      text: trimmed,
      pageCount,
      isScannedPdf: trimmed.length < 20,
      warning: trimmed.length < 20 ? '检测到扫描版 PDF（无文字层），可开启 AI 视觉识别或对照图片手动录入。' : undefined,
    };
  }

  if (kind === 'excel') {
    const { text, sheetCount } = await extractExcelText(file);
    return {
      kind: 'excel',
      text: text.trim(),
      pageCount: sheetCount,
      isScannedPdf: false,
    };
  }

  if (kind === 'docx') {
    const text = await extractDocxText(file);
    return {
      kind: 'docx',
      text,
      pageCount: 1,
      isScannedPdf: false,
    };
  }

  const text = (await file.text()).trim();
  return {
    kind: 'text',
    text,
    pageCount: 1,
    isScannedPdf: false,
  };
}

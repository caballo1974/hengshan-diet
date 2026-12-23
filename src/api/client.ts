import {
  bootstrapLocal,
  deleteMemberLocal,
  deleteMenuLocal,
  deleteReportLocal,
  exportBackupLocal,
  extractMenuWithAiLocal,
  extractPdfTextInBrowser,
  extractReportWithAiLocal,
  importBackupLocal,
  LOCAL_SERVER_INFO_STUB,
  saveAiConfigLocal,
  saveMemberLocal,
  saveMenuLocal,
  saveReportLocal,
  testAiLocal,
} from '@/api/localStore';
import type { AppDatabase, FamilyMember, HealthReport, ServerInfo, WeeklyMenu } from '@/types/health';

export const IS_PAGES_MODE = typeof __PAGES_MODE__ !== 'undefined' && __PAGES_MODE__;

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (resp.status === 401) {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
    throw new Error('需要验证访问口令');
  }
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || `请求失败 (${resp.status})`);
  }
  return data as T;
}

export const api = {
  bootstrap: async () => {
    if (IS_PAGES_MODE) return bootstrapLocal();
    return requestJson<{ db: AppDatabase; serverInfo: ServerInfo; isExternalPort: boolean }>('/api/bootstrap');
  },

  saveMember: async (member: Partial<FamilyMember>) => {
    if (IS_PAGES_MODE) return saveMemberLocal(member);
    return requestJson<{ member: FamilyMember; db: AppDatabase }>('/api/members', {
      method: 'POST',
      body: JSON.stringify(member),
    });
  },

  deleteMember: async (id: string) => {
    if (IS_PAGES_MODE) return deleteMemberLocal(id);
    return requestJson<{ db: AppDatabase }>(`/api/members/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  saveReport: async (report: Partial<HealthReport>) => {
    if (IS_PAGES_MODE) return saveReportLocal(report);
    return requestJson<{ report: HealthReport; db: AppDatabase }>('/api/reports', {
      method: 'POST',
      body: JSON.stringify(report),
    });
  },

  deleteReport: async (id: string) => {
    if (IS_PAGES_MODE) return deleteReportLocal(id);
    return requestJson<{ db: AppDatabase }>(`/api/reports/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  saveMenu: async (menu: Partial<WeeklyMenu>) => {
    if (IS_PAGES_MODE) return saveMenuLocal(menu);
    return requestJson<{ menu: WeeklyMenu; db: AppDatabase }>('/api/menus', {
      method: 'POST',
      body: JSON.stringify(menu),
    });
  },

  deleteMenu: async (id: string) => {
    if (IS_PAGES_MODE) return deleteMenuLocal(id);
    return requestJson<{ db: AppDatabase }>(`/api/menus/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  saveAiConfig: async (payload: {
    enabled: boolean;
    provider: 'openai_compat' | 'gemini' | 'ollama';
    baseUrl: string;
    model: string;
    visionEnabled: boolean;
    apiKey: string;
  }) => {
    if (IS_PAGES_MODE) return saveAiConfigLocal(payload);
    return requestJson<{ db: AppDatabase }>('/api/ai-config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  testAiConnection: async () => {
    if (IS_PAGES_MODE) return testAiLocal();
    return requestJson<{ ok: boolean; reply: string }>('/api/ai/test', {
      method: 'POST',
      body: '{}',
    });
  },

  uploadFile: async (payload: { fileName: string; mimeType: string; base64Data: string }) => {
    if (IS_PAGES_MODE) {
      const isPdf =
        payload.mimeType === 'application/pdf' || payload.fileName.toLowerCase().endsWith('.pdf');
      if (isPdf) {
        const res = await extractPdfTextInBrowser(payload.base64Data);
        return {
          fileId: `local-${Date.now()}`,
          url: '',
          ext: '.pdf',
          sizeBytes: payload.base64Data.length,
          extractedText: res.text,
          pageCount: res.pageCount,
          pdfError: res.error,
        };
      }
      return {
        fileId: `local-${Date.now()}`,
        url: '',
        ext: '.png',
        sizeBytes: payload.base64Data.length,
        extractedText: '',
        pageCount: 0,
        pdfError: null,
      };
    }
    return requestJson<{
      fileId: string;
      url: string;
      ext: string;
      sizeBytes: number;
      extractedText: string;
      pageCount: number;
      pdfError: string | null;
    }>('/api/upload', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  extractReportWithAi: async (payload: { text?: string; imageDataUrls?: string[] }) => {
    if (IS_PAGES_MODE) return extractReportWithAiLocal(payload);
    return requestJson<{ extracted: Record<string, unknown>; redactedPreview: string }>('/api/ai/extract-report', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  extractMenuWithAi: async (payload: { text?: string; imageDataUrls?: string[] }) => {
    if (IS_PAGES_MODE) return extractMenuWithAiLocal(payload);
    return requestJson<{ extracted: Record<string, unknown> }>('/api/ai/extract-menu', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateServerInfo: async (payload: { accessPassword?: string; localBypass?: boolean; lanBypass?: boolean }) => {
    if (IS_PAGES_MODE) return LOCAL_SERVER_INFO_STUB;
    return requestJson<ServerInfo>('/api/server-info', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  exportBackup: () => {
    if (IS_PAGES_MODE) {
      exportBackupLocal();
      return;
    }
    const a = document.createElement('a');
    a.href = '/api/export';
    a.download = `hengshan-diet-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  },

  importBackup: async (data: unknown) => {
    if (IS_PAGES_MODE) return importBackupLocal(data);
    return requestJson<{ db: AppDatabase }>('/api/import', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
};

export function fileToBase64DataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

/**
 * Render up to maxPages of a PDF file to PNG data URLs in the browser,
 * useful for scanned PDFs that lack an embedded text layer.
 */
export async function renderPdfPagesToDataUrls(file: File, maxPages = 3): Promise<string[]> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();

  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
  const count = Math.min(pdf.numPages, maxPages);
  const urls: string[] = [];

  for (let i = 1; i <= count; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 1.5 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    await page.render({ canvasContext: ctx, viewport }).promise;
    urls.push(canvas.toDataURL('image/png'));
  }
  return urls;
}

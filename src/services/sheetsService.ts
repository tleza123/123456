import { runtime } from '../lib/runtime';
import type { Activity } from '../types/activity';
import type { AppConfig } from '../types/config';

export const API_URL =
  'https://script.google.com/macros/s/AKfycbwBLZoIb9BpTV_HgLyn1zx0ot74Rl6A_OJfM2M-k9NtLRQlzQ8u6kCCTSba_bd9C9eJTg/exec';

export const sheets = {
  sanitizeTabName(name: unknown): string {
    const cleaned = String(name ?? '')
      .replace(/[\[\]:*?/\\]/g, ' ')
      .replace(/[\x00-\x1F\x7F]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90)
      .trim();
    return cleaned || 'DE06_Activity';
  },

  async syncTab(
    apiUrl: string,
    action: string,
    payload: Record<string, unknown> = {}
  ): Promise<Record<string, unknown>> {
    if (!apiUrl || !action) return { ok: false };
    try {
      return await runtime.api(apiUrl, action, payload, 1);
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'sync_failed'
      };
    }
  }
};

runtime.sheets = sheets;

export async function preUploadImage(params: {
  studentId: string;
  base64Data: string;
  fileName: string;
  mimeType: string;
}): Promise<{ imageUrl: string; fileUrl: string }> {
  const result = await runtime.api<{ imageUrl?: string; fileUrl?: string }>(
    API_URL,
    'preUploadImage',
    params
  );
  const imageUrl = runtime.safeUrl(result.imageUrl || result.fileUrl, true);
  const fileUrl = runtime.safeUrl(result.fileUrl || result.imageUrl, true);
  if (!imageUrl && !fileUrl) {
    throw new Error('ไม่ได้รับลิงก์รูปภาพจากเซิร์ฟเวอร์');
  }
  return { imageUrl: imageUrl || fileUrl, fileUrl: fileUrl || imageUrl };
}

export async function sendEmailReceipt(params: {
  studentId: string;
  studentName: string;
  orderSummary: string;
  totalPrice: number;
  email: string;
  transferDateTime: string;
  fileUrl: string;
  slipUrls: string;
}): Promise<void> {
  await runtime.api(API_URL, 'sendEmail', params, 0, { keepalive: true });
}

export function syncRowToMasterSheet(
  appConfig: AppConfig | null | undefined,
  task: Pick<Activity, 'id' | 'title' | 'sheetTabName'> | null | undefined,
  rowKey: string,
  headers: string[],
  rowValues: unknown[]
): void {
  try {
    const sheetUrl = String((appConfig && appConfig.MASTER_SHEET_URL) || '').trim();
    if (!sheetUrl || !task) return;
    void sheets
      .syncTab(API_URL, 'appendActivityRow', {
        activityId: task.id,
        tabName: sheets.sanitizeTabName(task.sheetTabName || task.title || task.id),
        headers,
        rowKey,
        rowValues
      })
      .catch(() => {});
  } catch {
    // Best-effort non-blocking sync
  }
}

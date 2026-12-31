import type { Activity } from '../types/activity';
import type { HistoryAnswerItem, HistoryAttachment, HistoryRow } from '../types/history';
import { extractBookingSizes } from './pricing';

export function stripEmojis(value: unknown): string {
  return String(value ?? '').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '');
}

export function historyDate(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'object' && value !== null) {
    const obj = value as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  if (typeof value === 'string') {
    const thai = value.match(
      /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\s,]+(?:เวลา\s*)?(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
    );
    if (thai) {
      let year = Number(thai[3]);
      if (year > 2400) year -= 543;
      return (
        Date.parse(
          `${year}-${thai[2].padStart(2, '0')}-${thai[1].padStart(2, '0')}T${(thai[4] || '00').padStart(2, '0')}:${thai[5] || '00'}:${thai[6] || '00'}+07:00`
        ) || 0
      );
    }
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  return new Date(String(value)).getTime() || 0;
}

export function historyTime(value: unknown): string {
  const time = historyDate(value);
  return time
    ? `${new Date(time).toLocaleString('th-TH', {
        timeZone: 'Asia/Bangkok',
        dateStyle: 'medium',
        timeStyle: 'short'
      })} น.`
    : 'ไม่ระบุวันเวลา';
}

export function historyUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^data:image\/(?:jpe?g|png|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed.replace(/\s+/g, '');
  }
  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

export function historyImageUrl(value: unknown, allowAnyHttps = false): string {
  let raw = value;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    raw = obj.imageUrl || obj.dataUrl || obj.url || '';
  }
  if (typeof raw !== 'string') return '';
  const safe = historyUrl(raw);
  if (!safe) return '';
  if (safe.indexOf('data:image/') === 0) return safe;
  if (allowAnyHttps) return safe;
  if (/\.(?:jpe?g|png|webp|gif)(?:[?#]|$)/i.test(safe)) return safe;
  if (
    /^https:\/\/(?:lh3\.googleusercontent\.com\/|firebasestorage\.googleapis\.com\/|storage\.googleapis\.com\/|drive\.google\.com\/(?:uc|thumbnail)\b)/i.test(
      safe
    )
  ) {
    return safe;
  }
  return '';
}

export function parseSlipAttachment(
  slip: unknown,
  index: number,
  fallbackTime?: unknown
): HistoryAttachment | null {
  if (!slip) return null;
  const obj: Record<string, unknown> =
    typeof slip === 'string' ? { url: slip } : (slip as Record<string, unknown>);
  const image = historyUrl(obj.imageUrl || obj.url);
  const file = historyUrl(obj.fileUrl || obj.url || obj.imageUrl);
  const timeText = stripEmojis(
    String(obj.transferDateTime || obj.transferTime || fallbackTime || 'ไม่ระบุวันเวลา')
  ).trim();
  return {
    label: `สลิปที่ ${index + 1}`,
    transferTimeText: timeText || 'ไม่ระบุวันเวลา',
    imageUrl: image,
    fileUrl: file && !file.startsWith('data:') ? file : ''
  };
}

export function extractRawSlipsFromRecord(data: Record<string, unknown>): unknown[] {
  if (Array.isArray(data.slips) && data.slips.length > 0) return data.slips;
  if (Array.isArray(data.slipUrls) && data.slipUrls.length > 0) return data.slipUrls;
  if (data.slipImageUrl || data.slipFileUrl || data.slipUrl) {
    return [
      {
        imageUrl: data.slipImageUrl || data.slipUrl,
        fileUrl: data.slipFileUrl || data.slipImageUrl || data.slipUrl
      }
    ];
  }
  return [];
}

export function buildBookingHistoryRow(
  data: Record<string, unknown>,
  source: string
): HistoryRow {
  const rawSlips = extractRawSlipsFromRecord(data);
  const fallbackTime = data.transferDateTime || data.transferTime;
  const slips = rawSlips
    .map((s, idx) => parseSlipAttachment(s, idx, fallbackTime))
    .filter((s): s is HistoryAttachment => s !== null);

  const sizes = extractBookingSizes(data);
  let bookingSummary = typeof data.summary === 'string' && data.summary.trim() ? data.summary.trim() : '';
  if (!bookingSummary) {
    const parts: string[] = [];
    if (sizes.xs > 0) parts.push(`XS ${sizes.xs} ตัว`);
    if (sizes.s > 0) parts.push(`S ${sizes.s} ตัว`);
    if (sizes.m > 0) parts.push(`M ${sizes.m} ตัว`);
    if (sizes.l > 0) parts.push(`L ${sizes.l} ตัว`);
    if (sizes.xl > 0) parts.push(`XL ${sizes.xl} ตัว`);
    if (sizes.xxl > 0) parts.push(`2XL ${sizes.xxl} ตัว`);
    if (sizes.otherNum > 0) parts.push(`${sizes.otherText || 'ไซส์พิเศษ'} ${sizes.otherNum} ตัว`);
    bookingSummary = parts.join(', ') || 'ไม่ระบุไซส์';
  }

  const paid = data.paymentStatus === 'paid' || data.status === 'paid';
  const totalPrice =
    data.totalPrice !== null && data.totalPrice !== '' && Number.isFinite(Number(data.totalPrice))
      ? Number(data.totalPrice)
      : null;
  // Paid Amount Invariant: never infer paidAmount from totalPrice when null/undefined/empty
  const paidAmount =
    data.paidAmount !== null &&
    data.paidAmount !== undefined &&
    data.paidAmount !== '' &&
    Number.isFinite(Number(data.paidAmount))
      ? Number(data.paidAmount)
      : null;

  return {
    type: 'booking',
    source,
    title: 'จองเสื้อช็อป',
    time: historyDate(data.bookedAt || data.createdAt || data.updatedAt),
    timeLabel: data.bookedAt || data.createdAt ? 'จองเมื่อ' : 'บันทึกล่าสุด',
    bookingSummary: stripEmojis(bookingSummary).trim(),
    totalPrice,
    paid,
    paidAmount,
    updatedAtText: data.updatedAt ? historyTime(data.updatedAt) : '',
    slips,
    canManageSlips: source === 'bookings'
  };
}

export function buildSubmissionHistoryRow(
  data: Record<string, unknown>,
  source: string,
  allTasks: Activity[] = []
): HistoryRow {
  const typeMap: Record<string, string> = {
    votes: 'vote',
    polls: 'vote',
    comments: 'comment',
    inquiries: 'inquiry'
  };
  const type = String(data.formType || typeMap[source] || 'form');
  const actId = String(data.activityId || data.taskId || '');
  const task = allTasks.find(t => t.id === actId);
  const title = stripEmojis(data.activityTitle || (task && task.title) || data.topic || 'กิจกรรมเดิม').trim();

  const titlePrefixMap: Record<string, string> = {
    vote: 'โหวต',
    comment: 'แสดงความคิดเห็น',
    inquiry: 'ส่งคำสอบถาม',
    form: 'ตอบแบบสอบถาม',
    product_order: 'สั่งซื้อสินค้า',
    registration: 'ลงทะเบียน'
  };
  const fullTitle = `${titlePrefixMap[type] || 'ส่งข้อมูล'} · ${title}`;
  const time = historyDate(
    data.timestamp ||
      data.createdAt ||
      data.votedAt ||
      data.submittedAt ||
      data.registeredAt ||
      data.formattedTime ||
      data.createdAtStr
  );

  const base: HistoryRow = {
    type,
    source,
    title: fullTitle,
    time,
    timeLabel: 'บันทึกเมื่อ'
  };

  if (type === 'vote') {
    base.optionText =
      data.optionText == null ? 'ไม่ระบุตัวเลือก' : stripEmojis(String(data.optionText)).trim();
    return base;
  }

  if (type === 'comment' || type === 'inquiry') {
    base.message = stripEmojis(String(data.message ?? '')).trim();
    base.imageUrl = historyUrl(data.imageUrl);
    return base;
  }

  if (type === 'registration') {
    base.regCode = String(data.regCode || data.regNumber || '-');
    base.regGroup =
      data.regGroup && typeof data.regGroup === 'object'
        ? (data.regGroup as { name?: string; shape?: string; color?: string })
        : null;
    base.regGroupDisplay = task?.regGroupDisplay || 'both';
    base.checkedIn = Boolean(data.checkedIn);
    base.checkedInAt = String(data.checkedInAt || '');
    return base;
  }

  // Form or product_order
  const answers =
    data.formData && typeof data.formData === 'object' && !Array.isArray(data.formData)
      ? (data.formData as Record<string, unknown>)
      : {};
  const imageQuestions = new Set<string>();
  const taskQs = (task && (task.formQuestions || task.questions)) || [];
  if (Array.isArray(taskQs)) {
    taskQs.forEach((item, idx) => {
      if (item && item.type === 'image_upload') {
        if (item.label) imageQuestions.add(String(item.label).trim());
        if (item.id) imageQuestions.add(String(item.id).trim());
        imageQuestions.add(`คำถามที่ ${idx + 1}`);
      }
    });
  }

  const parsedAnswers: HistoryAnswerItem[] = Object.keys(answers).map(q => {
    const rawVal = answers[q];
    const items = Array.isArray(rawVal) ? rawVal : [rawVal];
    const imageUrls: string[] = [];
    const textParts: string[] = [];
    const isImgQ = imageQuestions.has(String(q).trim());
    items.forEach(item => {
      const img = historyImageUrl(item, isImgQ);
      if (img) imageUrls.push(img);
      else if (item !== undefined && item !== null && item !== '') {
        textParts.push(typeof item === 'object' ? JSON.stringify(item) : String(item));
      }
    });
    return {
      question: stripEmojis(q).trim(),
      textAnswer: textParts.length
        ? stripEmojis(textParts.join(', ')).trim()
        : !imageUrls.length
          ? stripEmojis(rawVal).trim()
          : '',
      imageUrls
    };
  });

  base.answers = parsedAnswers;
  const topImage = historyImageUrl(data.imageUrl, false);
  if (topImage && !parsedAnswers.some(a => a.imageUrls.includes(topImage))) {
    base.topImageUrl = topImage;
  }

  if (type === 'product_order') {
    const pRawSlips = extractRawSlipsFromRecord(data);
    base.productSlips = pRawSlips
      .map((s, idx) => parseSlipAttachment(s, idx, data.transferDateTime))
      .filter((s): s is HistoryAttachment => s !== null);
  }

  return base;
}

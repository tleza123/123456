import {
  calculateShirtBooking,
  extractBookingSizes,
  type ShirtQuantitiesInput
} from '../lib/pricing';
import { runtime } from '../lib/runtime';
import type {
  AdminBookingItem,
  SizeBreakdownStats,
  SlipEntry
} from '../types/booking';
import { allDocuments, getDb, getServerTimestamp } from './firebase';

export async function getStudentBooking(studentId: string): Promise<Record<string, unknown> | null> {
  if (!studentId) return null;
  const db = await getDb();
  const snap = await db.collection('bookings').doc(studentId).get();
  return snap && snap.exists ? (snap.data() as Record<string, unknown>) : null;
}

export async function saveShirtBooking(params: {
  studentId: string;
  studentName: string;
  quantities: ShirtQuantitiesInput;
}): Promise<{ summary: string; totalPrice: number; status: 'paid' | 'pending' }> {
  const { studentId, studentName, quantities } = params;
  const calc = calculateShirtBooking(quantities);
  if (calc.totalQty <= 0) {
    throw new Error('กรุณาเลือกเสื้ออย่างน้อย 1 ตัว');
  }

  const db = await getDb();
  const bookingRef = db.collection('bookings').doc(studentId);
  let nextStatus: 'paid' | 'pending' = 'pending';

  await db.runTransaction(async (transaction: any) => {
    nextStatus = 'pending';
    const existingSnap = await transaction.get(bookingRef);
    let existingData: Record<string, unknown> | null = null;
    if (existingSnap && existingSnap.exists) {
      existingData = (existingSnap.data() || {}) as Record<string, unknown>;
      const hasExistingPayment =
        existingData.status === 'paid' ||
        existingData.paymentStatus === 'paid' ||
        (Array.isArray(existingData.slips) && existingData.slips.length > 0) ||
        Boolean(existingData.slipImageUrl || existingData.slipFileUrl || existingData.slipUrl);
      if (hasExistingPayment) {
        nextStatus = existingData.status === 'pending' ? 'pending' : 'paid';
      }
    }

    const ts = getServerTimestamp();
    transaction.set(
      bookingRef,
      {
        studentId,
        studentName,
        xs: calc.xs,
        s: calc.s,
        m: calc.m,
        l: calc.l,
        xl: calc.xl,
        xxl: calc.xxl,
        other: calc.otherText,
        otherNum: calc.otherNum,
        summary: calc.summary,
        totalPrice: calc.totalPrice,
        status: nextStatus,
        bookedAt: existingData?.bookedAt || ts,
        updatedAt: ts
      },
      { merge: true }
    );
  });

  runtime.invalidate('student:');
  return { summary: calc.summary, totalPrice: calc.totalPrice, status: nextStatus };
}

export async function mergeBookingSlipsTransaction(params: {
  studentId: string;
  getCurrentStudentId: () => string;
  phone: string;
  email: string;
  newSlips: SlipEntry[];
}): Promise<{
  slipsData: SlipEntry[];
  slipUrls: string[];
  overallTransferDateTime: string;
  orderSummary: string;
  totalPrice: number;
}> {
  const { studentId, getCurrentStudentId, phone, email, newSlips } = params;
  const db = await getDb();
  const bookingRef = db.collection('bookings').doc(studentId);
  let mergedSlips: SlipEntry[] = [];

  await db.runTransaction(async (transaction: any) => {
    const existingDoc = await transaction.get(bookingRef);
    if (getCurrentStudentId() !== studentId) {
      throw new Error('บัญชีผู้ใช้เปลี่ยน กรุณาเข้าสู่ระบบใหม่');
    }
    if (!existingDoc.exists) {
      throw new Error('ไม่พบรายการจอง กรุณาจองเสื้อก่อนแนบสลิป');
    }
    const existing = (existingDoc.data() || {}) as Record<string, unknown>;
    let previous: SlipEntry[] = Array.isArray(existing.slips) ? (existing.slips as SlipEntry[]) : [];
    if (!previous.length && Array.isArray(existing.slipUrls)) {
      previous = (existing.slipUrls as string[]).map(url => ({
        imageUrl: url,
        fileUrl: url,
        transferDateTime: String(existing.transferDateTime || '')
      }));
    }
    if (!previous.length && (existing.slipFileUrl || existing.slipImageUrl || existing.slipUrl)) {
      const img = String(existing.slipImageUrl || existing.slipUrl || existing.slipFileUrl || '');
      const file = String(existing.slipFileUrl || existing.slipUrl || existing.slipImageUrl || '');
      previous = [
        {
          imageUrl: img,
          fileUrl: file,
          transferDateTime: String(existing.transferDateTime || existing.transferTime || '')
        }
      ];
    }

    const merged = new Map<string, SlipEntry>();
    previous.concat(newSlips).forEach(slip => {
      const slipKey = slip.fileUrl || slip.imageUrl || slip.url || '';
      if (slipKey) merged.set(slipKey, slip);
    });
    mergedSlips = Array.from(merged.values());
    const primary = mergedSlips[0] || ({} as SlipEntry);
    const slipUrls = mergedSlips.map(s => s.fileUrl || s.imageUrl || s.url || '').filter(Boolean);
    const overallDateTime = mergedSlips
      .map((s, i) => `สลิป ${i + 1}: ${s.transferDateTime || s.transferTime || ''}`)
      .join('\n');

    transaction.set(
      bookingRef,
      {
        slipImageUrl: primary.imageUrl || primary.url || '',
        slipFileUrl: primary.fileUrl || primary.url || '',
        slips: mergedSlips,
        slipUrls,
        slipCount: mergedSlips.length,
        phone,
        email,
        transferDateTime: overallDateTime,
        status: 'paid',
        updatedAt: getServerTimestamp()
      },
      { merge: true }
    );
  });

  const bookingDoc = await bookingRef.get();
  const bookingData = (bookingDoc?.exists ? bookingDoc.data() : {}) as Record<string, unknown>;
  const slipUrls = mergedSlips.map(s => s.fileUrl || s.imageUrl || s.url || '').filter(Boolean);
  const overallTransferDateTime = mergedSlips
    .map((s, i) => `สลิป ${i + 1}: ${s.transferDateTime || s.transferTime || ''}`)
    .join('\n');

  runtime.invalidate('student:');
  return {
    slipsData: mergedSlips,
    slipUrls,
    overallTransferDateTime,
    orderSummary: String(bookingData.summary || ''),
    totalPrice: Number(bookingData.totalPrice) || 0
  };
}

export function createEmptySizeBreakdownStats(): SizeBreakdownStats {
  const empty = () => ({
    xs: 0,
    s: 0,
    m: 0,
    l: 0,
    xl: 0,
    xxl: 0,
    other: 0,
    totalShirts: 0,
    totalIncome: 0,
    orders: 0,
    customMap: {} as Record<string, number>
  });
  return { all: empty(), paid: empty(), pending: empty() };
}

export function processBookingsSnapshots(
  snapshots: any[],
  studentsMap: Record<string, string> = {}
): {
  list: AdminBookingItem[];
  stats: SizeBreakdownStats;
  fingerprint: string;
} {
  const unique = new Map<string, any>();
  if (snapshots[1]) {
    snapshots[1].forEach((doc: any) => {
      const d = doc.data ? doc.data() : {};
      unique.set(String(d.studentId || doc.id), doc);
    });
  }
  if (snapshots[0]) {
    snapshots[0].forEach((doc: any) => {
      const d = doc.data ? doc.data() : {};
      unique.set(String(d.studentId || doc.id), doc);
    });
  }

  const fingerprint = JSON.stringify(
    snapshots.map(snapshot =>
      (snapshot.docs || []).map((doc: any) => [doc.id, doc.data ? doc.data() : {}])
    )
  );

  const list: AdminBookingItem[] = [];
  const stats = createEmptySizeBreakdownStats();

  unique.forEach(doc => {
    const data = (doc.data ? doc.data() : {}) as Record<string, unknown>;
    const studentId = String(data.studentId || doc.id);
    const name = String(data.studentName || studentsMap[studentId] || `นักศึกษา ${studentId}`);
    const explicitStatus = data.status || data.paymentStatus;
    const isPaid = explicitStatus
      ? explicitStatus === 'paid'
      : Boolean(
          data.slipImageUrl ||
            data.slipUrl ||
            (Array.isArray(data.slips) && data.slips.length) ||
            (Array.isArray(data.slipUrls) && data.slipUrls.length)
        );
    const statusKey: 'paid' | 'pending' = isPaid ? 'paid' : 'pending';
    const totalPrice = Number(data.totalPrice) || 0;
    const sizes = extractBookingSizes(data);

    (['all', statusKey] as const).forEach(cat => {
      const st = stats[cat];
      st.orders++;
      st.totalShirts += sizes.totalQty;
      st.totalIncome += totalPrice;
      st.xs += sizes.xs;
      st.s += sizes.s;
      st.m += sizes.m;
      st.l += sizes.l;
      st.xl += sizes.xl;
      st.xxl += sizes.xxl;
      st.other += sizes.otherNum;

      if (sizes.otherNum > 0 && sizes.otherText) {
        const parsed = sizes.otherText
          .split(',')
          .map(item => item.trim().match(/^(.*?)\s*\((\d+)(?:\s*ตัว)?\)$/));
        const exact =
          parsed.every(Boolean) &&
          parsed.reduce((sum, item) => sum + Number(item![2]), 0) === sizes.otherNum;
        const entries: [string, number][] = exact
          ? parsed.map(item => [item![1].trim(), Number(item![2])])
          : [[sizes.otherText, sizes.otherNum]];
        entries.forEach(([label, quantity]) => {
          st.customMap[label] = (st.customMap[label] || 0) + quantity;
        });
      }
    });

    let slips: SlipEntry[] = [];
    if (Array.isArray(data.slips) && data.slips.length > 0) {
      slips = (data.slips as Record<string, unknown>[]).map((s, idx) => ({
        width: s.width as number | undefined,
        height: s.height as number | undefined,
        fileUrl: String(s.fileUrl || s.url || s.imageUrl || ''),
        imageUrl: String(s.imageUrl || s.url || s.fileUrl || ''),
        fileName: String(s.fileName || s.name || `สลิป ${idx + 1}`),
        transferDateTime: String(s.transferDateTime || s.transferTime || data.transferDateTime || '-')
      }));
    } else if (Array.isArray(data.slipUrls) && data.slipUrls.length > 0) {
      slips = (data.slipUrls as string[]).map((u, idx) => ({
        fileUrl: u,
        imageUrl: u,
        fileName: `สลิป ${idx + 1}`,
        transferDateTime: String(data.transferDateTime || '-')
      }));
    } else if (data.slipFileUrl || data.slipImageUrl || data.slipUrl) {
      const u = String(data.slipFileUrl || data.slipImageUrl || data.slipUrl);
      slips = [
        {
          fileUrl: u,
          imageUrl: String(data.slipImageUrl || u),
          fileName: 'สลิปชำระเงิน',
          transferDateTime: String(data.transferDateTime || '-')
        }
      ];
    }

    slips = slips.map(s => ({
      ...s,
      fileUrl: runtime.safeUrl(s.fileUrl || s.url || s.imageUrl, true),
      imageUrl: runtime.safeUrl(s.imageUrl || s.url || s.fileUrl, true),
      fileName: s.fileName || s.name || '',
      transferDateTime: s.transferDateTime || s.transferTime || ''
    }));
    const slipUrls = slips.map(s => s.fileUrl || s.imageUrl).filter(Boolean);

    const paidAmount =
      data.paidAmount == null || data.paidAmount === '' || !Number.isFinite(Number(data.paidAmount))
        ? null
        : Number(data.paidAmount);

    list.push({
      studentId,
      name,
      summary: String(data.summary || '-'),
      totalPrice,
      paidAmount,
      status: statusKey,
      transferDateTime: String(data.transferDateTime || '-'),
      slipUrl: slipUrls[0] || '',
      slipUrls,
      slips,
      phone: String(data.phone || ''),
      email: String(data.email || ''),
      sizes
    });
  });

  stats.all.paidAmount = list.reduce((sum, b) => sum + (b.paidAmount || 0), 0);

  return { list, stats, fingerprint };
}

export async function fetchAdminBookings(params: {
  scope: 'current' | 'combined';
  studentsMap?: Record<string, string>;
  liveSnapshots?: any[];
}): Promise<{
  list: AdminBookingItem[];
  stats: SizeBreakdownStats;
  bookingsComplete: boolean;
  failures: Array<{ name: string; error: unknown }>;
  fingerprint: string;
}> {
  const { scope, studentsMap = {}, liveSnapshots } = params;
  const db = await getDb();
  const names = scope === 'combined' ? ['bookings', 'orders_shirts'] : ['bookings'];

  const results = liveSnapshots
    ? liveSnapshots.map(value => ({ status: 'fulfilled' as const, value }))
    : await Promise.allSettled(names.map(name => allDocuments(db.collection(name), 200, false, true)));

  const failures = results.flatMap((result, index) =>
    result.status === 'rejected' ? [{ name: names[index], error: result.reason }] : []
  );
  if (results.every(result => result.status === 'rejected')) {
    throw failures[0].error;
  }

  const snapshots = results.map(result =>
    result.status === 'fulfilled' ? result.value : { docs: [], forEach() {} }
  );
  const processed = processBookingsSnapshots(snapshots, studentsMap);
  return {
    list: processed.list,
    stats: processed.stats,
    bookingsComplete: failures.length === 0,
    failures,
    fingerprint: processed.fingerprint
  };
}

export function buildBookingExportRows(list: AdminBookingItem[]): {
  headers: string[];
  rows: (string | number)[][];
} {
  const headers = [
    'รหัสนักศึกษา',
    'ชื่อ-สกุล',
    'เบอร์โทร',
    'อีเมล',
    'XS',
    'S',
    'M',
    'L',
    'XL',
    '2XL',
    'อื่นๆ',
    'ระบุไซส์อื่นๆ',
    'สรุปไซส์',
    'จำนวนตัว',
    'ยอดเงิน (บาท)',
    'สถานะ',
    'จำนวนสลิป',
    'เวลาโอน',
    'ลิงก์สลิปทั้งหมด'
  ];

  const rows = list.map(b => [
    b.studentId,
    b.name,
    b.phone || '-',
    b.email || '-',
    b.sizes ? b.sizes.xs : 0,
    b.sizes ? b.sizes.s : 0,
    b.sizes ? b.sizes.m : 0,
    b.sizes ? b.sizes.l : 0,
    b.sizes ? b.sizes.xl : 0,
    b.sizes ? b.sizes.xxl : 0,
    b.sizes ? b.sizes.otherNum : 0,
    b.sizes && b.sizes.otherText ? b.sizes.otherText : '-',
    b.summary,
    b.sizes ? b.sizes.totalQty : 1,
    b.totalPrice,
    b.status === 'paid' ? 'ชำระแล้ว' : 'รอชำระ',
    b.slipUrls ? b.slipUrls.length : b.slipUrl ? 1 : 0,
    b.transferDateTime,
    b.slipUrls && b.slipUrls.length > 0 ? b.slipUrls.join('\n') : b.slipUrl || '-'
  ]);

  return { headers, rows };
}

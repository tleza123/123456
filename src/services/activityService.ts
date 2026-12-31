import { buildBookingHistoryRow, buildSubmissionHistoryRow } from '../lib/historyParser';
import { getRegBounds, registration } from '../lib/registration';
import { runtime } from '../lib/runtime';
import { formatBangkokNow, time } from '../lib/time';
import type {
  Activity,
  CheckinRecord,
  CommentRecord,
  PollVoteRecord,
  RegistrationRecord
} from '../types/activity';
import type { SlipEntry } from '../types/booking';
import type { HistoryRow } from '../types/history';
import { allDocuments, decodeFirestoreDoc, canFetchFirestoreRest, getDb, getProjectId, getServerTimestamp } from './firebase';

// =============================================
//  Poll Votes
// =============================================
export async function loadPollVotes(activityId: string): Promise<PollVoteRecord[]> {
  const db = await getDb();
  const votes: PollVoteRecord[] = [];
  const seenStudents = new Set<string>();

  const appendVote = (doc: any) => {
    const d = doc.data() as PollVoteRecord;
    if (d.studentId && seenStudents.has(String(d.studentId))) return;
    votes.push(d);
    if (d.studentId) seenStudents.add(String(d.studentId));
  };

  try {
    const snapshot = await db.collection('votes').where('activityId', '==', activityId).get();
    snapshot.forEach(appendVote);
  } catch (err) {
    if (runtime.isPermissionError(err)) {
      const fbSnap = await db
        .collection('dynamic_submissions')
        .where('activityId', '==', activityId)
        .where('formType', '==', 'vote')
        .get();
      fbSnap.forEach(appendVote);
    } else {
      throw err;
    }
  }

  // Optional legacy `polls` read (tolerates permission-denied gracefully)
  let pollsPermissionDenied = false;
  try {
    const legacySnap = await db.collection('polls').where('activityId', '==', activityId).get();
    legacySnap.forEach(appendVote);
  } catch (err) {
    if (runtime.isPermissionError(err)) {
      pollsPermissionDenied = true;
    }
  }

  if (!pollsPermissionDenied) {
    try {
      const legacyTaskSnap = await db.collection('polls').where('taskId', '==', activityId).get();
      legacyTaskSnap.forEach(appendVote);
    } catch {
      // Ignore permission-denied or missing legacy polls collection
    }
  }

  return votes;
}

export async function submitPollVoteTransaction(params: {
  task: Activity;
  studentId: string;
  studentName: string;
  optionIndex: number;
  optionText: string;
  getCurrentStudentId: () => string;
  isActivityStillOpen: () => boolean;
}): Promise<PollVoteRecord> {
  const { task, studentId, studentName, optionIndex, optionText, getCurrentStudentId, isActivityStillOpen } = params;
  const db = await getDb();
  const voteDocId = `${task.id}_${studentId}`;
  const voteData: PollVoteRecord = {
    activityId: task.id,
    studentId,
    studentName,
    activityTitle: task.title || '',
    optionIndex,
    optionText,
    votedAt: formatBangkokNow(time.now()),
    timestamp: getServerTimestamp(),
    formType: 'vote'
  };

  try {
    await db.runTransaction(async (transaction: any) => {
      const ref = db.collection('votes').doc(voteDocId);
      const oldVote = await transaction.get(ref);
      if (getCurrentStudentId() !== studentId || !isActivityStillOpen()) {
        throw new Error('กิจกรรมหรือบัญชีเปลี่ยนแล้ว');
      }
      if (oldVote.exists && task.allowChangeVote === false) {
        throw new Error('กิจกรรมนี้ไม่อนุญาตให้เปลี่ยนผลโหวต');
      }
      transaction.set(ref, voteData);
    });
  } catch (err) {
    if (runtime.isPermissionError(err)) {
      await db.collection('dynamic_submissions').doc(voteDocId).set(voteData);
    } else {
      throw err;
    }
  }

  runtime.invalidate('student:');
  return voteData;
}

// =============================================
//  Comments
// =============================================
export async function loadComments(activityId: string): Promise<CommentRecord[]> {
  const db = await getDb();
  const comments: CommentRecord[] = [];
  const seenIds = new Set<string>();
  const appendComment = (doc: any) => {
    if (!doc || !doc.id || seenIds.has(doc.id)) return;
    seenIds.add(doc.id);
    comments.push({ id: doc.id, ...(doc.data() as Omit<CommentRecord, 'id'>) });
  };

  try {
    const snapshot = await db
      .collection('comments')
      .where('activityId', '==', activityId)
      .orderBy('createdAt', 'desc')
      .limit(30)
      .get();
    snapshot.forEach(appendComment);

    try {
      const legacyTaskSnap = await db.collection('comments').where('taskId', '==', activityId).get();
      legacyTaskSnap.forEach(appendComment);
    } catch {
      // Ignore permission-denied or missing legacy taskId comments
    }

    try {
      const fallbackSnap = await db
        .collection('dynamic_submissions')
        .where('activityId', '==', activityId)
        .where('formType', '==', 'comment')
        .get();
      fallbackSnap.forEach(appendComment);
    } catch {
      // Ignore permission-denied on fallback comments
    }
  } catch (err) {
    if (runtime.isPermissionError(err)) {
      const fbSnap = await db
        .collection('dynamic_submissions')
        .where('activityId', '==', activityId)
        .where('formType', '==', 'comment')
        .get();
      fbSnap.forEach(appendComment);

      try {
        const fbTaskSnap = await db
          .collection('dynamic_submissions')
          .where('taskId', '==', activityId)
          .where('formType', '==', 'comment')
          .get();
        fbTaskSnap.forEach(appendComment);
      } catch {
        // Ignore permission-denied
      }
    } else {
      throw err;
    }
  }
  return comments;
}

export async function postCommentRecord(params: {
  task: Activity;
  studentId: string;
  studentName: string;
  message: string;
  imageUrl: string;
}): Promise<CommentRecord> {
  const { task, studentId, studentName, message, imageUrl } = params;
  const db = await getDb();
  const payload = {
    activityId: task.id,
    studentId,
    studentName,
    activityTitle: task.title || '',
    message,
    imageUrl,
    createdAt: getServerTimestamp(),
    formattedTime: formatBangkokNow(time.now()),
    formType: 'comment' as const
  };

  let newDocRef: any;
  try {
    newDocRef = await db.collection('comments').add(payload);
  } catch (err) {
    if (runtime.isPermissionError(err)) {
      newDocRef = await db.collection('dynamic_submissions').add(payload);
    } else {
      throw err;
    }
  }

  runtime.invalidate('student:');
  return { id: newDocRef.id, ...payload };
}

export async function deleteOwnCommentRecord(params: {
  docId: string;
  activityId: string;
  studentId: string;
}): Promise<boolean> {
  const { docId, activityId, studentId } = params;
  const db = await getDb();
  try {
    const ref = db.collection('comments').doc(docId);
    const doc = await ref.get();
    const data = doc.exists ? doc.data() || {} : {};
    if (!doc.exists || data.studentId !== studentId || (data.activityId || data.taskId) !== activityId) {
      return false;
    }
    await ref.delete();
  } catch (err) {
    if (!runtime.isPermissionError(err)) throw err;
    const legacyRef = db.collection('dynamic_submissions').doc(docId);
    const legacyDoc = await legacyRef.get();
    const legacyData = legacyDoc.exists ? legacyDoc.data() || {} : {};
    if (
      !legacyDoc.exists ||
      legacyData.studentId !== studentId ||
      (legacyData.activityId || legacyData.taskId) !== activityId
    ) {
      return false;
    }
    await legacyRef.delete();
  }
  runtime.invalidate('student:');
  return true;
}

// =============================================
//  Dynamic Forms
// =============================================
export async function loadStudentFormSubmissions(
  activityId: string,
  studentId: string
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const db = await getDb();
  const snap = await db
    .collection('dynamic_submissions')
    .where('activityId', '==', activityId)
    .where('studentId', '==', studentId)
    .get();
  const docs: Array<{ id: string; data: Record<string, unknown> }> = [];
  snap.forEach((doc: any) => {
    const d = (doc.data() || {}) as Record<string, unknown>;
    if (d.formType && d.formType !== 'form') return;
    docs.push({ id: doc.id, data: d });
  });
  docs.sort((a, b) => {
    const ta =
      a.data.timestamp && typeof (a.data.timestamp as { toMillis?: () => number }).toMillis === 'function'
        ? (a.data.timestamp as { toMillis: () => number }).toMillis()
        : 0;
    const tb =
      b.data.timestamp && typeof (b.data.timestamp as { toMillis?: () => number }).toMillis === 'function'
        ? (b.data.timestamp as { toMillis: () => number }).toMillis()
        : 0;
    return tb - ta;
  });
  return docs;
}

export async function submitFormResponse(params: {
  task: Activity;
  studentId: string;
  studentName: string;
  answersByLabel: Record<string, unknown>;
  formAnswersById: Record<string, unknown>;
  submittedAt: string;
  editingDocId?: string;
  maxResponses: number;
  getCurrentStudentId: () => string;
}): Promise<{ docId: string; payload: Record<string, unknown> }> {
  const {
    task,
    studentId,
    studentName,
    answersByLabel,
    formAnswersById,
    submittedAt,
    editingDocId,
    maxResponses,
    getCurrentStudentId
  } = params;
  const db = await getDb();

  const payload = {
    activityId: task.id,
    studentId,
    studentName,
    activityTitle: task.title || '',
    formType: 'form',
    formData: answersByLabel,
    formAnswersById: { ...formAnswersById },
    submittedAt,
    timestamp: getServerTimestamp()
  };

  const serialized = JSON.stringify(payload);
  const payloadBytes = typeof Blob === 'function' ? new Blob([serialized]).size : serialized.length;
  if (payloadBytes > 750 * 1024) {
    throw new Error('ขนาดข้อมูลรวมใหญ่เกินกำหนด กรุณาลดขนาดหรือจำนวนรูปภาพ');
  }

  let docId = '';
  if (editingDocId) {
    docId = editingDocId;
    await db.collection('dynamic_submissions').doc(docId).set(payload, { merge: true });
  } else if (maxResponses === 1) {
    docId = `${task.id}_${studentId}`;
    await db.runTransaction(async (tx: any) => {
      const ref = db.collection('dynamic_submissions').doc(docId);
      const existingSnap = await tx.get(ref);
      if (getCurrentStudentId() !== studentId) throw new Error('identity');
      if (existingSnap.exists) throw new Error('quota_exceeded');
      tx.set(ref, payload);
    });
  } else {
    const newRef = await db.collection('dynamic_submissions').add(payload);
    docId = newRef && newRef.id ? newRef.id : `${task.id}_${studentId}_${Date.now()}`;
  }

  runtime.invalidate('student:');
  return { docId, payload };
}

// =============================================
//  Product Orders
// =============================================
export async function loadPendingProductOrder(
  activityId: string,
  studentId: string
): Promise<{ docId: string; data: Record<string, unknown> } | null> {
  const db = await getDb();
  const snap = await db.collection('dynamic_submissions').where('studentId', '==', studentId).get();
  let pending: { docId: string; data: Record<string, unknown> } | null = null;
  snap.forEach((doc: any) => {
    const d = (doc.data() || {}) as Record<string, unknown>;
    if (d.activityId === activityId && d.formType === 'product_order' && d.status !== 'paid') {
      pending = { docId: doc.id, data: d };
    }
  });
  return pending;
}

export async function createProductOrder(params: {
  task: Activity;
  studentId: string;
  studentName: string;
  selection: Record<string, string>;
  quote: { unitPrice: number; totalPrice: number; quantity: number };
  formData: Record<string, string | number>;
}): Promise<{ docId: string }> {
  const { task, studentId, studentName, selection, quote, formData } = params;
  const db = await getDb();
  const orderRef = await db.collection('dynamic_submissions').add({
    activityId: task.id,
    activityTitle: task.title,
    studentId,
    studentName,
    formType: 'product_order',
    formData,
    productSnapshot: { title: task.title, selection, ...quote },
    status: 'pending',
    submittedAt: formatBangkokNow(time.now()),
    timestamp: getServerTimestamp()
  });
  runtime.invalidate('student:');
  return { docId: orderRef?.id || '' };
}

export function buildProductSlipPatch(params: {
  slips: SlipEntry[];
  phone?: string;
  formData?: Record<string, string | number>;
  paidAt?: string;
  updatedAt?: unknown;
}) {
  const {
    slips,
    phone = '',
    formData = {},
    paidAt = formatBangkokNow(time.now()),
    updatedAt = getServerTimestamp()
  } = params;
  const primary = slips[0] || ({} as SlipEntry);
  const slipUrls = slips.map(s => s.fileUrl || s.imageUrl).filter(Boolean);
  const transferDateTime = slips
    .map((s, i) => `สลิป ${i + 1}: ${s.transferDateTime || ''}`)
    .join('\n');
  const nextFormData = { ...formData, สถานะ: 'แนบสลิปแล้ว' };

  return {
    slips,
    slipImageUrl: primary.imageUrl || '',
    slipFileUrl: primary.fileUrl || primary.imageUrl || '',
    slipUrls,
    slipCount: slips.length,
    transferDateTime,
    contactPhone: phone,
    status: 'paid',
    formData: nextFormData,
    paidAt,
    updatedAt
  };
}

export function measureProductSlipPatchBytes(
  entries: SlipEntry[],
  extra?: {
    phone?: string;
    formData?: Record<string, string | number>;
    paidAt?: string;
    updatedAt?: unknown;
  }
): number {
  const patch = buildProductSlipPatch({
    slips: entries,
    phone: extra?.phone,
    formData: extra?.formData,
    paidAt: extra?.paidAt,
    updatedAt: extra?.updatedAt
  });
  const serialized = JSON.stringify(patch);
  return typeof Blob === 'function' ? new Blob([serialized]).size : serialized.length;
}

export async function saveProductPaymentSlips(params: {
  orderDocId: string;
  slips: SlipEntry[];
  phone: string;
  formData: Record<string, string | number>;
}): Promise<{ slipUrls: string[]; transferDateTime: string }> {
  const { orderDocId, slips, phone, formData } = params;
  const db = await getDb();
  const paidAt = formatBangkokNow(time.now());
  const updatedAt = getServerTimestamp();
  const patch = buildProductSlipPatch({
    slips,
    phone,
    formData,
    paidAt,
    updatedAt
  });

  // Guard 750 KB Firestore document size limit when inline dataUrl fallback is used
  const bytes = measureProductSlipPatchBytes(slips, {
    phone,
    formData,
    paidAt,
    updatedAt
  });
  if (bytes > 750 * 1024) {
    throw new Error('ขนาดสลิปรวมใหญ่เกินขีดจำกัด กรุณาลองอัปโหลดใหม่อีกครั้ง');
  }

  await db.collection('dynamic_submissions').doc(orderDocId).set(patch, { merge: true });
  runtime.invalidate('student:');
  return { slipUrls: patch.slipUrls, transferDateTime: patch.transferDateTime };
}

// =============================================
//  Geofenced Check-in
// =============================================
export function getCheckinDeviceId(): string {
  const key = 'de06_device_id';
  let id = runtime.storage.getItem(key);
  if (id && typeof id === 'string' && id.trim()) return id.trim();
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    id = crypto.randomUUID();
  } else {
    id = `dev-${time.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
  }
  runtime.storage.setItem(key, id);
  return id;
}

export async function isCheckinDeviceLocked(actId: string, identity: string): Promise<boolean> {
  const usedBy = runtime.storage.getItem('de06_checkin_' + actId);
  if (!usedBy || usedBy === identity) return false;
  const db = await getDb();
  const deviceId = getCheckinDeviceId();
  const devDocId = `${actId}_${deviceId}`;
  try {
    let devSnap: any;
    try {
      devSnap = await db.collection('checkin_devices').doc(devDocId).get();
    } catch (devErr) {
      if (runtime.isPermissionError(devErr)) {
        devSnap = await db
          .collection('dynamic_submissions')
          .doc('checkin_device_' + devDocId)
          .get();
      } else {
        throw devErr;
      }
    }
    if (!devSnap || !devSnap.exists) {
      runtime.storage.removeItem('de06_checkin_' + actId);
      return false;
    }
    const data = (devSnap.data() || {}) as Record<string, unknown>;
    const lockOwner = String(data.studentId || data.ownerId || '');
    if (lockOwner === identity) {
      runtime.storage.removeItem('de06_checkin_' + actId);
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

export async function readStudentCheckinRecord(
  actId: string,
  identity: string
): Promise<CheckinRecord | null> {
  const db = await getDb();
  const recId = `${actId}_${identity}`;
  let snap: any;
  let usedFallback = false;
  try {
    snap = await db.collection('checkins').doc(recId).get();
  } catch (err) {
    if (runtime.isPermissionError(err)) {
      usedFallback = true;
      snap = await db.collection('dynamic_submissions').doc(recId).get();
    } else {
      throw err;
    }
  }
  const recData = snap && snap.exists ? (snap.data() as Record<string, unknown>) : null;
  if (recData && (!usedFallback || recData.formType === 'checkin')) {
    return recData as unknown as CheckinRecord;
  }
  return null;
}

export async function submitCheckinTransaction(params: {
  task: Activity;
  studentId: string;
  studentName: string;
  status: 'ontime' | 'late';
  location: { lat: number; lng: number; accuracy: number | null; distance: number };
  photo: { dataUrl: string; width: number; height: number };
  checkedAt: string;
  getCurrentStudentId: () => string;
}): Promise<CheckinRecord> {
  const { task, studentId, studentName, status, location, photo, checkedAt, getCurrentStudentId } = params;
  const db = await getDb();
  const deviceId = getCheckinDeviceId();
  const serverTs = getServerTimestamp();
  const recDocId = `${task.id}_${studentId}`;
  const devDocId = `${task.id}_${deviceId}`;

  const record: CheckinRecord = {
    activityId: task.id,
    activityTitle: task.title || '',
    studentId,
    studentName: studentName || '',
    status,
    lat: location.lat,
    lng: location.lng,
    accuracy:
      location.accuracy !== null && Number.isFinite(location.accuracy)
        ? Math.round(location.accuracy * 10) / 10
        : null,
    distance: Math.round(location.distance * 10) / 10,
    deviceId,
    isManual: false,
    manualBy: '',
    checkedAt,
    timestamp: serverTs,
    formType: 'checkin'
  };

  const photoDoc = {
    activityId: task.id,
    studentId,
    imageUrl: photo.dataUrl,
    imageWidth: photo.width,
    imageHeight: photo.height
  };

  const deviceDoc = {
    activityId: task.id,
    studentId,
    deviceId,
    timestamp: serverTs
  };

  try {
    await db.runTransaction(async (tx: any) => {
      const recRef = db.collection('checkins').doc(recDocId);
      const devRef = db.collection('checkin_devices').doc(devDocId);
      const snaps = await Promise.all([tx.get(recRef), tx.get(devRef)]);
      if (getCurrentStudentId() !== studentId) throw new Error('identity');
      if (snaps[0].exists) throw new Error('already');
      if (snaps[1].exists && snaps[1].data().studentId !== studentId) throw new Error('device');
      tx.set(recRef, record);
      tx.set(db.collection('checkin_photos').doc(recDocId), photoDoc);
      tx.set(devRef, deviceDoc);
    });
  } catch (txErr) {
    if (runtime.isPermissionError(txErr)) {
      const fallbackPhoto = {
        activityId: task.id,
        ownerId: studentId,
        imageUrl: photo.dataUrl,
        imageWidth: photo.width,
        imageHeight: photo.height,
        formType: 'checkin_photo'
      };
      const fallbackDeviceDoc = {
        activityId: task.id,
        ownerId: studentId,
        deviceId,
        timestamp: serverTs,
        formType: 'checkin_device'
      };
      await db.runTransaction(async (tx: any) => {
        const recRef = db.collection('dynamic_submissions').doc(recDocId);
        const devRef = db.collection('dynamic_submissions').doc('checkin_device_' + devDocId);
        const snaps = await Promise.all([tx.get(recRef), tx.get(devRef)]);
        if (getCurrentStudentId() !== studentId) throw new Error('identity');
        if (snaps[0].exists) throw new Error('already');
        if (snaps[1].exists && snaps[1].data().ownerId !== studentId) throw new Error('device');
        tx.set(recRef, record);
        tx.set(db.collection('dynamic_submissions').doc('checkin_photo_' + recDocId), fallbackPhoto);
        tx.set(devRef, fallbackDeviceDoc);
      });
    } else {
      throw txErr;
    }
  }

  runtime.storage.setItem('de06_checkin_' + task.id, studentId);
  runtime.invalidate('student:');
  return record;
}

// =============================================
//  Registration + Check-in
// =============================================
export async function readRegDocFresh(docId: string): Promise<any> {
  const db = await getDb();
  try {
    return await db.collection('dynamic_submissions').doc(docId).get({ source: 'server' });
  } catch (serverErr) {
    if (canFetchFirestoreRest()) {
      try {
        const projectId = getProjectId();
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/dynamic_submissions/${encodeURIComponent(docId)}`;
        const res = await fetch(url, { cache: 'no-store' });
        if (res.status === 404) return { exists: false, data: () => undefined };
        if (res.ok) {
          const decoded = decodeFirestoreDoc(await res.json());
          return { exists: true, data: () => decoded };
        }
      } catch {
        // Fallback to cache/default get
      }
    }
    return await db.collection('dynamic_submissions').doc(docId).get();
  }
}

export async function submitRegistrationTransaction(params: {
  task: Activity;
  studentId: string;
  studentName: string;
  registeredAt: string;
  getCurrentStudentId: () => string;
}): Promise<RegistrationRecord> {
  const { task, studentId, studentName, registeredAt, getCurrentStudentId } = params;
  const db = await getDb();
  const bounds = getRegBounds(task);
  const serverTs = getServerTimestamp();
  const regDocId = `reg_${task.id}_${studentId}`;
  const cntDocId = `reg_counter_${task.id}`;
  let createdRecord: RegistrationRecord | null = null;

  await db.runTransaction(async (tx: any) => {
    const regRef = db.collection('dynamic_submissions').doc(regDocId);
    const cntRef = db.collection('dynamic_submissions').doc(cntDocId);
    const [regSnap, cntSnap] = await Promise.all([tx.get(regRef), tx.get(cntRef)]);
    if (getCurrentStudentId() !== studentId) throw new Error('identity');
    if (regSnap.exists) throw new Error('already_registered');
    const cntData = cntSnap.exists ? cntSnap.data() || {} : {};
    const assignedNum = Math.max(
      bounds.startNum,
      Number.isFinite(Number(cntData.nextNumber)) ? Number(cntData.nextNumber) : bounds.startNum
    );
    if (assignedNum > bounds.endNum) throw new Error('full');
    const regCode = registration.formatCode(task, assignedNum);
    const nextCount = (Number.isFinite(Number(cntData.count)) ? Number(cntData.count) : 0) + 1;
    const assignedGroupRes = registration.assignGroup(task, assignedNum, studentId, cntData.groupCounts);
    const assignedGroup = assignedGroupRes ? assignedGroupRes.group : null;
    const nextGroupCounts: Record<string, number> = { ...(cntData.groupCounts || {}) };
    if (assignedGroupRes) {
      const gk = String(assignedGroupRes.index);
      nextGroupCounts[gk] =
        (Number.isFinite(Number(nextGroupCounts[gk])) ? Number(nextGroupCounts[gk]) : 0) + 1;
    }

    createdRecord = {
      activityId: task.id,
      activityTitle: task.title || '',
      studentId,
      studentName: studentName || '',
      formType: 'registration',
      regNumber: assignedNum,
      regCode,
      regGroup: assignedGroup,
      registeredAt,
      timestamp: serverTs,
      checkedIn: false,
      checkedInAt: '',
      checkedInBy: '',
      checkinLat: null,
      checkinLng: null,
      checkinDistance: null
    };

    tx.set(regRef, createdRecord);
    tx.set(
      cntRef,
      {
        activityId: task.id,
        formType: 'reg_counter',
        nextNumber: assignedNum + 1,
        count: nextCount,
        groupCounts: nextGroupCounts,
        updatedAt: serverTs
      },
      { merge: true }
    );
  });

  if (!createdRecord) throw new Error('registration_failed');
  runtime.invalidate(`student:reg:${studentId}:${task.id}`);
  return createdRecord;
}

export async function submitRegistrationCheckinTransaction(params: {
  task: Activity;
  studentId: string;
  checkedInAt: string;
  location: { lat: number; lng: number; distance: number } | null;
  getCurrentStudentId: () => string;
}): Promise<RegistrationRecord> {
  const { task, studentId, checkedInAt, location, getCurrentStudentId } = params;
  const db = await getDb();
  const regDocId = `reg_${task.id}_${studentId}`;
  let updatedRecord: RegistrationRecord | null = null;

  await db.runTransaction(async (tx: any) => {
    const regRef = db.collection('dynamic_submissions').doc(regDocId);
    const snap = await tx.get(regRef);
    if (getCurrentStudentId() !== studentId) throw new Error('identity');
    if (!snap.exists) throw new Error('not_registered');
    const prev = (snap.data() || {}) as RegistrationRecord;
    if (prev.checkedIn) throw new Error('already_checked_in');
    const patch = {
      checkedIn: true,
      checkedInAt,
      checkedInBy: 'self',
      checkinLat: task.regCheckinRequireGeo && location ? location.lat : null,
      checkinLng: task.regCheckinRequireGeo && location ? location.lng : null,
      checkinDistance: task.regCheckinRequireGeo && location ? location.distance : null
    };
    tx.set(regRef, patch, { merge: true });
    updatedRecord = { ...prev, ...patch };
  });

  if (!updatedRecord) throw new Error('checkin_failed');
  runtime.invalidate(`student:reg:${studentId}:${task.id}`);
  return updatedRecord;
}

// =============================================
//  Direct Inquiries & Usage History
// =============================================
export async function submitDirectInquiry(params: {
  studentId: string;
  studentName: string;
  topic: string;
  message: string;
  contact: string;
}): Promise<void> {
  const { studentId, studentName, topic, message, contact } = params;
  const db = await getDb();
  const payload = {
    studentId: studentId || 'Guest',
    studentName: studentName || '',
    topic,
    message,
    contact,
    status: 'pending',
    createdAt: getServerTimestamp(),
    createdAtStr: new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }),
    activityId: 'inquiries',
    formType: 'inquiry'
  };

  try {
    await db.collection('inquiries').add(payload);
  } catch (err) {
    if (runtime.isPermissionError(err)) {
      await db.collection('dynamic_submissions').add(payload);
    } else {
      throw err;
    }
  }
  runtime.invalidate('student:');
}

export async function loadStudentUsageHistory(
  studentId: string,
  allTasks: Activity[]
): Promise<{
  rows: HistoryRow[];
  failures: string[];
  cachedOnly: boolean;
}> {
  const db = await getDb();
  const sources = ['bookings', 'orders_shirts', 'votes', 'comments', 'dynamic_submissions', 'inquiries'] as const;

  const results = await Promise.allSettled(
    sources.map(source => {
      if (source === 'bookings') return db.collection(source).doc(studentId).get();
      const query = db.collection(source).where('studentId', '==', studentId);
      return allDocuments(query);
    })
  );

  // Optional legacy `polls` read (tolerates permission-denied gracefully)
  let legacyPollsDocs: any[] = [];
  try {
    const legacyPolls = await allDocuments(db.collection('polls').where('studentId', '==', studentId));
    legacyPollsDocs = legacyPolls.docs || [];
  } catch {
    // Ignore permission-denied
  }

  const rows: HistoryRow[] = [];
  const votes = new Map<string, HistoryRow>();
  const failures: string[] = [];

  results.forEach((result, index) => {
    const source = sources[index];
    if (result.status !== 'fulfilled') {
      failures.push(source);
      return;
    }
    const collect = (doc: any) => {
      const data = (doc.data ? doc.data() : {}) as Record<string, unknown>;
      if (data.studentId && data.studentId !== studentId) return;
      if (
        data.formType === 'checkin' ||
        data.formType === 'checkin_photo' ||
        data.formType === 'checkin_device' ||
        data.formType === 'push_subscription' ||
        data.formType === 'reg_counter'
      ) {
        return;
      }
      const row =
        source === 'bookings' || source === 'orders_shirts'
          ? buildBookingHistoryRow(data, source)
          : buildSubmissionHistoryRow(data, source, allTasks);
      if (row.type === 'vote') {
        const key = String(data.activityId || data.taskId || doc.id);
        const existing = votes.get(key);
        if (!existing || existing.time < row.time) votes.set(key, row);
      } else {
        rows.push(row);
      }
    };

    if (source === 'bookings') {
      if (result.value?.exists) collect(result.value);
    } else if (result.value && typeof result.value.forEach === 'function') {
      result.value.forEach(collect);
    }
  });

  legacyPollsDocs.forEach((doc: any) => {
    const data = (doc.data ? doc.data() : {}) as Record<string, unknown>;
    if (data.studentId && data.studentId !== studentId) return;
    const row = buildSubmissionHistoryRow(data, 'polls', allTasks);
    const key = String(data.activityId || data.taskId || doc.id);
    const existing = votes.get(key);
    if (!existing || existing.time < row.time) votes.set(key, row);
  });

  votes.forEach(row => rows.push(row));
  rows.sort((a, b) => b.time - a.time);

  const cachedOnly = results.some(
    r =>
      r.status === 'fulfilled' &&
      Boolean(r.value?.fromCache || r.value?.metadata?.fromCache)
  );

  return { rows, failures, cachedOnly };
}

// =============================================
//  Web Push Subscription
// =============================================
export async function hashPushEndpoint(endpoint: string): Promise<string> {
  const text = String(endpoint || '');
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder === 'function') {
    try {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(buf))
        .slice(0, 16)
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback below
    }
  }
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'sub_' + (h >>> 0).toString(16);
}

export async function savePushSubscription(params: {
  endpoint: string;
  keys: Record<string, string>;
  studentId: string;
  studentName: string;
}): Promise<void> {
  const { endpoint, keys, studentId, studentName } = params;
  const db = await getDb();
  const hash = await hashPushEndpoint(endpoint);
  const serverTs = getServerTimestamp();
  const primaryPayload = {
    endpoint,
    keys,
    studentId,
    studentName: studentName || '',
    userAgent: typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 120) : '',
    updatedAt: serverTs,
    active: true
  };

  try {
    await db.collection('push_subscriptions').doc(hash).set(primaryPayload, { merge: true });
  } catch (subErr) {
    if (runtime.isPermissionError(subErr)) {
      await db
        .collection('dynamic_submissions')
        .doc('push_sub_' + hash)
        .set(
          {
            endpoint,
            keys,
            ownerId: studentId,
            formType: 'push_subscription',
            updatedAt: serverTs,
            active: true
          },
          { merge: true }
        );
    } else {
      throw subErr;
    }
  }
}

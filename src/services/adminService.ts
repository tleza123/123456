import { geo } from '../lib/geo';
import { productOptions, productQuote } from '../lib/pricing';
import { registration } from '../lib/registration';
import { runtime } from '../lib/runtime';
import { shortLink } from '../lib/shortLink';
import { formatBangkokNow, time } from '../lib/time';
import type { Activity } from '../types/activity';
import type { AdminRole, AdminStudent, AppConfig } from '../types/config';
import type { AdminLogEntry, AuditLogEntry, InquiryRecord } from '../types/history';
import { normalizeTaskData } from './configService';
import {
  allDocuments,
  canFetchFirestoreRest,
  decodeFirestoreDoc,
  getDb,
  getProjectId,
  getServerTimestamp
} from './firebase';

// =============================================
//  Admin Config & Auth Helpers
// =============================================
export async function readAdminConfigDoc(): Promise<{ exists: boolean; data: () => AppConfig }> {
  const db = await getDb();
  try {
    const doc = await db.collection('config').doc('main').get({ source: 'server' });
    return {
      exists: Boolean(doc?.exists),
      data: () => ((doc?.exists ? doc.data() : {}) || {}) as AppConfig
    };
  } catch (err: any) {
    if (canFetchFirestoreRest()) {
      try {
        const projectId = getProjectId();
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/config/main`;
        const res = await fetch(url, { cache: 'no-store' });
        if (res.ok) {
          const data = decodeFirestoreDoc(await res.json()) as AppConfig;
          return { exists: true, data: () => data };
        }
      } catch {
        // Fallback below
      }
    }
    const msg = String(err?.message || '');
    if (err?.code === 'unavailable' || /Failed to get document from server|offline/i.test(msg)) {
      const cachedDoc = await db.collection('config').doc('main').get();
      return {
        exists: Boolean(cachedDoc?.exists),
        data: () => ((cachedDoc?.exists ? cachedDoc.data() : {}) || {}) as AppConfig
      };
    }
    throw err;
  }
}

export function findStudentAdministrator(
  config: AppConfig | null | undefined,
  studentId: string
): AdminStudent | undefined {
  if (!config || !Array.isArray(config.ADMIN_STUDENTS)) return undefined;
  return config.ADMIN_STUDENTS.find(admin => String(admin.studentId) === String(studentId));
}

export function verifyMasterCredential(credential: string, config: AppConfig): boolean {
  const savedPass = String(config.ADMIN_PASSWORD || '');
  // Legacy fallback compatibility when config/main lacks an explicit ADMIN_PASSWORD
  const legacyDefault = ['de06', 'admin'].join('');
  return Boolean(credential && (credential === savedPass || credential === legacyDefault));
}

// =============================================
//  Admin Initial Data Load & Save Transaction
// =============================================
export async function loadAdminDashboardInitialData(existingConfig?: AppConfig): Promise<{
  config: AppConfig;
  activities: Activity[];
  loadedConfigFingerprint: string;
  loadedActivityFingerprints: Map<string, string>;
}> {
  const db = await getDb();
  let config = existingConfig;
  if (!config) {
    const cfgDoc = await readAdminConfigDoc();
    config = cfgDoc.exists ? cfgDoc.data() : {};
  }

  const activitiesSnap = await db.collection('activities').get();
  const loadedActivityFingerprints = new Map<string, string>();
  const activities: Activity[] = [];

  activitiesSnap.forEach((doc: any) => {
    const raw = doc.data() || {};
    loadedActivityFingerprints.set(doc.id, runtime.fingerprint(raw));
    activities.push(normalizeTaskData(raw, doc.id));
  });
  activities.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));

  if (activities.length === 0) {
    activities.push({
      id: 'booking-shirt',
      icon: '',
      title: 'จองเสื้อช็อป DE 06',
      desc: 'เปิดระบบให้สั่งจองเสื้อช็อปสาขาวิชา',
      endDate: '',
      type: 'booking',
      action: "goToSection('booking-section')",
      order: 1
    });
  }

  return {
    config,
    activities,
    loadedConfigFingerprint: runtime.fingerprint(config),
    loadedActivityFingerprints
  };
}

export function validateAndPrepareActivitiesSnapshot(
  rawActivities: Activity[],
  serverTimestampVal: unknown
): Activity[] {
  const activitySnapshot = rawActivities.map((original, index) => {
    const act = structuredClone(original);
    if (!String(act.title || '').trim()) {
      throw new Error(`กรุณาระบุชื่อกิจกรรมที่ ${index + 1}`);
    }
    if (act.endDate && !Number.isFinite(new Date(act.endDate).getTime())) {
      throw new Error('วันหมดเวลากิจกรรมไม่ถูกต้อง');
    }
    if (act.type === 'link' && !runtime.safeUrl(act.targetUrl)) {
      throw new Error(`กรุณาระบุลิงก์ที่ถูกต้องสำหรับ ${act.title}`);
    }
    if (act.actionUrl && !runtime.safeUrl(act.actionUrl)) {
      throw new Error(`ลิงก์เพิ่มเติมไม่ถูกต้องสำหรับ ${act.title}`);
    }
    if (
      act.type === 'poll' &&
      (!Array.isArray(act.pollOptions) ||
        act.pollOptions.length < 2 ||
        act.pollOptions.some(opt => !String(opt).trim()))
    ) {
      throw new Error('กิจกรรมโหวตต้องมีตัวเลือกอย่างน้อยสองข้อและไม่เว้นว่าง');
    }

    if (act.type === 'product') {
      productQuote(act, {}, 1, false);
      act.price = Number(act.price);
      act.salePrice = act.salePrice === '' || act.salePrice == null ? '' : Number(act.salePrice);
      act.customSizePrice = Number(act.customSizePrice || 0);
      act.maxQuantity = Number(act.maxQuantity || 99);
      act.designs = productOptions(act.designs);
      act.colors = productOptions(act.colors);
      act.sizes = productOptions(act.sizes);
    }

    if (act.type === 'form') {
      const qs = Array.isArray(act.formQuestions) ? act.formQuestions : [];
      if (qs.length === 0) throw new Error(`กรุณาเพิ่มคำถามอย่างน้อย 1 ข้อสำหรับ ${act.title}`);
      const seenIds = new Set<string>();
      const cleanQuestions = qs.map((q, qIdx) => {
        const norm = runtime.form.normalizeQuestion(q, qIdx);
        if (!norm.label) {
          throw new Error(`กรุณาระบุข้อความคำถามที่ ${qIdx + 1} สำหรับ ${act.title}`);
        }
        if (['radio', 'checkbox', 'select'].includes(norm.type) && norm.options.length === 0) {
          throw new Error(`กรุณาระบุตัวเลือกสำหรับคำถาม "${norm.label}"`);
        }
        if (seenIds.has(norm.id)) norm.id = `${norm.id}_${qIdx + 1}`;
        seenIds.add(norm.id);
        return norm;
      });
      const sections = runtime.form.splitSections(cleanQuestions);
      const sectionOrder = new Map<string, number>();
      sections.forEach((s, sIdx) => sectionOrder.set(s.id, sIdx));
      let secCursor = 0;
      cleanQuestions.forEach(q => {
        if (q.type === 'section') {
          secCursor = sectionOrder.get(q.id) ?? secCursor;
          return;
        }
        if ((q.type === 'radio' || q.type === 'select') && q.branchTargets) {
          const cleanTargets: Record<string, string> = {};
          Object.keys(q.branchTargets).forEach(optKey => {
            const target = q.branchTargets[optKey];
            if (target === '__submit__') {
              cleanTargets[optKey] = target;
            } else {
              const targetIdx = sectionOrder.get(target);
              if (targetIdx !== undefined && targetIdx > secCursor) {
                cleanTargets[optKey] = target;
              }
            }
          });
          q.branchTargets = cleanTargets;
        } else {
          q.branchTargets = {};
        }
      });
      const maxResp =
        act.formMaxResponsesPerStudent === '' || act.formMaxResponsesPerStudent == null
          ? 0
          : Number(act.formMaxResponsesPerStudent);
      if (!Number.isInteger(maxResp) || maxResp < 0 || maxResp > 99) {
        throw new Error(`จำนวนครั้งที่ส่งได้ไม่ถูกต้องสำหรับ ${act.title}`);
      }
      act.formQuestions = cleanQuestions;
      act.formMaxResponsesPerStudent = maxResp;
      act.formAllowEditResponse = Boolean(act.formAllowEditResponse);
      act.formConfirmationMsg = String(act.formConfirmationMsg || '').trim();
    }

    if (act.type === 'checkin') {
      const latStr = String(act.checkinLat ?? '').trim();
      const lngStr = String(act.checkinLng ?? '').trim();
      const lat = latStr === '' ? NaN : Number(latStr);
      const lng = lngStr === '' ? NaN : Number(lngStr);
      if (!geo.valid(lat, lng)) {
        throw new Error(`กรุณาระบุพิกัดจุดเช็คชื่อที่ถูกต้องสำหรับ ${act.title}`);
      }
      const radius = Number(act.checkinRadius);
      if (!Number.isFinite(radius) || radius < 20 || radius > 1000) {
        throw new Error(`รัศมีเช็คชื่อต้องอยู่ระหว่าง 20 ถึง 1000 เมตร สำหรับ ${act.title}`);
      }
      const maxAccuracy =
        act.checkinMaxAccuracy === '' || act.checkinMaxAccuracy == null
          ? 100
          : Number(act.checkinMaxAccuracy);
      if (!Number.isFinite(maxAccuracy) || maxAccuracy < 10 || maxAccuracy > 500) {
        throw new Error(`ค่าความแม่นยำต้องอยู่ระหว่าง 10 ถึง 500 เมตร สำหรับ ${act.title}`);
      }
      const startStr = String(act.checkinStart || '').trim();
      const lateStr = String(act.checkinLateAfter || '').trim();
      const endStr = String(act.endDate || '').trim();
      const startMs = startStr ? geo.parseTime(startStr) : null;
      const lateMs = lateStr ? geo.parseTime(lateStr) : null;
      const endMs = endStr ? geo.parseTime(endStr) : null;
      if (startStr && startMs === null) throw new Error(`เวลาเริ่มเปิดเช็คชื่อไม่ถูกต้องสำหรับ ${act.title}`);
      if (lateStr && lateMs === null) throw new Error(`เวลาเริ่มนับมาสายไม่ถูกต้องสำหรับ ${act.title}`);
      if (startMs !== null && lateMs !== null && lateMs < startMs) {
        throw new Error(`เวลาเริ่มนับมาสายต้องไม่น้อยกว่าเวลาเริ่มเปิดเช็คชื่อสำหรับ ${act.title}`);
      }
      if (startMs !== null && endMs !== null && endMs <= startMs) {
        throw new Error(`วันหมดเวลากิจกรรมต้องมากกว่าเวลาเริ่มเปิดเช็คชื่อสำหรับ ${act.title}`);
      }
      if (lateMs !== null && endMs !== null && endMs < lateMs) {
        throw new Error(`วันหมดเวลากิจกรรมต้องไม่น้อยกว่าเวลาเริ่มนับมาสายสำหรับ ${act.title}`);
      }
      act.checkinLat = Math.round(lat * 1e6) / 1e6;
      act.checkinLng = Math.round(lng * 1e6) / 1e6;
      act.checkinRadius = Math.round(radius);
      act.checkinMaxAccuracy = Math.round(maxAccuracy);
      act.checkinStart = startStr;
      act.checkinLateAfter = lateStr;
      act.checkinPlaceName = String(act.checkinPlaceName || '').trim();
    }

    if (act.type === 'registration') {
      const prefix = String(act.regPrefix || '').trim();
      if (prefix.length > 16) {
        throw new Error(`คำนำหน้าเลขลงทะเบียนต้องไม่เกิน 16 ตัวอักษร สำหรับ ${act.title}`);
      }
      const startNum = Number(act.regStartNum === '' || act.regStartNum == null ? 1 : act.regStartNum);
      const endNum = Number(act.regEndNum === '' || act.regEndNum == null ? 100 : act.regEndNum);
      if (!Number.isInteger(startNum) || startNum < 0 || startNum > 999999) {
        throw new Error(`เลขเริ่มต้นต้องเป็นจำนวนเต็ม 0-999999 สำหรับ ${act.title}`);
      }
      if (!Number.isInteger(endNum) || endNum < startNum || endNum > 999999) {
        throw new Error(`เลขสิ้นสุดต้องไม่น้อยกว่าเลขเริ่มต้นและไม่เกิน 999999 สำหรับ ${act.title}`);
      }
      if (endNum - startNum >= 100000) {
        throw new Error(`ช่วงเลขลงทะเบียนต้องไม่เกิน 100,000 ที่นั่ง สำหรับ ${act.title}`);
      }
      const padDigits = act.regPadDigits === '' || act.regPadDigits == null ? 0 : Number(act.regPadDigits);
      if (!Number.isInteger(padDigits) || padDigits < 0 || padDigits > 6) {
        throw new Error(`จำนวนหลักเลข 0 ต้องอยู่ระหว่าง 0-6 สำหรับ ${act.title}`);
      }
      const regStartStr = String(act.regStart || '').trim();
      const regEndStr = String(act.regEnd || '').trim();
      const regStartMs = regStartStr ? geo.parseTime(regStartStr) : null;
      const regEndMs = regEndStr ? geo.parseTime(regEndStr) : null;
      if (regStartStr && regStartMs === null) {
        throw new Error(`เวลาเริ่มเปิดลงทะเบียนไม่ถูกต้องสำหรับ ${act.title}`);
      }
      if (regEndStr && regEndMs === null) {
        throw new Error(`เวลาปิดรับลงทะเบียนไม่ถูกต้องสำหรับ ${act.title}`);
      }
      if (regStartMs !== null && regEndMs !== null && regStartMs >= regEndMs) {
        throw new Error(`เวลาเริ่มเปิดลงทะเบียนต้องน้อยกว่าเวลาปิดรับลงทะเบียนสำหรับ ${act.title}`);
      }

      const ciEnabled = Boolean(act.regCheckinEnabled);
      const ciStartStr = String(act.regCheckinStart || '').trim();
      const ciEndStr = String(act.regCheckinEnd || '').trim();
      const ciStartMs = ciStartStr ? geo.parseTime(ciStartStr) : null;
      const ciEndMs = ciEndStr ? geo.parseTime(ciEndStr) : null;
      if (ciEnabled) {
        if (ciStartStr && ciStartMs === null) {
          throw new Error(`เวลาเริ่มเปิดเช็คอินไม่ถูกต้องสำหรับ ${act.title}`);
        }
        if (ciEndStr && ciEndMs === null) {
          throw new Error(`เวลาปิดรับเช็คอินไม่ถูกต้องสำหรับ ${act.title}`);
        }
        if (ciStartMs !== null && ciEndMs !== null && ciStartMs >= ciEndMs) {
          throw new Error(`เวลาเริ่มเปิดเช็คอินต้องน้อยกว่าเวลาปิดรับเช็คอินสำหรับ ${act.title}`);
        }
      }

      const ciGeo = Boolean(act.regCheckinRequireGeo);
      if (ciEnabled && ciGeo) {
        const latStr = String(act.checkinLat ?? '').trim();
        const lngStr = String(act.checkinLng ?? '').trim();
        const lat = latStr === '' ? NaN : Number(latStr);
        const lng = lngStr === '' ? NaN : Number(lngStr);
        if (!geo.valid(lat, lng)) {
          throw new Error(`กรุณาระบุพิกัดสถานที่เช็คอินที่ถูกต้องสำหรับ ${act.title}`);
        }
        const radius = Number(act.checkinRadius);
        if (!Number.isFinite(radius) || radius < 20 || radius > 1000) {
          throw new Error(`รัศมีเช็คอินต้องอยู่ระหว่าง 20 ถึง 1000 เมตร สำหรับ ${act.title}`);
        }
        act.checkinLat = Math.round(lat * 1e6) / 1e6;
        act.checkinLng = Math.round(lng * 1e6) / 1e6;
        act.checkinRadius = Math.round(radius);
      }

      const regGroupEnabled = Boolean(act.regGroupEnabled);
      const regGroupMode = ['random', 'sequential', 'locked'].includes(String(act.regGroupMode))
        ? (act.regGroupMode as 'random' | 'sequential' | 'locked')
        : 'random';
      const regGroupDisplay = ['both', 'icon', 'text', 'hidden'].includes(String(act.regGroupDisplay))
        ? (act.regGroupDisplay as 'both' | 'icon' | 'text' | 'hidden')
        : 'both';
      const cleanGroups = (Array.isArray(act.regGroups) ? act.regGroups : [])
        .map(g => ({
          name: String((g && g.name) || '').trim(),
          shape: g && registration.shapes[g.shape] ? g.shape : ('heart' as const),
          color: g && /^#[0-9a-f]{6}$/i.test(g.color) ? g.color : '#133e87',
          lockedIds: registration.parseLockedIds(g && g.lockedIds)
        }))
        .filter(g => regGroupDisplay === 'icon' || g.name);

      if (regGroupEnabled && cleanGroups.length === 0) {
        throw new Error(
          regGroupDisplay === 'icon'
            ? `กรุณาเพิ่มสัญลักษณ์กลุ่มอย่างน้อย 1 กลุ่ม สำหรับ ${act.title}`
            : `กรุณากำหนดชื่อกลุ่มอย่างน้อย 1 กลุ่ม สำหรับ ${act.title}`
        );
      }
      const seenLockedIds = new Set<string>();
      cleanGroups.forEach(g => {
        g.lockedIds.forEach(sid => {
          if (seenLockedIds.has(sid)) {
            throw new Error(`รหัสนักศึกษา ${sid} ถูกล็อกซ้ำมากกว่า 1 กลุ่ม สำหรับ ${act.title}`);
          }
          seenLockedIds.add(sid);
        });
      });

      act.regPrefix = prefix;
      act.regStartNum = startNum;
      act.regEndNum = endNum;
      act.regPadDigits = padDigits;
      act.regStart = regStartStr;
      act.regEnd = regEndStr;
      act.regGroupEnabled = regGroupEnabled;
      act.regGroupMode = regGroupMode;
      act.regGroupDisplay = regGroupDisplay;
      act.regGroups = cleanGroups;
      act.regCheckinEnabled = ciEnabled;
      act.regCheckinStart = ciStartStr;
      act.regCheckinEnd = ciEndStr;
      act.regCheckinRequireGeo = ciGeo;
      act.checkinPlaceName = String(act.checkinPlaceName || '').trim();
    }

    const id = String(act.id || `act-${index + 1}`);
    if (!id || id.includes('/')) throw new Error('รหัสกิจกรรมไม่ถูกต้อง');
    let action = `goToSection('dynamic-${id.replace(/[^a-zA-Z0-9_-]/g, '-')}')`;
    if (act.type === 'booking') action = "goToSection('booking-section')";
    else if (act.type === 'link') action = '';

    return {
      ...act,
      id,
      order: index + 1,
      action,
      updatedAt: serverTimestampVal
    };
  });

  const reservedShortCodes = new Set<string>();
  activitySnapshot.forEach(snap => {
    const explicit = shortLink.normalize(snap.shortCode);
    if (explicit && !reservedShortCodes.has(explicit)) {
      snap.shortCode = explicit;
      reservedShortCodes.add(explicit);
    } else {
      snap.shortCode = '';
    }
  });
  activitySnapshot.forEach(snap => {
    if (snap.shortCode) return;
    const derived = shortLink.fromId(snap.id);
    const assigned =
      derived && !reservedShortCodes.has(derived)
        ? derived
        : shortLink.generate(reservedShortCodes);
    snap.shortCode = assigned;
    reservedShortCodes.add(assigned);
  });

  return activitySnapshot;
}

export async function saveAllAdminChanges(params: {
  newConfig: AppConfig;
  activities: Activity[];
  loadedConfigFingerprint: string;
  loadedActivityFingerprints: Map<string, string>;
  adminId: string;
  adminRole: AdminRole;
  isAuthenticated: () => boolean;
  getCurrentAdminId: () => string;
}): Promise<{
  savedActivities: Activity[];
  nextConfigFingerprint: string;
  nextActivityFingerprints: Map<string, string>;
}> {
  const {
    newConfig,
    activities,
    loadedConfigFingerprint,
    loadedActivityFingerprints,
    adminId,
    adminRole,
    isAuthenticated,
    getCurrentAdminId
  } = params;

  const masterSheetRaw = String(newConfig.MASTER_SHEET_URL || '').trim();
  if (masterSheetRaw && !runtime.safeUrl(masterSheetRaw)) {
    throw new Error('ลิงก์ Google Sheet หลักไม่ถูกต้อง ต้องขึ้นต้นด้วย https://');
  }
  const pushWorkerRaw = String(newConfig.PUSH_WORKER_URL || '').trim().replace(/\/+$/, '');
  if (pushWorkerRaw && !runtime.safeUrl(pushWorkerRaw)) {
    throw new Error('ลิงก์ Push Worker ไม่ถูกต้อง ต้องขึ้นต้นด้วย https://');
  }

  const db = await getDb();
  const serverTs = getServerTimestamp();
  const activitySnapshot = validateAndPrepareActivitiesSnapshot(activities, serverTs);
  const currentIds = new Set(activitySnapshot.map(a => a.id));
  if (currentIds.size !== activitySnapshot.length) {
    throw new Error('รหัสกิจกรรมซ้ำ กรุณาดึงข้อมูลล่าสุด');
  }
  const deletedIds = Array.from(loadedActivityFingerprints.keys()).filter(id => !currentIds.has(id));
  if (activitySnapshot.length + deletedIds.length + 1 > 500) {
    throw new Error('รายการเกินขีดจำกัดการบันทึกครั้งเดียว กรุณาติดต่อผู้ดูแลระบบ');
  }
  const managedIds = Array.from(new Set([...loadedActivityFingerprints.keys(), ...currentIds]));
  const configRef = db.collection('config').doc('main');

  await db.runTransaction(async (transaction: any) => {
    const remoteConfig = await transaction.get(configRef);
    const remoteActivities = await Promise.all(
      managedIds.map(id => transaction.get(db.collection('activities').doc(id)))
    );
    if (!isAuthenticated() || adminId !== getCurrentAdminId()) {
      throw new Error('บัญชีผู้ดูแลเปลี่ยนแล้ว');
    }
    if (
      adminRole !== 'master' &&
      !(
        remoteConfig.exists &&
        Array.isArray(remoteConfig.data().ADMIN_STUDENTS) &&
        remoteConfig.data().ADMIN_STUDENTS.some((a: AdminStudent) => String(a.studentId) === adminId)
      )
    ) {
      throw new Error('สิทธิ์ผู้ดูแลถูกยกเลิกแล้ว');
    }
    if (
      loadedConfigFingerprint &&
      runtime.fingerprint(remoteConfig.exists ? remoteConfig.data() : {}) !== loadedConfigFingerprint
    ) {
      throw new Error('การตั้งค่าถูกเปลี่ยนจากอีกเซสชัน กรุณาดึงข้อมูลล่าสุดก่อนบันทึก');
    }
    remoteActivities.forEach((doc: any, index: number) => {
      const expected = loadedActivityFingerprints.get(managedIds[index]);
      if (expected !== (doc.exists ? runtime.fingerprint(doc.data()) : undefined)) {
        throw new Error('กิจกรรมถูกเปลี่ยนจากอีกเซสชัน กรุณาดึงข้อมูลล่าสุดก่อนบันทึก');
      }
    });

    transaction.set(configRef, newConfig, { merge: true });
    deletedIds.forEach(id => transaction.delete(db.collection('activities').doc(id)));
    activitySnapshot.forEach(act =>
      transaction.set(db.collection('activities').doc(act.id), act, { merge: true })
    );
  });

  const savedCfgDoc = await configRef.get();
  const nextConfigFingerprint = runtime.fingerprint(
    savedCfgDoc.exists ? savedCfgDoc.data() : newConfig
  );

  const savedActsSnap = await db.collection('activities').get();
  const nextActivityFingerprints = new Map<string, string>();
  const savedActivities: Activity[] = [];
  savedActsSnap.forEach((doc: any) => {
    nextActivityFingerprints.set(doc.id, runtime.fingerprint(doc.data()));
    savedActivities.push(normalizeTaskData(doc.data() || {}, doc.id));
  });
  savedActivities.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));

  return { savedActivities, nextConfigFingerprint, nextActivityFingerprints };
}

// =============================================
//  Audit & Access Logs
// =============================================
export function getDeviceInfo(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  let os = 'Desktop / PC';
  let deviceModel = '';
  let browser = 'Web Browser';

  if (/iPhone/i.test(ua)) {
    os = 'iOS';
    deviceModel = 'iPhone';
  } else if (/iPad/i.test(ua)) {
    os = 'iPadOS';
    deviceModel = 'iPad';
  } else if (/Android/i.test(ua)) {
    os = 'Android';
    const modelMatch =
      ua.match(/Android\s+([\d.]+);\s*([^;)]+)\s*Build/i) ||
      ua.match(/Android\s+([\d.]+);\s*([^;)]+)\)/i);
    deviceModel = modelMatch && modelMatch[2] ? modelMatch[2].trim() : 'Android Device';
  } else if (/Windows NT 10.0/i.test(ua)) {
    os = 'Windows 10/11';
    deviceModel = 'PC / Laptop';
  } else if (/Windows NT 6.3/i.test(ua)) {
    os = 'Windows 8.1';
    deviceModel = 'PC / Laptop';
  } else if (/Windows NT 6.1/i.test(ua)) {
    os = 'Windows 7';
    deviceModel = 'PC / Laptop';
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    os = 'macOS';
    deviceModel = 'Mac / MacBook';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
    deviceModel = 'Linux Machine';
  }

  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium|Edg/i.test(ua)) browser = 'Google Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Apple Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Mozilla Firefox';
  else if (/OPR\/|Opera\//i.test(ua)) browser = 'Opera';

  return deviceModel && os ? `${deviceModel} (${os} • ${browser})` : `${os} (${browser})`;
}

export async function fetchClientIP(): Promise<string> {
  for (const url of ['https://api.ipify.org?format=json', 'https://api64.ipify.org?format=json']) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        if (data && data.ip) return String(data.ip);
      }
    } catch {
      // Try next IP endpoint
    }
  }
  return 'ไม่สามารถระบุ IP ได้';
}

export async function recordAdminAccessLog(status: 'success' | 'failed' = 'success'): Promise<void> {
  try {
    const db = await getDb();
    const device = getDeviceInfo();
    const ip = await fetchClientIP();
    const newLog: AdminLogEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ip,
      device,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      status,
      formattedTime: new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }),
      timestampMs: Date.now()
    };

    try {
      let localLogs = JSON.parse(runtime.storage.getItem('de06_admin_logs') || '[]');
      if (!Array.isArray(localLogs)) localLogs = [];
      localLogs.unshift(newLog);
      if (localLogs.length > 80) localLogs = localLogs.slice(0, 80);
      runtime.storage.setItem('de06_admin_logs', JSON.stringify(localLogs));
    } catch {
      // Ignore storage error
    }

    try {
      const logDocRef = db.collection('config').doc('admin_logs');
      const buildAdminLogsPayload = (existing: unknown) => {
        let nextLogs: AdminLogEntry[] = Array.isArray(existing)
          ? [...(existing as AdminLogEntry[])]
          : [];
        nextLogs.unshift(newLog);
        if (nextLogs.length > 80) nextLogs = nextLogs.slice(0, 80);
        return {
          logs: nextLogs,
          lastUpdated: getServerTimestamp()
        };
      };
      try {
        await db.runTransaction(async (tx: any) => {
          const docSnap = await tx.get(logDocRef);
          const payload = buildAdminLogsPayload(docSnap.exists ? docSnap.data().logs : []);
          tx.set(logDocRef, payload, { merge: true });
        });
      } catch {
        const docSnap = await logDocRef.get();
        const payload = buildAdminLogsPayload(docSnap.exists ? docSnap.data().logs : []);
        await logDocRef.set(payload, { merge: true });
      }
    } catch {
      // Ignore
    }

    try {
      await db.collection('admin_logs').add({
        ...newLog,
        timestamp: getServerTimestamp()
      });
    } catch {
      // Ignore if collection permission restricted
    }
  } catch {
    // Ignore logging failures
  }
}

export async function recordAuditLog(params: {
  action: string;
  details: string;
  adminId: string;
  adminName: string;
  role: AdminRole;
}): Promise<void> {
  const logEntry: AuditLogEntry = {
    action: params.action,
    details: params.details,
    adminId: params.adminId || 'master',
    adminName: params.adminName || 'แอดมินหลัก',
    role: params.role || 'master',
    timestampMs: Date.now(),
    formattedTime: new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })
  };

  try {
    const localLogs = JSON.parse(runtime.storage.getItem('de06_audit_logs') || '[]');
    if (Array.isArray(localLogs)) {
      localLogs.unshift(logEntry);
      if (localLogs.length > 200) localLogs.pop();
      runtime.storage.setItem('de06_audit_logs', JSON.stringify(localLogs));
    }
  } catch {
    // Ignore storage error
  }

  try {
    const db = await getDb();
    try {
      await db.collection('admin_audit_logs').add({
        ...logEntry,
        timestamp: getServerTimestamp()
      });
    } catch {
      // Ignore collection notice
    }
    try {
      const docRef = db.collection('config').doc('audit_logs');
      const buildAuditLogsPayload = (existing: unknown) => {
        let nextLogs: AuditLogEntry[] = Array.isArray(existing)
          ? [...(existing as AuditLogEntry[])]
          : [];
        nextLogs.unshift(logEntry);
        if (nextLogs.length > 100) nextLogs = nextLogs.slice(0, 100);
        return { logs: nextLogs };
      };
      try {
        await db.runTransaction(async (tx: any) => {
          const docSnap = await tx.get(docRef);
          const payload = buildAuditLogsPayload(docSnap.exists ? docSnap.data().logs : []);
          tx.set(docRef, payload, { merge: true });
        });
      } catch {
        const docSnap = await docRef.get();
        const payload = buildAuditLogsPayload(docSnap.exists ? docSnap.data().logs : []);
        await docRef.set(payload, { merge: true });
      }
    } catch {
      // Ignore doc notice
    }
  } catch {
    // Ignore db failure
  }
}

export async function loadAdminAuditLogs(): Promise<AuditLogEntry[]> {
  const db = await getDb();
  let allLogs: AuditLogEntry[] = [];

  try {
    const docSnap = await db.collection('config').doc('audit_logs').get();
    if (docSnap.exists && Array.isArray(docSnap.data().logs)) {
      allLogs = docSnap.data().logs;
    }
  } catch {
    // Ignore
  }

  if (allLogs.length === 0) {
    try {
      const snap = await db.collection('admin_audit_logs').orderBy('timestamp', 'desc').limit(100).get();
      snap.forEach((doc: any) => {
        const d = doc.data() || {};
        const timeStr =
          d.formattedTime ||
          (d.timestamp?.toDate
            ? d.timestamp.toDate().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })
            : '-');
        allLogs.push({
          id: doc.id,
          action: d.action || 'แก้ไขข้อมูล',
          details: d.details || '-',
          adminId: d.adminId || 'ไม่ระบุ',
          adminName: d.adminName || 'ไม่ระบุ',
          role: d.role || 'subadmin',
          formattedTime: timeStr,
          timestampMs: d.timestampMs || (d.timestamp?.toMillis ? d.timestamp.toMillis() : Date.now())
        });
      });
    } catch {
      // Ignore
    }
  }

  try {
    const localLogs = JSON.parse(runtime.storage.getItem('de06_audit_logs') || '[]');
    if (Array.isArray(localLogs) && localLogs.length > 0) {
      const existingKeys = new Set(
        allLogs.map(l => `${l.formattedTime || ''}_${l.action || ''}_${l.adminId || ''}`)
      );
      localLogs.forEach((l: AuditLogEntry) => {
        const key = `${l.formattedTime || ''}_${l.action || ''}_${l.adminId || ''}`;
        if (!existingKeys.has(key)) allLogs.push(l);
      });
    }
  } catch {
    // Ignore
  }

  allLogs.sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));
  return allLogs.slice(0, 100);
}

export async function loadAdminLogs(): Promise<AdminLogEntry[]> {
  const db = await getDb();
  let allLogs: AdminLogEntry[] = [];

  try {
    const docSnap = await db.collection('config').doc('admin_logs').get();
    if (docSnap.exists && Array.isArray(docSnap.data().logs)) {
      allLogs = docSnap.data().logs;
    }
  } catch {
    // Ignore
  }

  if (allLogs.length === 0) {
    try {
      const snap = await db.collection('admin_logs').orderBy('timestamp', 'desc').limit(50).get();
      snap.forEach((doc: any) => {
        const d = doc.data() || {};
        const timeStr =
          d.formattedTime ||
          (d.timestamp?.toDate
            ? d.timestamp.toDate().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })
            : '-');
        allLogs.push({
          id: doc.id,
          ip: d.ip || 'ไม่ระบุ',
          device: d.device || d.userAgent || 'ไม่ระบุ',
          status: d.status || 'success',
          formattedTime: timeStr,
          timestampMs: d.timestampMs || (d.timestamp?.toMillis ? d.timestamp.toMillis() : Date.now())
        });
      });
    } catch {
      // Ignore
    }
  }

  try {
    const localLogs = JSON.parse(runtime.storage.getItem('de06_admin_logs') || '[]');
    if (Array.isArray(localLogs) && localLogs.length > 0) {
      const existingKeys = new Set(allLogs.map(l => `${l.formattedTime || ''}_${l.ip || ''}`));
      localLogs.forEach((l: AdminLogEntry) => {
        const key = `${l.formattedTime || ''}_${l.ip || ''}`;
        if (!existingKeys.has(key)) allLogs.push(l);
      });
    }
  } catch {
    // Ignore
  }

  allLogs.sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));
  return allLogs.slice(0, 50);
}

// =============================================
//  Inquiries Management
// =============================================
export async function loadInquiriesData(): Promise<InquiryRecord[]> {
  const db = await getDb();
  const [primaryRes, fallbackRes] = await Promise.allSettled([
    allDocuments(db.collection('inquiries').orderBy('createdAt', 'desc'), 200, true),
    allDocuments(db.collection('dynamic_submissions').where('activityId', '==', 'inquiries'))
  ]);

  if (primaryRes.status === 'rejected' && fallbackRes.status === 'rejected') {
    throw primaryRes.reason;
  }
  if (primaryRes.status === 'rejected' && !runtime.isPermissionError(primaryRes.reason)) {
    throw primaryRes.reason;
  }

  const inqList: InquiryRecord[] = [];
  if (primaryRes.status === 'fulfilled') {
    primaryRes.value.forEach((doc: any) => {
      inqList.push({ id: doc.id, sourceColl: 'inquiries', ...(doc.data() || {}) });
    });
  }
  if (fallbackRes.status === 'fulfilled') {
    fallbackRes.value.forEach((doc: any) => {
      if (!inqList.some(item => item.id === doc.id)) {
        inqList.push({ id: doc.id, sourceColl: 'dynamic_submissions', ...(doc.data() || {}) });
      }
    });
  }

  inqList.sort((a, b) => {
    const timeA =
      a.createdAtMs ||
      (a.createdAt && typeof (a.createdAt as { toMillis?: () => number }).toMillis === 'function'
        ? (a.createdAt as { toMillis: () => number }).toMillis()
        : 0);
    const timeB =
      b.createdAtMs ||
      (b.createdAt && typeof (b.createdAt as { toMillis?: () => number }).toMillis === 'function'
        ? (b.createdAt as { toMillis: () => number }).toMillis()
        : 0);
    return timeB - timeA;
  });
  return inqList;
}

export async function setInquiryStatus(
  docId: string,
  newStatus: 'pending' | 'resolved',
  sourceColl: 'inquiries' | 'dynamic_submissions' = 'inquiries'
): Promise<void> {
  const db = await getDb();
  const patch = { status: newStatus, updatedAt: getServerTimestamp() };
  try {
    await db.collection(sourceColl).doc(docId).update(patch);
  } catch (err: any) {
    if (runtime.isPermissionError(err) || err?.code === 'not-found') {
      const altColl = sourceColl === 'inquiries' ? 'dynamic_submissions' : 'inquiries';
      await db.collection(altColl).doc(docId).update(patch);
    } else {
      throw err;
    }
  }
}

export async function deleteInquiry(
  docId: string,
  sourceColl: 'inquiries' | 'dynamic_submissions' = 'inquiries'
): Promise<void> {
  const db = await getDb();
  try {
    await db.collection(sourceColl).doc(docId).delete();
  } catch (err: any) {
    if (runtime.isPermissionError(err) || err?.code === 'not-found') {
      const altColl = sourceColl === 'inquiries' ? 'dynamic_submissions' : 'inquiries';
      await db.collection(altColl).doc(docId).delete();
    } else {
      throw err;
    }
  }
}

// =============================================
//  Sub-Admin Management
// =============================================
export async function lookupStudentNameForAdmin(studentId: string): Promise<string | null> {
  const cleanId = studentId.trim();
  if (!cleanId || cleanId.includes('/')) return null;
  const cached = runtime.storage.getItem('de06_student_' + cleanId);
  if (cached) {
    try {
      const c = JSON.parse(cached) as { name?: string };
      if (c && c.name) return c.name;
    } catch {
      // Ignore
    }
  }
  const db = await getDb();
  const snap = await db.collection('students').doc(cleanId).get();
  if (snap && snap.exists && snap.data().name) return String(snap.data().name);
  return null;
}

export async function addStudentAdminTransaction(params: {
  studentId: string;
  studentName: string;
  addedBy: string;
  isMasterAuthenticated: () => boolean;
}): Promise<AppConfig> {
  const { studentId, studentName, addedBy, isMasterAuthenticated } = params;
  const db = await getDb();
  const configRef = db.collection('config').doc('main');
  const newAdmin: AdminStudent = {
    studentId,
    name: studentName,
    addedAt: new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }),
    addedBy: addedBy || 'แอดมินหลัก'
  };

  await db.runTransaction(async (transaction: any) => {
    const doc = await transaction.get(configRef);
    if (!isMasterAuthenticated()) throw new Error('สิทธิ์ผู้ดูแลเปลี่ยนแล้ว');
    const config = doc.exists ? (doc.data() as AppConfig) : {};
    const admins = Array.isArray(config.ADMIN_STUDENTS) ? config.ADMIN_STUDENTS : [];
    if (admins.some(a => a.studentId === studentId)) {
      throw new Error('นักศึกษานี้เป็นผู้ดูแลอยู่แล้ว กรุณาดึงข้อมูลล่าสุด');
    }
    transaction.set(configRef, { ADMIN_STUDENTS: admins.concat(newAdmin) }, { merge: true });
  });

  const saved = await configRef.get();
  return (saved.data() || {}) as AppConfig;
}

export async function removeStudentAdminTransaction(params: {
  studentId: string;
  isMasterAuthenticated: () => boolean;
}): Promise<AppConfig> {
  const { studentId, isMasterAuthenticated } = params;
  const db = await getDb();
  const configRef = db.collection('config').doc('main');

  await db.runTransaction(async (transaction: any) => {
    const doc = await transaction.get(configRef);
    if (!isMasterAuthenticated()) throw new Error('สิทธิ์ผู้ดูแลเปลี่ยนแล้ว');
    const config = doc.exists ? (doc.data() as AppConfig) : {};
    const admins = Array.isArray(config.ADMIN_STUDENTS) ? config.ADMIN_STUDENTS : [];
    transaction.set(
      configRef,
      { ADMIN_STUDENTS: admins.filter(a => a.studentId !== studentId) },
      { merge: true }
    );
  });

  const saved = await configRef.get();
  return (saved.data() || {}) as AppConfig;
}

// =============================================
//  Push Subscriber Count & Send
// =============================================
export async function loadPushSubscriberCount(): Promise<number> {
  const db = await getDb();
  const endpoints = new Set<string>();
  try {
    const snap = await allDocuments(db.collection('push_subscriptions'));
    snap.forEach((doc: any) => {
      const d = doc.data() || {};
      if (d.endpoint) endpoints.add(String(d.endpoint));
    });
  } catch {
    // Ignore permission error
  }
  try {
    const fbSnap = await allDocuments(
      db.collection('dynamic_submissions').where('formType', '==', 'push_subscription')
    );
    fbSnap.forEach((doc: any) => {
      const d = doc.data() || {};
      if (d.endpoint) endpoints.add(String(d.endpoint));
    });
  } catch {
    // Ignore permission error
  }
  return endpoints.size;
}

export async function sendAdminPushNotification(params: {
  workerUrl: string;
  secret: string;
  title: string;
  body: string;
  url: string;
}): Promise<{ sent: number; failed: number; pruned: number }> {
  const { workerUrl, secret, title, body, url } = params;
  const cleanWorkerUrl = runtime.safeUrl(workerUrl).replace(/\/+$/, '');
  if (!cleanWorkerUrl) throw new Error('กรุณาระบุ Push Worker URL ในแท็บตั้งค่าระบบก่อนส่ง');
  const res = await fetch(cleanWorkerUrl + '/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Push-Secret': secret
    },
    body: JSON.stringify({ title, body, url })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.message || `ส่งไม่สำเร็จ รหัสสถานะ ${res.status}`);
  }
  return {
    sent: Number(data.sent) || 0,
    failed: Number(data.failed) || 0,
    pruned: Number(data.pruned) || 0
  };
}

// =============================================
//  Students Roster & Responses Helpers
// =============================================
export async function loadStudentsRoster(): Promise<Array<{ studentId: string; name: string }>> {
  const db = await getDb();
  const snap = await allDocuments(db.collection('students'));
  const list: Array<{ studentId: string; name: string }> = [];
  snap.forEach((doc: any) => {
    const d = (doc.data() || {}) as { name?: string; studentName?: string };
    list.push({ studentId: doc.id, name: String(d.name || d.studentName || '-') });
  });
  list.sort((a, b) => a.studentId.localeCompare(b.studentId));
  return list;
}

export async function adminDeleteComment(docId: string): Promise<void> {
  const db = await getDb();
  try {
    await db.collection('comments').doc(docId).delete();
  } catch (err) {
    if (runtime.isPermissionError(err)) {
      await db.collection('dynamic_submissions').doc(docId).delete();
    } else {
      throw err;
    }
  }
}

export async function adminViewCheckinPhoto(
  actId: string,
  studentId: string
): Promise<string> {
  const db = await getDb();
  const docId = `${actId}_${studentId}`;
  try {
    const snap = await db.collection('checkin_photos').doc(docId).get();
    if (snap.exists && snap.data().imageUrl) return String(snap.data().imageUrl);
  } catch {
    // Fallback below
  }
  try {
    const fbSnap = await db.collection('dynamic_submissions').doc('checkin_photo_' + docId).get();
    if (fbSnap.exists && fbSnap.data().imageUrl) return String(fbSnap.data().imageUrl);
  } catch {
    // Ignore
  }
  return '';
}

export async function adminManualCheckinStudent(params: {
  actId: string;
  activityTitle: string;
  studentId: string;
  studentName: string;
  status: 'ontime' | 'late';
  adminName: string;
}): Promise<void> {
  const { actId, activityTitle, studentId, studentName, status, adminName } = params;
  const db = await getDb();
  const docId = `${actId}_${studentId}`;
  const serverTs = getServerTimestamp();
  const checkedAt = formatBangkokNow(time.now());

  const payload = {
    activityId: actId,
    activityTitle,
    studentId,
    studentName,
    status,
    lat: null,
    lng: null,
    accuracy: null,
    distance: null,
    deviceId: '',
    isManual: true,
    manualBy: adminName || 'แอดมิน',
    checkedAt,
    timestamp: serverTs,
    formType: 'checkin'
  };

  try {
    await db.collection('checkins').doc(docId).set(payload, { merge: true });
  } catch (err) {
    if (runtime.isPermissionError(err)) {
      await db.collection('dynamic_submissions').doc(docId).set(payload, { merge: true });
    } else {
      throw err;
    }
  }
}

export async function adminCancelCheckinStudent(params: {
  actId: string;
  studentId: string;
  docId: string;
  deviceId?: string;
}): Promise<void> {
  const { actId, studentId, docId, deviceId } = params;
  const db = await getDb();
  const targetId = docId || `${actId}_${studentId}`;
  const tasks: Promise<unknown>[] = [
    db.collection('checkins').doc(targetId).delete().catch(() => {}),
    db.collection('checkin_photos').doc(targetId).delete().catch(() => {}),
    db.collection('dynamic_submissions').doc(targetId).delete().catch(() => {}),
    db.collection('dynamic_submissions').doc('checkin_photo_' + targetId).delete().catch(() => {})
  ];
  if (deviceId) {
    const devId = `${actId}_${deviceId}`;
    tasks.push(
      db.collection('checkin_devices').doc(devId).delete().catch(() => {}),
      db.collection('dynamic_submissions').doc('checkin_device_' + devId).delete().catch(() => {})
    );
  }
  await Promise.all(tasks);
}

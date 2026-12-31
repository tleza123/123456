import {
  activityTypeToSlug,
  buildActivityPath,
  normalizeActivitySlug
} from '../lib/activityRoutes';
import { geo } from '../lib/geo';
import { runtime } from '../lib/runtime';
import { shortLink } from '../lib/shortLink';
import { time } from '../lib/time';
import type { Activity, ActivityType } from '../types/activity';
import type { AppConfig, PublicCachedConfig } from '../types/config';
import {
  canFetchFirestoreRest,
  decodeFirestoreDoc,
  getDb,
  getProjectId
} from './firebase';

export const DEFAULT_DE_SHOP_ACTIVITY: Activity = {
  id: 'booking-shirt',
  title: 'จองเสื้อช็อป DE 06',
  desc: 'เปิดระบบให้สั่งจองเสื้อช็อปสาขาวิชา',
  type: 'booking',
  active: true,
  order: 1,
  action: "goToSection('booking-section')"
};

export const DEFAULT_INQUIRY_ACTIVITY: Activity = {
  id: 'de06-inquiry',
  title: 'ส่งข้อความสอบถาม',
  desc: 'สอบถามข้อสงสัยหรือแจ้งปัญหาการใช้งานระบบ',
  type: 'inquiry',
  active: true,
  order: 999
};

export function normalizeTaskData(rawData: Record<string, unknown>, docId: string): Activity {
  const data = { ...rawData } as Activity;
  const resolvedId = String(docId || data.taskId || data.id || '').trim();
  data.id = resolvedId;
  if (!data.type) {
    if (typeof data.action === 'string' && data.action.includes('booking-section')) {
      data.type = 'booking';
    } else if (typeof data.htmlCode === 'string' && data.htmlCode.trim()) {
      data.type = 'html';
    } else {
      data.type = 'announcement';
    }
  }
  return data;
}

export function isTimeGatedActivity(task: Partial<Activity> | null | undefined): boolean {
  if (!task) return false;
  return (
    task.type === 'checkin' ||
    task.type === 'registration' ||
    Boolean(
      String(task.checkinStart || '').trim() ||
        String(task.checkinLateAfter || '').trim() ||
        String(task.endDate || '').trim() ||
        String(task.regStart || '').trim() ||
        String(task.regEnd || '').trim() ||
        String(task.regCheckinStart || '').trim() ||
        String(task.regCheckinEnd || '').trim()
    )
  );
}

export function activityIsOpen(task: Partial<Activity> | null | undefined): boolean {
  if (!task || task.active === false) return false;
  if (task.type === 'registration') {
    const endCandidates = [
      task.endDate,
      task.regEnd,
      task.regCheckinEnabled ? task.regCheckinEnd : ''
    ]
      .map(s => String(s || '').trim())
      .filter(Boolean);
    if (!endCandidates.length) return true;
    if (!time.isSynced()) return false;
    const now = time.now();
    if (task.endDate) {
      const topEnd = geo.parseTime(task.endDate);
      if (topEnd !== null && topEnd <= now) return false;
    }
    const regEndMs = geo.parseTime(task.regEnd);
    const ciEndMs = task.regCheckinEnabled ? geo.parseTime(task.regCheckinEnd) : null;
    return (
      regEndMs === null ||
      regEndMs > now ||
      (Boolean(task.regCheckinEnabled) && (ciEndMs === null || ciEndMs > now))
    );
  }
  if (!task.endDate) return true;
  if (!time.isSynced()) return false;
  const endMs = geo.parseTime(task.endDate);
  return endMs === null || endMs > time.now();
}

export function isActivityOpenNow(task: Partial<Activity> | null | undefined): boolean {
  if (!task || task.active === false) return false;
  if (isTimeGatedActivity(task) && !time.isSynced()) return false;
  return activityIsOpen(task);
}

export function sanitizePublicConfig(config: AppConfig | null | undefined): PublicCachedConfig {
  const src = config || {};
  return {
    PROMPTPAY_NUMBER: String(src.PROMPTPAY_NUMBER || ''),
    ACCOUNT_NAME: String(src.ACCOUNT_NAME || ''),
    HOME_ANNOUNCEMENT:
      src.HOME_ANNOUNCEMENT && typeof src.HOME_ANNOUNCEMENT === 'object'
        ? src.HOME_ANNOUNCEMENT
        : {},
    MASTER_SHEET_URL: String(src.MASTER_SHEET_URL || ''),
    VAPID_PUBLIC_KEY: String(src.VAPID_PUBLIC_KEY || '')
  };
}

export function readSanitizedCachedConfig(): PublicCachedConfig | null {
  const cachedCfg = runtime.read<Record<string, unknown>>(
    'de06_cached_config',
    v => Boolean(v && typeof v === 'object' && !Array.isArray(v))
  );
  if (!cachedCfg) return null;
  const clean = sanitizePublicConfig(cachedCfg as AppConfig);
  runtime.write('de06_cached_config', clean);
  return clean;
}

export function writeSanitizedCachedConfig(config: AppConfig): void {
  runtime.write('de06_cached_config', sanitizePublicConfig(config));
}

export function readCachedActivities(): Activity[] | null {
  return runtime.read<Activity[]>(
    'de06_cached_acts',
    v =>
      Array.isArray(v) &&
      v.every(
        t =>
          t &&
          typeof t === 'object' &&
          typeof (t as Activity).id === 'string' &&
          typeof (t as Activity).title === 'string'
      )
  );
}

export function writeCachedActivities(tasks: Activity[]): void {
  runtime.write('de06_cached_acts', tasks);
}

export function normalizePromptPayConfig(config: AppConfig): AppConfig {
  const next = { ...config };
  let ppNum = String(next.PROMPTPAY_NUMBER || '').replace(/[^0-9]/g, '');
  if (ppNum.length === 9) ppNum = '0' + ppNum;
  next.PROMPTPAY_NUMBER = ppNum;
  return next;
}

async function readLegacySiteConfigFallback(db: any, baseConfig: AppConfig): Promise<AppConfig> {
  const needsFallback =
    !baseConfig.PROMPTPAY_NUMBER ||
    !baseConfig.ACCOUNT_NAME ||
    !baseConfig.BANK_NAME ||
    !baseConfig.HOME_ANNOUNCEMENT;
  if (!needsFallback || !db) return baseConfig;

  const merged = { ...baseConfig };
  for (const docName of ['settings', 'main']) {
    try {
      const snap = await db.collection('site_config').doc(docName).get();
      if (snap && snap.exists) {
        const data = (snap.data() || {}) as AppConfig;
        if (!merged.PROMPTPAY_NUMBER && data.PROMPTPAY_NUMBER) merged.PROMPTPAY_NUMBER = data.PROMPTPAY_NUMBER;
        if (!merged.ACCOUNT_NAME && data.ACCOUNT_NAME) merged.ACCOUNT_NAME = data.ACCOUNT_NAME;
        if (!merged.BANK_NAME && data.BANK_NAME) merged.BANK_NAME = data.BANK_NAME;
        if (!merged.HOME_ANNOUNCEMENT && data.HOME_ANNOUNCEMENT) merged.HOME_ANNOUNCEMENT = data.HOME_ANNOUNCEMENT;
      }
    } catch {
      // Tolerate permission-denied or missing legacy site_config gracefully
    }
  }
  return merged;
}

async function readLegacyTasksFallback(db: any, primaryTasks: Activity[]): Promise<Activity[]> {
  if (!db) return primaryTasks;
  try {
    const legacySnap = await db.collection('tasks').get();
    const byId = new Map<string, Activity>();
    primaryTasks.forEach(t => {
      if (t && t.id) byId.set(t.id, t);
    });
    if (legacySnap && typeof legacySnap.forEach === 'function') {
      legacySnap.forEach((doc: any) => {
        const d = (doc.data ? doc.data() : {}) as Record<string, unknown>;
        const id = String(doc.id || d.taskId || '').trim();
        if (!id || byId.has(id)) return;
        byId.set(id, normalizeTaskData(d, id));
      });
    }
    const merged = Array.from(byId.values());
    merged.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    return merged;
  } catch {
    // Tolerate permission-denied or missing legacy tasks gracefully
    return primaryTasks;
  }
}

export async function fetchConfigAndActivitiesRest(): Promise<{ config: AppConfig; tasks: Activity[] } | null> {
  if (!canFetchFirestoreRest()) return null;
  const projectId = getProjectId();
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
  const sig = controller ? controller.signal : undefined;

  try {
    const cfgPromise = fetch(`${base}/config/main`, { cache: 'no-store', signal: sig }).then(async res => {
      if (res.status === 404) return {} as AppConfig;
      if (!res.ok) throw new Error('rest_config_' + res.status);
      return decodeFirestoreDoc(await res.json()) as AppConfig;
    });

    const actsPromise = (async () => {
      const list: Activity[] = [];
      let pageToken = '';
      for (let p = 0; p < 5; p++) {
        const url = `${base}/activities?pageSize=100${pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''}`;
        const res = await fetch(url, { cache: 'no-store', signal: sig });
        if (res.status === 404) break;
        if (!res.ok) throw new Error('rest_activities_' + res.status);
        const json = await res.json();
        const docs = Array.isArray(json?.documents) ? json.documents : [];
        docs.forEach((doc: { name?: string }) => {
          const docId = String(doc.name || '').split('/').pop() || '';
          if (docId) list.push(normalizeTaskData(decodeFirestoreDoc(doc), docId));
        });
        if (!json || !json.nextPageToken) break;
        pageToken = json.nextPageToken;
      }
      list.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
      return list;
    })();

    const [config, tasks] = await Promise.all([cfgPromise, actsPromise]);
    return { config: normalizePromptPayConfig(config), tasks };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function fetchConfigAndActivitiesSdk(): Promise<{ config: AppConfig; tasks: Activity[] }> {
  const db = await getDb();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('firestore_timeout')), 6000);
  });

  try {
    const results = await Promise.race([
      Promise.all([db.collection('config').doc('main').get(), db.collection('activities').get()]),
      timeoutPromise
    ]);
    let config: AppConfig = results[0].exists ? (results[0].data() as AppConfig) : {};
    let tasks: Activity[] = [];
    results[1].forEach((doc: any) => {
      tasks.push(normalizeTaskData(doc.data() || {}, doc.id));
    });
    tasks.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));

    config = await readLegacySiteConfigFallback(db, config);
    tasks = await readLegacyTasksFallback(db, tasks);

    return { config: normalizePromptPayConfig(config), tasks };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function loadConfigAndActivities(): Promise<{ config: AppConfig; tasks: Activity[] }> {
  return runtime.request('configuration', async () => {
    const inApp = runtime.isInAppBrowser();
    let loaded: { config: AppConfig; tasks: Activity[] } | null = null;
    if (inApp && canFetchFirestoreRest()) {
      try {
        loaded = await fetchConfigAndActivitiesRest();
      } catch {
        loaded = null;
      }
    }
    if (!loaded) {
      try {
        loaded = await fetchConfigAndActivitiesSdk();
      } catch (sdkErr) {
        if (canFetchFirestoreRest()) {
          loaded = await fetchConfigAndActivitiesRest();
        } else {
          throw sdkErr;
        }
      }
    }
    if (!loaded) throw new Error('ไม่สามารถโหลดการตั้งค่าได้');
    return loaded;
  });
}

export async function lookupStudentFast(
  id: string
): Promise<{ found: boolean; name?: string } | null> {
  if (!id || id.includes('/')) return { found: false };
  if (!canFetchFirestoreRest()) return null;
  const projectId = getProjectId();
  if (!projectId) return null;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 4000) : null;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/students/${encodeURIComponent(id)}?mask.fieldPaths=name`;
    const res = await fetch(url, {
      cache: 'no-store',
      signal: controller ? controller.signal : undefined
    });
    if (res.status === 404) return { found: false };
    if (res.status !== 200) return null;
    const json = await res.json();
    const rawName =
      json?.fields?.name && typeof json.fields.name.stringValue === 'string'
        ? json.fields.name.stringValue
        : '';
    return rawName.trim() ? { found: true, name: rawName } : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function lookupStudentBySdk(
  id: string
): Promise<{ found: boolean; name?: string }> {
  if (!id || id.includes('/')) return { found: false };
  const db = await getDb();
  const snap = await db.collection('students').doc(id).get();
  if (!snap || !snap.exists) return { found: false };
  const data = (snap.data() || {}) as { name?: string; studentName?: string };
  const name = String(data.name || data.studentName || '').trim();
  return name ? { found: true, name } : { found: false };
}

export function resolveDeShopActivityId(allTasks: Activity[] | null | undefined): string {
  const list = Array.isArray(allTasks) ? allTasks : [];
  const bookingAct = list.find(t => t && t.type === 'booking');
  return bookingAct ? bookingAct.id : 'booking-shirt';
}

export function resolveInquiryActivityId(allTasks: Activity[] | null | undefined): string {
  const list = Array.isArray(allTasks) ? allTasks : [];
  const inquiryAct = list.find(t => t && t.type === 'inquiry');
  return inquiryAct ? inquiryAct.id : DEFAULT_INQUIRY_ACTIVITY.id;
}

export function resolveActivityPathByRef(
  ref: unknown,
  allTasks: Activity[] | null | undefined = []
): string {
  const raw = String(ref || '').trim();
  if (!raw) return '/activity';
  const matched = resolveActivity(allTasks, raw);
  if (matched) return buildActivityPath(matched);
  return buildActivityPath(raw);
}

export function resolveActivity(
  allTasks: Activity[] | null | undefined,
  ref: unknown
): Activity | null {
  const list = Array.isArray(allTasks) ? allTasks : [];
  const raw = String(ref || '').trim();
  if (!raw) return null;

  const matched = shortLink.resolve(list, raw);
  if (matched) return matched;

  const hasBookingDoc = list.some(t => t && t.type === 'booking');
  if (
    !hasBookingDoc &&
    (raw === 'booking-shirt' ||
      raw === 'booking-section' ||
      raw === 'shop-section' ||
      raw === 'upload-section' ||
      raw === 'done-section' ||
      shortLink.normalize(raw) === shortLink.fromId('booking-shirt'))
  ) {
    return { ...DEFAULT_DE_SHOP_ACTIVITY };
  }

  const hasInquiryDoc = list.some(t => t && t.type === 'inquiry');
  if (
    !hasInquiryDoc &&
    (raw === DEFAULT_INQUIRY_ACTIVITY.id ||
      raw === 'inquiry' ||
      shortLink.normalize(raw) === shortLink.fromId(DEFAULT_INQUIRY_ACTIVITY.id))
  ) {
    return { ...DEFAULT_INQUIRY_ACTIVITY };
  }
  return null;
}

export function sectionToSpaPath(
  sectionId: unknown,
  allTasks: Activity[] | null | undefined = []
): string {
  const id = String(sectionId || 'home-section').trim();
  const deShopId = encodeURIComponent(resolveDeShopActivityId(allTasks));
  if (id === 'home-section' || id === 'login-section') return '/';
  if (id === 'booking-section') return `/activity/shop/${deShopId}`;
  if (id === 'upload-section') return `/activity/shop/${deShopId}?mode=reupload`;
  if (id === 'done-section') return `/activity/shop/${deShopId}#done`;
  if (id === 'shop-section') return `/activity/shop/${deShopId}`;
  if (id === 'forms-section') return '/activity/form';
  if (id === 'check-booking-section') return '/history';
  if (id.startsWith('dynamic-')) {
    return resolveActivityPathByRef(id.slice('dynamic-'.length), allTasks);
  }
  return '/';
}

export function translateLegacyTargetToSpaPath(
  rawTarget: unknown,
  allTasks: Activity[] | null | undefined = []
): string {
  if (typeof rawTarget !== 'string') return '';
  const trimmed = rawTarget.trim();
  if (!trimmed || /[\r\n\0]/.test(trimmed)) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith('//')) return '';

  const deShopId = encodeURIComponent(resolveDeShopActivityId(allTasks));

  try {
    const url = new URL(trimmed.startsWith('/') ? trimmed : '/' + trimmed.replace(/^\.\//, ''), 'https://de06.space');
    if (url.origin !== 'https://de06.space') return '';
    const p = url.pathname.toLowerCase();
    const qs = url.search || '';
    const hs = url.hash || '';

    if (p === '/index.html' || p === '/') {
      const a = url.searchParams.get('a');
      if (a) {
        const cleanCode = shortLink.normalize(a);
        if (cleanCode) return resolveActivityPathByRef(cleanCode, allTasks);
      }
      const deep = url.searchParams.get('activity') || url.searchParams.get('form');
      if (deep && !/[\/\\\r\n]/.test(deep)) {
        return resolveActivityPathByRef(deep.trim(), allTasks);
      }
      return p === '/' ? trimmed : '/';
    }
    if (p === '/shop' || p === '/shop/' || p === '/shop.html') {
      if (url.searchParams.get('catalog') === '1') return '/activity/shop';
      return `/activity/shop/${deShopId}${qs}${hs}`;
    }
    if (p === '/booking' || p === '/booking/' || p === '/booking.html') {
      return `/activity/shop/${deShopId}${qs}${hs}`;
    }
    if (p === '/forms' || p === '/forms/' || p === '/forms.html') {
      return `/activity/form${qs}${hs}`;
    }
    if (p === '/history' || p === '/history.html') return `/history${qs}${hs}`;
    if (p === '/admin' || p === '/admin.html') return `/admin${qs}${hs}`;
    if (p === '/activity.html') {
      const id = url.searchParams.get('id') || url.searchParams.get('activity') || url.searchParams.get('form');
      if (id && !/[\/\\\r\n]/.test(id)) return `${resolveActivityPathByRef(id.trim(), allTasks)}${hs}`;
      const code = shortLink.normalize(url.searchParams.get('a'));
      if (code) return `${resolveActivityPathByRef(code, allTasks)}${hs}`;
      return '/activity';
    }
    if (p === '/activities' || p === '/activities/') {
      const slug = normalizeActivitySlug(url.searchParams.get('type'));
      if (slug) return `/activity/${slug}${hs}`;
      return `/activity${qs}${hs}`;
    }
    if (p.startsWith('/activities/')) {
      const legacyId = decodeURIComponent(url.pathname.slice('/activities/'.length)).trim();
      if (legacyId && !/[\/\\\r\n]/.test(legacyId)) {
        return `${resolveActivityPathByRef(legacyId, allTasks)}${qs}${hs}`;
      }
      return '/activity';
    }
    if (p === '/activity' || p === '/activity/') {
      const slug = normalizeActivitySlug(url.searchParams.get('type'));
      if (slug) return `/activity/${slug}${hs}`;
      return `/activity${qs}${hs}`;
    }
    if (p.startsWith('/activity/')) {
      const segments = url.pathname.split('/').filter(Boolean);
      // segments[0] === 'activity'
      if (segments.length === 2) {
        const aliasSlug = normalizeActivitySlug(segments[1]);
        if (aliasSlug) return `/activity/${aliasSlug}${qs}${hs}`;
        return `${url.pathname}${qs}${hs}`;
      }
      if (segments.length >= 3) {
        if (segments[1].toLowerCase() === 'item') {
          const itemId = decodeURIComponent(segments[2]).trim();
          const matched = resolveActivity(allTasks, itemId);
          if (matched) return `/activity/${activityTypeToSlug(matched.type)}/${encodeURIComponent(matched.id)}${qs}${hs}`;
          return `/activity/item/${encodeURIComponent(itemId)}${qs}${hs}`;
        }
        const aliasSlug = normalizeActivitySlug(segments[1]);
        if (aliasSlug) {
          return `/activity/${aliasSlug}/${encodeURIComponent(decodeURIComponent(segments[2]))}${qs}${hs}`;
        }
      }
      return `${url.pathname}${qs}${hs}`;
    }
    return '';
  } catch {
    return '';
  }
}

export function getSafeNextPath(
  search: string,
  pendingNext = '',
  allTasks: Activity[] | null | undefined = []
): string {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('next');
    if (raw) {
      const translated = translateLegacyTargetToSpaPath(raw, allTasks);
      if (translated) return translated;
    }
    const shortAct = params.get('a');
    if (shortAct) {
      const cleanCode = shortLink.normalize(shortAct);
      if (cleanCode) return resolveActivityPathByRef(cleanCode, allTasks);
    }
    const deepAct = params.get('activity') || params.get('form');
    if (deepAct) {
      const cleanId = String(deepAct).trim();
      if (cleanId && !/[\/\\\r\n]/.test(cleanId)) {
        return resolveActivityPathByRef(cleanId, allTasks);
      }
    }
    if (pendingNext) {
      const translatedStored = translateLegacyTargetToSpaPath(pendingNext, allTasks);
      if (translatedStored) return translatedStored;
    }
  } catch {
    // Ignore invalid search params
  }
  return '';
}

export function getActivityTypeLabel(type: ActivityType | string): string {
  const map: Record<string, string> = {
    poll: 'โหวต',
    comment: 'พูดคุย',
    announcement: 'ประกาศ',
    form: 'แบบฟอร์ม',
    inquiry: 'สอบถาม',
    booking: 'จองเสื้อช็อป',
    shop: 'สินค้า',
    product: 'สินค้า',
    link: 'ลิงก์',
    checkin: 'เช็คชื่อ',
    registration: 'ลงทะเบียน',
    html: 'พิเศษ'
  };
  return map[type] || 'กิจกรรม';
}

import { runtime } from '../lib/runtime';

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBzlyOGkiO0QZ9C37Psv1K4zPfJuUtq6G0',
  authDomain: 'de06-af21e.firebaseapp.com',
  projectId: 'de06-af21e',
  storageBucket: 'de06-af21e.firebasestorage.app',
  messagingSenderId: '177448084810',
  appId: '1:177448084810:web:b10aae7fef65dfa504cdb3'
} as const;

/* eslint-disable @typescript-eslint/no-explicit-any */
export type FirebaseCompatNamespace = any;
export type FirestoreInstance = any;

let firebaseRef: FirebaseCompatNamespace = null;
let dbRef: FirestoreInstance = null;
let initPromise: Promise<{ firebase: FirebaseCompatNamespace; db: FirestoreInstance }> | null = null;
let persistenceAttempted = false;

function detectInjectedMockFirebase(): FirebaseCompatNamespace | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as Record<string, any>;
  if (win.__DE06_MOCK_FIREBASE__ && typeof win.__DE06_MOCK_FIREBASE__.firestore === 'function') {
    return win.__DE06_MOCK_FIREBASE__;
  }
  if (win.firebase && typeof win.firebase.firestore === 'function' && !win.firebase.SDK_VERSION) {
    return win.firebase;
  }
  return null;
}

function configureFirestoreInstance(fb: FirebaseCompatNamespace): FirestoreInstance {
  if (!fb) return null;
  if (!fb.apps || !fb.apps.length) {
    if (typeof fb.initializeApp === 'function') {
      fb.initializeApp(FIREBASE_CONFIG);
    }
  }
  const db = typeof fb.firestore === 'function' ? fb.firestore() : null;
  if (!db) return null;

  const inAppBrowser = runtime.isInAppBrowser();
  if (typeof db.settings === 'function') {
    try {
      if (inAppBrowser) {
        db.settings({ experimentalForceLongPolling: true, useFetchStreams: false });
      } else {
        db.settings({ experimentalAutoDetectLongPolling: true });
      }
    } catch {
      // Ignore if settings already frozen
    }
  }

  if (!persistenceAttempted && !inAppBrowser && typeof db.enablePersistence === 'function') {
    persistenceAttempted = true;
    try {
      const p = db.enablePersistence({ synchronizeTabs: true });
      if (p && typeof p.catch === 'function') {
        p.catch((err: { code?: string }) => {
          console.warn('Firestore persistence:', err?.code);
        });
      }
    } catch {
      // Ignore persistence errors
    }
  }
  return db;
}

export async function initFirebase(): Promise<{ firebase: FirebaseCompatNamespace; db: FirestoreInstance }> {
  if (firebaseRef && dbRef) return { firebase: firebaseRef, db: dbRef };
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const mockFb = detectInjectedMockFirebase();
    if (mockFb) {
      firebaseRef = mockFb;
      dbRef = configureFirestoreInstance(mockFb);
      return { firebase: firebaseRef, db: dbRef };
    }

    const [appMod] = await Promise.all([
      import('firebase/compat/app'),
      import('firebase/compat/firestore')
    ]);
    const sdk = (appMod as any).default ?? appMod;
    // Re-check right before storing in case mock was attached asynchronously
    const lateMock = detectInjectedMockFirebase();
    const chosen = lateMock || sdk;
    firebaseRef = chosen;
    dbRef = configureFirestoreInstance(chosen);
    return { firebase: firebaseRef, db: dbRef };
  })();

  return initPromise;
}

export function getFirebaseSync(): FirebaseCompatNamespace {
  if (!firebaseRef) {
    const mockFb = detectInjectedMockFirebase();
    if (mockFb) {
      firebaseRef = mockFb;
      dbRef = configureFirestoreInstance(mockFb);
    }
  }
  return firebaseRef;
}

export async function getDb(): Promise<FirestoreInstance> {
  const res = await initFirebase();
  return res.db;
}

export function getServerTimestamp(): unknown {
  const fb = getFirebaseSync();
  return fb?.firestore?.FieldValue?.serverTimestamp ? fb.firestore.FieldValue.serverTimestamp() : new Date();
}

export function getDocumentIdFieldPath(): unknown {
  const fb = getFirebaseSync();
  return fb?.firestore?.FieldPath?.documentId ? fb.firestore.FieldPath.documentId() : '__name__';
}

export function getProjectId(): string {
  return dbRef?.app?.options?.projectId || FIREBASE_CONFIG.projectId;
}

export async function allDocuments(
  collection: any,
  pageSize = 200,
  alreadyOrdered = false,
  requireServer = false
): Promise<{
  docs: any[];
  size: number;
  fromCache: boolean;
  forEach: (callback: (doc: any) => void) => void;
}> {
  await initFirebase();
  let cursor: any = null;
  const docs: any[] = [];
  let fromCache = false;
  const docIdField = getDocumentIdFieldPath();

  for (;;) {
    let query = (alreadyOrdered ? collection : collection.orderBy(docIdField)).limit(pageSize);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get(requireServer ? { source: 'server' } : undefined);
    fromCache = fromCache || !!page?.metadata?.fromCache;
    if (Array.isArray(page?.docs)) {
      docs.push(...page.docs);
    } else if (page && typeof page.forEach === 'function') {
      page.forEach((d: any) => docs.push(d));
    }
    const pageLen =
      typeof page?.size === 'number'
        ? page.size
        : Array.isArray(page?.docs)
          ? page.docs.length
          : 0;
    if (pageLen < pageSize) break;
    cursor = page?.docs?.[page.docs.length - 1];
    if (!cursor) break;
    await new Promise(resolve => setTimeout(resolve, 0));
  }

  return {
    docs,
    size: docs.length,
    fromCache,
    forEach: (callback: (doc: any) => void) => docs.forEach(callback)
  };
}

export function canFetchFirestoreRest(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    navigator.onLine !== false &&
    typeof fetch === 'function' &&
    typeof location !== 'undefined' &&
    location.protocol === 'https:' &&
    !detectInjectedMockFirebase()
  );
}

export function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return val.stringValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    const arr = val.arrayValue && Array.isArray(val.arrayValue.values) ? val.arrayValue.values : [];
    return arr.map(decodeFirestoreValue);
  }
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = (val.mapValue && val.mapValue.fields) || {};
    Object.keys(fields).forEach(k => {
      out[k] = decodeFirestoreValue(fields[k]);
    });
    return out;
  }
  return null;
}

export function decodeFirestoreDoc(doc: any): Record<string, any> {
  const out: Record<string, any> = {};
  const fields = (doc && doc.fields) || {};
  Object.keys(fields).forEach(k => {
    out[k] = decodeFirestoreValue(fields[k]);
  });
  return out;
}

runtime.allDocuments = allDocuments;

let anchorServerMs = 0;
let anchorPerfMs = 0;
let timeSynced = false;
let timeInFlight: Promise<boolean> | null = null;
let timeInitial: Promise<boolean> | null = null;
const syncListeners = new Set<(synced: boolean) => void>();

function perfNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export function canSyncTime(): boolean {
  return typeof fetch === 'function' && typeof location !== 'undefined' && /^https?:$/.test(location.protocol);
}

function notifyTimeListeners(synced: boolean): void {
  syncListeners.forEach(cb => {
    try {
      cb(synced);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export const time = {
  sync(): Promise<boolean> {
    if (timeInFlight) return timeInFlight;
    if (!canSyncTime()) {
      timeSynced = false;
      notifyTimeListeners(false);
      return Promise.resolve(false);
    }

    const basePath = location.pathname || '/';
    const suffix = '?_ts=' + Math.random().toString(36).slice(2);

    const probeDate = (probeUrl: string, method: 'HEAD' | 'GET') => {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
      const t0 = perfNow();
      return Promise.resolve()
        .then(() =>
          fetch(probeUrl, {
            method,
            cache: 'no-store',
            signal: controller ? controller.signal : undefined
          })
        )
        .then(res => {
          const t1 = perfNow();
          if (!res || res.ok === false || (typeof res.status === 'number' && (res.status < 200 || res.status >= 300))) {
            return null;
          }
          const dateHdr = res.headers && typeof res.headers.get === 'function' ? res.headers.get('date') : null;
          const parsed = dateHdr ? Date.parse(dateHdr) : NaN;
          return Number.isFinite(parsed) ? { parsed, t0, t1 } : null;
        })
        .catch(() => null)
        .finally(() => {
          if (timer) clearTimeout(timer);
        });
    };

    const promise = probeDate(basePath + suffix, 'HEAD')
      .then(hit => hit || probeDate('/manifest.webmanifest' + suffix, 'GET'))
      .then(hit => {
        if (!hit) {
          timeSynced = false;
          if (timeInitial === promise) timeInitial = null;
          notifyTimeListeners(false);
          return false;
        }
        anchorServerMs = hit.parsed + Math.round(Math.max(0, hit.t1 - hit.t0) / 2);
        anchorPerfMs = hit.t1;
        timeSynced = true;
        notifyTimeListeners(true);
        return true;
      })
      .catch(() => {
        timeSynced = false;
        if (timeInitial === promise) timeInitial = null;
        notifyTimeListeners(false);
        return false;
      })
      .finally(() => {
        if (timeInFlight === promise) timeInFlight = null;
      });

    timeInFlight = promise;
    timeInitial = promise;
    return promise;
  },

  ready(): Promise<boolean> {
    if (timeSynced) return Promise.resolve(true);
    if (!timeInitial) {
      const attempt = time.sync().then(ok => {
        if (!ok && timeInitial === attempt) timeInitial = null;
        return ok;
      });
      timeInitial = attempt;
    }
    return timeInitial;
  },

  isSynced(): boolean {
    return timeSynced;
  },

  now(): number {
    return timeSynced ? Math.round(anchorServerMs + (perfNow() - anchorPerfMs)) : Date.now();
  },

  needsResync(maxAgeMs = 60000): boolean {
    return !timeSynced || perfNow() - anchorPerfMs >= maxAgeMs;
  },

  subscribe(listener: (synced: boolean) => void): () => void {
    syncListeners.add(listener);
    return () => {
      syncListeners.delete(listener);
    };
  }
};

export function formatBangkokNow(ms?: number): string {
  const target = Number.isFinite(ms) ? (ms as number) : time.now();
  return new Date(target).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' });
}

export function getBangkokDateParts(ms?: number): {
  date: string;
  hour: string;
  minute: string;
} {
  const target = Number.isFinite(ms) ? (ms as number) : time.now();
  const bkk = new Date(target + 7 * 3600000);
  const year = bkk.getUTCFullYear();
  const month = String(bkk.getUTCMonth() + 1).padStart(2, '0');
  const day = String(bkk.getUTCDate()).padStart(2, '0');
  const hour = String(bkk.getUTCHours()).padStart(2, '0');
  const minute = String(bkk.getUTCMinutes()).padStart(2, '0');
  return {
    date: `${year}-${month}-${day}`,
    hour,
    minute
  };
}

export function getTodayBangkokDateString(ms?: number): string {
  const target = Number.isFinite(ms) ? (ms as number) : time.now();
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(target));
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) return formatted;
  } catch {
    // Fallback below
  }
  return getBangkokDateParts(target).date;
}

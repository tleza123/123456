import { formEngine } from './formEngine';
import { geo } from './geo';
import { productOptions, productQuote } from './pricing';
import { registration } from './registration';
import { shortLink } from './shortLink';
import { time, canSyncTime } from './time';

export interface StorageWrapper {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function createStorage(name: 'localStorage' | 'sessionStorage'): StorageWrapper {
  const memory = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      try {
        if (typeof window !== 'undefined' && window[name]) {
          return window[name].getItem(key) ?? memory.get(key) ?? null;
        }
      } catch {
        // Fallback to memory
      }
      return memory.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      const str = String(value);
      memory.set(key, str);
      try {
        if (typeof window !== 'undefined' && window[name]) {
          window[name].setItem(key, str);
        }
      } catch {
        // Storage unavailable or full
      }
    },
    removeItem(key: string): void {
      memory.delete(key);
      try {
        if (typeof window !== 'undefined' && window[name]) {
          window[name].removeItem(key);
        }
      } catch {
        // Ignore
      }
    }
  };
}

const pending = new Map<string, Promise<unknown>>();
const cached = new Map<string, { value: unknown; time: number }>();
const locks = new Set<string>();

export interface CompressedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  mimeType: 'image/jpeg';
}

export interface ApiRequestOptions {
  keepalive?: boolean;
}

let navProgressEl: HTMLElement | null = null;
let navProgressTimer: ReturnType<typeof setTimeout> | null = null;

export const uiMotion = {
  spinnerSvg:
    '<svg class="ui-spinner-svg" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.75" stroke-opacity="0.22"></circle><path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"></path></svg>',
  checkSvg:
    '<svg class="ui-icon ui-icon-sm ui-check-draw" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
  reduced(): boolean {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  },
  reveal(el: HTMLElement | null | undefined): void {
    if (!el || uiMotion.reduced()) return;
    el.classList.remove('ui-content-in');
    void el.offsetWidth;
    el.classList.add('ui-content-in');
  },
  pulse(el: HTMLElement | null | undefined, cls = 'ui-val-bump'): void {
    if (!el || uiMotion.reduced()) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  },
  // Class lives only for the length of its motion, so later re-renders do not replay it.
  once(el: HTMLElement | null | undefined, cls: string, ms: number): void {
    if (!el || uiMotion.reduced()) return;
    uiMotion.pulse(el, cls);
    const tagged = el as HTMLElement & { _uiOnceTimer?: ReturnType<typeof setTimeout> };
    if (tagged._uiOnceTimer) clearTimeout(tagged._uiOnceTimer);
    tagged._uiOnceTimer = setTimeout(() => el.classList.remove(cls), ms);
  },
  // Fade a row out, then let the caller render the real state.
  leave(el: HTMLElement | null | undefined, done: () => void): void {
    if (!el || uiMotion.reduced()) {
      done();
      return;
    }
    el.classList.add('ui-row-out');
    setTimeout(done, 150);
  },
  // Move a text-free pill from the previous segment to the next one.
  slidePill(from: HTMLElement | null | undefined, to: HTMLElement | null | undefined): void {
    const bar = to?.parentElement;
    if (
      !from ||
      !bar ||
      from === to ||
      from.parentElement !== bar ||
      !to.offsetWidth ||
      typeof to.animate !== 'function' ||
      uiMotion.reduced()
    ) {
      return;
    }
    bar.querySelectorAll('.ui-slide-pill').forEach(node => node.remove());
    const pill = document.createElement('span');
    pill.className = 'ui-slide-pill';
    pill.setAttribute('aria-hidden', 'true');
    pill.style.cssText =
      `left:${to.offsetLeft}px;top:${to.offsetTop}px;width:${to.offsetWidth}px;height:${to.offsetHeight}px;transform-origin:0 0;`;
    bar.prepend(pill);
    bar.classList.add('is-sliding');
    const motion = pill.animate(
      [
        {
          transform: `translate(${from.offsetLeft - to.offsetLeft}px,${from.offsetTop - to.offsetTop}px) scale(${from.offsetWidth / to.offsetWidth},${from.offsetHeight / to.offsetHeight})`
        },
        { transform: 'none' }
      ],
      { duration: 250, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
    motion.onfinish = () => {
      pill.remove();
      if (!bar.querySelector('.ui-slide-pill')) bar.classList.remove('is-sliding');
    };
  }
};

export const navProgress = {
  start(): void {
    if (typeof document === 'undefined' || !document.body) return;
    if (!navProgressEl) {
      navProgressEl = document.createElement('div');
      navProgressEl.className = 'ui-nav-progress';
      navProgressEl.setAttribute('aria-hidden', 'true');
      navProgressEl.innerHTML = '<div class="ui-nav-progress-bar"></div>';
      document.body.appendChild(navProgressEl);
    }
    if (navProgressTimer) clearTimeout(navProgressTimer);
    navProgressEl.classList.add('is-active');
    navProgressTimer = setTimeout(() => navProgress.stop(), 8000);
  },
  stop(): void {
    if (navProgressTimer) clearTimeout(navProgressTimer);
    navProgressTimer = null;
    if (navProgressEl) navProgressEl.classList.remove('is-active');
  }
};

export const runtime = {
  scrollTop: 0,
  storage: createStorage('localStorage'),
  session: createStorage('sessionStorage'),

  isInAppBrowser(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      /Line\/|Instagram|FBAN|FBAV|FB_IAB|Messenger/i.test(String(navigator.userAgent || ''))
    );
  },

  fingerprint(value: unknown): string {
    return JSON.stringify(value, (_key, item) =>
      item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map(key => [key, (item as Record<string, unknown>)[key]])
          )
        : item
    );
  },

  stripEmojis(value: unknown): string {
    return String(value ?? '').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '');
  },

  read<T>(key: string, validate: (v: unknown) => boolean): T | null {
    try {
      const value = JSON.parse(localStorage.getItem(key) || 'null');
      return validate(value) ? (value as T) : null;
    } catch {
      return null;
    }
  },

  write(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage can be unavailable or full
    }
  },

  request<T>(key: string, work: () => Promise<T> | T, ttl = 0, force = false): Promise<T> {
    if (!force && pending.has(key)) return pending.get(key) as Promise<T>;
    const previous = cached.get(key);
    if (!force && previous && Date.now() - previous.time < ttl) {
      return Promise.resolve(previous.value as T);
    }
    const promise = Promise.resolve()
      .then(work)
      .then(value => {
        if (ttl && pending.get(key) === promise) {
          cached.set(key, { value, time: Date.now() });
        }
        return value;
      })
      .finally(() => {
        if (pending.get(key) === promise) pending.delete(key);
      });
    pending.set(key, promise);
    return promise;
  },

  invalidate(prefix: string): void {
    for (const map of [cached, pending]) {
      for (const key of map.keys()) {
        if (key.startsWith(prefix)) map.delete(key);
      }
    }
  },

  lock(key: string): boolean {
    if (locks.has(key)) return false;
    locks.add(key);
    return true;
  },

  unlock(key: string): void {
    locks.delete(key);
  },

  skeleton(count = 3): string {
    return (
      '<div class="data-skeleton" aria-hidden="true">' +
      Array.from(
        { length: count },
        () =>
          '<div class="skeleton-card"><div class="skeleton-line"></div><div class="skeleton-line"></div><div class="skeleton-line"></div></div>'
      ).join('') +
      '</div>'
    );
  },

  safeUrl(value: unknown, image = false): string {
    if (typeof value !== 'string' || !value.trim()) return '';
    const trimmed = value.trim();
    // Reject protocol-relative //evil.com, backslash-prefixed URLs, and control chars
    if (/^(?:\/\/|\\\\|\/\\)/.test(trimmed) || /[\r\n\0]/.test(trimmed)) return '';
    if (image && /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(trimmed)) {
      return trimmed;
    }

    const origin =
      typeof location !== 'undefined' && location.origin && location.origin !== 'null'
        ? location.origin
        : 'https://de06.space';

    // Normalize relative asset paths (e.g. 'IMG_3131.jpeg' or 'media/icon-192.png') to root-absolute '/...'
    let candidate = trimmed;
    if (
      !/^[a-z][a-z0-9+.-]*:/i.test(candidate) &&
      !candidate.startsWith('/') &&
      !candidate.startsWith('?') &&
      !candidate.startsWith('#')
    ) {
      candidate = '/' + candidate.replace(/^\.\//, '');
    }

    try {
      const url = new URL(candidate, origin);
      if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
      if (image && url.protocol === 'blob:' && url.origin === origin) return url.href;
      return '';
    } catch {
      return '';
    }
  },

  escape(value: unknown): string {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  },

  isPermissionError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const e = err as { code?: unknown; message?: unknown };
    return (
      e.code === 'permission-denied' ||
      (typeof e.message === 'string' && /permissions|permission-denied/i.test(e.message))
    );
  },

  arg(value: unknown): string {
    return runtime.escape(JSON.stringify(String(value ?? '')));
  },

  image(value: unknown): string {
    return runtime.escape(runtime.safeUrl(value, true));
  },

  dimensions(width: unknown, height: unknown): string {
    const w = Number(width);
    const h = Number(height);
    return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0
      ? ` width="${Math.round(w)}" height="${Math.round(h)}"`
      : '';
  },

  bindDialog(element: HTMLElement | null, close: () => void): void {
    if (!element) return;
    element.setAttribute('role', 'dialog');
    element.setAttribute('aria-modal', 'true');
    element.tabIndex = -1;
    let open = false;
    let previous: Element | null = null;
    const focusable = () =>
      Array.from(
        element.querySelectorAll<HTMLElement>(
          'button, a[href], input, select, textarea, [tabindex="0"]'
        )
      ).filter(node => node.getClientRects().length > 0 && !(node as HTMLButtonElement).disabled);

    new MutationObserver(() => {
      const visible = element.style.display === 'flex';
      if (visible === open) return;
      open = visible;
      if (open) {
        previous = document.activeElement;
        (focusable()[0] || element).focus({ preventScroll: true });
      } else if (previous && previous.isConnected && previous instanceof HTMLElement) {
        previous.focus({ preventScroll: true });
      }
    }).observe(element, { attributes: true, attributeFilter: ['style'] });

    element.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
      if (event.key !== 'Tab') return;
      const nodes = focusable();
      const first = nodes[0] || element;
      const last = nodes[nodes.length - 1] || element;
      if (
        event.shiftKey &&
        (document.activeElement === first || document.activeElement === element)
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || document.activeElement === element)
      ) {
        event.preventDefault();
        first.focus();
      }
    });
  },

  async compress(file: File, maxDimension = 1600, quality = 0.85): Promise<CompressedImageResult> {
    const fileType = String(file?.type || '').toLowerCase();
    const allowedType =
      /^image\/(jpe?g|png|webp|gif|heic|heif)$/.test(fileType) ||
      (!fileType && /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(String(file?.name || '')));
    if (!file || !allowedType || file.size > 12 * 1024 * 1024) {
      throw new Error('กรุณาเลือกภาพขนาดไม่เกิน 12 MB');
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    try {
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('ไฟล์ภาพไม่ถูกต้อง'));
        image.src = url;
      });
      if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 50_000_000) {
        throw new Error('ภาพมีขนาดใหญ่เกินไป');
      }
      const ratio = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('ไม่สามารถประมวลผลภาพได้');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return {
        dataUrl: canvas.toDataURL('image/jpeg', quality),
        width: canvas.width,
        height: canvas.height,
        mimeType: 'image/jpeg'
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  },

  paginate(container: HTMLElement | null, size = 50): void {
    const body = container?.querySelector('tbody');
    if (!container || !body || body.children.length <= size) return;
    const rows = Array.from(body.children);
    let page = 0;
    const pager = document.createElement('div');
    pager.className = 'pager';
    const previous = document.createElement('button');
    previous.textContent = 'ก่อนหน้า';
    previous.type = 'button';
    previous.className = 'btn-secondary';
    const next = document.createElement('button');
    next.textContent = 'ถัดไป';
    next.type = 'button';
    next.className = 'btn-secondary';
    const label = document.createElement('span');
    function render() {
      body!.replaceChildren(...rows.slice(page * size, (page + 1) * size));
      previous.disabled = page === 0;
      next.disabled = (page + 1) * size >= rows.length;
      label.textContent = `หน้า ${page + 1} / ${Math.ceil(rows.length / size)}`;
    }
    const turn = (step: number) => {
      page += step;
      render();
      uiMotion.once(body, step > 0 ? 'ui-step-next' : 'ui-step-prev', 300);
    };
    previous.onclick = () => turn(-1);
    next.onclick = () => turn(1);
    pager.append(previous, label, next);
    container.appendChild(pager);
    render();
  },

  async api<T = Record<string, unknown>>(
    url: string,
    action: string,
    payload: Record<string, unknown> = {},
    retries = 0,
    options: ApiRequestOptions = {}
  ): Promise<T & { success?: boolean; ok?: boolean; message?: string }> {
    const bodyStr = JSON.stringify({ action, ...payload });
    const useKeepalive = !!(options && options.keepalive && bodyStr.length < 60000);
    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      try {
        const fetchOpts: RequestInit = {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: bodyStr,
          signal: controller.signal
        };
        if (useKeepalive) fetchOpts.keepalive = true;
        const response = await fetch(url, fetchOpts);
        if (!response.ok) throw new Error('การเชื่อมต่อล้มเหลว');
        let result: (T & { success?: boolean; ok?: boolean; message?: string }) | null = null;
        try {
          result = await response.json();
        } catch {
          throw new Error('ยังยืนยันผลการส่งข้อมูลไม่ได้');
        }
        if (!result || (result.success !== true && result.ok !== true)) {
          throw new Error(result?.message || 'ระบบปลายทางยังไม่ยืนยันผลสำเร็จ');
        }
        return result;
      } catch (error) {
        if (attempt >= retries) throw error;
        await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1)));
      } finally {
        clearTimeout(timeout);
      }
    }
  },

  time,
  geo,
  form: formEngine,
  registration,
  shortLink,
  motion: uiMotion,
  navProgress,
  productOptions,
  productQuote,

  // Populated by firebase.ts and sheetsService.ts on module load
  allDocuments: undefined as unknown as (
    collection: unknown,
    pageSize?: number,
    alreadyOrdered?: boolean,
    requireServer?: boolean
  ) => Promise<{
    docs: unknown[];
    size: number;
    fromCache: boolean;
    forEach: (cb: (doc: unknown) => void) => void;
  }>,
  sheets: undefined as unknown as {
    sanitizeTabName: (name: unknown) => string;
    syncTab: (
      apiUrl: string,
      action: string,
      payload?: Record<string, unknown>
    ) => Promise<Record<string, unknown>>;
  }
};

export function spreadsheetCell(value: unknown): string {
  const text = String(value ?? '');
  return typeof value === 'string' && /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
}

export function exportArrayToCSV(filename: string, headers: string[], rows: unknown[][]): void {
  let csvContent = '\uFEFF';
  csvContent +=
    headers.map(h => `"${spreadsheetCell(h ?? '').replace(/"/g, '""')}"`).join(',') + '\r\n';
  rows.forEach(row => {
    csvContent +=
      row.map(cell => `"${spreadsheetCell(cell).replace(/"/g, '""')}"`).join(',') + '\r\n';
  });
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatTSVCell(value: unknown): string {
  const str = spreadsheetCell(value).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (str.includes('\n') || str.includes('\t') || str.includes('"')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTSV(headers: string[], rows: unknown[][]): string {
  let tsv = headers.map(h => formatTSVCell(h ?? '')).join('\t') + '\n';
  rows.forEach(row => {
    tsv += row.map(c => formatTSVCell(c)).join('\t') + '\n';
  });
  return tsv;
}

export async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export function openExternal(value: unknown, newTab = true): void {
  const url = runtime.safeUrl(value);
  if (!url) return;
  try {
    if (typeof location !== 'undefined' && new URL(url, location.href).origin === location.origin) {
      navProgress.start();
      location.assign(url);
      return;
    }
  } catch {
    // Continue to window.open
  }
  const opened = window.open(url, newTab === false ? '_self' : '_blank', 'noopener');
  if (opened === null) location.assign(url);
}

let runtimeGlobalsAttached = false;
export function attachGlobalRuntime(): void {
  if (typeof window === 'undefined') return;
  const win = window as unknown as Record<string, unknown>;
  win.DE06 = runtime;
  if (typeof globalThis !== 'undefined') {
    (globalThis as unknown as Record<string, unknown>).DE06 = runtime;
  }
  if (runtimeGlobalsAttached) return;
  runtimeGlobalsAttached = true;

  window.addEventListener(
    'scroll',
    () => {
      runtime.scrollTop = window.scrollY;
    },
    { passive: true }
  );
  window.addEventListener('pageshow', () => {
    navProgress.stop();
  });
  if (typeof document !== 'undefined') {
    // Tooltip for icon buttons: takes over the native title only while a mouse rests on the control.
    type TooltipHost = HTMLElement & { _uiTitle?: string };
    let tipHost: TooltipHost | null = null;
    let tipTimer: ReturnType<typeof setTimeout> | null = null;
    let tipEl: HTMLDivElement | null = null;
    const hideTip = () => {
      if (tipTimer) clearTimeout(tipTimer);
      tipTimer = null;
      if (tipEl) {
        tipEl.remove();
        tipEl = null;
      }
      if (tipHost) {
        if (!tipHost.hasAttribute('title') && tipHost._uiTitle) {
          tipHost.setAttribute('title', tipHost._uiTitle);
        }
        tipHost = null;
      }
    };
    document.addEventListener('pointerover', event => {
      if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return;
      const host = event.target.closest<TooltipHost>('button[title][aria-label], a[title][aria-label]');
      if (tipHost && tipHost.contains(event.target)) return;
      hideTip();
      const text = host?.getAttribute('title')?.trim();
      if (!host || !text) return;
      tipHost = host;
      host._uiTitle = text;
      host.removeAttribute('title');
      tipTimer = setTimeout(() => {
        if (!host.isConnected) {
          hideTip();
          return;
        }
        tipEl = document.createElement('div');
        tipEl.className = 'ui-tooltip';
        tipEl.setAttribute('aria-hidden', 'true');
        tipEl.textContent = text;
        document.body.appendChild(tipEl);
        const box = host.getBoundingClientRect();
        const gap = 8;
        const top = box.top - tipEl.offsetHeight - gap;
        tipEl.style.top = `${top < gap ? box.bottom + gap : top}px`;
        tipEl.style.left = `${Math.max(
          gap,
          Math.min(
            document.documentElement.clientWidth - tipEl.offsetWidth - gap,
            box.left + (box.width - tipEl.offsetWidth) / 2
          )
        )}px`;
      }, 180);
    });
    document.addEventListener('pointerdown', hideTip);
    document.addEventListener('scroll', hideTip, { capture: true, passive: true });
    document.documentElement?.addEventListener?.('pointerleave', hideTip);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && canSyncTime() && time.needsResync(60000)) {
        void time.sync();
      }
    });
  }
  if (canSyncTime()) {
    void time.ready();
  }
}

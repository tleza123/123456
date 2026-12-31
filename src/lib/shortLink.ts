import type { Activity } from '../types/activity';

const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
const CODE_LEN = 6;
const BASE = ALPHABET.length;
const CODE_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/;

function fnv1a32(str: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export const shortLink = {
  normalize(raw: unknown): string {
    const cleaned = String(raw || '').trim().toLowerCase();
    return CODE_RE.test(cleaned) ? cleaned : '';
  },

  fromId(id: unknown): string {
    const s = String(id || '').trim();
    if (!s) return '';
    let h1 = fnv1a32(s, 0x811c9dc5);
    let h2 = fnv1a32('de06:' + s, 0x9e3779b9);
    let out = '';
    for (let i = 0; i < CODE_LEN; i++) {
      const v = (i % 2 === 0 ? h1 : h2) >>> 0;
      out += ALPHABET[v % BASE];
      if (i % 2 === 0) h1 = (Math.floor(h1 / BASE) ^ (h2 >>> (i + 1))) >>> 0;
      else h2 = (Math.floor(h2 / BASE) ^ (h1 >>> (i + 1))) >>> 0;
    }
    return out;
  },

  generate(usedSet?: Set<string> | string[]): string {
    const used = usedSet instanceof Set ? usedSet : new Set(Array.isArray(usedSet) ? usedSet : []);
    const buf =
      typeof crypto !== 'undefined' && crypto && typeof crypto.getRandomValues === 'function'
        ? new Uint32Array(CODE_LEN)
        : null;
    for (let attempt = 0; attempt < 64; attempt++) {
      let code = '';
      if (buf) {
        crypto.getRandomValues(buf);
        for (let i = 0; i < CODE_LEN; i++) code += ALPHABET[buf[i] % BASE];
      } else {
        for (let i = 0; i < CODE_LEN; i++) code += ALPHABET[Math.floor(Math.random() * BASE)];
      }
      if (!used.has(code)) return code;
    }
    return shortLink.fromId('act-' + Date.now() + '-' + Math.random());
  },

  codeFor(taskOrId: Pick<Activity, 'id' | 'shortCode'> | string | null | undefined): string {
    if (!taskOrId) return '';
    if (typeof taskOrId === 'object') {
      const explicit = shortLink.normalize(taskOrId.shortCode);
      if (explicit) return explicit;
      return shortLink.fromId(taskOrId.id);
    }
    return shortLink.fromId(taskOrId);
  },

  resolve<T extends { id: string; shortCode?: string }>(tasks: T[] | null | undefined, ref: unknown): T | null {
    const raw = String(ref || '').trim();
    if (!raw || !Array.isArray(tasks) || !tasks.length) return null;
    for (let i = 0; i < tasks.length; i++) {
      if (tasks[i] && tasks[i].id === raw) return tasks[i];
    }
    const norm = shortLink.normalize(raw);
    if (!norm) return null;
    for (let i = 0; i < tasks.length; i++) {
      if (tasks[i] && shortLink.normalize(tasks[i].shortCode) === norm) return tasks[i];
    }
    for (let i = 0; i < tasks.length; i++) {
      if (tasks[i] && tasks[i].id && shortLink.fromId(tasks[i].id) === norm) return tasks[i];
    }
    return null;
  },

  buildUrl(taskOrId: Pick<Activity, 'id' | 'shortCode'> | string | null | undefined, baseUrl?: string): string {
    const code = shortLink.codeFor(taskOrId);
    if (!code) return '';
    const base = String(baseUrl || 'https://de06.space/').replace(/\/?$/, '/');
    return `${base}?a=${encodeURIComponent(code)}`;
  }
};

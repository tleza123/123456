import type { Activity, RegistrationGroupConfig, RegistrationShape } from '../types/activity';
import { geo } from './geo';
import { time } from './time';

export const REGISTRATION_SHAPES: Record<RegistrationShape, string> = {
  heart:
    '<path d="M12 21s-7.5-4.6-9.6-9.2C1 8.6 3 5 6.5 5c2 0 3.5 1.1 5.5 3.2C14 6.1 15.5 5 17.5 5 21 5 23 8.6 21.6 11.8 19.5 16.4 12 21 12 21z"/>',
  star: '<path d="M12 2.5l2.9 6.2 6.6.7-5 4.5 1.4 6.6L12 17.2l-5.9 3.3 1.4-6.6-5-4.5 6.6-.7z"/>',
  circle: '<circle cx="12" cy="12" r="9"/>',
  square: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/>',
  triangle: '<path d="M12 3l9.5 17h-19z"/>',
  diamond: '<path d="M12 2.5l9 9.5-9 9.5-9-9.5z"/>'
};

export interface SanitizedRegistrationGroup {
  name: string;
  shape: RegistrationShape;
  color: string;
}

export interface GroupAssignmentResult {
  group: SanitizedRegistrationGroup;
  index: number;
  locked: boolean;
}

export function getRegBounds(task: Partial<Activity> | null | undefined): {
  startNum: number;
  endNum: number;
  total: number;
} {
  const rawStart = task ? task.regStartNum : undefined;
  const rawEnd = task ? task.regEndNum : undefined;
  let startNum =
    rawStart === null || rawStart === undefined || (typeof rawStart === 'string' && rawStart.trim() === '')
      ? NaN
      : Number(rawStart);
  let endNum =
    rawEnd === null || rawEnd === undefined || (typeof rawEnd === 'string' && rawEnd.trim() === '')
      ? NaN
      : Number(rawEnd);
  if (!Number.isInteger(startNum) || startNum < 0) startNum = 1;
  if (!Number.isInteger(endNum) || endNum < startNum) endNum = startNum + 99;
  return { startNum, endNum, total: endNum - startNum + 1 };
}

export const registration = {
  shapes: REGISTRATION_SHAPES,

  formatCode(act: Partial<Activity> | null | undefined, num: unknown): string {
    if (num === null || num === undefined || num === '' || !Number.isFinite(Number(num))) return '';
    const prefix = String((act && act.regPrefix) || '');
    const rawPad = Number(act && act.regPadDigits);
    const pad = Number.isInteger(rawPad) && rawPad >= 0 && rawPad <= 6 ? rawPad : 0;
    const nStr = String(Math.trunc(Number(num)));
    return prefix + (pad > 0 ? nStr.padStart(pad, '0') : nStr);
  },

  regWindow(act: Partial<Activity> | null | undefined, nowMs: number = time.now()): 'before' | 'open' | 'closed' {
    if (!act || act.active === false) return 'closed';
    const endDateMs = geo.parseTime(act.endDate);
    if (endDateMs !== null && nowMs >= endDateMs) return 'closed';
    const regEndMs = geo.parseTime(act.regEnd);
    if (regEndMs !== null && nowMs >= regEndMs) return 'closed';
    const startMs = geo.parseTime(act.regStart);
    if (startMs !== null && nowMs < startMs) return 'before';
    return 'open';
  },

  groups(act: Partial<Activity> | null | undefined): RegistrationGroupConfig[] {
    if (!act || !act.regGroupEnabled || !Array.isArray(act.regGroups)) return [];
    const iconOnly = act.regGroupDisplay === 'icon';
    return act.regGroups.filter(g => g && (iconOnly || String(g.name || '').trim()));
  },

  parseLockedIds(val: unknown): string[] {
    const raw = Array.isArray(val) ? val : String(val || '').split(/[\s,;\n]+/);
    return [...new Set(raw.map(x => String(x || '').trim()).filter(Boolean))];
  },

  sanitizeGroup(g: Partial<RegistrationGroupConfig> | null | undefined): SanitizedRegistrationGroup {
    const shapeKey = g && g.shape && REGISTRATION_SHAPES[g.shape] ? g.shape : 'heart';
    return {
      name: String((g && g.name) || '').trim(),
      shape: shapeKey,
      color: g && typeof g.color === 'string' && /^#[0-9a-f]{6}$/i.test(g.color) ? g.color : '#133e87'
    };
  },

  groupLabel(g: Partial<RegistrationGroupConfig> | null | undefined, fallbackIdx?: number): string {
    const n = String((g && g.name) || '').trim();
    if (n) return n;
    const shapeNames: Record<string, string> = {
      heart: 'หัวใจ',
      star: 'ดาว',
      circle: 'วงกลม',
      square: 'สี่เหลี่ยม',
      triangle: 'สามเหลี่ยม',
      diamond: 'ข้าวหลามตัด'
    };
    const sh = (g && g.shape && shapeNames[g.shape]) || 'สัญลักษณ์';
    return fallbackIdx != null ? `${sh} ${fallbackIdx + 1}` : sh;
  },

  groupFor(act: Partial<Activity> | null | undefined, num: unknown): SanitizedRegistrationGroup | null {
    const list = registration.groups(act);
    const start = Number(act && act.regStartNum);
    const n = Number(num);
    if (!list.length || !Number.isFinite(n)) return null;
    const idx = (((n - (Number.isInteger(start) ? start : 1)) % list.length) + list.length) % list.length;
    return registration.sanitizeGroup(list[idx]);
  },

  assignGroup(
    act: Partial<Activity> | null | undefined,
    num: unknown,
    studentId: unknown,
    groupCounts?: Record<string, number> | null,
    rng?: () => number
  ): GroupAssignmentResult | null {
    const list = registration.groups(act);
    if (!list.length) return null;
    const sid = String(studentId || '').trim();
    if (sid) {
      const lockedIdx = list.findIndex(g => registration.parseLockedIds(g.lockedIds).includes(sid));
      if (lockedIdx >= 0) {
        return { group: registration.sanitizeGroup(list[lockedIdx]), index: lockedIdx, locked: true };
      }
    }
    const mode = act && act.regGroupMode ? String(act.regGroupMode) : 'sequential';
    if (mode === 'locked') return null;
    if (mode === 'random') {
      const counts = list.map((_, i) => {
        const c = groupCounts && groupCounts[String(i)];
        return Number.isFinite(Number(c)) && Number(c) >= 0 ? Number(c) : 0;
      });
      const minCount = Math.min(...counts);
      const candidates: number[] = [];
      counts.forEach((c, i) => {
        if (c === minCount) candidates.push(i);
      });
      const randVal = typeof rng === 'function' ? rng() : Math.random();
      const safeRand = Number.isFinite(randVal) ? Math.max(0, Math.min(0.999999, randVal)) : 0;
      const pick = candidates[Math.floor(safeRand * candidates.length)];
      return { group: registration.sanitizeGroup(list[pick]), index: pick, locked: false };
    }
    const start = Number(act && act.regStartNum);
    const n = Number(num);
    if (!Number.isFinite(n)) return null;
    const idx = (((n - (Number.isInteger(start) ? start : 1)) % list.length) + list.length) % list.length;
    return { group: registration.sanitizeGroup(list[idx]), index: idx, locked: false };
  },

  groupIcon(group: Partial<RegistrationGroupConfig> | null | undefined, size = 20): string {
    if (!group) return '';
    const shapeKey = group.shape && REGISTRATION_SHAPES[group.shape] ? group.shape : 'heart';
    const shape = REGISTRATION_SHAPES[shapeKey];
    const color = typeof group.color === 'string' && /^#[0-9a-f]{6}$/i.test(group.color) ? group.color : '#133e87';
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="${color}" aria-hidden="true" style="vertical-align:middle;flex-shrink:0;">${shape}</svg>`;
  },

  checkinWindow(
    act: Partial<Activity> | null | undefined,
    nowMs: number = time.now()
  ): 'disabled' | 'before' | 'open' | 'closed' {
    if (!act || !act.regCheckinEnabled) return 'disabled';
    if (act.active === false) return 'closed';
    const startMs = geo.parseTime(act.regCheckinStart);
    if (startMs !== null && nowMs < startMs) return 'before';
    const endMs = geo.parseTime(act.regCheckinEnd);
    if (endMs !== null && nowMs >= endMs) return 'closed';
    return 'open';
  }
};

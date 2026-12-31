import { time } from './time';

export interface ParsedCoordinates {
  lat: number;
  lng: number;
}

export interface GeoActInput {
  active?: boolean;
  checkinStart?: string;
  checkinLateAfter?: string;
  endDate?: string;
  checkinLat?: number | string;
  checkinLng?: number | string;
}

export const geo = {
  valid(lat: number, lng: number): boolean {
    return (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180 &&
      !(lat === 0 && lng === 0)
    );
  },

  distance(lat1: number, lng1: number, lat2: number, lng2: number): number {
    if (!geo.valid(lat1, lng1) || !geo.valid(lat2, lng2)) return NaN;
    const R = 6371000;
    const rad = (d: number) => (d * Math.PI) / 180;
    const dLat = rad(lat2 - lat1);
    const dLng = rad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  },

  parse(text: unknown): ParsedCoordinates | null {
    if (text == null) return null;
    let s = String(text).trim();
    if (!s) return null;
    try {
      s = decodeURIComponent(s);
    } catch {
      // Keep original string if malformed percent-encoding
    }
    const match =
      s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)(?=$|[!&#\s?])/) ||
      s.match(
        /(?:[?&]|^)(?:q|ll|query)=(?:loc:)?[\s+]*(-?\d+(?:\.\d+)?)[\s+]*,[\s+]*(-?\d+(?:\.\d+)?)(?=$|[&#\s,;)(+])/
      ) ||
      s.match(/\/search\/[\s+]*(-?\d+(?:\.\d+)?)[\s+]*,[\s+]*(-?\d+(?:\.\d+)?)(?=$|[/?&#\s,;)])/) ||
      s.match(/@(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?=$|[/?&#,\s])/) ||
      s.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (!match) return null;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    return geo.valid(lat, lng) ? { lat, lng } : null;
  },

  parseTime(str: unknown): number | null {
    if (typeof str !== 'string') return null;
    const s = str.trim();
    if (!s) return null;
    const naive = s.match(
      /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/
    );
    if (naive) {
      const y = Number(naive[1]);
      const mo = Number(naive[2]);
      const d = Number(naive[3]);
      const h = naive[4] != null ? Number(naive[4]) : 0;
      const mi = naive[5] != null ? Number(naive[5]) : 0;
      const sec = naive[6] != null ? Number(naive[6]) : 0;
      const frac = naive[7] != null ? Number(naive[7].padEnd(3, '0')) : 0;
      if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || sec > 59) return null;
      const iso = `${naive[1]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(sec).padStart(2, '0')}${naive[7] != null ? '.' + naive[7].padEnd(3, '0') : ''}+07:00`;
      let ms = Date.parse(iso);
      if (Number.isFinite(ms)) return ms;
      if (typeof Date.UTC === 'function') return Date.UTC(y, mo - 1, d, h, mi, sec, frac) - 25200000;
      ms = Date.parse(
        `${naive[1]}/${String(mo).padStart(2, '0')}/${String(d).padStart(2, '0')} ${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(sec).padStart(2, '0')} GMT+0700`
      );
      return Number.isFinite(ms) ? ms : null;
    }
    let ms = Date.parse(s);
    if (Number.isFinite(ms)) return ms;
    ms = Date.parse(s.replace(/-/g, '/').replace('T', ' ').split('.')[0]);
    return Number.isFinite(ms) ? ms : null;
  },

  status(act: GeoActInput | null | undefined, timeMs: number = time.now()): 'ontime' | 'late' {
    if (!act || !act.checkinLateAfter) return 'ontime';
    const lateMs = geo.parseTime(act.checkinLateAfter);
    return lateMs !== null && Number.isFinite(timeMs) && timeMs > lateMs ? 'late' : 'ontime';
  },

  window(act: GeoActInput | null | undefined, nowMs: number = time.now()): 'before' | 'open' | 'closed' {
    if (!act || act.active === false) return 'closed';
    const startMs = geo.parseTime(act.checkinStart);
    if (startMs !== null && nowMs < startMs) return 'before';
    const endMs = geo.parseTime(act.endDate);
    if (endMs !== null && nowMs >= endMs) return 'closed';
    return 'open';
  }
};

export function hasValidCheckinCoords(latVal: unknown, lngVal: unknown): ParsedCoordinates | null {
  const latStr = String(latVal ?? '').trim();
  const lngStr = String(lngVal ?? '').trim();
  if (!latStr || !lngStr) return null;
  const lat = Number(latStr);
  const lng = Number(lngStr);
  return geo.valid(lat, lng) ? { lat, lng } : null;
}

export function formatScheduleTime(str: unknown): string {
  if (!str) return '';
  const ms = geo.parseTime(String(str));
  if (ms === null || !Number.isFinite(ms)) return '';
  return (
    new Date(ms).toLocaleString('th-TH', {
      timeZone: 'Asia/Bangkok',
      dateStyle: 'medium',
      timeStyle: 'short'
    }) + ' น.'
  );
}

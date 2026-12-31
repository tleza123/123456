import { afterEach, describe, expect, it, vi } from 'vitest';
import { geo } from '../src/lib/geo';
import { attachGlobalRuntime, runtime } from '../src/lib/runtime';
import { time } from '../src/lib/time';

describe('geo.ts, time.ts & runtime.ts (ported 100% from tests/checkin.js)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('exposes geo on window.DE06.geo via attachGlobalRuntime', () => {
    const win: Record<string, unknown> = { addEventListener() {}, scrollY: 0 };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { hidden: false, addEventListener() {} });
    attachGlobalRuntime();
    const exposed = (win.DE06 as { geo: typeof geo }).geo;
    expect(typeof exposed.distance).toBe('function');
    expect(exposed).toBe(geo);
  });

  it('1. valid() validates coordinates and rejects (0,0), out-of-range, and non-finite inputs', () => {
    expect(geo.valid(13.7563, 100.5018)).toBe(true);
    expect(geo.valid(-33.8688, 151.2093)).toBe(true);
    expect(geo.valid(90, 180)).toBe(true);
    expect(geo.valid(-90, -180)).toBe(true);
    expect(geo.valid(0, 100.5)).toBe(true);
    expect(geo.valid(13.75, 0)).toBe(true);
    expect(geo.valid(0, 0)).toBe(false);
    expect(geo.valid(90.0001, 100)).toBe(false);
    expect(geo.valid(-90.0001, 100)).toBe(false);
    expect(geo.valid(13.75, 180.0001)).toBe(false);
    expect(geo.valid(13.75, -180.0001)).toBe(false);
    expect(geo.valid(NaN, 100.5)).toBe(false);
    expect(geo.valid(13.75, Infinity)).toBe(false);
    expect(geo.valid(-Infinity, 100.5)).toBe(false);
    expect(geo.valid('13.75' as unknown as number, 100.5)).toBe(false);
    expect(geo.valid(null as unknown as number, undefined as unknown as number)).toBe(false);
  });

  it('2. distance() computes accurate haversine meters, symmetry, and NaN for invalid coords', () => {
    expect(geo.distance(13.7563, 100.5018, 13.7563, 100.5018)).toBe(0);

    const oneDeg = geo.distance(13.0, 100.0, 14.0, 100.0);
    expect(Math.abs(oneDeg - 111195) / 111195).toBeLessThan(0.01);

    const shortDist = geo.distance(13.7563, 100.5018, 13.7572, 100.5018);
    expect(Math.abs(shortDist - 100.08) / 100.08).toBeLessThan(0.01);

    const bkkToCnx = geo.distance(13.7563, 100.5018, 18.7883, 98.9853);
    expect(Math.abs(bkkToCnx - 582700) / 582700).toBeLessThan(0.01);

    expect(Math.round(geo.distance(13.7563, 100.5018, 18.7883, 98.9853))).toBe(
      Math.round(geo.distance(18.7883, 98.9853, 13.7563, 100.5018))
    );

    expect(Number.isNaN(geo.distance(0, 0, 13.7563, 100.5018))).toBe(true);
    expect(Number.isNaN(geo.distance(13.7563, 100.5018, 0, 0))).toBe(true);
    expect(Number.isNaN(geo.distance(95, 100.5, 13.7563, 100.5018))).toBe(true);
    expect(Number.isNaN(geo.distance(13.7563, 185, 13.7563, 100.5018))).toBe(true);
    expect(Number.isNaN(geo.distance(NaN, 100.5, 13.7563, 100.5018))).toBe(true);
  });

  it('3. parse() extracts coordinates from Google Maps URLs and raw strings', () => {
    const assertCoords = (actual: ReturnType<typeof geo.parse>, lat: number, lng: number) => {
      expect(actual).toEqual({ lat, lng });
      expect(Object.keys(actual!)).toHaveLength(2);
    };

    assertCoords(geo.parse('https://www.google.com/maps/@13.7563309,100.5017651,15z'), 13.7563309, 100.5017651);
    assertCoords(geo.parse('https://www.google.com/maps?q=13.7563,100.5018'), 13.7563, 100.5018);
    assertCoords(geo.parse('https://www.google.com/maps?hl=th&q=13.7563,+100.5018&z=17'), 13.7563, 100.5018);
    assertCoords(geo.parse('https://maps.google.com/maps?ll=13.7563,100.5018&z=16'), 13.7563, 100.5018);
    assertCoords(geo.parse('https://maps.google.com/maps?z=16&ll=13.7563,100.5018'), 13.7563, 100.5018);
    assertCoords(geo.parse('https://www.google.com/maps/search/?api=1&query=13.7563%2C100.5018'), 13.7563, 100.5018);
    assertCoords(geo.parse('https://www.google.com/maps/search/13.7563,+100.5018'), 13.7563, 100.5018);
    assertCoords(geo.parse('https://www.google.com/maps/search/13.7563,100.5018?entry=ttu'), 13.7563, 100.5018);
    assertCoords(
      geo.parse('https://www.google.com/maps/search/-33.8688,+-151.2093/@-33.8000,151.1000,15z'),
      -33.8688,
      -151.2093
    );
    expect(geo.parse('https://www.google.com/maps/search/0,+0')).toBeNull();
    assertCoords(
      geo.parse(
        'https://www.google.com/maps/place/Test/@13.7000,100.5000,17z/data=!3m1!4b1!4m5!3m4!1s0x0!8m2!3d13.7563!4d100.5018!16s'
      ),
      13.7563,
      100.5018
    );
    assertCoords(geo.parse('https://www.google.com/maps/place/Sydney/data=!3d-33.8688!4d151.2093'), -33.8688, 151.2093);
    assertCoords(geo.parse('13.7563, 100.5018'), 13.7563, 100.5018);
    assertCoords(geo.parse('  -33.8688, -151.2093  '), -33.8688, -151.2093);
    assertCoords(geo.parse('https://www.google.com/maps/@-33.8688,-151.2093,15z'), -33.8688, -151.2093);

    expect(geo.parse('0, 0')).toBeNull();
    expect(geo.parse('https://www.google.com/maps?q=0,0')).toBeNull();
    expect(geo.parse('https://maps.app.goo.gl/AbCdEf123456')).toBeNull();
    expect(geo.parse('not coordinates at all')).toBeNull();
    expect(geo.parse('95.5, 100.5')).toBeNull();
    expect(geo.parse('13.7, 181.2')).toBeNull();
    expect(geo.parse('')).toBeNull();
    expect(geo.parse(null)).toBeNull();
    expect(geo.parse(undefined)).toBeNull();
  });

  it('4. parseTime() enforces +07:00 Bangkok timezone and supports iOS Safari Date.parse fallback', () => {
    const isoMs = geo.parseTime('2026-09-12T09:00:00+07:00');
    expect(isoMs).toBe(Date.parse('2026-09-12T09:00:00+07:00'));

    const localMs = geo.parseTime('2026-09-12T09:00');
    expect(localMs).toBe(Date.parse('2026-09-12T09:00:00+07:00'));

    expect(geo.parseTime('2026-09-12 09:00:30')).toBe(Date.parse('2026-09-12T09:00:30+07:00'));
    expect(geo.parseTime('2026-09-12')).toBe(Date.parse('2026-09-12T00:00:00+07:00'));
    expect(geo.parseTime('2026-09-12T02:00:00Z')).toBe(Date.parse('2026-09-12T09:00:00+07:00'));
    expect(geo.parseTime('')).toBeNull();
    expect(geo.parseTime('   ')).toBeNull();
    expect(geo.parseTime('invalid-date')).toBeNull();
    expect(geo.parseTime(null)).toBeNull();
    expect(geo.parseTime(undefined)).toBeNull();

    // iOS Safari fallback when native Date.parse rejects dashed ISO format
    const expectedBangkok = Date.parse('2026-09-12T09:00:00+07:00');
    const origDateParse = Date.parse;
    vi.spyOn(Date, 'parse').mockImplementation((str: string) => {
      if (str.includes('-')) return NaN;
      return origDateParse(str);
    });
    const safariParsed = geo.parseTime('2026-09-12T09:00:00.000');
    expect(safariParsed).toBe(expectedBangkok);
  });

  it('5. window() and status() handle boundaries and missing optional fields', () => {
    const start = '2026-09-12T08:00:00+07:00';
    const lateAfter = '2026-09-12T08:30:00+07:00';
    const end = '2026-09-12T10:00:00+07:00';
    const act = { active: true, checkinStart: start, checkinLateAfter: lateAfter, endDate: end };

    const tBefore = Date.parse('2026-09-12T07:59:59+07:00');
    const tOpenStart = Date.parse(start);
    const tOntime = Date.parse('2026-09-12T08:30:00+07:00');
    const tLate = Date.parse('2026-09-12T08:30:01+07:00');
    const tAtEnd = Date.parse(end);
    const tAfterEnd = Date.parse('2026-09-12T10:05:00+07:00');

    expect(geo.window(act, tBefore)).toBe('before');
    expect(geo.window(act, tOpenStart)).toBe('open');
    expect(geo.window(act, tOntime)).toBe('open');
    expect(geo.window(act, tLate)).toBe('open');
    expect(geo.window(act, tAtEnd)).toBe('closed');
    expect(geo.window(act, tAfterEnd)).toBe('closed');
    expect(geo.window({ ...act, active: false }, tOntime)).toBe('closed');
    expect(geo.window(null, tOntime)).toBe('closed');

    expect(geo.status(act, tOpenStart)).toBe('ontime');
    expect(geo.status(act, tOntime)).toBe('ontime');
    expect(geo.status(act, tLate)).toBe('late');

    expect(geo.window({ active: true }, tOntime)).toBe('open');
    expect(geo.window({}, tOntime)).toBe('open');
    expect(geo.window({ active: true, checkinStart: '', endDate: '' }, tOntime)).toBe('open');
    expect(geo.window({ active: true, checkinStart: start }, tBefore)).toBe('before');
    expect(geo.window({ active: true, checkinStart: start }, tAfterEnd)).toBe('open');
    expect(geo.window({ active: true, endDate: end }, tBefore)).toBe('open');
    expect(geo.window({ active: true, endDate: end }, tAtEnd)).toBe('closed');
    expect(geo.status({ active: true }, tLate)).toBe('ontime');
    expect(geo.status({ active: true, checkinLateAfter: '' }, tLate)).toBe('ontime');
    expect(geo.status(null, tLate)).toBe('ontime');
  });

  it('6. runtime.compress() accepts MIME & empty-type image extensions and rejects invalid/oversized files', async () => {
    vi.stubGlobal('URL', {
      createObjectURL: () => 'blob:mock',
      revokeObjectURL: () => {}
    });
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 0;
        naturalHeight = 0;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_v: string) {
          this.naturalWidth = 100;
          this.naturalHeight = 80;
          setTimeout(() => this.onload && this.onload(), 0);
        }
      }
    );
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ fillStyle: '', fillRect() {}, drawImage() {} }),
        toDataURL: () => 'data:image/jpeg;base64,AAAA'
      })
    });

    for (const file of [
      { type: 'image/jpg', name: 'a.jpg', size: 1024 },
      { type: 'image/heic', name: 'a.heic', size: 1024 },
      { type: 'image/heif', name: 'a.heif', size: 1024 },
      { type: '', name: 'camera_photo.JPG', size: 1024 },
      { type: '', name: 'photo.heic', size: 1024 }
    ]) {
      const out = await runtime.compress(file as unknown as File, 800, 0.7);
      expect(out.mimeType).toBe('image/jpeg');
    }

    for (const bad of [
      { type: 'application/pdf', name: 'doc.pdf', size: 1024 },
      { type: '', name: 'doc.pdf', size: 1024 },
      { type: '', name: 'noext', size: 1024 },
      { type: 'image/jpeg', name: 'huge.jpg', size: 13 * 1024 * 1024 }
    ]) {
      await expect(runtime.compress(bad as unknown as File, 800, 0.7)).rejects.toThrow();
    }
  });

  it('7. time monotonic server anchor (immune to client clock jumps & fail-closed) & isInAppBrowser()', async () => {
    let fakePerf = 1000;
    let fakeClientDate = Date.parse('2026-09-12T08:00:00+07:00');
    const serverBaseMs = Date.parse('2026-09-12T08:00:00+07:00');
    let fetchMode: 'ok' | 'head-fail-get-ok' | 'head-nodate-get-ok' | '503' | 'fail' | 'no-date' = 'ok';
    const fetchCalls: Array<{ url: string; method: string }> = [];

    const nav = { userAgent: 'Mozilla/5.0 Instagram 320.0.0' };
    vi.stubGlobal('navigator', nav);
    vi.stubGlobal('location', { protocol: 'https:', pathname: '/activity.html' });
    vi.stubGlobal('performance', { now: () => fakePerf });
    vi.spyOn(Date, 'now').mockImplementation(() => fakeClientDate);
    vi.stubGlobal('fetch', async (url: string, opts: { method: string }) => {
      fetchCalls.push({ url, method: opts.method });
      fakePerf += 100; // 100ms RTT -> +50ms compensation
      if (fetchMode === 'head-fail-get-ok') {
        if (opts.method === 'HEAD') throw new Error('head_blocked');
        return {
          ok: true,
          status: 200,
          headers: { get: (h: string) => (h.toLowerCase() === 'date' ? new Date(serverBaseMs).toUTCString() : null) }
        };
      }
      if (fetchMode === 'head-nodate-get-ok') {
        if (opts.method === 'HEAD') return { ok: true, status: 200, headers: { get: () => null } };
        return {
          ok: true,
          status: 200,
          headers: { get: (h: string) => (h.toLowerCase() === 'date' ? new Date(serverBaseMs).toUTCString() : null) }
        };
      }
      if (fetchMode === '503') {
        return {
          ok: false,
          status: 503,
          headers: { get: (h: string) => (h.toLowerCase() === 'date' ? new Date(serverBaseMs).toUTCString() : null) }
        };
      }
      if (fetchMode === 'fail') throw new Error('offline');
      if (fetchMode === 'no-date') return { ok: true, status: 200, headers: { get: () => null } };
      return {
        ok: true,
        status: 200,
        headers: { get: (h: string) => (h.toLowerCase() === 'date' ? new Date(serverBaseMs).toUTCString() : null) }
      };
    });

    expect(runtime.isInAppBrowser()).toBe(true);
    nav.userAgent = 'Mozilla/5.0 Line/14.5.0 Mobile';
    expect(runtime.isInAppBrowser()).toBe(true);
    nav.userAgent =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
    expect(runtime.isInAppBrowser()).toBe(false);

    const synced = await time.ready();
    expect(synced).toBe(true);
    expect(time.isSynced()).toBe(true);
    expect(time.now()).toBe(serverBaseMs + 50);

    // Spoof client clock +3h and -3h -> time.now() must NOT move
    fakeClientDate += 3 * 3600 * 1000;
    expect(time.now()).toBe(serverBaseMs + 50);
    fakeClientDate -= 6 * 3600 * 1000;
    expect(time.now()).toBe(serverBaseMs + 50);

    // Advancing monotonic performance.now() by 5000ms moves server time by exactly 5000ms
    fakePerf += 5000;
    expect(time.now()).toBe(serverBaseMs + 5050);

    // HEAD blocked/missing Date -> falls back cleanly to GET /manifest.webmanifest?_ts=
    fetchCalls.length = 0;
    fetchMode = 'head-fail-get-ok';
    expect(await time.sync()).toBe(true);
    expect(fetchCalls).toHaveLength(2);
    expect(fetchCalls[0].method).toBe('HEAD');
    expect(fetchCalls[1].method).toBe('GET');
    expect(fetchCalls[1].url.startsWith('/manifest.webmanifest?_ts=')).toBe(true);

    fetchCalls.length = 0;
    fetchMode = 'head-nodate-get-ok';
    expect(await time.sync()).toBe(true);
    expect(fetchCalls).toHaveLength(2);

    // Both fail, 503, or missing Date header -> fail-closed (isSynced() === false)
    fetchMode = '503';
    expect(await time.sync()).toBe(false);
    expect(time.isSynced()).toBe(false);

    fetchMode = 'fail';
    expect(await time.sync()).toBe(false);
    expect(time.isSynced()).toBe(false);

    fetchMode = 'no-date';
    expect(await time.sync()).toBe(false);
    expect(time.isSynced()).toBe(false);
  });
});

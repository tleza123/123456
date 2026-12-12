const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const runtimeCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'runtime.js'), 'utf8');

function loadGeo(extra = {}) {
  const ctx = vm.createContext({ URL, console, Date, Math, Number, String, Array, Object, Map, Set, Promise, setTimeout, clearTimeout, ...extra });
  vm.runInContext(runtimeCode, ctx, { filename: 'js/runtime.js' });
  assert(ctx.DE06 && ctx.DE06.geo, 'DE06.geo should be exposed');
  return ctx.DE06.geo;
}

// Works in bare Node vm context and browser-like context
const geo = loadGeo();
const browserWindow = { addEventListener() {}, scrollY: 0 };
const browserGeo = loadGeo({ window: browserWindow, document: { addEventListener() {} } });
assert.strictEqual(typeof browserGeo.distance, 'function');
assert.strictEqual(browserWindow.DE06.geo, browserGeo);

// 1. valid()
assert.strictEqual(geo.valid(13.7563, 100.5018), true);
assert.strictEqual(geo.valid(-33.8688, 151.2093), true);
assert.strictEqual(geo.valid(90, 180), true);
assert.strictEqual(geo.valid(-90, -180), true);
assert.strictEqual(geo.valid(0, 100.5), true);
assert.strictEqual(geo.valid(13.75, 0), true);
assert.strictEqual(geo.valid(0, 0), false);
assert.strictEqual(geo.valid(90.0001, 100), false);
assert.strictEqual(geo.valid(-90.0001, 100), false);
assert.strictEqual(geo.valid(13.75, 180.0001), false);
assert.strictEqual(geo.valid(13.75, -180.0001), false);
assert.strictEqual(geo.valid(NaN, 100.5), false);
assert.strictEqual(geo.valid(13.75, Infinity), false);
assert.strictEqual(geo.valid(-Infinity, 100.5), false);
assert.strictEqual(geo.valid('13.75', 100.5), false);
assert.strictEqual(geo.valid(null, undefined), false);

// 2. distance()
assert.strictEqual(geo.distance(13.7563, 100.5018, 13.7563, 100.5018), 0);

// 1 degree along a meridian (~111,195 m on R=6371000)
const oneDeg = geo.distance(13.0, 100.0, 14.0, 100.0);
assert(Math.abs(oneDeg - 111195) / 111195 < 0.01, '1 degree meridian distance within 1%: ' + oneDeg);

// Short geofence distance (~100 m)
const shortDist = geo.distance(13.7563, 100.5018, 13.7572, 100.5018);
assert(Math.abs(shortDist - 100.08) / 100.08 < 0.01, '100m geofence distance within 1%: ' + shortDist);

// Real-world Bangkok -> Chiang Mai (~583 km)
const bkkToCnx = geo.distance(13.7563, 100.5018, 18.7883, 98.9853);
assert(Math.abs(bkkToCnx - 582700) / 582700 < 0.01, 'Bangkok to Chiang Mai distance within 1%: ' + bkkToCnx);

// Symmetry
assert.strictEqual(
  Math.round(geo.distance(13.7563, 100.5018, 18.7883, 98.9853)),
  Math.round(geo.distance(18.7883, 98.9853, 13.7563, 100.5018))
);

// Invalid coordinates -> NaN
assert(Number.isNaN(geo.distance(0, 0, 13.7563, 100.5018)));
assert(Number.isNaN(geo.distance(13.7563, 100.5018, 0, 0)));
assert(Number.isNaN(geo.distance(95, 100.5, 13.7563, 100.5018)));
assert(Number.isNaN(geo.distance(13.7563, 185, 13.7563, 100.5018)));
assert(Number.isNaN(geo.distance(NaN, 100.5, 13.7563, 100.5018)));

// 3. parse()
function assertCoords(actual, expectedLat, expectedLng) {
  assert(actual && typeof actual === 'object', 'Expected coordinate object');
  assert.strictEqual(actual.lat, expectedLat);
  assert.strictEqual(actual.lng, expectedLng);
  assert.strictEqual(Object.keys(actual).length, 2);
}

assertCoords(
  geo.parse('https://www.google.com/maps/@13.7563309,100.5017651,15z'),
  13.7563309, 100.5017651
);
assertCoords(
  geo.parse('https://www.google.com/maps?q=13.7563,100.5018'),
  13.7563, 100.5018
);
assertCoords(
  geo.parse('https://www.google.com/maps?hl=th&q=13.7563,+100.5018&z=17'),
  13.7563, 100.5018
);
assertCoords(
  geo.parse('https://maps.google.com/maps?ll=13.7563,100.5018&z=16'),
  13.7563, 100.5018
);
assertCoords(
  geo.parse('https://maps.google.com/maps?z=16&ll=13.7563,100.5018'),
  13.7563, 100.5018
);
assertCoords(
  geo.parse('https://www.google.com/maps/search/?api=1&query=13.7563%2C100.5018'),
  13.7563, 100.5018
);
assertCoords(
  geo.parse('https://www.google.com/maps/search/13.7563,+100.5018'),
  13.7563, 100.5018
);
assertCoords(
  geo.parse('https://www.google.com/maps/search/13.7563,100.5018?entry=ttu'),
  13.7563, 100.5018
);
assertCoords(
  geo.parse('https://www.google.com/maps/search/-33.8688,+-151.2093/@-33.8000,151.1000,15z'),
  -33.8688, -151.2093
);
assert.strictEqual(geo.parse('https://www.google.com/maps/search/0,+0'), null);
assertCoords(
  geo.parse('https://www.google.com/maps/place/Test/@13.7000,100.5000,17z/data=!3m1!4b1!4m5!3m4!1s0x0!8m2!3d13.7563!4d100.5018!16s'),
  13.7563, 100.5018
);
assertCoords(
  geo.parse('https://www.google.com/maps/place/Sydney/data=!3d-33.8688!4d151.2093'),
  -33.8688, 151.2093
);
assertCoords(
  geo.parse('13.7563, 100.5018'),
  13.7563, 100.5018
);
assertCoords(
  geo.parse('  -33.8688, -151.2093  '),
  -33.8688, -151.2093
);
assertCoords(
  geo.parse('https://www.google.com/maps/@-33.8688,-151.2093,15z'),
  -33.8688, -151.2093
);
assert.strictEqual(geo.parse('0, 0'), null);
assert.strictEqual(geo.parse('https://www.google.com/maps?q=0,0'), null);
assert.strictEqual(geo.parse('https://maps.app.goo.gl/AbCdEf123456'), null);
assert.strictEqual(geo.parse('not coordinates at all'), null);
assert.strictEqual(geo.parse('95.5, 100.5'), null);
assert.strictEqual(geo.parse('13.7, 181.2'), null);
assert.strictEqual(geo.parse(''), null);
assert.strictEqual(geo.parse(null), null);
assert.strictEqual(geo.parse(undefined), null);

// 4. parseTime() — enforces +07:00 Bangkok timezone on naive datetime-local strings
const isoMs = geo.parseTime('2026-09-12T09:00:00+07:00');
assert.strictEqual(isoMs, Date.parse('2026-09-12T09:00:00+07:00'));
const localMs = geo.parseTime('2026-09-12T09:00');
assert.strictEqual(localMs, Date.parse('2026-09-12T09:00:00+07:00'), 'Naive datetime-local must parse as +07:00 Bangkok time');
assert.strictEqual(geo.parseTime('2026-09-12 09:00:30'), Date.parse('2026-09-12T09:00:30+07:00'));
assert.strictEqual(geo.parseTime('2026-09-12'), Date.parse('2026-09-12T00:00:00+07:00'));
assert.strictEqual(geo.parseTime('2026-09-12T02:00:00Z'), Date.parse('2026-09-12T09:00:00+07:00'));
assert.strictEqual(geo.parseTime(''), null);
assert.strictEqual(geo.parseTime('   '), null);
assert.strictEqual(geo.parseTime('invalid-date'), null);
assert.strictEqual(geo.parseTime(null), null);
assert.strictEqual(geo.parseTime(undefined), null);

// Verify iOS Safari fallback when native Date.parse rejects dashed ISO format (still locks +07:00 via Date.UTC)
const safariGeo = loadGeo({
  Date: {
    parse(str) {
      if (str.includes('-')) return NaN;
      return Date.parse(str);
    },
    UTC: Date.UTC,
    now: Date.now
  }
});
const safariParsed = safariGeo.parseTime('2026-09-12T09:00:00.000');
assert.strictEqual(safariParsed, Date.parse('2026-09-12T09:00:00+07:00'));

// 5. status() & window()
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

assert.strictEqual(geo.window(act, tBefore), 'before');
assert.strictEqual(geo.window(act, tOpenStart), 'open');
assert.strictEqual(geo.window(act, tOntime), 'open');
assert.strictEqual(geo.window(act, tLate), 'open');
assert.strictEqual(geo.window(act, tAtEnd), 'closed');
assert.strictEqual(geo.window(act, tAfterEnd), 'closed');
assert.strictEqual(geo.window({ ...act, active: false }, tOntime), 'closed');
assert.strictEqual(geo.window(null, tOntime), 'closed');

assert.strictEqual(geo.status(act, tOpenStart), 'ontime');
assert.strictEqual(geo.status(act, tOntime), 'ontime');
assert.strictEqual(geo.status(act, tLate), 'late');

// Missing optional fields
assert.strictEqual(geo.window({ active: true }, tOntime), 'open');
assert.strictEqual(geo.window({}, tOntime), 'open');
assert.strictEqual(geo.window({ active: true, checkinStart: '', endDate: '' }, tOntime), 'open');
assert.strictEqual(geo.window({ active: true, checkinStart: start }, tBefore), 'before');
assert.strictEqual(geo.window({ active: true, checkinStart: start }, tAfterEnd), 'open');
assert.strictEqual(geo.window({ active: true, endDate: end }, tBefore), 'open');
assert.strictEqual(geo.window({ active: true, endDate: end }, tAtEnd), 'closed');
assert.strictEqual(geo.status({ active: true }, tLate), 'ontime');
assert.strictEqual(geo.status({ active: true, checkinLateAfter: '' }, tLate), 'ontime');
assert.strictEqual(geo.status(null, tLate), 'ontime');

// 6. compress() MIME & empty-type filename acceptance (LINE/Android/iOS WebView support)
(async () => {
  const ctx = vm.createContext({
    URL: { createObjectURL: () => 'blob:mock', revokeObjectURL() {} },
    Image: class {
      set src(_v) { this.naturalWidth = 100; this.naturalHeight = 80; setTimeout(() => this.onload && this.onload(), 0); }
    },
    document: {
      createElement() {
        return { width: 0, height: 0, getContext: () => ({ fillStyle: '', fillRect() {}, drawImage() {} }), toDataURL: () => 'data:image/jpeg;base64,AAAA' };
      }
    },
    console, Date, Math, Number, String, Array, Object, Map, Set, Promise, setTimeout, clearTimeout
  });
  vm.runInContext(runtimeCode, ctx, { filename: 'js/runtime.js' });
  const compress = ctx.DE06.compress;

  for (const file of [
    { type: 'image/jpg', name: 'a.jpg', size: 1024 },
    { type: 'image/heic', name: 'a.heic', size: 1024 },
    { type: 'image/heif', name: 'a.heif', size: 1024 },
    { type: '', name: 'camera_photo.JPG', size: 1024 },
    { type: '', name: 'photo.heic', size: 1024 }
  ]) {
    const out = await compress(file, 800, 0.7);
    assert.strictEqual(out.mimeType, 'image/jpeg');
  }
  for (const bad of [
    { type: 'application/pdf', name: 'doc.pdf', size: 1024 },
    { type: '', name: 'doc.pdf', size: 1024 },
    { type: '', name: 'noext', size: 1024 },
    { type: 'image/jpeg', name: 'huge.jpg', size: 13 * 1024 * 1024 }
  ]) {
    let failed = false;
    try { await compress(bad, 800, 0.7); } catch { failed = true; }
    assert.strictEqual(failed, true, 'Expected compress to reject ' + bad.name);
  }

  // 7. DE06.time monotonic server time anchor (immune to client Date.now() spoofing & fail-closed on HEAD+GET failure) & isInAppBrowser
  let fakePerf = 1000;
  let fakeClientDate = Date.parse('2026-09-12T08:00:00+07:00');
  const serverBaseMs = Date.parse('2026-09-12T08:00:00+07:00');
  let fetchMode = 'ok';
  const fetchCalls = [];
  const timeCtx = vm.createContext({
    console, Math, Number, String, Array, Object, Map, Set, Promise, setTimeout, clearTimeout, AbortController,
    Date: { now: () => fakeClientDate, parse: Date.parse, UTC: Date.UTC },
    performance: { now: () => fakePerf },
    location: { protocol: 'https:', pathname: '/activity.html' },
    navigator: { userAgent: 'Mozilla/5.0 Instagram 320.0.0' },
    fetch: async (url, opts) => {
      fetchCalls.push({ url, method: opts.method });
      fakePerf += 100; // 100ms RTT -> +50ms compensation
      if (fetchMode === 'head-fail-get-ok') {
        if (opts.method === 'HEAD') throw new Error('head_blocked');
        return { ok: true, status: 200, headers: { get: h => h.toLowerCase() === 'date' ? new Date(serverBaseMs).toUTCString() : null } };
      }
      if (fetchMode === 'head-nodate-get-ok') {
        if (opts.method === 'HEAD') return { ok: true, status: 200, headers: { get: () => null } };
        return { ok: true, status: 200, headers: { get: h => h.toLowerCase() === 'date' ? new Date(serverBaseMs).toUTCString() : null } };
      }
      if (fetchMode === '503') return { ok: false, status: 503, headers: { get: h => h.toLowerCase() === 'date' ? new Date(serverBaseMs).toUTCString() : null } };
      if (fetchMode === 'fail') throw new Error('offline');
      if (fetchMode === 'no-date') return { ok: true, status: 200, headers: { get: () => null } };
      return { ok: true, status: 200, headers: { get: h => h.toLowerCase() === 'date' ? new Date(serverBaseMs).toUTCString() : null } };
    }
  });
  vm.runInContext(runtimeCode, timeCtx, { filename: 'js/runtime.js' });
  assert.strictEqual(timeCtx.DE06.isInAppBrowser(), true, 'Must detect Instagram UA as in-app browser');
  timeCtx.navigator.userAgent = 'Mozilla/5.0 Line/14.5.0 Mobile';
  assert.strictEqual(timeCtx.DE06.isInAppBrowser(), true, 'Must detect LINE UA as in-app browser');
  timeCtx.navigator.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
  assert.strictEqual(timeCtx.DE06.isInAppBrowser(), false, 'Standard Safari must not be flagged as in-app browser');

  const synced = await timeCtx.DE06.time.ready();
  assert.strictEqual(synced, true);
  assert.strictEqual(timeCtx.DE06.time.isSynced(), true);
  assert.strictEqual(timeCtx.DE06.time.now(), serverBaseMs + 50, 'Must include RTT/2 compensation');

  // Spoof client clock +3 hours forward and -3 hours backward -> DE06.time.now() must NOT move!
  fakeClientDate += 3 * 3600 * 1000;
  assert.strictEqual(timeCtx.DE06.time.now(), serverBaseMs + 50, 'Client clock jump +3h must not move DE06.time.now()');
  fakeClientDate -= 6 * 3600 * 1000;
  assert.strictEqual(timeCtx.DE06.time.now(), serverBaseMs + 50, 'Client clock jump -3h must not move DE06.time.now()');

  // Advancing monotonic performance.now() by 5000ms moves server time by exactly 5000ms
  fakePerf += 5000;
  assert.strictEqual(timeCtx.DE06.time.now(), serverBaseMs + 5050);

  // HEAD blocked/missing Date in IG/LINE proxy -> falls back cleanly to GET manifest.webmanifest
  fetchCalls.length = 0;
  fetchMode = 'head-fail-get-ok';
  assert.strictEqual(await timeCtx.DE06.time.sync(), true, 'Must recover via GET manifest.webmanifest when HEAD fails');
  assert.strictEqual(fetchCalls.length, 2);
  assert.strictEqual(fetchCalls[0].method, 'HEAD');
  assert(fetchCalls[1].method === 'GET' && fetchCalls[1].url.startsWith('manifest.webmanifest?_ts='), 'Fallback must GET manifest.webmanifest');

  fetchCalls.length = 0;
  fetchMode = 'head-nodate-get-ok';
  assert.strictEqual(await timeCtx.DE06.time.sync(), true, 'Must recover via GET manifest.webmanifest when HEAD lacks Date');
  assert.strictEqual(fetchCalls.length, 2);

  // Both fail, 503, or missing Date header -> fail-closed (isSynced() === false)
  fetchMode = '503';
  assert.strictEqual(await timeCtx.DE06.time.sync(), false);
  assert.strictEqual(timeCtx.DE06.time.isSynced(), false);

  fetchMode = 'fail';
  assert.strictEqual(await timeCtx.DE06.time.sync(), false);
  assert.strictEqual(timeCtx.DE06.time.isSynced(), false);

  fetchMode = 'no-date';
  assert.strictEqual(await timeCtx.DE06.time.sync(), false);
  assert.strictEqual(timeCtx.DE06.time.isSynced(), false);

  console.log('Check-in geo, +07:00 parseTime, DE06.time monotonic server clock & compress unit tests passed.');
})().catch(err => { console.error(err); process.exitCode = 1; });

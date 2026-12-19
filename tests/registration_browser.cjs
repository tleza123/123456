// Browser E2E verification for Registration + Pre-Registration Check-in:
// Admin creation/validation, sequential numbering transaction & capacity full,
// server-time gating (clock-spoof resistance), self check-in (with & without geo),
// history display, admin management (summary, search, manual check-in, cancel, delete, CSV),
// and responsive overflow checks against mocked Firestore & Geolocation.
const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '..');
const TARGET_LAT = 13.756331;
const TARGET_LNG = 100.501765;

function createBaseFixture() {
  return {
    config: {
      main: {
        PRICE_PER_SHIRT: 300,
        EXTRA_PRICE: 50,
        ADMIN_PASSWORD: 'fixture-master',
        HOME_ANNOUNCEMENT: { enabled: false }
      }
    },
    activities: {
      'reg-main': {
        title: 'ลงทะเบียนค่ายปฐมนิเทศ',
        desc: 'รับหมายเลขที่นั่งและเช็คอินเข้างาน',
        type: 'registration',
        active: true,
        order: 1,
        regPrefix: 'DE-',
        regStartNum: 10,
        regEndNum: 11,
        regPadDigits: 3,
        regStart: '2020-01-01T08:00',
        regEnd: '2099-12-31T23:59',
        regGroupEnabled: true,
        regGroupMode: 'random',
        regGroups: [
          { name: 'หัวใจแดง', shape: 'heart', color: '#dc2626', lockedIds: ['66000001'] },
          { name: 'หัวใจน้ำเงิน', shape: 'heart', color: '#2563eb', lockedIds: [] }
        ],
        regCheckinEnabled: true,
        regCheckinStart: '2020-01-01T08:00',
        regCheckinEnd: '2099-12-31T23:59',
        regCheckinRequireGeo: false,
        checkinLat: '',
        checkinLng: '',
        checkinRadius: 100,
        checkinPlaceName: ''
      },
      'reg-before': {
        title: 'ลงทะเบียนรอบล่วงหน้า',
        desc: 'ยังไม่ถึงเวลาเปิดลงทะเบียน',
        type: 'registration',
        active: true,
        order: 2,
        regPrefix: 'B-',
        regStartNum: 1,
        regEndNum: 5,
        regPadDigits: 2,
        regStart: '2099-01-01T08:00',
        regEnd: '2099-12-31T23:59',
        regCheckinEnabled: false
      },
      'reg-closed': {
        title: 'ลงทะเบียนรอบปิดแล้ว',
        desc: 'ปิดลงทะเบียนแล้วแต่ยังดูบัตรที่ลงไว้ได้',
        type: 'registration',
        active: true,
        order: 3,
        regPrefix: 'C-',
        regStartNum: 1,
        regEndNum: 10,
        regPadDigits: 2,
        regStart: '2020-01-01T08:00',
        regEnd: '2020-01-02T12:00',
        regCheckinEnabled: true,
        regCheckinStart: '2020-01-01T08:00',
        regCheckinEnd: '2020-01-02T18:00'
      },
      'reg-geo': {
        title: 'ลงทะเบียนพร้อมเช็คอินพิกัด',
        desc: 'ต้องอยู่ในรัศมีเมื่อกดเช็คอิน',
        type: 'registration',
        active: true,
        order: 4,
        regPrefix: 'G-',
        regStartNum: 1,
        regEndNum: 5,
        regPadDigits: 2,
        regStart: '2020-01-01T08:00',
        regEnd: '2099-12-31T23:59',
        regGroupEnabled: true,
        regGroupMode: 'random',
        regGroups: [
          { name: 'หัวใจแดง', shape: 'heart', color: '#dc2626', lockedIds: ['66000001'] },
          { name: 'หัวใจน้ำเงิน', shape: 'heart', color: '#2563eb', lockedIds: [] }
        ],
        regCheckinEnabled: true,
        regCheckinStart: '2020-01-01T08:00',
        regCheckinEnd: '2099-12-31T23:59',
        regCheckinRequireGeo: true,
        checkinLat: TARGET_LAT,
        checkinLng: TARGET_LNG,
        checkinRadius: 100,
        checkinPlaceName: 'หอประชุม DE 06'
      },
      'reg-ci-before': {
        title: 'ลงทะเบียนก่อนเวลาเช็คอิน',
        desc: 'ลงทะเบียนได้แล้ว รอเช็คอิน',
        type: 'registration',
        active: true,
        order: 5,
        regPrefix: 'W-',
        regStartNum: 1,
        regEndNum: 5,
        regPadDigits: 2,
        regStart: '2020-01-01T08:00',
        regEnd: '2099-12-31T23:59',
        regGroupEnabled: true,
        regGroupMode: 'random',
        regGroups: [
          { name: 'หัวใจแดง', shape: 'heart', color: '#dc2626', lockedIds: ['66000001'] },
          { name: 'หัวใจน้ำเงิน', shape: 'heart', color: '#2563eb', lockedIds: [] }
        ],
        regCheckinEnabled: true,
        regCheckinStart: '2099-01-01T08:00',
        regCheckinEnd: '2099-12-31T23:59',
        regCheckinRequireGeo: false
      },
      'reg-spoof': {
        title: 'ลงทะเบียนทดสอบเวลากลาง',
        desc: 'ทดสอบป้องกันการแก้เวลาเครื่อง',
        type: 'registration',
        active: true,
        order: 6,
        regPrefix: 'T-',
        regStartNum: 1,
        regEndNum: 5,
        regPadDigits: 2,
        regStart: '2026-06-01T09:00',
        regEnd: '2026-06-01T12:00',
        regCheckinEnabled: false
      }
    },
    students: {
      '66000001': { studentId: '66000001', name: 'สมชาย ใจดี' },
      '66000002': { studentId: '66000002', name: 'สมหญิง มานะ' },
      '66000003': { studentId: '66000003', name: 'วิชัย รักเรียน' }
    },
    dynamic_submissions: {
      'reg_reg-closed_66000001': {
        activityId: 'reg-closed',
        activityTitle: 'ลงทะเบียนรอบปิดแล้ว',
        studentId: '66000001',
        studentName: 'สมชาย ใจดี',
        formType: 'registration',
        regNumber: 3,
        regCode: 'C-03',
        registeredAt: '1 ม.ค. 2563 10:00',
        checkedIn: false,
        checkedInAt: '',
        checkedInBy: ''
      }
    },
    orders_shirts: {},
    inquiries: {},
    polls: {},
    comments: {},
    audit_logs: {}
  };
}

function mockEnvironment({ data, studentId, studentName, clockOffsetMs }) {
  window.mockData = structuredClone(data);
  window.mockWrites = [];
  window.mockDeletes = [];
  window.mockListeners = new Set();

  if (Number.isFinite(clockOffsetMs)) {
    const RealDate = Date;
    window.Date = class extends RealDate {
      constructor(...args) {
        super(...(args.length ? args : [RealDate.now() + clockOffsetMs]));
      }
      static now() { return RealDate.now() + clockOffsetMs; }
    };
  }

  window.mockGeoState = {
    mode: 'success',
    coords: { latitude: 13.756331, longitude: 100.501765, accuracy: 18 },
    errorCode: 1
  };
  const fakeGeolocation = {
    getCurrentPosition(success, error) {
      setTimeout(() => {
        const state = window.mockGeoState || {};
        if (state.mode === 'error') {
          if (typeof error === 'function') error({ code: state.errorCode || 1, message: 'Mock geolocation error' });
          return;
        }
        if (typeof success === 'function') {
          success({ coords: Object.assign({}, state.coords), timestamp: Date.now() });
        }
      }, 10);
    }
  };
  try {
    Object.defineProperty(navigator, 'geolocation', { configurable: true, get: () => fakeGeolocation });
  } catch {
    navigator.geolocation = fakeGeolocation;
  }

  function query(name, filters = [], ordering = null, max = Infinity, cursor = null) {
    return {
      where: (key, op, value) => query(name, [...filters, [key, value]], ordering, max, cursor),
      orderBy: (key, direction) => query(name, filters, [key, direction], max, cursor),
      limit: n => query(name, filters, ordering, n, cursor),
      startAfter: doc => query(name, filters, ordering, max, doc.id),
      onSnapshot(next, error) {
        const token = {
          name,
          emit: () => this.get().then(snapshot => { if (window.mockListeners.has(token)) next(snapshot); }).catch(error)
        };
        window.mockListeners.add(token);
        token.emit();
        return () => window.mockListeners.delete(token);
      },
      async get() {
        const res = await fetch('/__mock_db');
        window.mockData = await res.json();
        let entries = Object.entries(window.mockData[name] || {}).filter(([, row]) =>
          filters.every(([key, val]) => row[key] === val)
        );
        if (ordering) {
          entries.sort((a, b) =>
            String(ordering[0] === '__name__' ? a[0] : a[1][ordering[0]]).localeCompare(
              String(ordering[0] === '__name__' ? b[0] : b[1][ordering[0]])
            ) * (ordering[1] === 'desc' ? -1 : 1)
          );
        }
        if (cursor) entries = entries.slice(entries.findIndex(([id]) => id === cursor) + 1);
        const docs = entries.slice(0, max).map(([id, row]) => ({ id, data: () => structuredClone(row), ref: this.doc(id) }));
        return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) };
      },
      doc(id) {
        return {
          id,
          async get() {
            const res = await fetch('/__mock_db');
            window.mockData = await res.json();
            const row = window.mockData[name] && window.mockData[name][id];
            return { exists: !!row, data: () => structuredClone(row), id };
          },
          async set(row, opts) {
            window.mockWrites.push({ name, id, row: structuredClone(row) });
            window.mockData[name] = window.mockData[name] || {};
            window.mockData[name][id] = opts && opts.merge ? Object.assign({}, window.mockData[name][id], row) : structuredClone(row);
            await fetch('/__mock_db', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ op: 'set', name, id, row, merge: !!(opts && opts.merge) })
            });
          },
          async delete() {
            window.mockDeletes.push({ name, id });
            if (window.mockData[name]) delete window.mockData[name][id];
            await fetch('/__mock_db', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ op: 'delete', name, id })
            });
          }
        };
      },
      async add(row) {
        const ref = this.doc('fixture-' + window.mockWrites.length);
        await ref.set(row);
        return ref;
      }
    };
  }

  const db = {
    collection: query,
    enablePersistence: async () => {},
    batch: () => {
      const ops = [];
      return {
        set: (ref, row, opts) => ops.push(() => ref.set(row, opts)),
        delete: ref => ops.push(() => ref.delete()),
        commit: async () => { for (const op of ops) await op(); }
      };
    },
    runTransaction: async fn => {
      const ops = [];
      const result = await fn({
        get: ref => ref.get(),
        set: (ref, row, opts) => ops.push(() => ref.set(row, opts)),
        delete: ref => ops.push(() => ref.delete())
      });
      for (const op of ops) await op();
      return result;
    }
  };
  function firestore() { return db; }
  firestore.FieldValue = { serverTimestamp: () => '2026-12-12T09:00:00Z' };
  firestore.FieldPath = { documentId: () => '__name__' };
  window.firebase = { initializeApp() {}, firestore };

  if (studentId && !localStorage.getItem('de06_current_session')) {
    localStorage.setItem('de06_current_session', JSON.stringify({
      studentId,
      name: studentName || 'นักศึกษาทดสอบ',
      activeSection: 'home-section'
    }));
  }
  window.lastAlert = '';
  window.alert = msg => { window.lastAlert = String(msg); };
  window.confirm = () => true;
}

let activeDb = createBaseFixture();
let serverHeadMode = 'real';
let serverFixedDateMs = Date.now();

const server = http.createServer((req, res) => {
  if (req.url === '/__mock_db') {
    if (req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(activeDb));
      return;
    }
    if (req.method === 'POST') {
      let body = '';
      req.on('data', c => { body += c; });
      req.on('end', () => {
        const msg = JSON.parse(body || '{}');
        activeDb[msg.name] = activeDb[msg.name] || {};
        if (msg.op === 'set') {
          activeDb[msg.name][msg.id] = msg.merge
            ? Object.assign({}, activeDb[msg.name][msg.id], msg.row)
            : msg.row;
        } else if (msg.op === 'delete') {
          delete activeDb[msg.name][msg.id];
        }
        res.setHeader('Content-Type', 'application/json');
        res.end('{"ok":true}');
      });
      return;
    }
  }
  if (req.method === 'HEAD' || req.url.includes('?_ts=')) {
    if (serverHeadMode === 'fixed') {
      res.sendDate = false;
      res.setHeader('Date', new Date(serverFixedDateMs).toUTCString());
      res.writeHead(200);
      res.end();
      return;
    }
    res.writeHead(200);
    res.end();
    return;
  }

  const reqPath = decodeURIComponent(req.url.split('?')[0] === '/' ? '/index.html' : req.url.split('?')[0]);
  const filename = path.resolve(root, '.' + reqPath);
  if (!filename.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  try {
    const type = filename.endsWith('.html') ? 'text/html; charset=utf-8'
      : filename.endsWith('.js') ? 'application/javascript; charset=utf-8'
      : filename.endsWith('.css') ? 'text/css; charset=utf-8'
      : filename.endsWith('.woff2') ? 'font/woff2'
      : filename.endsWith('.png') ? 'image/png'
      : 'image/jpeg';
    res.setHeader('Content-Type', type);
    res.end(fs.readFileSync(filename));
  } catch {
    res.writeHead(404);
    res.end();
  }
});

async function setupPage(browser, initPayload) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', e => { if (!/ViewTransition opt-in disabled/i.test(e.message)) errors.push('pageerror: ' + e.message); });
  page.on('console', msg => { if (msg.type() === 'error') errors.push('console.error: ' + msg.text()); });
  await page.addInitScript(mockEnvironment, initPayload);
  await page.route('**/*', route =>
    /^(?:http:\/\/127\.0\.0\.1|blob:|data:)/.test(route.request().url())
      ? route.continue()
      : route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  return { page, errors };
}

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'msedge' });

  try {
    // =========================================================================
    // 1. ADMIN CREATION & VALIDATION
    // =========================================================================
    activeDb = createBaseFixture();
    const { page: adminPage, errors: adminErrors } = await setupPage(browser, { data: activeDb });
    await adminPage.goto(baseUrl + '/admin.html');
    await adminPage.locator('#adminLoginInput').fill('fixture-master');
    await adminPage.locator('#adminLoginInput').press('Enter');
    await adminPage.waitForFunction(() => isAdminAuthenticated && appActivities.length === 6);

    // Open activity chooser and add 'registration'
    await adminPage.getByRole('button', { name: 'เพิ่มกิจกรรม', exact: true }).click();
    await adminPage.waitForSelector('#activityTypeDialog');
    await adminPage.locator('#activityTypeDialog button[onclick="chooseActivityType(\'registration\')"]').click();
    const newIdx = await adminPage.evaluate(() => appActivities.length - 1);
    const regCard = adminPage.locator('#activity-card-' + newIdx);
    await regCard.locator('input[aria-label="คำนำหน้าเลขลงทะเบียน"]').fill('CAMP-');
    await regCard.locator('select[aria-label="รูปแบบเติมเลข 0 ข้างหน้า"]').selectOption('3');
    await regCard.locator('input[aria-label="เลขเริ่มต้น"]').fill('50');
    await regCard.locator('input[aria-label="เลขสิ้นสุด"]').fill('10');

    // Invalid number range should fail save validation cleanly
    const rangeCheck = await adminPage.evaluate(async () => {
      const origErr = console.error;
      console.error = () => {};
      const writesBefore = mockWrites.length;
      try { await saveAllChanges(); } finally { console.error = origErr; }
      return { msg: document.getElementById('globalMsg').textContent || '', noWrites: mockWrites.length === writesBefore };
    });
    assert(rangeCheck.noWrites && rangeCheck.msg.includes('เลขสิ้นสุด'), 'Expected endNum < startNum error, got: ' + rangeCheck.msg);

    // Fix range & set invalid time window
    await regCard.locator('input[aria-label="เลขสิ้นสุด"]').fill('55');
    await regCard.locator('input[aria-label="เวลาเริ่มเปิดลงทะเบียน"]').fill('2026-12-12T12:00');
    await regCard.locator('input[aria-label="เวลาปิดรับลงทะเบียน"]').fill('2026-12-12T10:00');
    const timeCheck = await adminPage.evaluate(async () => {
      const origErr = console.error;
      console.error = () => {};
      const writesBefore = mockWrites.length;
      try { await saveAllChanges(); } finally { console.error = origErr; }
      return { msg: document.getElementById('globalMsg').textContent || '', noWrites: mockWrites.length === writesBefore };
    });
    assert(timeCheck.noWrites && timeCheck.msg.includes('เวลาเริ่มเปิดลงทะเบียน'), 'Expected time window error, got: ' + timeCheck.msg);

    // Enable check-in + require geo without coords -> rejected
    await regCard.locator('input[aria-label="เวลาเริ่มเปิดลงทะเบียน"]').fill('2026-12-12T08:00');
    await regCard.locator('input[aria-label="เวลาปิดรับลงทะเบียน"]').fill('2026-12-12T18:00');
    await adminPage.locator('#reg-checkin-enabled-' + newIdx).check();
    await adminPage.locator('#reg-checkin-geo-' + newIdx).check();
    const geoCheck = await adminPage.evaluate(async () => {
      const origErr = console.error;
      console.error = () => {};
      const writesBefore = mockWrites.length;
      try { await saveAllChanges(); } finally { console.error = origErr; }
      return { msg: document.getElementById('globalMsg').textContent || '', noWrites: mockWrites.length === writesBefore };
    });
    assert(geoCheck.noWrites && geoCheck.msg.includes('พิกัด'), 'Expected geo error when regCheckinRequireGeo enabled without coords, got: ' + geoCheck.msg);

    // Enter valid coords, enable groups, verify duplicate lock ID rejected, then save valid groups
    await regCard.locator('input[aria-label="ละติจูด"]').fill(String(TARGET_LAT));
    await regCard.locator('input[aria-label="ลองจิจูด"]').fill(String(TARGET_LNG));
    await adminPage.locator('#reg-group-enabled-' + newIdx).check();
    await regCard.locator('input[aria-label="ชื่อกลุ่มที่ 1"]').fill('ทีม A');
    await regCard.locator('input[aria-label="ชื่อกลุ่มที่ 2"]').fill('ทีม B');
    await regCard.locator('input[aria-label="รหัสนักศึกษาที่ล็อกเข้ากลุ่มที่ 1"]').fill('66000001');
    await regCard.locator('input[aria-label="รหัสนักศึกษาที่ล็อกเข้ากลุ่มที่ 2"]').fill('66000001');
    const dupLockCheck = await adminPage.evaluate(async () => {
      const origErr = console.error;
      console.error = () => {};
      const writesBefore = mockWrites.length;
      try { await saveAllChanges(); } finally { console.error = origErr; }
      return { msg: document.getElementById('globalMsg').textContent || '', noWrites: mockWrites.length === writesBefore };
    });
    assert(dupLockCheck.noWrites && dupLockCheck.msg.includes('ล็อกซ้ำ'), 'Expected duplicate lock ID error, got: ' + dupLockCheck.msg);
    await regCard.locator('input[aria-label="รหัสนักศึกษาที่ล็อกเข้ากลุ่มที่ 2"]').fill('66000002');
    await adminPage.locator('#reg-group-mode-' + newIdx).selectOption('random');
    await adminPage.locator('#reg-group-display-' + newIdx).selectOption('icon');
    const previewText = await adminPage.locator('#reg-preview-' + newIdx).textContent();
    assert(previewText.includes('CAMP-050') && previewText.includes('CAMP-055') && previewText.includes('6 ที่นั่ง'), 'Unexpected preview: ' + previewText);

    await adminPage.evaluate(() => saveAllChanges());
    await adminPage.waitForFunction(() => document.getElementById('globalMsg').textContent.includes('สำเร็จ'));
    const savedAct = await adminPage.evaluate(() => {
      const entries = Object.values(window.mockData.activities || {});
      return entries.find(a => a.regPrefix === 'CAMP-');
    });
    assert(savedAct && savedAct.type === 'registration' && savedAct.regStartNum === 50 && savedAct.regEndNum === 55, 'Expected saved registration activity');
    assert.deepEqual(adminErrors, [], 'Admin creation console errors: ' + adminErrors.join('\n'));
    await adminPage.close();

    // =========================================================================
    // 2. STUDENT PRE-REGISTRATION WINDOWS, CLOCK-SPOOF RESISTANCE & NUMBERING
    // =========================================================================
    activeDb = createBaseFixture();
    const sharedFixture = activeDb;

    // 2A. Clock-spoof test: client date spoofed +1 year ahead of regStart, server HEAD Date before regStart (2026-05-31)
    serverHeadMode = 'fixed';
    serverFixedDateMs = Date.UTC(2026, 4, 31, 12, 0, 0);
    const { page: spoofPage, errors: spoofErrors } = await setupPage(browser, {
      data: sharedFixture,
      studentId: '66000001',
      studentName: 'สมชาย ใจดี',
      clockOffsetMs: 365 * 24 * 60 * 60 * 1000
    });
    await spoofPage.goto(baseUrl + '/activity.html?id=reg-spoof');
    await spoofPage.waitForSelector('#reg-box-reg-spoof');
    await spoofPage.waitForFunction(() => {
      const box = document.getElementById('reg-box-reg-spoof');
      return box && !box.textContent.includes('กำลังตรวจสอบเวลา');
    });
    const spoofText = await spoofPage.locator('#reg-box-reg-spoof').textContent();
    assert(spoofText.includes('ยังไม่ถึงเวลาเปิดรับลงทะเบียน'), 'Spoofed device clock must NOT unlock reg-spoof before server time, got: ' + spoofText);
    assert.strictEqual(await spoofPage.locator('#btn-reg-submit-reg-spoof').count(), 0);
    assert.deepEqual(spoofErrors, []);
    await spoofPage.close();
    serverHeadMode = 'real';

    // 2B. Before regStart -> blocked
    const { page: st1Page, errors: st1Errors } = await setupPage(browser, {
      data: sharedFixture,
      studentId: '66000001',
      studentName: 'สมชาย ใจดี'
    });
    await st1Page.goto(baseUrl + '/activity.html?id=reg-before');
    await st1Page.waitForFunction(() => {
      const box = document.getElementById('reg-box-reg-before');
      return box && box.textContent.includes('ยังไม่ถึงเวลาเปิดรับลงทะเบียน');
    });
    assert.strictEqual(await st1Page.locator('#btn-reg-submit-reg-before').count(), 0);

    // 2C. Student 1 registers on reg-main -> DE-010, verifies share link button click & direct deep-link login, then self-checks in
    await st1Page.goto(baseUrl + '/activity.html?id=reg-main');
    await st1Page.waitForSelector('#btn-reg-submit-reg-main');
    await st1Page.waitForSelector('#btnShareActivity');
    await st1Page.evaluate(() => {
      window.__copiedShareUrl = '';
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async text => { window.__copiedShareUrl = text; } }
      });
    });
    await st1Page.locator('#btnShareActivity').click();
    await st1Page.waitForFunction(() => document.getElementById('btnShareActivity').textContent.includes('คัดลอกลิงก์แล้ว'));
    const sharedUrl = await st1Page.evaluate(() => window.__copiedShareUrl);
    const expectedRegCode = await st1Page.evaluate(() => DE06.shortLink.codeFor(allTasks.find(t => t.id === 'reg-main') || 'reg-main'));
    assert.strictEqual(sharedUrl, baseUrl + '/?a=' + expectedRegCode);

    // Guest opening short shared link must log in directly on index.html (no extra redirect) and land on activity
    const { page: shareGuest, errors: shareGuestErrors } = await setupPage(browser, { data: activeDb, studentId: '' });
    await shareGuest.goto(sharedUrl);
    await shareGuest.waitForURL(new RegExp('\\?a=' + expectedRegCode));
    await shareGuest.locator('#studentId').fill('66000001');
    await Promise.all([
      shareGuest.waitForURL(new RegExp('activity\\.html\\?a=' + expectedRegCode)),
      shareGuest.locator('#btnLogin').click()
    ]);
    await shareGuest.waitForSelector('#btn-reg-submit-reg-main');
    assert.deepEqual(shareGuestErrors, []);
    await shareGuest.close();

    // Legacy long link (activity.html?id=reg-main) must remain 100% backward compatible for guests
    const { page: legacyGuest, errors: legacyGuestErrors } = await setupPage(browser, { data: activeDb, studentId: '' });
    await legacyGuest.goto(baseUrl + '/activity.html?id=reg-main');
    await legacyGuest.waitForURL(/index\.html\?next=activity\.html%3Fid%3Dreg-main/);
    await legacyGuest.locator('#studentId').fill('66000001');
    await Promise.all([
      legacyGuest.waitForURL(/activity\.html\?id=reg-main/),
      legacyGuest.locator('#btnLogin').click()
    ]);
    await legacyGuest.waitForSelector('#btn-reg-submit-reg-main');
    assert.deepEqual(legacyGuestErrors, []);
    await legacyGuest.close();
    await st1Page.locator('#btn-reg-submit-reg-main').click();
    await st1Page.waitForSelector('#reg-box-reg-main .reg-code-display');
    const st1Code = (await st1Page.locator('#reg-box-reg-main .reg-code-display').textContent()).trim();
    assert.strictEqual(st1Code, 'DE-010');
    const st1Group = (await st1Page.locator('#reg-box-reg-main .reg-group-badge').textContent()).trim();
    assert.strictEqual(st1Group, 'หัวใจแดง', 'Expected exact group text without auto กลุ่ม prefix, got: ' + st1Group);

    // Check responsive layout on mobile 390x844 and desktop 1280x800
    const deskOverflow = await st1Page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.strictEqual(deskOverflow, false, 'Student desktop overflow detected');
    await st1Page.setViewportSize({ width: 390, height: 844 });
    const mobOverflow = await st1Page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.strictEqual(mobOverflow, false, 'Student mobile overflow detected');
    await st1Page.setViewportSize({ width: 1280, height: 800 });

    // Student 1 clicks check-in (no geo) -> checked in
    await st1Page.waitForSelector('#btn-reg-checkin-reg-main');
    await st1Page.locator('#btn-reg-checkin-reg-main').click();
    await st1Page.waitForFunction(() => {
      const box = document.getElementById('reg-box-reg-main');
      return box && box.textContent.includes('เช็คอินเข้าร่วมงานแล้ว');
    });

    // Export mockData state from st1Page into sharedFixture
    let liveData = await st1Page.evaluate(() => window.mockData);

    // Check reg-closed for registered student 1 (still shows C-03 pass)
    await st1Page.goto(baseUrl + '/activity.html?id=reg-closed');
    await st1Page.waitForSelector('#reg-box-reg-closed .reg-code-display');
    assert.strictEqual((await st1Page.locator('#reg-box-reg-closed .reg-code-display').textContent()).trim(), 'C-03');
    const closedPassText = await st1Page.locator('#reg-box-reg-closed').textContent();
    assert(closedPassText.includes('หมดเวลาเช็คอินแล้ว'), 'Expected closed check-in status on expired pass, got: ' + closedPassText);

    // Check reg-ci-before (register then see check-in not yet open)
    await st1Page.goto(baseUrl + '/activity.html?id=reg-ci-before');
    await st1Page.waitForSelector('#btn-reg-submit-reg-ci-before');
    await st1Page.locator('#btn-reg-submit-reg-ci-before').click();
    await st1Page.waitForSelector('#reg-box-reg-ci-before .reg-code-display');
    const ciBeforeText = await st1Page.locator('#reg-box-reg-ci-before').textContent();
    assert(ciBeforeText.includes('ยังไม่ถึงเวลาเปิดเช็คอิน'), 'Expected check-in not yet open message, got: ' + ciBeforeText);
    assert.strictEqual(await st1Page.locator('#btn-reg-checkin-reg-ci-before').count(), 0);
    liveData = await st1Page.evaluate(() => window.mockData);

    // 2D. History page displays registration code & check-in status, ignoring reg_counter_*
    assert.deepEqual(st1Errors, [], 'Student 1 console errors: ' + st1Errors.join('\n'));
    await st1Page.close();

    const { page: histPage, errors: histErrors } = await setupPage(browser, {
      data: liveData,
      studentId: '66000001',
      studentName: 'สมชาย ใจดี'
    });
    await histPage.goto(baseUrl + '/history.html');
    await histPage.waitForFunction(() => {
      const c = document.getElementById('booking-details-content');
      return c && c.textContent.includes('DE-010');
    });
    const histText = await histPage.locator('#booking-details-content').textContent();
    assert(histText.includes('DE-010') && histText.includes('เช็คอินแล้ว'), 'History should show DE-010 + เช็คอินแล้ว, got: ' + histText);
    assert(!histText.includes('reg_counter'), 'History should skip reg_counter docs');
    assert.deepEqual(histErrors, [], 'History console errors: ' + histErrors.join('\n'));
    await histPage.close();

    // 2E. Student 2 registers on reg-main -> gets DE-011, and tests geo check-in on reg-geo
    const { page: st2Page, errors: st2Errors } = await setupPage(browser, {
      data: liveData,
      studentId: '66000002',
      studentName: 'สมหญิง มานะ'
    });
    await st2Page.goto(baseUrl + '/activity.html?id=reg-main');
    await st2Page.waitForSelector('#btn-reg-submit-reg-main');
    await st2Page.locator('#btn-reg-submit-reg-main').click();
    await st2Page.waitForSelector('#reg-box-reg-main .reg-code-display');
    assert.strictEqual((await st2Page.locator('#reg-box-reg-main .reg-code-display').textContent()).trim(), 'DE-011');
    const st2Group = (await st2Page.locator('#reg-box-reg-main .reg-group-badge').textContent()).trim();
    assert.strictEqual(st2Group, 'หัวใจน้ำเงิน', 'Expected exact group text without auto กลุ่ม prefix, got: ' + st2Group);

    // Geo check-in test on reg-geo: register first, outside radius fails, inside succeeds
    await st2Page.goto(baseUrl + '/activity.html?id=reg-geo');
    await st2Page.waitForSelector('#btn-reg-submit-reg-geo');
    await st2Page.locator('#btn-reg-submit-reg-geo').click();
    await st2Page.waitForSelector('#reg-loc-btn-reg-geo');

    // Outside radius (~500m away)
    await st2Page.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.7608, longitude: 100.501765, accuracy: 15 } };
    });
    await st2Page.locator('#reg-loc-btn-reg-geo').click();
    await st2Page.waitForFunction(() => {
      const el = document.getElementById('reg-loc-status-reg-geo');
      return el && el.textContent.includes('อยู่นอกพื้นที่');
    });
    assert.strictEqual(await st2Page.locator('#btn-reg-checkin-reg-geo').isDisabled(), true);

    // Move inside radius
    await st2Page.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.75635, longitude: 100.50178, accuracy: 12 } };
    });
    await st2Page.locator('#reg-loc-btn-reg-geo').click();
    await st2Page.waitForFunction(() => {
      const btn = document.getElementById('btn-reg-checkin-reg-geo');
      return btn && !btn.disabled;
    });
    await st2Page.locator('#btn-reg-checkin-reg-geo').click();
    await st2Page.waitForFunction(() => {
      const box = document.getElementById('reg-box-reg-geo');
      return box && box.textContent.includes('เช็คอินเข้าร่วมงานแล้ว');
    });

    liveData = await st2Page.evaluate(() => window.mockData);
    assert.deepEqual(st2Errors, [], 'Student 2 console errors: ' + st2Errors.join('\n'));
    await st2Page.close();

    // 2F. Student 3 sees reg-main is full & reg-closed is closed for unregistered user
    const { page: st3Page, errors: st3Errors } = await setupPage(browser, {
      data: liveData,
      studentId: '66000003',
      studentName: 'วิชัย รักเรียน'
    });
    await st3Page.goto(baseUrl + '/activity.html?id=reg-main');
    await st3Page.waitForFunction(() => {
      const box = document.getElementById('reg-box-reg-main');
      return box && box.textContent.includes('ที่นั่งเต็มแล้ว');
    });
    assert.strictEqual(await st3Page.locator('#btn-reg-submit-reg-main').count(), 0);

    await st3Page.goto(baseUrl + '/activity.html?id=reg-closed');
    await st3Page.waitForFunction(() => {
      const box = document.getElementById('reg-box-reg-closed');
      return box && box.textContent.includes('ปิดรับลงทะเบียนแล้ว');
    });
    assert.deepEqual(st3Errors, [], 'Student 3 console errors: ' + st3Errors.join('\n'));
    await st3Page.close();

    // =========================================================================
    // 3. ADMIN RESPONSES MANAGEMENT, MANUAL CHECK-IN, DELETE & CSV
    // =========================================================================
    const { page: adminRespPage, errors: adminRespErrors } = await setupPage(browser, { data: liveData });
    await adminRespPage.goto(baseUrl + '/admin.html');
    await adminRespPage.locator('#adminLoginInput').fill('fixture-master');
    await adminRespPage.locator('#adminLoginInput').press('Enter');
    await adminRespPage.waitForFunction(() => isAdminAuthenticated && appActivities.length === 6);

    await adminRespPage.evaluate(() => switchTab('tab-responses'));
    await adminRespPage.locator('#responseActivitySelect').selectOption('reg-main');
    await adminRespPage.waitForSelector('#regListContainer tbody tr');

    const summaryText = await adminRespPage.locator('.checkin-summary-grid').textContent();
    assert(summaryText.includes('ลงทะเบียนแล้ว') && summaryText.includes('เช็คอินแล้ว') && summaryText.includes('ยังไม่เช็คอิน') && summaryText.includes('ที่นั่งคงเหลือ'));
    const csvInfo = await adminRespPage.evaluate(() => ({
      type: currentLoadedResponses.type,
      headers: currentLoadedResponses.headers,
      rows: currentLoadedResponses.data
    }));
    assert.strictEqual(csvInfo.type, 'registration');
    assert.deepEqual(csvInfo.headers, ['เลขลงทะเบียน', 'รหัสนักศึกษา', 'ชื่อ', 'เวลาลงทะเบียน', 'สถานะเช็คอิน', 'เวลาเช็คอิน', 'วิธีเช็คอิน', 'กลุ่ม']);
    assert.strictEqual(csvInfo.rows.length, 2);
    assert.strictEqual(csvInfo.rows[0][0], 'DE-010');
    assert.strictEqual(csvInfo.rows[0][4], 'เช็คอินแล้ว');
    assert.strictEqual(csvInfo.rows[0][7], 'หัวใจแดง');
    assert.strictEqual(csvInfo.rows[1][0], 'DE-011');
    assert.strictEqual(csvInfo.rows[1][4], 'ยังไม่เช็คอิน');
    assert.strictEqual(csvInfo.rows[1][7], 'หัวใจน้ำเงิน');

    // Search filter
    await adminRespPage.locator('#regSearchInput').fill('DE-011');
    assert.strictEqual(await adminRespPage.locator('#regListContainer tbody tr').count(), 1);
    await adminRespPage.locator('#regSearchInput').fill('');
    assert.strictEqual(await adminRespPage.locator('#regListContainer tbody tr').count(), 2);

    // Verify participation tracker shows pending student 66000003 and switches to done tab
    await adminRespPage.waitForSelector('#participationTrackerSection');
    const pendingText = await adminRespPage.locator('#participationTableContainer').textContent();
    assert(pendingText.includes('66000003') && pendingText.includes('ยังไม่ลงทะเบียน'), 'Expected 66000003 in pending tracker, got: ' + pendingText);
    await adminRespPage.locator('#partTabDone').click();
    const doneText = await adminRespPage.locator('#participationTableContainer').textContent();
    assert(doneText.includes('66000001') && doneText.includes('66000002') && !doneText.includes('66000003'), 'Expected 66000001 & 66000002 in done tracker');

    // Responsive check on admin responses (desktop & mobile)
    assert.strictEqual(await adminRespPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'Admin desktop overflow');
    await adminRespPage.setViewportSize({ width: 390, height: 844 });
    assert.strictEqual(await adminRespPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'Admin mobile overflow');
    await adminRespPage.setViewportSize({ width: 1280, height: 800 });

    // Admin clear group for Student 2 (DE-011), then retroactively randomize unassigned -> balanced pick หัวใจน้ำเงิน
    await adminRespPage.locator('#regListContainer tbody tr').nth(1).locator('select').selectOption('');
    await adminRespPage.waitForFunction(() => {
      const btn = document.getElementById('btnRegRandomizeUnassigned');
      return btn && !btn.disabled && btn.textContent.includes('1 คน');
    });
    await adminRespPage.locator('#btnRegRandomizeUnassigned').click();
    await adminRespPage.waitForFunction(() =>
      window.mockData.dynamic_submissions['reg_reg-main_66000002'] &&
      window.mockData.dynamic_submissions['reg_reg-main_66000002'].regGroup &&
      window.mockData.dynamic_submissions['reg_reg-main_66000002'].regGroup.name === 'หัวใจน้ำเงิน'
    );

    // Admin change group for Student 2 (DE-011) -> หัวใจแดง (index 0)
    await adminRespPage.locator('#regListContainer tbody tr').nth(1).locator('select').selectOption('0');
    await adminRespPage.waitForFunction(() =>
      window.mockData.dynamic_submissions['reg_reg-main_66000002'] &&
      window.mockData.dynamic_submissions['reg_reg-main_66000002'].regGroup &&
      window.mockData.dynamic_submissions['reg_reg-main_66000002'].regGroup.name === 'หัวใจแดง'
    );

    // Admin reshuffle ALL registrants -> locked Student 1 stays หัวใจแดง, Student 2 balanced to หัวใจน้ำเงิน
    await adminRespPage.locator('#regActionsMenuBtn').click();
    await adminRespPage.locator('#btnRegRandomizeAll').click();
    await adminRespPage.waitForFunction(() =>
      window.mockData.dynamic_submissions['reg_reg-main_66000001'].regGroup.name === 'หัวใจแดง' &&
      window.mockData.dynamic_submissions['reg_reg-main_66000002'].regGroup.name === 'หัวใจน้ำเงิน'
    );

    // Admin manual check-in for Student 2 (DE-011)
    await adminRespPage.locator('#regListContainer tbody tr').nth(1).locator('button:has-text("เช็คอิน")').click();
    await adminRespPage.waitForFunction(() => {
      const rows = document.querySelectorAll('#regListContainer tbody tr');
      return rows[1] && rows[1].textContent.includes('เช็คอินแล้ว') && rows[1].textContent.includes('แอดมินเช็คอิน');
    });

    // Admin cancel check-in for Student 1 (DE-010)
    await adminRespPage.locator('#regListContainer tbody tr').nth(0).locator('button:has-text("ยกเลิกเช็คอิน")').click();
    await adminRespPage.waitForFunction(() => {
      const rows = document.querySelectorAll('#regListContainer tbody tr');
      return rows[0] && rows[0].textContent.includes('ยังไม่เช็คอิน');
    });

    // Admin delete registration for Student 1
    await adminRespPage.locator('#regListContainer tbody tr').nth(0).locator('button:has-text("ลบ")').click();
    await adminRespPage.waitForFunction(() => document.querySelectorAll('#regListContainer tbody tr').length === 1);
    assert.strictEqual(await adminRespPage.locator('#regListContainer tbody tr').count(), 1);
    assert.strictEqual(await adminRespPage.evaluate(() => !window.mockData.dynamic_submissions['reg_reg-main_66000001']), true);

    assert.deepEqual(adminRespErrors, [], 'Admin responses console errors: ' + adminRespErrors.join('\n'));
    await adminRespPage.close();

    console.log('ALL REGISTRATION BROWSER TESTS PASSED!');
  } finally {
    await browser.close();
    server.close();
  }
})();

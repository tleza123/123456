// Browser verification for Multi-Page Geofenced Check-in, Global Server Time (DE06.time),
// Deep-Link Redirects, Login Fast-Path, and Admin Attendance against mocked Firestore & Geolocation.
// Zero real database writes or external network requests.
const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert');
const vm = require('vm');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '..');
const SAMPLE_IMAGE_PATH = path.join(root, 'IMG_3131.jpeg');
const SAMPLE_DATA_URL = 'data:image/jpeg;base64,' + fs.readFileSync(SAMPLE_IMAGE_PATH).toString('base64');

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
      'checkin-ontime': {
        title: 'เช็คชื่อเข้าเรียนสัปดาห์ที่ 5',
        desc: 'เช็คชื่อภายในบริเวณอาคารเรียนรวมพร้อมแนบภาพยืนยันตัวตน',
        type: 'checkin',
        active: true,
        order: 1,
        checkinLat: TARGET_LAT,
        checkinLng: TARGET_LNG,
        checkinRadius: 100,
        checkinMaxAccuracy: 100,
        checkinStart: '2020-01-01T08:00',
        checkinLateAfter: '2099-12-30T09:00',
        checkinPlaceName: 'อาคารเรียนรวม ห้อง 301',
        endDate: '2099-12-31T23:59'
      },
      'checkin-late': {
        title: 'เช็คชื่อกิจกรรมภาคบ่าย',
        desc: 'เช็คชื่อรอบบ่ายเพื่อทดสอบสถานะมาสาย',
        type: 'checkin',
        active: true,
        order: 2,
        checkinLat: TARGET_LAT,
        checkinLng: TARGET_LNG,
        checkinRadius: 100,
        checkinMaxAccuracy: 100,
        checkinStart: '2020-01-01T08:00',
        checkinLateAfter: '2020-01-01T09:00',
        checkinPlaceName: 'หอประชุมใหญ่ DE 06',
        endDate: '2099-12-31T23:59'
      },
      'checkin-before': {
        title: 'เช็คชื่อรอบถัดไป',
        desc: 'ยังไม่ถึงเวลาเปิดรับ',
        type: 'checkin',
        active: true,
        order: 3,
        checkinLat: TARGET_LAT,
        checkinLng: TARGET_LNG,
        checkinRadius: 100,
        checkinMaxAccuracy: 100,
        checkinStart: '2099-01-01T08:00',
        checkinLateAfter: '2099-01-01T09:00',
        checkinPlaceName: 'ห้องประชุม 2',
        endDate: '2099-12-31T23:59'
      },
      'checkin-closed': {
        title: 'เช็คชื่อรอบที่ปิดแล้ว',
        desc: 'สิ้นสุดเวลารับเช็คชื่อแล้ว',
        type: 'checkin',
        active: true,
        order: 4,
        checkinLat: TARGET_LAT,
        checkinLng: TARGET_LNG,
        checkinRadius: 100,
        checkinMaxAccuracy: 100,
        checkinStart: '2020-01-01T08:00',
        checkinLateAfter: '2020-01-01T09:00',
        checkinPlaceName: 'ห้องประชุม 1',
        endDate: '2020-01-01T12:00'
      },
      'checkin-clock': {
        title: 'เช็คชื่อทดสอบเวลากลาง',
        desc: 'ทดสอบป้องกันการแก้เวลาในเครื่อง',
        type: 'checkin',
        active: true,
        order: 5,
        checkinLat: TARGET_LAT,
        checkinLng: TARGET_LNG,
        checkinRadius: 100,
        checkinMaxAccuracy: 100,
        checkinStart: '2026-09-12T08:00',
        checkinLateAfter: '2026-09-12T08:30',
        checkinPlaceName: 'ห้องบรรยาย 401',
        endDate: '2026-09-12T10:00'
      },
      'checkin-halfcoord': {
        title: 'เช็คชื่อพิกัดไม่ครบ',
        desc: 'พิกัดว่างครึ่งหนึ่ง',
        type: 'checkin',
        active: true,
        order: 6,
        checkinLat: '',
        checkinLng: 100.501765,
        checkinRadius: 100,
        checkinMaxAccuracy: 100,
        endDate: '2099-12-31T23:59'
      }
    },
    students: {
      '66000001': { name: 'สมชาย ใจดี' },
      '66000002': { name: 'สมหญิง รักเรียน' },
      '66000003': { name: 'วิชัย ตั้งใจ' },
      '66000004': { name: 'นภา สดใส' }
    },
    checkins: {},
    checkin_photos: {},
    checkin_devices: {},
    bookings: {},
    votes: {},
    comments: {},
    admin_audit_logs: {}
  };
}

function mockEnvironment({ data, studentId, studentName, deniedCollections, spoofClientMs }) {
  if (typeof spoofClientMs === 'number') {
    const RealDate = Date;
    const realStart = RealDate.now();
    const SpoofedDate = class extends RealDate {
      constructor(...args) {
        if (args.length === 0) super(spoofClientMs + (RealDate.now() - realStart));
        else super(...args);
      }
      static now() { return spoofClientMs + (RealDate.now() - realStart); }
    };
    SpoofedDate.parse = RealDate.parse;
    SpoofedDate.UTC = RealDate.UTC;
    window.Date = SpoofedDate;
  }

  window.mockData = data;
  window.mockReads = [];
  window.mockWrites = [];
  window.mockDeletes = [];
  window.mockDelay = 0;
  window.mockDeniedCollections = new Set(deniedCollections || []);
  window.mockListeners = new Set();
  window.unhandledErrors = [];
  addEventListener('unhandledrejection', event => window.unhandledErrors.push(String(event.reason)));

  function checkPermission(collectionName) {
    if (window.mockDeniedCollections && window.mockDeniedCollections.has(collectionName)) {
      const err = new Error('Missing or insufficient permissions.');
      err.code = 'permission-denied';
      throw err;
    }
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
      }, 15);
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
        window.mockReads.push(name);
        if (window.mockDelay) await new Promise(r => setTimeout(r, window.mockDelay));
        checkPermission(name);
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
            window.mockReads.push(name + '/' + id);
            if (window.mockDelay) await new Promise(r => setTimeout(r, window.mockDelay));
            checkPermission(name);
            const row = window.mockData[name] && window.mockData[name][id];
            return { exists: !!row, data: () => structuredClone(row), id };
          },
          async set(row, opts) {
            checkPermission(name);
            window.mockWrites.push({ name, id, row: structuredClone(row) });
            window.mockData[name] = window.mockData[name] || {};
            window.mockData[name][id] = opts && opts.merge ? Object.assign({}, window.mockData[name][id], row) : structuredClone(row);
          },
          async delete() {
            checkPermission(name);
            window.mockDeletes.push({ name, id });
            if (window.mockData[name]) delete window.mockData[name][id];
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
    batch: () => ({ set() {}, delete() {}, commit: async () => {} }),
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
  firestore.FieldValue = { serverTimestamp: () => '2026-12-11T09:00:00Z' };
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

// Controllable server-time state for HEAD requests
let serverHeadMode = 'real'; // 'real' | 'fixed' | 'fail'
let serverFixedDateMs = Date.now();

const server = http.createServer((req, res) => {
  if (req.method === 'HEAD' || req.url.includes('?_ts=')) {
    if (serverHeadMode === 'fail') {
      res.sendDate = false;
      res.writeHead(503);
      res.end();
      return;
    }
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

async function setupPage(browser, baseUrl, initPayload) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  const externalFontRequests = [];
  const localFontResponses = [];
  page.on('pageerror', e => { if (!/ViewTransition opt-in disabled/i.test(e.message)) errors.push('pageerror: ' + e.message); });
  page.on('console', msg => { if (msg.type() === 'error') errors.push('console.error: ' + msg.text()); });
  page.on('request', req => {
    const url = req.url();
    if (/fonts\.(?:googleapis|gstatic)\.com/i.test(url)) externalFontRequests.push(url);
  });
  page.on('response', res => {
    const url = res.url();
    if (url.includes('/fonts/') && url.endsWith('.woff2')) localFontResponses.push({ url, status: res.status() });
  });
  await page.addInitScript(mockEnvironment, initPayload);
  await page.route('**/*', route =>
    /^(?:http:\/\/127\.0\.0\.1|blob:|data:)/.test(route.request().url())
      ? route.continue()
      : route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  return { page, errors, externalFontRequests, localFontResponses };
}

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'msedge' });
  const screenshotDir = process.env.CHECKIN_SCREENSHOT_DIR || '';
  if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true });

  try {
    // =========================================================================
    // PART 0: UNAUTHENTICATED DEEP-LINK REDIRECT -> LOGIN -> RETURN TO ACTIVITY
    // =========================================================================
    const deepLinkFixture = createBaseFixture();
    const { page: guestPage, errors: guestErrors } = await setupPage(browser, baseUrl, {
      data: deepLinkFixture,
      studentId: ''
    });
    await guestPage.goto(baseUrl + '/activity.html?id=checkin-ontime');
    await guestPage.waitForURL(/index\.html\?next=activity\.html%3Fid%3Dcheckin-ontime/);
    await guestPage.locator('#studentId').fill('66000001');
    await Promise.all([
      guestPage.waitForURL(/activity\.html\?id=checkin-ontime/),
      guestPage.locator('#btnLogin').click()
    ]);
    await guestPage.waitForSelector('#checkin-loc-btn-checkin-ontime');
    assert.deepEqual(guestErrors, [], 'Deep-link redirect errors: ' + guestErrors.join('\n'));
    await guestPage.close();

    // =========================================================================
    // PART 1: STUDENT HOME & MULTI-PAGE CHECK-IN FLOWS
    // =========================================================================
    const studentFixture = createBaseFixture();
    const {
      page: homePage,
      errors: homeErrors,
      externalFontRequests: homeExtFonts,
      localFontResponses: homeLocalFonts
    } = await setupPage(browser, baseUrl, {
      data: studentFixture,
      studentId: '66000001',
      studentName: 'สมชาย ใจดี'
    });

    await homePage.goto(baseUrl + '/index.html');
    await homePage.waitForFunction(() => Array.isArray(allTasks) && allTasks.length >= 4 && currentStudentId === '66000001');
    await homePage.evaluate(() => document.fonts && document.fonts.ready);

    // Verify Inter + IBM Plex Sans Thai local WOFF2 typography and zero external font CDN calls
    assert.deepEqual(homeExtFonts, [], 'Must make zero external font CDN requests');
    assert(homeLocalFonts.some(r => r.url.includes('inter-latin-wght-normal.woff2') && r.status === 200), 'Local Inter WOFF2 must load 200 OK');
    assert(homeLocalFonts.some(r => r.url.includes('ibm-plex-sans-thai-thai-400-normal.woff2') && r.status === 200), 'Local IBM Plex Sans Thai 400 WOFF2 must load 200 OK');
    assert(homeLocalFonts.some(r => r.url.includes('ibm-plex-sans-thai-thai-600-normal.woff2') && r.status === 200), 'Local IBM Plex Sans Thai 600 WOFF2 must load 200 OK');
    assert.equal(
      await homePage.locator('link[rel="preconnect"][href="https://firestore.googleapis.com"]').count(),
      1,
      'index.html must include preconnect for https://firestore.googleapis.com'
    );

    // Home card shows check-in tag & button
    const ontimeCard = homePage.locator('.task-card').filter({ hasText: 'เช็คชื่อเข้าเรียนสัปดาห์ที่ 5' });
    assert.equal(await ontimeCard.count(), 1, 'Check-in activity card must appear on home');
    assert((await ontimeCard.innerText()).includes('เช็คชื่อ →'), 'Home card button text must be เช็คชื่อ →');

    // Capture full-window home desktop (1280x800) & mobile (390x844) screenshots
    if (screenshotDir) {
      await homePage.setViewportSize({ width: 1280, height: 800 });
      await homePage.screenshot({ path: path.join(screenshotDir, 'home-desktop.png'), fullPage: true, animations: 'disabled' });
      await homePage.setViewportSize({ width: 390, height: 844 });
      await homePage.screenshot({ path: path.join(screenshotDir, 'home-mobile.png'), fullPage: true, animations: 'disabled' });
    }

    // Verify login slash-ID rejection & SDK fallback on index.html
    const loginEdgeRes = await homePage.evaluate(async () => {
      logout();
      const readsBeforeSlash = mockReads.length;
      document.getElementById('studentId').value = '66000001/extra';
      await checkStudent();
      const slashErr = document.getElementById('loginError').innerText;
      const readsAfterSlash = mockReads.length;
      DE06.storage.removeItem('de06_student_66000003');
      document.getElementById('studentId').value = '66000003';
      await checkStudent();
      return {
        slashErr,
        slashReads: readsAfterSlash - readsBeforeSlash,
        fallbackId: currentStudentId,
        fallbackName: currentStudentName
      };
    });
    assert(loginEdgeRes.slashErr.includes('ไม่พบรหัสนักศึกษา'), 'Slash ID must show not-found error, got: ' + loginEdgeRes.slashErr);
    assert.equal(loginEdgeRes.slashReads, 0, 'Slash ID must not query Firestore');
    assert.equal(loginEdgeRes.fallbackId, '66000003', 'SDK fallback must log in valid student');
    assert.equal(loginEdgeRes.fallbackName, 'วิชัย ตั้งใจ');

    // Click check-in card -> navigates cleanly to activity.html?id=checkin-ontime
    await Promise.all([
      homePage.waitForURL(/activity\.html\?id=checkin-ontime/),
      homePage.locator('.task-card').filter({ hasText: 'เช็คชื่อเข้าเรียนสัปดาห์ที่ 5' }).locator('button').click()
    ]);
    await homePage.waitForSelector('#checkin-loc-btn-checkin-ontime');
    assert.deepEqual(homeErrors, [], 'Home navigation errors: ' + homeErrors.join('\n'));
    await homePage.close();

    // Dedicated student activity page tests
    const {
      page: studentPage,
      errors: studentErrors,
      externalFontRequests: studentExtFonts
    } = await setupPage(browser, baseUrl, {
      data: createBaseFixture(),
      studentId: '66000001',
      studentName: 'สมชาย ใจดี'
    });

    await studentPage.goto(baseUrl + '/activity.html?id=checkin-ontime');
    await studentPage.waitForSelector('#checkin-loc-btn-checkin-ontime');
    await studentPage.evaluate(() => document.fonts && document.fonts.ready);
    assert.deepEqual(studentExtFonts, [], 'Activity page must make zero external font CDN requests');
    assert.equal(await studentPage.evaluate(() => mockListeners.size), 0, 'Check-in must not open any onSnapshot listeners');
    assert.equal(await studentPage.locator('#btn-checkin-submit-checkin-ontime').isDisabled(), true, 'Submit must start disabled');

    const hasCapture = await studentPage.locator('#checkin-file-checkin-ontime').evaluate(el => el.hasAttribute('capture'));
    assert.equal(hasCapture, false, 'File input must NOT have capture attribute');
    const studentFontFamily = await studentPage.locator('#dynamic-checkin-ontime .checkin-title').evaluate(el => getComputedStyle(el).fontFamily);
    assert(studentFontFamily.includes('Inter') && studentFontFamily.includes('IBM Plex Sans Thai'), 'Student check-in font-family must include Inter and IBM Plex Sans Thai, got: ' + studentFontFamily);
    assert.equal((await studentPage.locator('#dynamic-checkin-ontime').innerText()).includes('ความแม่นยำ'), false, 'Student check-in UI must not mention GPS accuracy');

    // 1A. Coarse GPS accuracy (250m > 100m) STILL passes when inside radius, without showing accuracy
    await studentPage.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.756331, longitude: 100.501765, accuracy: 250 } };
    });
    await studentPage.locator('#checkin-loc-btn-checkin-ontime').click();
    await studentPage.waitForFunction(() => document.getElementById('checkin-loc-status-checkin-ontime').textContent.includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));
    assert.equal((await studentPage.locator('#dynamic-checkin-ontime').innerText()).includes('ความแม่นยำ'), false, 'Student check-in meter must not display GPS accuracy');
    assert.equal(await studentPage.locator('#checkin-step-1-checkin-ontime').evaluate(el => el.classList.contains('is-complete')), true);
    assert.equal(await studentPage.locator('#btn-checkin-submit-checkin-ontime').isDisabled(), true);

    // 1B. Outside radius (~350m away) -> rejected, distance error shown, submit locked
    await studentPage.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.759500, longitude: 100.501765, accuracy: 15 } };
    });
    await studentPage.locator('#checkin-loc-btn-checkin-ontime').click();
    await studentPage.waitForFunction(() => document.getElementById('checkin-loc-status-checkin-ontime').textContent.includes('อยู่นอกพื้นที่เช็คชื่อ'));
    assert.equal((await studentPage.locator('#dynamic-checkin-ontime').innerText()).includes('ความแม่นยำ'), false);
    assert.equal(await studentPage.locator('#checkin-step-1-checkin-ontime').evaluate(el => el.classList.contains('is-complete')), false);
    assert.equal(await studentPage.locator('#btn-checkin-submit-checkin-ontime').isDisabled(), true);

    // 1C. Inside radius (coarse accuracy 142.4m) + photo -> ready & check-in succeeds (ONTIME)
    await studentPage.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.756420, longitude: 100.501810, accuracy: 142.4 } };
    });
    await studentPage.locator('#checkin-loc-btn-checkin-ontime').click();
    await studentPage.waitForFunction(() => document.getElementById('checkin-loc-status-checkin-ontime').textContent.includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));

    // Empty file.type === '' with .jpg filename succeeds; corrupt JPEG shows clear recovery error
    const photoEdgeRes = await studentPage.evaluate(async b64 => {
      const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const emptyMimeJpg = new File([bin], 'camera_photo.jpg', { type: '' });
      await handleCheckinPhotoSelect('checkin-ontime', { files: [emptyMimeJpg], value: 'C:\\fakepath\\camera_photo.jpg' });
      const emptyMimeOk = !!(checkinState['checkin-ontime'] && checkinState['checkin-ontime'].photo && checkinState['checkin-ontime'].photo.dataUrl.startsWith('data:image/jpeg;base64,'));
      const corruptJpg = new File([new TextEncoder().encode('corrupt-bytes')], 'broken.jpg', { type: 'image/jpeg' });
      await handleCheckinPhotoSelect('checkin-ontime', { files: [corruptJpg], value: 'C:\\fakepath\\broken.jpg' });
      const corruptMsg = document.getElementById('checkin-photo-msg-checkin-ontime').textContent || '';
      const corruptCleared = !(checkinState['checkin-ontime'] && checkinState['checkin-ontime'].photo);
      return { emptyMimeOk, corruptMsg, corruptCleared };
    }, SAMPLE_DATA_URL.replace(/^data:image\/jpeg;base64,/, ''));
    assert.equal(photoEdgeRes.emptyMimeOk, true, 'Empty file.type with .jpg extension must succeed');
    assert(photoEdgeRes.corruptMsg.includes('ไม่สามารถอ่านไฟล์ภาพ'), 'Corrupt image must show clear recovery error');
    assert.equal(photoEdgeRes.corruptCleared, true);

    // Attach real portrait JPEG image -> verify Canvas compression <= 800px & natural aspect ratio
    await studentPage.locator('#checkin-file-checkin-ontime').setInputFiles(SAMPLE_IMAGE_PATH);
    await studentPage.waitForFunction(() => {
      const box = document.getElementById('checkin-photo-preview-box-checkin-ontime');
      return box && getComputedStyle(box).display !== 'none';
    });
    const photoMeta = await studentPage.evaluate(() => {
      const img = document.getElementById('checkin-photo-preview-checkin-ontime');
      const rect = img.getBoundingClientRect();
      const st = checkinState['checkin-ontime'] && checkinState['checkin-ontime'].photo;
      return {
        dataUrlPrefix: st ? st.dataUrl.slice(0, 23) : '',
        width: st ? st.width : 0,
        height: st ? st.height : 0,
        renderedRatio: rect.height ? rect.width / rect.height : 0,
        naturalRatio: st && st.height ? st.width / st.height : 0
      };
    });
    assert.equal(photoMeta.dataUrlPrefix, 'data:image/jpeg;base64,');
    assert(Math.max(photoMeta.width, photoMeta.height) <= 800);
    assert(Math.abs(photoMeta.renderedRatio - photoMeta.naturalRatio) < 0.05);
    assert(Math.abs(photoMeta.naturalRatio - 1) > 0.1);
    assert.equal(await studentPage.locator('#btn-checkin-submit-checkin-ontime').isDisabled(), false);

    // Capture full-window desktop (1280x800) & mobile (390x844) activity check-in screenshots
    if (screenshotDir) {
      await studentPage.setViewportSize({ width: 1280, height: 800 });
      await studentPage.screenshot({ path: path.join(screenshotDir, 'activity-checkin-desktop.png'), fullPage: true, animations: 'disabled' });
      await studentPage.setViewportSize({ width: 390, height: 844 });
      await studentPage.screenshot({ path: path.join(screenshotDir, 'activity-checkin-mobile.png'), fullPage: true, animations: 'disabled' });
    }

    // Responsive check across all required widths (320-2560px) + >= 44px touch targets
    for (const width of [320, 375, 390, 414, 768, 1024, 1440, 2560]) {
      await studentPage.setViewportSize({ width, height: 900 });
      const overflow = await studentPage.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.equal(overflow, false, `Student check-in flow overflow at ${width}px`);
      const btnHeights = await studentPage.locator('#dynamic-checkin-ontime .checkin-action-btn, #dynamic-checkin-ontime .checkin-upload-label, #dynamic-checkin-ontime .checkin-submit-btn').evaluateAll(els => els.map(e => e.getBoundingClientRect().height));
      assert(btnHeights.every(h => h >= 44), `Student check-in touch targets < 44px at ${width}px`);
    }

    // Submit ONTIME check-in
    await studentPage.setViewportSize({ width: 1280, height: 800 });
    await studentPage.locator('#btn-checkin-submit-checkin-ontime').click();
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-ontime').textContent.includes('เช็คชื่อเรียบร้อยแล้ว'));
    const ontimeText = await studentPage.locator('#checkin-box-checkin-ontime').innerText();
    assert(ontimeText.includes('ตรงเวลา'));
    assert.equal(ontimeText.includes('ความแม่นยำ'), false);

    const ontimeDocs = await studentPage.evaluate(() => ({
      rec: mockData.checkins['checkin-ontime_66000001'],
      photo: mockData.checkin_photos['checkin-ontime_66000001'],
      devices: Object.values(mockData.checkin_devices || {}),
      deviceId: DE06.storage.getItem('de06_device_id'),
      localLock: DE06.storage.getItem('de06_checkin_checkin-ontime')
    }));
    assert.equal(ontimeDocs.rec.status, 'ontime');
    assert.equal(ontimeDocs.rec.isManual, false);
    assert.equal(ontimeDocs.rec.formType, 'checkin');
    assert.equal(ontimeDocs.rec.accuracy, 142.4);
    assert(ontimeDocs.photo && ontimeDocs.photo.imageUrl.startsWith('data:image/jpeg;base64,'));
    assert.equal(ontimeDocs.devices.length, 1);
    assert.equal(ontimeDocs.localLock, '66000001');

    // 1D. Duplicate check-in by same student rejected with zero extra writes
    const writesBeforeDup = await studentPage.evaluate(() => mockWrites.length);
    await studentPage.evaluate(async () => {
      checkinState['checkin-ontime'] = {
        studentId: '66000001',
        location: { lat: 13.756331, lng: 100.501765, accuracy: 15, distance: 5, fetchedAt: DE06.time.now() },
        photo: { dataUrl: 'data:image/jpeg;base64,AAAA', width: 100, height: 100 },
        locating: false,
        submitting: false
      };
      await submitCheckin('checkin-ontime');
    });
    assert.equal(await studentPage.evaluate(() => mockWrites.length), writesBeforeDup, 'Duplicate check-in must not write');

    // 1E. Second student on same device -> blocked by localStorage AND Firestore tx; stale lock clears after admin cancel
    const deviceIdBeforeSwitch = await studentPage.evaluate(() => DE06.storage.getItem('de06_device_id'));
    await studentPage.evaluate(async () => {
      currentStudentId = '66000002';
      currentStudentName = 'สมหญิง รักเรียน';
      await initCheckinSection(allTasks.find(t => t.id === 'checkin-ontime'));
    });
    assert.equal(await studentPage.evaluate(() => DE06.storage.getItem('de06_device_id')), deviceIdBeforeSwitch);
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-ontime').textContent.includes('อุปกรณ์นี้ถูกใช้เช็คชื่อรอบนี้แล้ว'));

    // Clear per-activity localStorage key -> Firestore tx still blocks second student
    const writesBeforeDevLock = await studentPage.evaluate(() => mockWrites.length);
    await studentPage.evaluate(async () => {
      DE06.storage.removeItem('de06_checkin_checkin-ontime');
      await initCheckinSection(allTasks.find(t => t.id === 'checkin-ontime'));
    });
    await studentPage.waitForSelector('#checkin-loc-btn-checkin-ontime');
    await studentPage.locator('#checkin-loc-btn-checkin-ontime').click();
    await studentPage.waitForFunction(() => document.getElementById('checkin-loc-status-checkin-ontime').textContent.includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));
    await studentPage.locator('#checkin-file-checkin-ontime').setInputFiles(SAMPLE_IMAGE_PATH);
    await studentPage.waitForFunction(() => !document.getElementById('btn-checkin-submit-checkin-ontime').disabled);
    await studentPage.locator('#btn-checkin-submit-checkin-ontime').click();
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-ontime').textContent.includes('อุปกรณ์นี้ถูกใช้เช็คชื่อรอบนี้แล้ว'));
    assert.equal(await studentPage.evaluate(() => mockWrites.length), writesBeforeDevLock);

    // Simulate admin cancel deleting checkin_devices -> stale localStorage clears automatically for Student B
    await studentPage.evaluate(async () => {
      DE06.storage.setItem('de06_checkin_checkin-ontime', '66000001');
      mockData.checkin_devices = {};
      await initCheckinSection(allTasks.find(t => t.id === 'checkin-ontime'));
    });
    await studentPage.waitForSelector('#checkin-loc-btn-checkin-ontime');
    assert.equal(await studentPage.evaluate(() => DE06.storage.getItem('de06_checkin_checkin-ontime')), null);

    // 1F. 2 Mbps simulated throttling showing skeleton & aria-busy transition
    const cdp = await studentPage.context().newCDPSession(studentPage);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: 250000,
      uploadThroughput: 250000
    });
    await studentPage.evaluate(() => {
      window.mockDelay = 300;
      window.pendingCheckinInit = initCheckinSection(allTasks.find(t => t.id === 'checkin-ontime'));
    });
    assert.equal(await studentPage.locator('#checkin-box-checkin-ontime').getAttribute('aria-busy'), 'true');
    assert.equal(await studentPage.locator('#checkin-box-checkin-ontime .checkin-skeleton').count(), 1);
    await studentPage.evaluate(async () => { await window.pendingCheckinInit; window.mockDelay = 0; });
    assert.equal(await studentPage.locator('#checkin-box-checkin-ontime').getAttribute('aria-busy'), 'false');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

    // 1G. Reload (F5) directly on activity.html?id=checkin-ontime stays on activity.html?id=checkin-ontime
    await studentPage.reload();
    await studentPage.waitForSelector('#dynamic-checkin-ontime.active');
    assert(studentPage.url().includes('activity.html?id=checkin-ontime'));

    // 1H. Late, Before (with retry button), Closed, and Half-missing coords pages
    await studentPage.goto(baseUrl + '/activity.html?id=checkin-late');
    await studentPage.waitForSelector('#checkin-loc-btn-checkin-late');
    await studentPage.locator('#checkin-loc-btn-checkin-late').click();
    await studentPage.waitForFunction(() => document.getElementById('checkin-loc-status-checkin-late').textContent.includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));
    await studentPage.locator('#checkin-file-checkin-late').setInputFiles(SAMPLE_IMAGE_PATH);
    await studentPage.waitForFunction(() => !document.getElementById('btn-checkin-submit-checkin-late').disabled);
    await studentPage.locator('#btn-checkin-submit-checkin-late').click();
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-late').textContent.includes('มาสาย'));
    assert.equal(await studentPage.evaluate(() => mockData.checkins['checkin-late_66000001'].status), 'late');

    await studentPage.goto(baseUrl + '/activity.html?id=checkin-before');
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-before').textContent.includes('ยังไม่ถึงเวลาเปิดรับเช็คชื่อ'));
    assert.equal(await studentPage.locator('#checkin-box-checkin-before').getByRole('button', { name: 'ตรวจสอบเวลาอีกครั้ง', exact: true }).count(), 1);

    await studentPage.goto(baseUrl + '/activity.html?id=checkin-closed');
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-closed').textContent.includes('ปิดรับเช็คชื่อแล้ว'));

    await studentPage.goto(baseUrl + '/activity.html?id=checkin-halfcoord');
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-halfcoord').textContent.includes('ยังไม่ได้ตั้งค่าพิกัดจุดเช็คชื่อ'));

    assert.deepEqual(studentErrors, [], 'Student check-in errors: ' + studentErrors.join('\n'));
    assert.deepEqual(await studentPage.evaluate(() => window.unhandledErrors), [], 'Student unhandled rejections');
    await studentPage.close();

    // =========================================================================
    // PART 1.5: GLOBAL SERVER TIME (DE06.time) CLOCK-SPOOFING & FAIL-CLOSED TESTS
    // =========================================================================
    // Case A: Server time BEFORE checkinStart (07:30 +07:00), client Date.now() spoofed +2h ahead (09:30 +07:00) -> MUST stay blocked!
    serverHeadMode = 'fixed';
    serverFixedDateMs = Date.parse('2026-09-12T07:30:00+07:00');
    {
      const { page: p, errors: errs } = await setupPage(browser, baseUrl, {
        data: createBaseFixture(),
        studentId: '66000001',
        studentName: 'สมชาย ใจดี',
        spoofClientMs: Date.parse('2026-09-12T09:30:00+07:00')
      });
      await p.goto(baseUrl + '/activity.html?id=checkin-clock');
      await p.waitForFunction(() => document.getElementById('checkin-box-checkin-clock') && document.getElementById('checkin-box-checkin-clock').textContent.includes('ยังไม่ถึงเวลาเปิดรับเช็คชื่อ'));
      assert.equal(await p.locator('#checkin-loc-btn-checkin-clock').count(), 0, 'Client +2h spoof must NOT open a before-window check-in');
      assert.deepEqual(errs, []);
      await p.close();
    }

    // Case B: Server time AFTER endDate (10:30 +07:00), client Date.now() spoofed -2h behind (08:30 +07:00) -> MUST stay closed!
    serverHeadMode = 'fixed';
    serverFixedDateMs = Date.parse('2026-09-12T10:30:00+07:00');
    {
      const { page: p, errors: errs } = await setupPage(browser, baseUrl, {
        data: createBaseFixture(),
        studentId: '66000001',
        studentName: 'สมชาย ใจดี',
        spoofClientMs: Date.parse('2026-09-12T08:30:00+07:00')
      });
      await p.goto(baseUrl + '/activity.html?id=checkin-clock');
      await p.waitForFunction(() => document.getElementById('checkin-box-checkin-clock') && document.getElementById('checkin-box-checkin-clock').textContent.includes('ปิดรับเช็คชื่อแล้ว'));
      assert.equal(await p.locator('#checkin-loc-btn-checkin-clock').count(), 0, 'Client -2h spoof must NOT reopen a closed check-in');
      assert.deepEqual(errs, []);
      await p.close();
    }

    // Case C: Server time LATE (08:45 +07:00 > 08:30), client Date.now() spoofed -30m early (08:15 +07:00) -> MUST record 'late'!
    serverHeadMode = 'fixed';
    serverFixedDateMs = Date.parse('2026-09-12T08:45:00+07:00');
    {
      const { page: p, errors: errs } = await setupPage(browser, baseUrl, {
        data: createBaseFixture(),
        studentId: '66000001',
        studentName: 'สมชาย ใจดี',
        spoofClientMs: Date.parse('2026-09-12T08:15:00+07:00')
      });
      await p.goto(baseUrl + '/activity.html?id=checkin-clock');
      await p.waitForSelector('#checkin-loc-btn-checkin-clock');
      await p.locator('#checkin-loc-btn-checkin-clock').click();
      await p.waitForFunction(() => document.getElementById('checkin-loc-status-checkin-clock').textContent.includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));
      await p.locator('#checkin-file-checkin-clock').setInputFiles(SAMPLE_IMAGE_PATH);
      await p.waitForFunction(() => !document.getElementById('btn-checkin-submit-checkin-clock').disabled);
      await p.locator('#btn-checkin-submit-checkin-clock').click();
      await p.waitForFunction(() => document.getElementById('checkin-box-checkin-clock').textContent.includes('มาสาย'));
      assert.equal(await p.evaluate(() => mockData.checkins['checkin-clock_66000001'].status), 'late', 'Rolling back client clock must NOT dodge late status');
      assert.deepEqual(errs, []);
      await p.close();
    }

    // Case D: Server HEAD sync fails -> MUST fail closed with clear Thai server-time error!
    serverHeadMode = 'fail';
    {
      const { page: p } = await setupPage(browser, baseUrl, {
        data: createBaseFixture(),
        studentId: '66000001',
        studentName: 'สมชาย ใจดี'
      });
      await p.goto(baseUrl + '/activity.html?id=checkin-clock');
      await p.waitForFunction(() => document.body.innerText.includes('ไม่สามารถยืนยันเวลากลางจากเซิร์ฟเวอร์ได้'));
      assert.equal(await p.locator('#checkin-loc-btn-checkin-clock').count(), 0, 'Failed server time sync must fail closed');
      assert.equal(await p.getByRole('button', { name: 'ลองใหม่', exact: true }).count() >= 1, true);
      await p.close();
    }
    serverHeadMode = 'real';

    // =========================================================================
    // PART 2: ADMIN CHECK-IN ACTIVITY CREATION, RESPONSES, MANUAL, PHOTO, CSV
    // =========================================================================
    const adminFixture = createBaseFixture();
    adminFixture.checkins = {
      'checkin-ontime_66000001': {
        activityId: 'checkin-ontime',
        activityTitle: 'เช็คชื่อเข้าเรียนสัปดาห์ที่ 5',
        studentId: '66000001',
        studentName: 'สมชาย ใจดี',
        status: 'ontime',
        lat: 13.75642,
        lng: 100.50181,
        accuracy: 18,
        distance: 11.2,
        deviceId: 'dev-111',
        isManual: false,
        manualBy: '',
        checkedAt: '11/12/2569 08:45:10',
        timestamp: '2026-12-11T08:45:10Z',
        formType: 'checkin'
      },
      'checkin-ontime_66000002': {
        activityId: 'checkin-ontime',
        activityTitle: 'เช็คชื่อเข้าเรียนสัปดาห์ที่ 5',
        studentId: '66000002',
        studentName: 'สมหญิง รักเรียน',
        status: 'late',
        lat: 13.75650,
        lng: 100.50190,
        accuracy: 24.5,
        distance: 23.8,
        deviceId: 'dev-222',
        isManual: false,
        manualBy: '',
        checkedAt: '11/12/2569 09:15:42',
        timestamp: '2026-12-11T09:15:42Z',
        formType: 'checkin'
      }
    };
    adminFixture.checkin_photos = {
      'checkin-ontime_66000001': {
        activityId: 'checkin-ontime',
        studentId: '66000001',
        imageUrl: SAMPLE_DATA_URL,
        imageWidth: 590,
        imageHeight: 800
      }
    };
    adminFixture.checkin_devices = {
      'checkin-ontime_dev-111': { activityId: 'checkin-ontime', studentId: '66000001', deviceId: 'dev-111' },
      'checkin-ontime_dev-222': { activityId: 'checkin-ontime', studentId: '66000002', deviceId: 'dev-222' }
    };

    const { page: adminPage, errors: adminErrors, externalFontRequests: adminExtFonts } = await setupPage(browser, baseUrl, {
      data: adminFixture,
      studentId: ''
    });

    await adminPage.goto(baseUrl + '/admin.html');
    await adminPage.evaluate(() => document.fonts && document.fonts.ready);
    assert.deepEqual(adminExtFonts, [], 'Admin must make zero external font CDN requests');
    const adminFontFamily = await adminPage.evaluate(() => getComputedStyle(document.body).fontFamily);
    assert(adminFontFamily.includes('Inter') && adminFontFamily.includes('IBM Plex Sans Thai'));
    await adminPage.locator('#adminLoginInput').fill('fixture-master');
    await adminPage.locator('#adminLoginInput').press('Enter');
    await adminPage.waitForFunction(() => isAdminAuthenticated && appActivities.length === 6);

    // 2A. Create new check-in activity via modal chooser
    await adminPage.getByRole('button', { name: 'เพิ่มกิจกรรม', exact: true }).click();
    await adminPage.locator(`#activityTypeDialog button[onclick="chooseActivityType('checkin')"]`).click();
    const newIdx = await adminPage.evaluate(() => appActivities.length - 1);
    const editor = adminPage.locator('#activity-card-' + newIdx);
    await editor.locator('.activity-title-input').fill('เช็คชื่อรอบทดสอบแอดมิน');

    // Unsaved draft activity excluded from #responseActivitySelect
    const draftInDropdown = await adminPage.evaluate(idx => {
      const draftId = appActivities[idx].id;
      return Array.from(document.getElementById('responseActivitySelect').options).some(o => o.value === draftId);
    }, newIdx);
    assert.equal(draftInDropdown, false);

    // Short link error handling & full Google Maps link parsing
    await editor.locator('#checkin-parse-input-' + newIdx).fill('https://maps.app.goo.gl/shortlink123');
    await editor.locator('#checkin-parse-input-' + newIdx).dispatchEvent('change');
    assert((await editor.locator('#checkin-geo-msg-' + newIdx).innerText()).includes('ลิงก์ย่อ'));

    const fullMapsUrl = 'https://www.google.com/maps/place/Test/@13.7500,100.5000,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d13.756331!4d100.501765';
    await editor.locator('#checkin-parse-input-' + newIdx).fill(fullMapsUrl);
    await editor.locator('#checkin-parse-input-' + newIdx).dispatchEvent('change');
    assert.equal(await editor.locator('#checkin-lat-' + newIdx).inputValue(), '13.756331');
    assert.equal(await editor.locator('#checkin-lng-' + newIdx).inputValue(), '100.501765');

    // Use current location button
    await adminPage.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.7601234, longitude: 100.5105678, accuracy: 12 } };
    });
    await editor.getByRole('button', { name: 'ใช้ตำแหน่งปัจจุบัน', exact: true }).click();
    await adminPage.waitForFunction(idx => document.getElementById('checkin-lat-' + idx).value === '13.760123', newIdx);
    assert.equal(await editor.locator('#checkin-lng-' + newIdx).inputValue(), '100.510568');

    // Reject checkinStart === endDate
    await editor.locator('#checkin-place-' + newIdx).fill('ลานกิจกรรม DE 06');
    await editor.locator('#checkin-radius-' + newIdx).fill('150');
    await editor.locator('#checkin-accuracy-' + newIdx).fill('80');
    // Fix fixture half-coord activity first so validation tests the newly created activity's time rule
    await adminPage.evaluate(() => {
      const hc = appActivities.find(a => a.id === 'checkin-halfcoord');
      if (hc) { hc.checkinLat = 13.756331; hc.checkinLng = 100.501765; }
    });
    const zeroDurRejected = await adminPage.evaluate(async idx => {
      const origErr = console.error;
      console.error = () => {};
      const writesBefore = mockWrites.length;
      appActivities[idx].checkinStart = '2026-12-20T09:00';
      appActivities[idx].endDate = '2026-12-20T09:00';
      try { await saveAllChanges(); } finally { console.error = origErr; }
      const msg = document.getElementById('globalMsg').textContent || '';
      const writesAfter = mockWrites.length;
      appActivities[idx].checkinStart = '';
      appActivities[idx].endDate = '';
      return { rejected: writesAfter === writesBefore && msg.includes('น้อยกว่าเวลาปิด'), msg };
    }, newIdx);
    assert.equal(zeroDurRejected.rejected, true, 'checkinStart === endDate must be rejected');

    await adminPage.evaluate(() => saveAllChanges());
    await adminPage.waitForFunction(() => document.getElementById('globalMsg').textContent.includes('สำเร็จ'));

    // 2B. Responses summary, lazy photo load, search, rapid manual, stale overwrite protection, CSV, cancel
    await adminPage.setViewportSize({ width: 1440, height: 900 });
    await adminPage.evaluate(() => switchTab('tab-responses'));
    const readsBeforeResp = await adminPage.evaluate(() => mockReads.length);
    await adminPage.locator('#responseActivitySelect').selectOption('checkin-ontime');
    await adminPage.waitForSelector('.checkin-summary-grid');

    const readsDuringResp = await adminPage.evaluate(start => mockReads.slice(start), readsBeforeResp);
    assert.equal(readsDuringResp.some(r => r.startsWith('checkin_photos')), false, 'checkin_photos must NOT load until ดูรูป is clicked');

    // Lazy photo modal (data: URL omits broken target="_blank" link!)
    const readsBeforePhoto = await adminPage.evaluate(() => mockReads.length);
    await adminPage.locator('#checkinCheckedContainer tr', { hasText: '66000001' }).getByRole('button', { name: 'ดูรูป', exact: true }).click();
    await adminPage.waitForFunction(() => {
      const modal = document.getElementById('imagePreviewModal');
      return modal && getComputedStyle(modal).display !== 'none' && modal.querySelector('img');
    });
    const photoReads = await adminPage.evaluate(start => mockReads.slice(start), readsBeforePhoto);
    assert(photoReads.includes('checkin_photos/checkin-ontime_66000001'));
    assert.equal(await adminPage.locator('#imageModalBody a').count(), 0, 'data: URL photo modal must omit broken target="_blank" link');
    await adminPage.evaluate(() => closeImageModal());

    // Rapid concurrent ontime + late manual check-in executes only once
    const auditBeforeRapid = await adminPage.evaluate(() => Object.keys(mockData.admin_audit_logs || {}).length);
    await adminPage.evaluate(async () => {
      mockDelay = 40;
      await Promise.all([
        manualCheckinStudent('checkin-ontime', '66000003', 'วิชัย ตั้งใจ', 'ontime'),
        manualCheckinStudent('checkin-ontime', '66000003', 'วิชัย ตั้งใจ', 'late')
      ]);
      mockDelay = 0;
    });
    await adminPage.waitForFunction(() => document.querySelector('.checkin-summary-card.is-ontime .checkin-summary-value').textContent.trim().startsWith('2'));
    assert.equal((await adminPage.evaluate(() => Object.keys(mockData.admin_audit_logs || {}).length)) - auditBeforeRapid, 1);

    // Stale manual check-in must NOT overwrite real GPS+photo check-in
    const staleManualResult = await adminPage.evaluate(async () => {
      mockData.checkins['checkin-ontime_66000004'] = {
        activityId: 'checkin-ontime', activityTitle: 'เช็คชื่อเข้าเรียนสัปดาห์ที่ 5',
        studentId: '66000004', studentName: 'นภา สดใส', status: 'ontime',
        lat: 13.7564, lng: 100.5018, accuracy: 15, distance: 8.5, deviceId: 'dev-444',
        isManual: false, manualBy: '', checkedAt: '11/12/2569 08:50:00',
        timestamp: '2026-12-11T08:50:00Z', formType: 'checkin'
      };
      mockData.checkin_photos['checkin-ontime_66000004'] = { activityId: 'checkin-ontime', studentId: '66000004', imageUrl: 'data:image/jpeg;base64,REAL' };
      mockData.checkin_devices['checkin-ontime_dev-444'] = { activityId: 'checkin-ontime', studentId: '66000004', deviceId: 'dev-444' };
      let capturedToast = '';
      const origToast = window.showGlobalToast;
      window.showGlobalToast = (msg, tone) => { capturedToast = String(msg); return origToast(msg, tone); };
      try { await manualCheckinStudent('checkin-ontime', '66000004', 'นภา สดใส', 'late'); } finally { window.showGlobalToast = origToast; }
      const rec = mockData.checkins['checkin-ontime_66000004'];
      const kept = { toast: capturedToast, isManual: rec.isManual, status: rec.status, lat: rec.lat, deviceId: rec.deviceId };
      delete mockData.checkins['checkin-ontime_66000004'];
      delete mockData.checkin_photos['checkin-ontime_66000004'];
      delete mockData.checkin_devices['checkin-ontime_dev-444'];
      DE06.invalidate('admin:responses:');
      await displaySelectedActivityResponses();
      return kept;
    });
    assert(staleManualResult.toast.includes('นักศึกษาคนนี้เช็คชื่อไปแล้ว'));
    assert.equal(staleManualResult.isManual, false);
    assert.equal(staleManualResult.status, 'ontime');

    // CSV export verification
    const exportedCsv = await adminPage.evaluate(() => {
      let captured = null;
      const orig = window.exportArrayToCSV;
      window.exportArrayToCSV = (filename, headers, rows) => { captured = { filename, headers, rows }; };
      try { exportCurrentResponsesToCSV(); } finally { window.exportArrayToCSV = orig; }
      return captured;
    });
    assert.equal(exportedCsv.rows.length, 4);
    assert.deepEqual(exportedCsv.headers, ['รหัสนักศึกษา', 'ชื่อ', 'สถานะ', 'เวลา', 'ระยะ ม.', 'ความแม่นยำ ม.', 'Lat', 'Lng', 'วิธีเช็คชื่อ']);

    // Cancel check-in
    await adminPage.locator('#checkinCheckedContainer tr', { hasText: '66000001' }).getByRole('button', { name: 'ยกเลิก', exact: true }).click();
    await adminPage.waitForFunction(() => document.querySelector('.checkin-summary-card.is-absent .checkin-summary-value').textContent.trim().startsWith('2'));
    assert.equal(await adminPage.evaluate(() => !!mockData.checkins['checkin-ontime_66000001']), false);
    assert.equal(await adminPage.evaluate(() => !!mockData.checkin_photos['checkin-ontime_66000001']), false);
    assert.equal(await adminPage.evaluate(() => !!mockData.checkin_devices['checkin-ontime_dev-111']), false);

    assert.deepEqual(adminErrors, [], 'Admin check-in errors: ' + adminErrors.join('\n'));
    await adminPage.close();

    // =========================================================================
    // PART 3: PERMISSION-DENIED FALLBACK TO dynamic_submissions (activity.html + history.html + admin.html)
    // =========================================================================
    const deniedList = ['checkins', 'checkin_photos', 'checkin_devices'];
    const fbFixture = createBaseFixture();
    fbFixture.dynamic_submissions = {
      'form-real-1': {
        activityId: 'form-1',
        activityTitle: 'แบบสอบถามทั่วไป',
        studentId: '66000001',
        formData: { 'หัวข้อ': 'คำตอบจริง' },
        timestamp: { seconds: 1796950000 }
      }
    };

    const { page: fbStudent, errors: fbStudentErrors } = await setupPage(browser, baseUrl, {
      data: fbFixture,
      studentId: '66000001',
      studentName: 'สมชาย ใจดี',
      deniedCollections: deniedList
    });
    await fbStudent.goto(baseUrl + '/activity.html?id=checkin-ontime');
    await fbStudent.waitForSelector('#checkin-loc-btn-checkin-ontime');
    assert(!(await fbStudent.locator('#checkin-box-checkin-ontime').innerText()).includes('ตรวจสอบการเชื่อมต่ออินเทอร์เน็ต'));

    await fbStudent.locator('#checkin-loc-btn-checkin-ontime').click();
    await fbStudent.waitForFunction(() => document.getElementById('checkin-loc-status-checkin-ontime').textContent.includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));
    await fbStudent.locator('#checkin-file-checkin-ontime').setInputFiles(SAMPLE_IMAGE_PATH);
    await fbStudent.waitForFunction(() => !document.getElementById('btn-checkin-submit-checkin-ontime').disabled);
    await fbStudent.locator('#btn-checkin-submit-checkin-ontime').click();
    await fbStudent.waitForFunction(() => document.getElementById('checkin-box-checkin-ontime').textContent.includes('เช็คชื่อเรียบร้อยแล้ว'));

    const fbSaved = await fbStudent.evaluate(() => {
      const devId = DE06.storage.getItem('de06_device_id');
      return {
        devId,
        rec: mockData.dynamic_submissions['checkin-ontime_66000001'],
        photo: mockData.dynamic_submissions['checkin_photo_checkin-ontime_66000001'],
        dev: mockData.dynamic_submissions['checkin_device_checkin-ontime_' + devId],
        sharedDb: mockData
      };
    });
    assert.equal(fbSaved.rec.formType, 'checkin');
    assert.equal('studentId' in fbSaved.photo, false);
    assert.equal('studentId' in fbSaved.dev, false);
    assert.deepEqual(fbStudentErrors, []);
    await fbStudent.close();

    // Verify history.html ignores checkin / checkin_photo / checkin_device fallback docs
    const { page: fbHistory, errors: fbHistErrors } = await setupPage(browser, baseUrl, {
      data: fbSaved.sharedDb,
      studentId: '66000001',
      studentName: 'สมชาย ใจดี',
      deniedCollections: deniedList
    });
    await fbHistory.goto(baseUrl + '/history.html');
    await fbHistory.waitForFunction(() => document.getElementById('booking-details-content').getAttribute('aria-busy') === 'false' && usageHistory.rows.length === 1);
    assert(await fbHistory.evaluate(() => usageHistory.rows[0].title.includes('แบบสอบถามทั่วไป')));
    assert.deepEqual(fbHistErrors, []);
    await fbHistory.close();

    // Admin responses under permission-denied reading/writing dynamic_submissions
    const { page: fbAdmin, errors: fbAdminErrors } = await setupPage(browser, baseUrl, {
      data: fbSaved.sharedDb,
      studentId: '',
      deniedCollections: deniedList
    });
    await fbAdmin.goto(baseUrl + '/admin.html');
    await fbAdmin.locator('#adminLoginInput').fill('fixture-master');
    await fbAdmin.locator('#adminLoginInput').press('Enter');
    await fbAdmin.waitForFunction(() => isAdminAuthenticated && appActivities.length === 6);
    await fbAdmin.evaluate(() => switchTab('tab-responses'));
    await fbAdmin.locator('#responseActivitySelect').selectOption('checkin-ontime');
    await fbAdmin.waitForSelector('.checkin-summary-grid');
    await fbAdmin.locator('#checkinCheckedContainer tr', { hasText: '66000001' }).getByRole('button', { name: 'ดูรูป', exact: true }).click();
    await fbAdmin.waitForFunction(() => {
      const modal = document.getElementById('imagePreviewModal');
      return modal && getComputedStyle(modal).display !== 'none' && modal.querySelector('img');
    });
    await fbAdmin.evaluate(() => closeImageModal());
    await fbAdmin.locator('#checkinAbsentContainer tr', { hasText: '66000003' }).getByRole('button', { name: 'เช็คชื่อ มาสาย', exact: true }).click();
    await fbAdmin.waitForFunction(() => document.querySelector('.checkin-summary-card.is-late .checkin-summary-value').textContent.trim().startsWith('1'));
    await fbAdmin.locator('#checkinCheckedContainer tr', { hasText: '66000001' }).getByRole('button', { name: 'ยกเลิก', exact: true }).click();
    await fbAdmin.waitForFunction(() => document.querySelector('.checkin-summary-card.is-ontime .checkin-summary-value').textContent.trim().startsWith('0'));
    assert.deepEqual(fbAdminErrors, []);
    await fbAdmin.close();

    // =========================================================================
    // PART 4: lookupStudentFast REST FAST-PATH (js/page-home.js)
    // =========================================================================
    const pageHomeSrc = fs.readFileSync(path.join(root, 'js', 'page-home.js'), 'utf8');
    const fastFnStart = pageHomeSrc.indexOf('async function lookupStudentFast(id)');
    const fastFnEnd = pageHomeSrc.indexOf('async function checkStudent()');
    assert(fastFnStart >= 0 && fastFnEnd > fastFnStart, 'lookupStudentFast must exist in js/page-home.js');
    const fastFnSrc = pageHomeSrc.slice(fastFnStart, fastFnEnd);

    let fetchStub = async () => ({ status: 500 });
    let fetchCalls = 0;
    const vmCtx = vm.createContext({
      navigator: { onLine: true },
      location: { protocol: 'https:' },
      db: { app: { options: { projectId: 'de06-test' } } },
      AbortController,
      setTimeout,
      clearTimeout,
      encodeURIComponent,
      fetch: async (url, opts) => { fetchCalls++; return fetchStub(url, opts); }
    });
    vm.runInContext(fastFnSrc + '\nthis.lookupStudentFast = lookupStudentFast;', vmCtx);

    fetchStub = async url => {
      assert(url.includes('/projects/de06-test/databases/(default)/documents/students/66000001?mask.fieldPaths=name'));
      return { status: 200, json: async () => ({ fields: { name: { stringValue: 'สมชาย ใจดี' } } }) };
    };
    assert.deepEqual(await vmCtx.lookupStudentFast('66000001'), { found: true, name: 'สมชาย ใจดี' });
    fetchStub = async () => ({ status: 404 });
    assert.deepEqual(await vmCtx.lookupStudentFast('99999999'), { found: false });
    fetchStub = async () => ({ status: 500 });
    assert.equal(await vmCtx.lookupStudentFast('66000001'), null);
    fetchStub = async () => { throw new Error('network down'); };
    assert.equal(await vmCtx.lookupStudentFast('66000001'), null);
    const callsBeforeSlash = fetchCalls;
    assert.deepEqual(await vmCtx.lookupStudentFast('66000001/hack'), { found: false });
    assert.equal(fetchCalls, callsBeforeSlash);

    console.log('Multi-page check-in browser suite: deep-link redirect, DE06.time clock-spoof & fail-closed, student check-in, admin responses, dynamic_submissions fallback, login REST fast-path, and 8 responsive widths passed.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});

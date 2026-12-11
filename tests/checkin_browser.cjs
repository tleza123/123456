// Browser verification for Geofenced Check-in (student + admin) against mocked Firestore & Geolocation.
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

function mockEnvironment({ data, studentId, studentName, deniedCollections }) {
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

const server = http.createServer((req, res) => {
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
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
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
    // PART 1: STUDENT CHECK-IN FLOWS
    // =========================================================================
    const studentFixture = createBaseFixture();
    const {
      page: studentPage,
      errors: studentErrors,
      externalFontRequests: studentExtFonts,
      localFontResponses: studentLocalFonts
    } = await setupPage(browser, baseUrl, {
      data: studentFixture,
      studentId: '66000001',
      studentName: 'สมชาย ใจดี'
    });

    await studentPage.goto(baseUrl + '/index.html');
    await studentPage.waitForFunction(() => Array.isArray(allTasks) && allTasks.length === 4 && currentStudentId === '66000001');
    await studentPage.evaluate(() => document.fonts && document.fonts.ready);

    // Verify Inter + IBM Plex Sans Thai local WOFF2 typography and zero external font CDN calls
    assert.deepEqual(studentExtFonts, [], 'Must make zero external font CDN requests');
    assert(studentLocalFonts.some(r => r.url.includes('inter-latin-wght-normal.woff2') && r.status === 200), 'Local Inter WOFF2 must load 200 OK');
    assert(studentLocalFonts.some(r => r.url.includes('ibm-plex-sans-thai-thai-400-normal.woff2') && r.status === 200), 'Local IBM Plex Sans Thai 400 WOFF2 must load 200 OK');
    assert(studentLocalFonts.some(r => r.url.includes('ibm-plex-sans-thai-thai-600-normal.woff2') && r.status === 200), 'Local IBM Plex Sans Thai 600 WOFF2 must load 200 OK');

    // Home card shows check-in tag & button
    const ontimeCard = studentPage.locator('.task-card').filter({ hasText: 'เช็คชื่อเข้าเรียนสัปดาห์ที่ 5' });
    assert.equal(await ontimeCard.count(), 1, 'Check-in activity card must appear on home');
    assert((await ontimeCard.innerText()).includes('เช็คชื่อ →'), 'Home card button text must be เช็คชื่อ →');

    // Open check-in section
    await ontimeCard.locator('button').click();
    await studentPage.waitForSelector('#checkin-loc-btn-checkin-ontime');
    assert.equal(await studentPage.evaluate(() => mockListeners.size), 0, 'Check-in must not open any onSnapshot listeners');
    assert.equal(await studentPage.locator('#btn-checkin-submit-checkin-ontime').isDisabled(), true, 'Submit must start disabled');

    // Verify file input has NO capture attribute, computed font-family uses Inter + IBM Plex Sans Thai, and GPS accuracy is not shown on student page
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
    assert.equal(await studentPage.locator('#checkin-step-1-checkin-ontime').evaluate(el => el.classList.contains('is-complete')), true, 'Step 1 must mark complete when inside radius');
    assert.equal(await studentPage.locator('#btn-checkin-submit-checkin-ontime').isDisabled(), true, 'Submit must stay disabled without photo');

    // 1B. Outside radius (~350m away) -> rejected, distance error shown, submit locked
    await studentPage.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.759500, longitude: 100.501765, accuracy: 15 } };
    });
    await studentPage.locator('#checkin-loc-btn-checkin-ontime').click();
    await studentPage.waitForFunction(() => document.getElementById('checkin-loc-status-checkin-ontime').textContent.includes('อยู่นอกพื้นที่เช็คชื่อ'));
    assert.equal((await studentPage.locator('#dynamic-checkin-ontime').innerText()).includes('ความแม่นยำ'), false, 'Outside-radius UI must not display GPS accuracy');
    assert.equal(await studentPage.locator('#checkin-step-1-checkin-ontime').evaluate(el => el.classList.contains('is-complete')), false, 'Step 1 must not be complete outside radius');
    assert.equal(await studentPage.locator('#btn-checkin-submit-checkin-ontime').isDisabled(), true, 'Outside radius must keep submit disabled');

    // 1C. Inside radius (even with coarse accuracy 142.4m) + photo -> ready & check-in succeeds (ONTIME)
    await studentPage.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.756420, longitude: 100.501810, accuracy: 142.4 } };
    });
    await studentPage.locator('#checkin-loc-btn-checkin-ontime').click();
    await studentPage.waitForFunction(() => document.getElementById('checkin-loc-status-checkin-ontime').textContent.includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));
    assert.equal((await studentPage.locator('#dynamic-checkin-ontime').innerText()).includes('ความแม่นยำ'), false, 'Verified location UI must not display GPS accuracy');
    assert.equal(await studentPage.locator('#btn-checkin-submit-checkin-ontime').isDisabled(), true, 'Submit must stay disabled without photo');

    // Attach real portrait JPEG image -> verify Canvas compression <= 800px & natural aspect ratio (NOT 1:1)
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
    assert.equal(photoMeta.dataUrlPrefix, 'data:image/jpeg;base64,', 'Compressed photo must be JPEG data URL');
    assert(Math.max(photoMeta.width, photoMeta.height) <= 800, 'Compressed photo max dimension must be <= 800px');
    assert(Math.abs(photoMeta.renderedRatio - photoMeta.naturalRatio) < 0.05, 'Photo preview must keep natural aspect ratio');
    assert(Math.abs(photoMeta.naturalRatio - 1) > 0.1, 'Test fixture image must be non-square to prove no 1:1 crop');
    assert.equal(await studentPage.locator('#btn-checkin-submit-checkin-ontime').isDisabled(), false, 'Submit must enable when location + photo valid');

    // Capture full-window desktop (1280x800) & mobile (390x844) student check-in UI screenshots
    if (screenshotDir) {
      await studentPage.setViewportSize({ width: 1280, height: 800 });
      await studentPage.screenshot({ path: path.join(screenshotDir, 'checkin-student-desktop.png'), fullPage: true, animations: 'disabled' });
      await studentPage.setViewportSize({ width: 390, height: 844 });
      await studentPage.screenshot({ path: path.join(screenshotDir, 'checkin-student-mobile.png'), fullPage: true, animations: 'disabled' });
    }

    // Responsive check on Student Check-in flow UI across all required viewports
    for (const width of [320, 375, 390, 414, 768, 1024, 1440, 2560]) {
      await studentPage.setViewportSize({ width, height: 900 });
      const overflow = await studentPage.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.equal(overflow, false, `Student check-in flow overflow at ${width}px`);
      const btnHeights = await studentPage.locator('#dynamic-checkin-ontime .checkin-action-btn, #dynamic-checkin-ontime .checkin-upload-label, #dynamic-checkin-ontime .checkin-submit-btn').evaluateAll(els => els.map(e => e.getBoundingClientRect().height));
      assert(btnHeights.every(h => h >= 44), `Student check-in touch targets < 44px at ${width}px: ${JSON.stringify(btnHeights)}`);
    }

    // Submit ONTIME check-in
    await studentPage.setViewportSize({ width: 1280, height: 900 });
    await studentPage.locator('#btn-checkin-submit-checkin-ontime').click();
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-ontime').textContent.includes('เช็คชื่อเรียบร้อยแล้ว'));
    const ontimeText = await studentPage.locator('#checkin-box-checkin-ontime').innerText();
    assert(ontimeText.includes('ตรงเวลา'), 'Confirmed ontime state must show ตรงเวลา');
    assert.equal(ontimeText.includes('ความแม่นยำ'), false, 'Confirmed check-in card must not display GPS accuracy');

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
    assert.equal(ontimeDocs.rec.accuracy, 142.4, 'Accuracy must still be saved silently in Firestore record');
    assert(ontimeDocs.photo && ontimeDocs.photo.imageUrl.startsWith('data:image/jpeg;base64,'));
    assert.equal(ontimeDocs.devices.length, 1);
    assert.equal(ontimeDocs.devices[0].studentId, '66000001');
    assert.equal(ontimeDocs.localLock, '66000001');

    // Responsive check on confirmed card too
    for (const width of [320, 375, 390, 414, 768, 1024, 1440]) {
      await studentPage.setViewportSize({ width, height: 900 });
      const overflow = await studentPage.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.equal(overflow, false, `Student check-in confirmed card overflow at ${width}px`);
    }

    // 1D. Duplicate check-in by same student
    // Case i: Re-entering section shows already checked in
    await studentPage.evaluate(() => { switchSection('home-section'); switchSection('dynamic-checkin-ontime'); });
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-ontime').textContent.includes('เช็คชื่อเรียบร้อยแล้ว'));
    assert.equal(await studentPage.locator('#btn-checkin-submit-checkin-ontime').count(), 0, 'Already checked-in student must not see submit button');

    // Case ii: Direct duplicate transaction call rejected with zero extra writes
    const writesBeforeDup = await studentPage.evaluate(() => mockWrites.length);
    await studentPage.evaluate(async () => {
      checkinState['checkin-ontime'] = {
        studentId: '66000001',
        location: { lat: 13.756331, lng: 100.501765, accuracy: 15, distance: 5, fetchedAt: Date.now() },
        photo: { dataUrl: 'data:image/jpeg;base64,AAAA', width: 100, height: 100 },
        locating: false,
        submitting: false
      };
      await submitCheckin('checkin-ontime');
    });
    assert.equal(await studentPage.evaluate(() => mockWrites.length), writesBeforeDup, 'Duplicate check-in must not write to Firestore');

    // 1E. LATE check-in case
    await studentPage.evaluate(() => switchSection('dynamic-checkin-late'));
    await studentPage.waitForSelector('#checkin-loc-btn-checkin-late');
    await studentPage.locator('#checkin-loc-btn-checkin-late').click();
    await studentPage.waitForFunction(() => document.getElementById('checkin-loc-status-checkin-late').textContent.includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));
    await studentPage.locator('#checkin-file-checkin-late').setInputFiles(SAMPLE_IMAGE_PATH);
    await studentPage.waitForFunction(() => !document.getElementById('btn-checkin-submit-checkin-late').disabled);
    await studentPage.locator('#btn-checkin-submit-checkin-late').click();
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-late').textContent.includes('เช็คชื่อเรียบร้อยแล้ว'));
    assert((await studentPage.locator('#checkin-box-checkin-late').innerText()).includes('มาสาย'), 'Late check-in must display มาสาย');
    assert.equal(await studentPage.evaluate(() => mockData.checkins['checkin-late_66000001'].status), 'late');

    // 1F. Time windows: before (must include retry button) & closed, plus half-missing coords guard
    await studentPage.evaluate(() => switchSection('dynamic-checkin-before'));
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-before').textContent.includes('ยังไม่ถึงเวลาเปิดรับเช็คชื่อ'));
    assert.equal(await studentPage.locator('#checkin-box-checkin-before').getByRole('button', { name: 'ตรวจสอบเวลาอีกครั้ง', exact: true }).count(), 1, 'Before-window notice must show ตรวจสอบเวลาอีกครั้ง retry button');
    await studentPage.evaluate(() => switchSection('dynamic-checkin-closed'));
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-closed').textContent.includes('ปิดรับเช็คชื่อแล้ว'));

    // Half-missing coordinates (checkinLat: "", checkinLng: 100.5) must be treated as invalid (not coerced to 0)
    const halfCoordMsg = await studentPage.evaluate(async () => {
      const box = document.getElementById('checkin-box-checkin-closed');
      await initCheckinSection({
        id: 'checkin-closed',
        title: 'พิกัดไม่ครบ',
        type: 'checkin',
        active: true,
        checkinLat: '',
        checkinLng: 100.501765,
        checkinRadius: 100,
        endDate: '2099-12-31T23:59'
      });
      return box ? box.textContent : '';
    });
    assert(halfCoordMsg.includes('ยังไม่ได้ตั้งค่าพิกัดจุดเช็คชื่อ'), 'Half-missing coords must be rejected, got: ' + halfCoordMsg);

    // Photo edge cases: empty file.type === '' with .jpg filename succeeds; corrupt JPEG shows clear recovery error
    await studentPage.evaluate(() => switchSection('dynamic-checkin-late'));
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-late').textContent.includes('เช็คชื่อเรียบร้อยแล้ว'));
    await studentPage.evaluate(() => {
      delete mockData.checkins['checkin-late_66000001'];
      DE06.storage.removeItem('de06_checkin_checkin-late');
      return initCheckinSection(allTasks.find(t => t.id === 'checkin-late'));
    });
    await studentPage.waitForSelector('#checkin-file-checkin-late');
    const photoEdgeRes = await studentPage.evaluate(async b64 => {
      const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const emptyMimeJpg = new File([bin], 'camera_photo.jpg', { type: '' });
      const fakeInput1 = { files: [emptyMimeJpg], value: 'C:\\fakepath\\camera_photo.jpg' };
      await handleCheckinPhotoSelect('checkin-late', fakeInput1);
      const emptyMimeOk = !!(checkinState['checkin-late'] && checkinState['checkin-late'].photo && checkinState['checkin-late'].photo.dataUrl.startsWith('data:image/jpeg;base64,'));

      const corruptJpg = new File([new TextEncoder().encode('corrupt-bytes')], 'broken.jpg', { type: 'image/jpeg' });
      const fakeInput2 = { files: [corruptJpg], value: 'C:\\fakepath\\broken.jpg' };
      await handleCheckinPhotoSelect('checkin-late', fakeInput2);
      const corruptMsg = document.getElementById('checkin-photo-msg-checkin-late').textContent || '';
      const corruptCleared = !(checkinState['checkin-late'] && checkinState['checkin-late'].photo);
      return { emptyMimeOk, corruptMsg, corruptCleared };
    }, SAMPLE_DATA_URL.replace(/^data:image\/jpeg;base64,/, ''));
    assert.equal(photoEdgeRes.emptyMimeOk, true, 'Empty file.type with .jpg extension must succeed');
    assert(photoEdgeRes.corruptMsg.includes('ไม่สามารถอ่านไฟล์ภาพ'), 'Corrupt image must show clear recovery error, got: ' + photoEdgeRes.corruptMsg);
    assert.equal(photoEdgeRes.corruptCleared, true, 'Corrupt image must clear st.photo state');

    // 1G. Second student on same device -> rejected (both localStorage device lock AND Firestore transaction lock)
    const deviceIdBeforeLogout = await studentPage.evaluate(() => DE06.storage.getItem('de06_device_id'));
    await studentPage.evaluate(() => {
      logout();
      currentStudentId = '66000002';
      currentStudentName = 'สมหญิง รักเรียน';
      renderHomeTasks();
      renderDynamicSections();
      switchSection('dynamic-checkin-ontime');
    });
    assert.equal(await studentPage.evaluate(() => DE06.storage.getItem('de06_device_id')), deviceIdBeforeLogout, 'logout() must NOT clear de06_device_id');
    await studentPage.waitForFunction(() => document.getElementById('checkin-box-checkin-ontime').textContent.includes('อุปกรณ์นี้ถูกใช้เช็คชื่อรอบนี้แล้ว'));

    // Now clear localStorage per-activity key only (keeping de06_device_id) and verify Firestore transaction device lock rejects second student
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
    assert.equal(await studentPage.evaluate(() => mockWrites.length), writesBeforeDevLock, 'Device-locked second student must not write to Firestore');
    assert.equal(await studentPage.evaluate(() => !!mockData.checkins['checkin-ontime_66000002']), false);

    // Simulate admin cancelling Student A (deleting checkin_devices in Firestore) while stale localStorage still has '66000001'
    // -> Student B must NOT stay permanently locked; stale localStorage key must clear automatically
    await studentPage.evaluate(async () => {
      DE06.storage.setItem('de06_checkin_checkin-ontime', '66000001');
      mockData.checkin_devices = {};
      await initCheckinSection(allTasks.find(t => t.id === 'checkin-ontime'));
    });
    await studentPage.waitForSelector('#checkin-loc-btn-checkin-ontime');
    assert.equal(await studentPage.evaluate(() => DE06.storage.getItem('de06_checkin_checkin-ontime')), null, 'Stale localStorage device lock must clear when Firestore device doc is gone');

    // 1H. 2 Mbps simulated throttling showing skeleton & aria-busy transition
    const cdp = await studentPage.context().newCDPSession(studentPage);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: 250000,
      uploadThroughput: 250000
    });
    await studentPage.evaluate(() => {
      DE06.storage.removeItem('de06_checkin_checkin-ontime');
      window.mockDelay = 300;
      window.pendingCheckinInit = initCheckinSection(allTasks.find(t => t.id === 'checkin-ontime'));
    });
    assert.equal(await studentPage.locator('#checkin-box-checkin-ontime').getAttribute('aria-busy'), 'true', 'Skeleton state must set aria-busy=true');
    assert.equal(await studentPage.locator('#checkin-box-checkin-ontime .checkin-skeleton').count(), 1, 'Skeleton must render while loading under 2 Mbps');
    await studentPage.evaluate(async () => { await window.pendingCheckinInit; window.mockDelay = 0; });
    assert.equal(await studentPage.locator('#checkin-box-checkin-ontime').getAttribute('aria-busy'), 'false', 'Resolved state must set aria-busy=false');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

    // 1I. Reload (F5) while inside a check-in section must restore the check-in section (not kick back to home-section)
    await studentPage.evaluate(() => {
      localStorage.setItem('de06_current_session', JSON.stringify({
        studentId: '66000001',
        name: 'สมชาย ใจดี',
        activeSection: 'dynamic-checkin-ontime'
      }));
    });
    await studentPage.reload();
    await studentPage.waitForFunction(() => {
      const sec = document.getElementById('dynamic-checkin-ontime');
      return Array.isArray(allTasks) && allTasks.length === 4 && sec && sec.classList.contains('active');
    });
    assert.equal(await studentPage.locator('#home-section').evaluate(el => el.classList.contains('active')), false, 'F5 inside check-in must not fall back to home-section');

    // 1J. First-visit login fast-path: preconnect link, slash-ID rejection, and SDK fallback on checkStudent
    assert.equal(
      await studentPage.locator('link[rel="preconnect"][href="https://firestore.googleapis.com"]').count(),
      1,
      'index.html must include preconnect for https://firestore.googleapis.com'
    );
    const loginEdgeRes = await studentPage.evaluate(async () => {
      logout();
      const readsBeforeSlash = mockReads.length;
      document.getElementById('studentId').value = '66000001/extra';
      await checkStudent();
      const slashErr = document.getElementById('loginError').innerText;
      const readsAfterSlash = mockReads.length;
      // Valid ID when lookupStudentFast returns null (http:) falls back seamlessly to db.collection('students').doc(id).get()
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

    assert.deepEqual(studentErrors, [], 'Student check-in errors: ' + studentErrors.join('\n'));
    assert.deepEqual(await studentPage.evaluate(() => window.unhandledErrors), [], 'Student unhandled rejections');
    await studentPage.close();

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
        timestamp: { toMillis: () => 1796953510000 },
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
        timestamp: { toMillis: () => 1796955342000 },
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
    assert(adminFontFamily.includes('Inter') && adminFontFamily.includes('IBM Plex Sans Thai'), 'Admin font-family must include Inter and IBM Plex Sans Thai, got: ' + adminFontFamily);
    await adminPage.locator('#adminLoginInput').fill('fixture-master');
    await adminPage.locator('#adminLoginInput').press('Enter');
    await adminPage.waitForFunction(() => isAdminAuthenticated && appActivities.length === 4);

    // 2A. Create new check-in activity via modal chooser
    await adminPage.getByRole('button', { name: 'เพิ่มกิจกรรม', exact: true }).click();
    await adminPage.locator(`#activityTypeDialog button[onclick="chooseActivityType('checkin')"]`).click();
    const newIdx = await adminPage.evaluate(() => appActivities.length - 1);
    const editor = adminPage.locator('#activity-card-' + newIdx);
    await editor.locator('.activity-title-input').fill('เช็คชื่อรอบทดสอบแอดมิน');

    // Unsaved draft activity must NOT leak into #responseActivitySelect
    const draftInDropdown = await adminPage.evaluate(idx => {
      const draftId = appActivities[idx].id;
      return Array.from(document.getElementById('responseActivitySelect').options).some(o => o.value === draftId);
    }, newIdx);
    assert.equal(draftInDropdown, false, 'Unsaved draft check-in activity must be excluded from #responseActivitySelect');

    // Short link error handling
    await editor.locator('#checkin-parse-input-' + newIdx).fill('https://maps.app.goo.gl/shortlink123');
    await editor.locator('#checkin-parse-input-' + newIdx).dispatchEvent('change');
    assert((await editor.locator('#checkin-geo-msg-' + newIdx).innerText()).includes('ลิงก์ย่อ'));

    // Full Google Maps link parsing (!3d!4d)
    const fullMapsUrl = 'https://www.google.com/maps/place/Test/@13.7500,100.5000,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d13.756331!4d100.501765';
    await editor.locator('#checkin-parse-input-' + newIdx).fill(fullMapsUrl);
    await editor.locator('#checkin-parse-input-' + newIdx).dispatchEvent('change');
    assert.equal(await editor.locator('#checkin-lat-' + newIdx).inputValue(), '13.756331');
    assert.equal(await editor.locator('#checkin-lng-' + newIdx).inputValue(), '100.501765');
    const mapLinkHref = await editor.locator('#checkin-map-link-' + newIdx).getAttribute('href');
    assert(mapLinkHref.includes('13.756331') && mapLinkHref.includes('100.501765'), 'Map link must reflect parsed coordinates');

    // Use current location button
    await adminPage.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.7601234, longitude: 100.5105678, accuracy: 12 } };
    });
    await editor.getByRole('button', { name: 'ใช้ตำแหน่งปัจจุบัน', exact: true }).click();
    await adminPage.waitForFunction(idx => document.getElementById('checkin-lat-' + idx).value === '13.760123', newIdx);
    assert.equal(await editor.locator('#checkin-lng-' + newIdx).inputValue(), '100.510568');
    assert((await editor.locator('#checkin-geo-msg-' + newIdx).innerText()).includes('12 ม.'));

    // Fill place name and verify checkinStart === endDate is rejected before valid save
    await editor.locator('#checkin-place-' + newIdx).fill('ลานกิจกรรม DE 06');
    await editor.locator('#checkin-radius-' + newIdx).fill('150');
    await editor.locator('#checkin-accuracy-' + newIdx).fill('80');
    const zeroDurRejected = await adminPage.evaluate(async idx => {
      const origErr = console.error;
      console.error = () => {};
      const writesBefore = mockWrites.length;
      appActivities[idx].checkinStart = '2026-12-20T09:00';
      appActivities[idx].endDate = '2026-12-20T09:00';
      try {
        await saveAllChanges();
      } finally {
        console.error = origErr;
      }
      const msg = document.getElementById('globalMsg').textContent || '';
      const writesAfter = mockWrites.length;
      appActivities[idx].checkinStart = '';
      appActivities[idx].endDate = '';
      return { rejected: writesAfter === writesBefore && msg.includes('น้อยกว่าเวลาปิด'), msg };
    }, newIdx);
    assert.equal(zeroDurRejected.rejected, true, 'checkinStart === endDate must be rejected, got: ' + zeroDurRejected.msg);

    await adminPage.evaluate(() => saveAllChanges());
    await adminPage.waitForFunction(() => document.getElementById('globalMsg').textContent.includes('สำเร็จ'));
    const savedAct = await adminPage.evaluate(idx => {
      const id = appActivities[idx].id;
      return mockData.activities[id];
    }, newIdx);
    assert.equal(savedAct.type, 'checkin');
    assert.equal(savedAct.checkinLat, 13.760123);
    assert.equal(savedAct.checkinLng, 100.510568);
    assert.equal(savedAct.checkinRadius, 150);
    assert.equal(savedAct.checkinMaxAccuracy, 80);
    assert.equal(savedAct.checkinPlaceName, 'ลานกิจกรรม DE 06');

    // Responsive check on expanded admin check-in editor
    for (const width of [320, 375, 390, 414, 768, 1024, 1440]) {
      await adminPage.setViewportSize({ width, height: 900 });
      const overflow = await adminPage.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.equal(overflow, false, `Admin check-in editor overflow at ${width}px`);
    }
    // Check iOS >= 16px input font-size on <640px
    await adminPage.setViewportSize({ width: 390, height: 844 });
    const inputFontSize = await editor.locator('#checkin-parse-input-' + newIdx).evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    assert(inputFontSize >= 16, `Mobile admin check-in input fontSize must be >= 16px, got ${inputFontSize}`);

    // 2B. Responses summary, lazy photo load, search, manual check-in, cancel, and CSV export
    await adminPage.setViewportSize({ width: 1440, height: 900 });
    await adminPage.evaluate(() => switchTab('tab-responses'));
    const readsBeforeResp = await adminPage.evaluate(() => mockReads.length);
    await adminPage.locator('#responseActivitySelect').selectOption('checkin-ontime');
    await adminPage.waitForSelector('.checkin-summary-grid');

    // Verify lazy loading: checkin_photos must NOT have been read yet!
    const readsDuringResp = await adminPage.evaluate(start => mockReads.slice(start), readsBeforeResp);
    assert.equal(readsDuringResp.some(r => r.startsWith('checkin_photos')), false, 'checkin_photos must NOT load until ดูรูป is clicked');

    // Verify summary card counts: 1 ontime, 1 late, 2 absent, 4 total
    const summaryCounts = await adminPage.evaluate(() => ({
      ontime: document.querySelector('.checkin-summary-card.is-ontime .checkin-summary-value').textContent.trim(),
      late: document.querySelector('.checkin-summary-card.is-late .checkin-summary-value').textContent.trim(),
      absent: document.querySelector('.checkin-summary-card.is-absent .checkin-summary-value').textContent.trim(),
      total: document.querySelector('.checkin-summary-card.is-total .checkin-summary-value').textContent.trim()
    }));
    assert(summaryCounts.ontime.startsWith('1'), 'Expected 1 ontime, got ' + summaryCounts.ontime);
    assert(summaryCounts.late.startsWith('1'), 'Expected 1 late, got ' + summaryCounts.late);
    assert(summaryCounts.absent.startsWith('2'), 'Expected 2 absent, got ' + summaryCounts.absent);
    assert(summaryCounts.total.startsWith('4'), 'Expected 4 total, got ' + summaryCounts.total);

    // Capture full-window admin check-in responses UI screenshot
    if (screenshotDir) {
      await adminPage.setViewportSize({ width: 1440, height: 1400 });
      await adminPage.screenshot({ path: path.join(screenshotDir, 'checkin-admin-responses.png'), fullPage: false, animations: 'disabled' });
    }

    // Responsive check on admin responses UI across all required viewports
    for (const width of [320, 375, 390, 414, 768, 1024, 1440, 2560]) {
      await adminPage.setViewportSize({ width, height: 900 });
      const overflow = await adminPage.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.equal(overflow, false, `Admin check-in responses overflow at ${width}px`);
    }
    await adminPage.setViewportSize({ width: 1440, height: 900 });

    // Photo modal lazy load
    const readsBeforePhoto = await adminPage.evaluate(() => mockReads.length);
    await adminPage.locator('#checkinCheckedContainer tr', { hasText: '66000001' }).getByRole('button', { name: 'ดูรูป', exact: true }).click();
    await adminPage.waitForFunction(() => {
      const modal = document.getElementById('imagePreviewModal');
      return modal && getComputedStyle(modal).display !== 'none' && modal.querySelector('img');
    });
    const photoReads = await adminPage.evaluate(start => mockReads.slice(start), readsBeforePhoto);
    assert(photoReads.includes('checkin_photos/checkin-ontime_66000001'), 'Clicking ดูรูป must lazy-read checkin_photos doc');
    assert.equal(await adminPage.locator('#imageModalBody img').count(), 1);
    await adminPage.evaluate(() => closeImageModal());

    // Absent table search filter
    await adminPage.locator('#checkinAbsentSearch').fill('66000003');
    assert.equal(await adminPage.locator('#checkinAbsentContainer tbody tr').count(), 1);
    assert((await adminPage.locator('#checkinAbsentContainer tbody').innerText()).includes('วิชัย ตั้งใจ'));
    await adminPage.locator('#checkinAbsentSearch').fill('');
    assert.equal(await adminPage.locator('#checkinAbsentContainer tbody tr').count(), 2);

    // Rapid concurrent ontime + late manual check-in on absent student 66000003 must execute only once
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
    assert((await adminPage.locator('#checkinCheckedContainer').innerText()).includes('แอดมินเช็คให้'));
    const manualRec = await adminPage.evaluate(() => mockData.checkins['checkin-ontime_66000003']);
    assert.equal(manualRec.isManual, true);
    assert.equal(manualRec.status, 'ontime');
    assert.equal(manualRec.lat, null);
    const auditAfterRapid = await adminPage.evaluate(() => Object.keys(mockData.admin_audit_logs || {}).length);
    assert.equal(auditAfterRapid - auditBeforeRapid, 1, 'Rapid ontime+late clicks on same student must execute only once');
    assert(await adminPage.evaluate(() => Object.values(mockData.admin_audit_logs || {}).some(l => l.action === 'เช็คชื่อด้วยแอดมิน')), 'Manual check-in must write audit log');

    // Stale manual check-in must NOT overwrite a student's real GPS+photo check-in
    const staleManualResult = await adminPage.evaluate(async () => {
      mockData.checkins['checkin-ontime_66000004'] = {
        activityId: 'checkin-ontime',
        activityTitle: 'เช็คชื่อเข้าเรียนสัปดาห์ที่ 5',
        studentId: '66000004',
        studentName: 'นภา สดใส',
        status: 'ontime',
        lat: 13.7564,
        lng: 100.5018,
        accuracy: 15,
        distance: 8.5,
        deviceId: 'dev-444',
        isManual: false,
        manualBy: '',
        checkedAt: '11/12/2569 08:50:00',
        timestamp: '2026-12-11T08:50:00Z',
        formType: 'checkin'
      };
      mockData.checkin_photos['checkin-ontime_66000004'] = { activityId: 'checkin-ontime', studentId: '66000004', imageUrl: 'data:image/jpeg;base64,REAL' };
      mockData.checkin_devices['checkin-ontime_dev-444'] = { activityId: 'checkin-ontime', studentId: '66000004', deviceId: 'dev-444' };
      let capturedToast = '';
      const origToast = window.showGlobalToast;
      window.showGlobalToast = (msg, tone) => { capturedToast = String(msg); return origToast(msg, tone); };
      try {
        await manualCheckinStudent('checkin-ontime', '66000004', 'นภา สดใส', 'late');
      } finally {
        window.showGlobalToast = origToast;
      }
      const rec = mockData.checkins['checkin-ontime_66000004'];
      const kept = {
        toast: capturedToast,
        isManual: rec.isManual,
        status: rec.status,
        lat: rec.lat,
        deviceId: rec.deviceId,
        hasPhoto: !!mockData.checkin_photos['checkin-ontime_66000004'],
        hasDevice: !!mockData.checkin_devices['checkin-ontime_dev-444']
      };
      // Restore 66000004 to absent so subsequent CSV assertion still checks absent row cleanly
      delete mockData.checkins['checkin-ontime_66000004'];
      delete mockData.checkin_photos['checkin-ontime_66000004'];
      delete mockData.checkin_devices['checkin-ontime_dev-444'];
      DE06.invalidate('admin:responses:');
      await displaySelectedActivityResponses();
      return kept;
    });
    assert(staleManualResult.toast.includes('นักศึกษาคนนี้เช็คชื่อไปแล้ว'), 'Expected already-checked-in toast, got: ' + staleManualResult.toast);
    assert.equal(staleManualResult.isManual, false, 'Stale manual click must NOT overwrite real GPS check-in');
    assert.equal(staleManualResult.status, 'ontime');
    assert.equal(staleManualResult.lat, 13.7564);
    assert.equal(staleManualResult.deviceId, 'dev-444');
    assert.equal(staleManualResult.hasPhoto, true);
    assert.equal(staleManualResult.hasDevice, true);

    // CSV export verification (captures full roster: 2 ontime, 1 late, 1 absent = 4 rows)
    const exportedCsv = await adminPage.evaluate(() => {
      let captured = null;
      const orig = window.exportArrayToCSV;
      window.exportArrayToCSV = (filename, headers, rows) => { captured = { filename, headers, rows }; };
      try { exportCurrentResponsesToCSV(); } finally { window.exportArrayToCSV = orig; }
      return captured;
    });
    assert(exportedCsv && exportedCsv.filename.endsWith('.csv'), 'CSV export must produce a .csv filename');
    assert.deepEqual(exportedCsv.headers, ['รหัสนักศึกษา', 'ชื่อ', 'สถานะ', 'เวลา', 'ระยะ ม.', 'ความแม่นยำ ม.', 'Lat', 'Lng', 'วิธีเช็คชื่อ']);
    assert.equal(exportedCsv.rows.length, 4, 'CSV must export all 4 students in roster');
    const rowById = Object.fromEntries(exportedCsv.rows.map(r => [r[0], r]));
    assert.equal(rowById['66000001'][2], 'ตรงเวลา');
    assert.equal(rowById['66000001'][8], 'พื้นที่');
    assert.equal(rowById['66000002'][2], 'มาสาย');
    assert.equal(rowById['66000003'][2], 'ตรงเวลา');
    assert.equal(rowById['66000003'][8], 'แอดมินเช็คให้');
    assert.equal(rowById['66000004'][2], 'ขาด');

    // Cancel check-in -> deletes checkins, checkin_photos, checkin_devices + writes audit log
    await adminPage.locator('#checkinCheckedContainer tr', { hasText: '66000001' }).getByRole('button', { name: 'ยกเลิก', exact: true }).click();
    await adminPage.waitForFunction(() => document.querySelector('.checkin-summary-card.is-absent .checkin-summary-value').textContent.trim().startsWith('2'));
    const afterCancel = await adminPage.evaluate(() => ({
      rec: !!mockData.checkins['checkin-ontime_66000001'],
      photo: !!mockData.checkin_photos['checkin-ontime_66000001'],
      dev: !!mockData.checkin_devices['checkin-ontime_dev-111'],
      audit: Object.values(mockData.admin_audit_logs || {}).some(l => l.action === 'ยกเลิกเช็คชื่อ')
    }));
    assert.equal(afterCancel.rec, false);
    assert.equal(afterCancel.photo, false);
    assert.equal(afterCancel.dev, false);
    assert.equal(afterCancel.audit, true);

    assert.deepEqual(adminErrors, [], 'Admin check-in errors: ' + adminErrors.join('\n'));
    assert.deepEqual(await adminPage.evaluate(() => window.unhandledErrors), [], 'Admin unhandled rejections');
    await adminPage.close();

    // =========================================================================
    // PART 3: PERMISSION-DENIED FALLBACK TO dynamic_submissions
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

    await fbStudent.goto(baseUrl + '/index.html');
    await fbStudent.waitForFunction(() => Array.isArray(allTasks) && allTasks.length === 4 && currentStudentId === '66000001');

    // Open check-in section under permission-denied -> must load cleanly with zero false network error
    await fbStudent.locator('.task-card').filter({ hasText: 'เช็คชื่อเข้าเรียนสัปดาห์ที่ 5' }).locator('button').click();
    await fbStudent.waitForSelector('#checkin-loc-btn-checkin-ontime');
    const fbBoxText = await fbStudent.locator('#checkin-box-checkin-ontime').innerText();
    assert(!fbBoxText.includes('ตรวจสอบการเชื่อมต่ออินเทอร์เน็ต'), 'Must not show false network error on permission-denied');

    // Check in -> writes atomically to dynamic_submissions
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
        primaryCount: Object.keys(mockData.checkins || {}).length
      };
    });
    assert.equal(fbSaved.primaryCount, 0, 'Primary checkins collection must remain empty when denied');
    assert.equal(fbSaved.rec.formType, 'checkin');
    assert.equal(fbSaved.rec.status, 'ontime');
    assert.equal(fbSaved.photo.formType, 'checkin_photo');
    assert.equal(fbSaved.photo.ownerId, '66000001');
    assert.equal('studentId' in fbSaved.photo, false, 'Fallback photo doc must NOT include studentId');
    assert.equal(fbSaved.dev.formType, 'checkin_device');
    assert.equal(fbSaved.dev.ownerId, '66000001');
    assert.equal('studentId' in fbSaved.dev, false, 'Fallback device doc must NOT include studentId');

    // Verify duplicate check-in rejected via dynamic_submissions
    await fbStudent.evaluate(() => { switchSection('home-section'); switchSection('dynamic-checkin-ontime'); });
    await fbStudent.waitForFunction(() => document.getElementById('checkin-box-checkin-ontime').textContent.includes('เช็คชื่อเรียบร้อยแล้ว'));
    const fbWritesBeforeDup = await fbStudent.evaluate(() => mockWrites.length);
    await fbStudent.evaluate(async () => {
      checkinState['checkin-ontime'] = {
        studentId: '66000001',
        location: { lat: 13.756331, lng: 100.501765, accuracy: 15, distance: 5, fetchedAt: Date.now() },
        photo: { dataUrl: 'data:image/jpeg;base64,AAAA', width: 100, height: 100 },
        locating: false,
        submitting: false
      };
      await submitCheckin('checkin-ontime');
    });
    assert.equal(await fbStudent.evaluate(() => mockWrites.length), fbWritesBeforeDup, 'Duplicate fallback submit must not write');

    // Verify readUsageHistory ignores checkin / checkin_photo / checkin_device fallback docs
    await fbStudent.evaluate(async () => { await loadUsageHistory(); });
    const historyCheck = await fbStudent.evaluate(() => ({
      count: usageHistory.rows.length,
      titles: usageHistory.rows.map(r => r.title)
    }));
    assert.equal(historyCheck.count, 1, 'Usage history must ignore checkin fallback docs, got: ' + JSON.stringify(historyCheck));
    assert(historyCheck.titles[0].includes('แบบสอบถามทั่วไป'), 'Expected form title in usage history, got: ' + historyCheck.titles[0]);

    // Verify second student on same device rejected by fallback transaction (even if localStorage per-act key cleared)
    const fbWritesBeforeDev = await fbStudent.evaluate(() => mockWrites.length);
    await fbStudent.evaluate(() => {
      logout();
      DE06.storage.removeItem('de06_checkin_checkin-ontime');
      currentStudentId = '66000002';
      currentStudentName = 'สมหญิง รักเรียน';
      renderHomeTasks();
      renderDynamicSections();
      switchSection('dynamic-checkin-ontime');
    });
    await fbStudent.waitForSelector('#checkin-loc-btn-checkin-ontime');
    await fbStudent.locator('#checkin-loc-btn-checkin-ontime').click();
    await fbStudent.waitForFunction(() => document.getElementById('checkin-loc-status-checkin-ontime').textContent.includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));
    await fbStudent.locator('#checkin-file-checkin-ontime').setInputFiles(SAMPLE_IMAGE_PATH);
    await fbStudent.waitForFunction(() => !document.getElementById('btn-checkin-submit-checkin-ontime').disabled);
    await fbStudent.locator('#btn-checkin-submit-checkin-ontime').click();
    await fbStudent.waitForFunction(() => document.getElementById('checkin-box-checkin-ontime').textContent.includes('อุปกรณ์นี้ถูกใช้เช็คชื่อรอบนี้แล้ว'));
    assert.equal(await fbStudent.evaluate(() => mockWrites.length), fbWritesBeforeDev, 'Fallback device lock must block writes');
    assert.equal(await fbStudent.evaluate(() => !!mockData.dynamic_submissions['checkin-ontime_66000002']), false);

    // Verify distinct permission error message (NOT network error) when even fallback is denied
    await fbStudent.evaluate(async () => {
      window.mockDeniedCollections.add('dynamic_submissions');
      await initCheckinSection(allTasks.find(t => t.id === 'checkin-ontime'));
      window.mockDeniedCollections.delete('dynamic_submissions');
    });
    const bothDeniedText = await fbStudent.locator('#checkin-box-checkin-ontime').innerText();
    assert(bothDeniedText.includes('ไม่มีสิทธิ์เข้าถึงข้อมูลเช็คชื่อ'), 'Total permission-denied must show distinct permission message');
    assert(!bothDeniedText.includes('ตรวจสอบการเชื่อมต่ออินเทอร์เน็ต'), 'Total permission-denied must never falsely blame internet');

    const sharedFallbackDb = await fbStudent.evaluate(() => mockData);
    assert.deepEqual(fbStudentErrors, [], 'Fallback student errors: ' + fbStudentErrors.join('\n'));
    assert.deepEqual(await fbStudent.evaluate(() => window.unhandledErrors), [], 'Fallback student unhandled rejections');
    await fbStudent.close();

    // Admin responses under permission-denied reading/writing dynamic_submissions
    const { page: fbAdmin, errors: fbAdminErrors } = await setupPage(browser, baseUrl, {
      data: sharedFallbackDb,
      studentId: '',
      deniedCollections: deniedList
    });
    await fbAdmin.goto(baseUrl + '/admin.html');
    await fbAdmin.locator('#adminLoginInput').fill('fixture-master');
    await fbAdmin.locator('#adminLoginInput').press('Enter');
    await fbAdmin.waitForFunction(() => isAdminAuthenticated && appActivities.length === 4);
    await fbAdmin.evaluate(() => switchTab('tab-responses'));
    await fbAdmin.locator('#responseActivitySelect').selectOption('checkin-ontime');
    await fbAdmin.waitForSelector('.checkin-summary-grid');

    // Must show 1 ontime (66000001), 0 late, 3 absent, 4 total (ignoring checkin_photo & checkin_device)
    const fbSummary = await fbAdmin.evaluate(() => ({
      ontime: document.querySelector('.checkin-summary-card.is-ontime .checkin-summary-value').textContent.trim(),
      late: document.querySelector('.checkin-summary-card.is-late .checkin-summary-value').textContent.trim(),
      absent: document.querySelector('.checkin-summary-card.is-absent .checkin-summary-value').textContent.trim(),
      total: document.querySelector('.checkin-summary-card.is-total .checkin-summary-value').textContent.trim()
    }));
    assert(fbSummary.ontime.startsWith('1'), 'Fallback admin ontime expected 1, got ' + fbSummary.ontime);
    assert(fbSummary.late.startsWith('0'), 'Fallback admin late expected 0, got ' + fbSummary.late);
    assert(fbSummary.absent.startsWith('3'), 'Fallback admin absent expected 3, got ' + fbSummary.absent);
    assert(fbSummary.total.startsWith('4'), 'Fallback admin total expected 4, got ' + fbSummary.total);

    // Open photo from dynamic_submissions/checkin_photo_*
    await fbAdmin.locator('#checkinCheckedContainer tr', { hasText: '66000001' }).getByRole('button', { name: 'ดูรูป', exact: true }).click();
    await fbAdmin.waitForFunction(() => {
      const modal = document.getElementById('imagePreviewModal');
      return modal && getComputedStyle(modal).display !== 'none' && modal.querySelector('img');
    });
    assert.equal(await fbAdmin.locator('#imageModalBody img').count(), 1);
    await fbAdmin.evaluate(() => closeImageModal());

    // Manual check-in (late) under permission-denied -> writes to dynamic_submissions
    await fbAdmin.locator('#checkinAbsentContainer tr', { hasText: '66000003' }).getByRole('button', { name: 'เช็คชื่อ มาสาย', exact: true }).click();
    await fbAdmin.waitForFunction(() => document.querySelector('.checkin-summary-card.is-late .checkin-summary-value').textContent.trim().startsWith('1'));
    const fbManual = await fbAdmin.evaluate(() => mockData.dynamic_submissions['checkin-ontime_66000003']);
    assert.equal(fbManual.isManual, true);
    assert.equal(fbManual.status, 'late');
    assert.equal(fbManual.formType, 'checkin');

    // Cancel check-in for 66000001 under permission-denied -> deletes record + photo + device from dynamic_submissions
    await fbAdmin.locator('#checkinCheckedContainer tr', { hasText: '66000001' }).getByRole('button', { name: 'ยกเลิก', exact: true }).click();
    await fbAdmin.waitForFunction(() => document.querySelector('.checkin-summary-card.is-ontime .checkin-summary-value').textContent.trim().startsWith('0'));
    const fbAfterCancel = await fbAdmin.evaluate(devId => ({
      rec: !!mockData.dynamic_submissions['checkin-ontime_66000001'],
      photo: !!mockData.dynamic_submissions['checkin_photo_checkin-ontime_66000001'],
      dev: !!mockData.dynamic_submissions['checkin_device_checkin-ontime_' + devId]
    }), fbSaved.devId);
    assert.equal(fbAfterCancel.rec, false);
    assert.equal(fbAfterCancel.photo, false);
    assert.equal(fbAfterCancel.dev, false);

    assert.deepEqual(fbAdminErrors, [], 'Fallback admin errors: ' + fbAdminErrors.join('\n'));
    assert.deepEqual(await fbAdmin.evaluate(() => window.unhandledErrors), [], 'Fallback admin unhandled rejections');
    await fbAdmin.close();

    // =========================================================================
    // PART 4: lookupStudentFast REST FAST-PATH (200 / 404 / 500 / NETWORK ERROR)
    // =========================================================================
    const indexJsSrc = fs.readFileSync(path.join(root, 'js', 'index.js'), 'utf8');
    const fastFnStart = indexJsSrc.indexOf('async function lookupStudentFast(id)');
    const fastFnEnd = indexJsSrc.indexOf('async function performCheckStudent(generation)');
    assert(fastFnStart > 0 && fastFnEnd > fastFnStart, 'lookupStudentFast must exist in js/index.js');
    const fastFnSrc = indexJsSrc.slice(fastFnStart, fastFnEnd);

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

    // 200 OK -> { found: true, name }
    fetchStub = async url => {
      assert(url.includes('/projects/de06-test/databases/(default)/documents/students/66000001?mask.fieldPaths=name'), 'Unexpected REST URL: ' + url);
      return { status: 200, json: async () => ({ fields: { name: { stringValue: 'สมชาย ใจดี' } } }) };
    };
    assert.deepEqual(await vmCtx.lookupStudentFast('66000001'), { found: true, name: 'สมชาย ใจดี' });

    // 404 Not Found -> { found: false }
    fetchStub = async () => ({ status: 404 });
    assert.deepEqual(await vmCtx.lookupStudentFast('99999999'), { found: false });

    // 500 Server Error -> null (triggers SDK fallback)
    fetchStub = async () => ({ status: 500 });
    assert.equal(await vmCtx.lookupStudentFast('66000001'), null);

    // Network error -> null (triggers SDK fallback)
    fetchStub = async () => { throw new Error('network down'); };
    assert.equal(await vmCtx.lookupStudentFast('66000001'), null);

    // Slash ID -> { found: false } without invoking fetch
    const callsBeforeSlash = fetchCalls;
    assert.deepEqual(await vmCtx.lookupStudentFast('66000001/hack'), { found: false });
    assert.equal(fetchCalls, callsBeforeSlash, 'Slash ID must not call fetch');

    console.log('Check-in browser suite: student ontime/late/coarse-accuracy-pass/no-accuracy-ui/outside/duplicate/device-lock/windows/2Mbps-skeleton, login preconnect + REST fast-path/SDK fallback, admin create/parse/geo/summary/lazy-photo/manual/cancel/CSV, permission-denied dynamic_submissions fallback, and 8 responsive widths passed.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});

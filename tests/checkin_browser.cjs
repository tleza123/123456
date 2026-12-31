const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');
const {
  root,
  launchBrowser,
  startDistServer,
  mockFirebaseInitScript,
  routeLocalOnly
} = require('./e2e_browser.cjs');

const SAMPLE_IMAGE_PATH = path.join(root, 'public', 'IMG_3131.jpeg');
const SAMPLE_DATA_URL = 'data:image/jpeg;base64,' + fs.readFileSync(SAMPLE_IMAGE_PATH).toString('base64');

const TARGET_LAT = 13.756331;
const TARGET_LNG = 100.501765;

function createBaseFixture() {
  return {
    config: {
      main: {
        PRICE_PER_SHIRT: 379,
        EXTRA_PRICE: 30,
        ADMIN_PASSWORD: 'fixture-master',
        HOME_ANNOUNCEMENT: { enabled: false }
      }
    },
    activities: {
      'checkin-ontime': {
        id: 'checkin-ontime',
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
        id: 'checkin-late',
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
        id: 'checkin-before',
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
        id: 'checkin-closed',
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
        id: 'checkin-clock',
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
        id: 'checkin-halfcoord',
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

function checkinAddonInitScript(opts) {
  if (typeof opts.spoofClientMs === 'number') {
    const RealDate = Date;
    const realStart = RealDate.now();
    const SpoofedDate = class extends RealDate {
      constructor(...args) {
        if (args.length === 0) super(opts.spoofClientMs + (RealDate.now() - realStart));
        else super(...args);
      }
      static now() {
        return opts.spoofClientMs + (RealDate.now() - realStart);
      }
    };
    SpoofedDate.parse = RealDate.parse;
    SpoofedDate.UTC = RealDate.UTC;
    window.Date = SpoofedDate;
  }

  const denied = new Set(opts.deniedCollections || []);
  if (denied.size > 0 && window.firebase) {
    const db = window.firebase.firestore();
    const origColl = db.collection.bind(db);
    db.collection = name => {
      const q = origColl(name);
      const wrapGet = fn => async () => {
        if (denied.has(name)) {
          const err = new Error('Missing or insufficient permissions.');
          err.code = 'permission-denied';
          throw err;
        }
        return fn();
      };
      q.get = wrapGet(q.get.bind(q));
      const origDoc = q.doc.bind(q);
      q.doc = id => {
        const d = origDoc(id);
        const oGet = d.get.bind(d);
        const oSet = d.set.bind(d);
        const oDel = d.delete.bind(d);
        d.get = wrapGet(oGet);
        d.set = async (row, setOpts) => {
          if (denied.has(name)) {
            const err = new Error('Missing or insufficient permissions.');
            err.code = 'permission-denied';
            throw err;
          }
          return oSet(row, setOpts);
        };
        d.delete = async () => {
          if (denied.has(name)) {
            const err = new Error('Missing or insufficient permissions.');
            err.code = 'permission-denied';
            throw err;
          }
          return oDel();
        };
        return d;
      };
      return q;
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
      }, 15);
    }
  };
  try {
    Object.defineProperty(navigator, 'geolocation', { configurable: true, get: () => fakeGeolocation });
  } catch {
    navigator.geolocation = fakeGeolocation;
  }
}

async function setupPage(browser, payload) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  const externalFontRequests = [];
  const localFontResponses = [];

  page.on('pageerror', e => {
    if (!/ViewTransition opt-in disabled/i.test(e.message)) errors.push('pageerror: ' + e.message);
  });
  page.on('console', msg => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!/status of (?:404|503)|permission-denied/i.test(txt)) errors.push('console.error: ' + txt);
    }
  });
  page.on('request', req => {
    if (/fonts\.(?:googleapis|gstatic)\.com/i.test(req.url())) externalFontRequests.push(req.url());
  });
  page.on('response', res => {
    if (res.url().includes('/fonts/') && res.url().endsWith('.woff2')) {
      localFontResponses.push({ url: res.url(), status: res.status() });
    }
  });

  await page.addInitScript(mockFirebaseInitScript, payload);
  await page.addInitScript(checkinAddonInitScript, payload);
  await routeLocalOnly(page, { apiMock: true });
  return { page, errors, externalFontRequests, localFontResponses };
}

(async () => {
  let serverHeadMode = 'real';
  let serverFixedDateMs = Date.now();

  const srv = await startDistServer({
    onRequest: async (req, res) => {
      if (req.method === 'HEAD' || (req.url || '').includes('?_ts=')) {
        if (serverHeadMode === 'fail') {
          res.sendDate = false;
          res.writeHead(503);
          res.end();
          return true;
        }
        if (serverHeadMode === 'fixed') {
          res.sendDate = false;
          res.setHeader('Date', new Date(serverFixedDateMs).toUTCString());
          res.writeHead(200);
          res.end();
          return true;
        }
      }
      return false;
    }
  });
  const browser = await launchBrowser('chromium');

  try {
    // PART 0: Unauthenticated deep-link redirect -> login -> return to activity
    const { page: guestPage, errors: guestErrors } = await setupPage(browser, {
      data: createBaseFixture(),
      studentId: ''
    });
    await guestPage.goto(`${srv.base}/activity.html?id=checkin-ontime`);
    await guestPage.waitForURL(/\?next=%2Factivity%2F(?:checkin|item)%2Fcheckin-ontime/);
    await guestPage.locator('#studentId').fill('66000001');
    await Promise.all([
      guestPage.waitForURL(/\/activity\/checkin\/checkin-ontime$/),
      guestPage.locator('#btnLogin').click()
    ]);
    await guestPage.waitForSelector('#checkin-loc-btn-checkin-ontime');
    assert.deepEqual(guestErrors, [], 'Deep-link redirect errors: ' + guestErrors.join('\n'));
    await guestPage.close();

    // PART 1: Student Home, local WOFF2 fonts, slash-ID rejection, & check-in flows
    const {
      page: homePage,
      errors: homeErrors,
      externalFontRequests: homeExtFonts,
      localFontResponses: homeLocalFonts
    } = await setupPage(browser, {
      data: createBaseFixture(),
      studentId: '66000001',
      studentName: 'สมชาย ใจดี'
    });

    await homePage.goto(`${srv.base}/`);
    await homePage.waitForFunction(() => document.querySelectorAll('#active-tasks-container .task-card').length >= 4);
    await homePage.evaluate(() => document.fonts && document.fonts.ready);

    assert.deepEqual(homeExtFonts, [], 'Must make zero external font CDN requests');
    assert(homeLocalFonts.some(r => r.url.includes('inter-latin-wght-normal.woff2') && r.status === 200));
    assert(homeLocalFonts.some(r => r.url.includes('ibm-plex-sans-thai-thai-400-normal.woff2') && r.status === 200));
    assert(homeLocalFonts.some(r => r.url.includes('ibm-plex-sans-thai-thai-600-normal.woff2') && r.status === 200));
    assert.equal(await homePage.locator('link[rel="preconnect"][href="https://firestore.googleapis.com"]').count(), 1);

    // Slash ID rejection & SDK fallback on /
    await homePage.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await homePage.waitForSelector('#studentId');
    const readsBeforeSlash = await homePage.evaluate(() => window.mockReads.length);
    await homePage.locator('#studentId').fill('66000001/extra');
    await homePage.locator('#btnLogin').click();
    await homePage.waitForSelector('#loginError');
    assert((await homePage.locator('#loginError').innerText()).includes('ไม่พบรหัสนักศึกษา'));
    assert.equal(await homePage.evaluate(() => window.mockReads.length), readsBeforeSlash);

    await homePage.locator('#studentId').fill('66000003');
    await homePage.locator('#btnLogin').click();
    await homePage.waitForSelector('#home-section');
    assert((await homePage.locator('#homeStudentName').innerText()).includes('วิชัย ตั้งใจ'));

    await Promise.all([
      homePage.waitForURL(/\/activity\/checkin\/checkin-ontime$/),
      homePage.locator('.task-card').filter({ hasText: 'เช็คชื่อเข้าเรียนสัปดาห์ที่ 5' }).locator('button').click()
    ]);
    await homePage.waitForSelector('#checkin-loc-btn-checkin-ontime');
    assert.deepEqual(homeErrors, [], 'Home navigation errors: ' + homeErrors.join('\n'));
    await homePage.close();

    // Dedicated student check-in page tests
    const {
      page: studentPage,
      errors: studentErrors,
      externalFontRequests: studentExtFonts
    } = await setupPage(browser, {
      data: createBaseFixture(),
      studentId: '66000001',
      studentName: 'สมชาย ใจดี'
    });

    await studentPage.goto(`${srv.base}/activities/checkin-ontime`);
    await studentPage.waitForSelector('#checkin-loc-btn-checkin-ontime');
    await studentPage.evaluate(() => document.fonts && document.fonts.ready);
    assert.deepEqual(studentExtFonts, [], 'Activity page must make zero external font CDN requests');
    assert.equal(await studentPage.evaluate(() => window.mockListeners.size), 0, 'Check-in must not open any onSnapshot listeners');
    assert.equal(await studentPage.locator('#btn-checkin-submit-checkin-ontime').isDisabled(), true);

    assert.equal(await studentPage.locator('#checkin-file-checkin-ontime').evaluate(el => el.hasAttribute('capture')), false);
    const studentFontFamily = await studentPage.locator('#dynamic-checkin-ontime .checkin-title').evaluate(el => getComputedStyle(el).fontFamily);
    assert(studentFontFamily.includes('Inter') && studentFontFamily.includes('IBM Plex Sans Thai'));
    assert.equal((await studentPage.locator('#dynamic-checkin-ontime').innerText()).includes('ความแม่นยำ'), false);

    // Coarse GPS accuracy still passes inside radius
    await studentPage.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.756331, longitude: 100.501765, accuracy: 250 } };
    });
    await studentPage.locator('#checkin-loc-btn-checkin-ontime').click();
    await studentPage.waitForFunction(() => (document.getElementById('checkin-loc-status-checkin-ontime')?.textContent || '').includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));
    assert.equal(await studentPage.locator('#checkin-step-1-checkin-ontime').evaluate(el => el.classList.contains('is-complete')), true);

    // Outside radius -> rejected
    await studentPage.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.7595, longitude: 100.501765, accuracy: 15 } };
    });
    await studentPage.locator('#checkin-loc-btn-checkin-ontime').click();
    await studentPage.waitForFunction(() => (document.getElementById('checkin-loc-status-checkin-ontime')?.textContent || '').includes('อยู่นอกพื้นที่เช็คชื่อ'));
    assert.equal(await studentPage.locator('#btn-checkin-submit-checkin-ontime').isDisabled(), true);

    // Inside radius + portrait JPEG photo -> natural ratio & <= 800px
    await studentPage.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.75642, longitude: 100.50181, accuracy: 142.4 } };
    });
    await studentPage.locator('#checkin-loc-btn-checkin-ontime').click();
    await studentPage.waitForFunction(() => (document.getElementById('checkin-loc-status-checkin-ontime')?.textContent || '').includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));
    await studentPage.locator('#checkin-file-checkin-ontime').setInputFiles(SAMPLE_IMAGE_PATH);
    await studentPage.waitForSelector('#checkin-photo-preview-checkin-ontime');
    const photoMeta = await studentPage.evaluate(() => {
      const img = document.getElementById('checkin-photo-preview-checkin-ontime');
      const rect = img.getBoundingClientRect();
      return {
        naturalRatio: img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0,
        renderedRatio: rect.height ? rect.width / rect.height : 0
      };
    });
    assert(Math.abs(photoMeta.renderedRatio - photoMeta.naturalRatio) < 0.05);
    assert(Math.abs(photoMeta.naturalRatio - 1) > 0.1);

    // Responsive check across all 8 widths + >= 44px touch targets
    for (const width of [320, 375, 390, 414, 768, 1024, 1440, 2560]) {
      await studentPage.setViewportSize({ width, height: 900 });
      assert.equal(await studentPage.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Check-in overflow at ${width}px`);
      const btnHeights = await studentPage
        .locator('#dynamic-checkin-ontime .checkin-action-btn, #dynamic-checkin-ontime .checkin-upload-label, #dynamic-checkin-ontime .checkin-submit-btn')
        .evaluateAll(els => els.map(e => e.getBoundingClientRect().height));
      assert(btnHeights.every(h => h >= 44), `Touch targets < 44px at ${width}px`);
    }

    await studentPage.setViewportSize({ width: 1280, height: 800 });
    await studentPage.locator('#btn-checkin-submit-checkin-ontime').click();
    await studentPage.waitForFunction(() => (document.getElementById('checkin-box-checkin-ontime')?.textContent || '').includes('เช็คชื่อเรียบร้อยแล้ว'));

    const ontimeDocs = await studentPage.evaluate(() => ({
      rec: window.mockData.checkins['checkin-ontime_66000001'],
      photo: window.mockData.checkin_photos['checkin-ontime_66000001'],
      devices: Object.values(window.mockData.checkin_devices || {}),
      deviceId: window.DE06.storage.getItem('de06_device_id'),
      localLock: window.DE06.storage.getItem('de06_checkin_checkin-ontime')
    }));
    assert.equal(ontimeDocs.rec.status, 'ontime');
    assert.equal(ontimeDocs.rec.isManual, false);
    assert.equal(ontimeDocs.rec.accuracy, 142.4);
    assert(ontimeDocs.photo && ontimeDocs.photo.imageUrl.startsWith('data:image/jpeg;base64,'));
    assert.equal(ontimeDocs.devices.length, 1);
    assert.equal(ontimeDocs.localLock, '66000001');

    // Second student on same device -> blocked by device lock (both localStorage + Firestore tx)
    const lockSnapshot = await studentPage.evaluate(() => ({
      data: window.mockData,
      deviceId: window.DE06.storage.getItem('de06_device_id'),
      checkinLock: window.DE06.storage.getItem('de06_checkin_checkin-ontime')
    }));
    const { page: st2LockPage, errors: st2LockErrs } = await setupPage(browser, {
      data: lockSnapshot.data,
      studentId: '66000002',
      studentName: 'สมหญิง รักเรียน'
    });
    await st2LockPage.addInitScript(
      ({ deviceId, checkinLock }) => {
        localStorage.setItem('de06_device_id', deviceId);
        localStorage.setItem('de06_checkin_checkin-ontime', checkinLock);
      },
      { deviceId: lockSnapshot.deviceId, checkinLock: lockSnapshot.checkinLock }
    );
    await st2LockPage.goto(`${srv.base}/activities/checkin-ontime`);
    await st2LockPage.waitForFunction(() => (document.getElementById('checkin-box-checkin-ontime')?.textContent || '').includes('อุปกรณ์นี้ถูกใช้เช็คชื่อรอบนี้แล้ว'));
    assert.deepEqual(st2LockErrs, []);
    await st2LockPage.close();

    // Late, Before, Closed, Half-coord
    await studentPage.evaluate(() => {
      localStorage.setItem('de06_current_session', JSON.stringify({ studentId: '66000001', name: 'สมชาย ใจดี' }));
    });
    await studentPage.goto(`${srv.base}/activities/checkin-late`);
    await studentPage.waitForSelector('#checkin-loc-btn-checkin-late');
    await studentPage.locator('#checkin-loc-btn-checkin-late').click();
    await studentPage.waitForFunction(() => (document.getElementById('checkin-loc-status-checkin-late')?.textContent || '').includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));
    await studentPage.locator('#checkin-file-checkin-late').setInputFiles(SAMPLE_IMAGE_PATH);
    await studentPage.waitForFunction(() => !document.getElementById('btn-checkin-submit-checkin-late')?.disabled);
    await studentPage.locator('#btn-checkin-submit-checkin-late').click();
    await studentPage.waitForFunction(() => (document.getElementById('checkin-box-checkin-late')?.textContent || '').includes('มาสาย'));
    assert.equal(await studentPage.evaluate(() => window.mockData.checkins['checkin-late_66000001'].status), 'late');

    await studentPage.goto(`${srv.base}/activities/checkin-before`);
    await studentPage.waitForFunction(() => (document.getElementById('checkin-box-checkin-before')?.textContent || '').includes('ยังไม่ถึงเวลาเปิดรับเช็คชื่อ'));
    await studentPage.goto(`${srv.base}/activities/checkin-closed`);
    await studentPage.waitForFunction(() => (document.getElementById('checkin-box-checkin-closed')?.textContent || '').includes('ปิดรับเช็คชื่อแล้ว'));
    await studentPage.goto(`${srv.base}/activities/checkin-halfcoord`);
    await studentPage.waitForFunction(() => (document.getElementById('checkin-box-checkin-halfcoord')?.textContent || '').includes('ยังไม่ได้ตั้งค่าพิกัดจุดเช็คชื่อ'));

    assert.deepEqual(studentErrors, []);
    await studentPage.close();

    // PART 1.5: DE06.time clock-spoofing & fail-closed checks
    serverHeadMode = 'fixed';
    serverFixedDateMs = Date.parse('2026-09-12T07:30:00+07:00');
    {
      const { page: p, errors: errs } = await setupPage(browser, {
        data: createBaseFixture(),
        studentId: '66000001',
        studentName: 'สมชาย ใจดี',
        spoofClientMs: Date.parse('2026-09-12T09:30:00+07:00')
      });
      await p.goto(`${srv.base}/activities/checkin-clock`);
      await p.waitForFunction(() => (document.getElementById('checkin-box-checkin-clock')?.textContent || '').includes('ยังไม่ถึงเวลาเปิดรับเช็คชื่อ'));
      assert.equal(await p.locator('#checkin-loc-btn-checkin-clock').count(), 0);
      assert.deepEqual(errs, []);
      await p.close();
    }

    serverFixedDateMs = Date.parse('2026-09-12T10:30:00+07:00');
    {
      const { page: p, errors: errs } = await setupPage(browser, {
        data: createBaseFixture(),
        studentId: '66000001',
        studentName: 'สมชาย ใจดี',
        spoofClientMs: Date.parse('2026-09-12T08:30:00+07:00')
      });
      await p.goto(`${srv.base}/activities/checkin-clock`);
      await p.waitForFunction(() => (document.getElementById('checkin-box-checkin-clock')?.textContent || '').includes('ปิดรับเช็คชื่อแล้ว'));
      assert.equal(await p.locator('#checkin-loc-btn-checkin-clock').count(), 0);
      assert.deepEqual(errs, []);
      await p.close();
    }

    serverFixedDateMs = Date.parse('2026-09-12T08:45:00+07:00');
    {
      const { page: p, errors: errs } = await setupPage(browser, {
        data: createBaseFixture(),
        studentId: '66000001',
        studentName: 'สมชาย ใจดี',
        spoofClientMs: Date.parse('2026-09-12T08:15:00+07:00')
      });
      await p.goto(`${srv.base}/activities/checkin-clock`);
      await p.waitForSelector('#checkin-loc-btn-checkin-clock');
      await p.locator('#checkin-loc-btn-checkin-clock').click();
      await p.waitForFunction(() => (document.getElementById('checkin-loc-status-checkin-clock')?.textContent || '').includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));
      await p.locator('#checkin-file-checkin-clock').setInputFiles(SAMPLE_IMAGE_PATH);
      await p.waitForFunction(() => !document.getElementById('btn-checkin-submit-checkin-clock')?.disabled);
      await p.locator('#btn-checkin-submit-checkin-clock').click();
      await p.waitForFunction(() => (document.getElementById('checkin-box-checkin-clock')?.textContent || '').includes('มาสาย'));
      assert.equal(await p.evaluate(() => window.mockData.checkins['checkin-clock_66000001'].status), 'late');
      assert.deepEqual(errs, []);
      await p.close();
    }

    serverHeadMode = 'fail';
    {
      const { page: p } = await setupPage(browser, {
        data: createBaseFixture(),
        studentId: '66000001',
        studentName: 'สมชาย ใจดี'
      });
      await p.goto(`${srv.base}/activities/checkin-clock`);
      await p.waitForFunction(() => document.body.innerText.includes('ไม่สามารถยืนยันเวลากลางจากเซิร์ฟเวอร์ได้'));
      assert.equal(await p.locator('#checkin-loc-btn-checkin-clock').count(), 0);
      await p.close();
    }
    serverHeadMode = 'real';

    // PART 2: Admin check-in activity creation, Google Maps parser, lazy photo, manual check-in, cancel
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
        checkedAt: '11/12/2569 08:45:10',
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
      'checkin-ontime_dev-111': { activityId: 'checkin-ontime', studentId: '66000001', deviceId: 'dev-111' }
    };

    const { page: adminPage, errors: adminErrors, externalFontRequests: adminExtFonts } = await setupPage(browser, {
      data: adminFixture,
      studentId: ''
    });
    await adminPage.goto(`${srv.base}/admin`);
    await adminPage.evaluate(() => document.fonts && document.fonts.ready);
    assert.deepEqual(adminExtFonts, []);
    await adminPage.locator('#adminLoginInput').fill('fixture-master');
    await adminPage.locator('#adminLoginInput').press('Enter');
    await adminPage.waitForSelector('#adminPanel');
    await adminPage.waitForFunction(() => document.querySelectorAll('#activitiesContainer .task-card-admin').length === 6);

    await adminPage.getByRole('button', { name: 'เพิ่มกิจกรรม', exact: true }).click();
    await adminPage.locator('#activityTypeDialog button[data-activity-type="checkin"]').click();
    const newIdx = await adminPage.evaluate(() => document.querySelectorAll('#activitiesContainer .task-card-admin').length - 1);
    const editor = adminPage.locator('#activity-card-' + newIdx);
    await editor.locator('.activity-title-input').fill('เช็คชื่อรอบทดสอบแอดมิน');

    await editor.locator('#checkin-parse-input-' + newIdx).fill('https://maps.app.goo.gl/shortlink123');
    await editor.locator('#checkin-parse-input-' + newIdx).dispatchEvent('change');
    assert((await editor.locator('#checkin-geo-msg-' + newIdx).innerText()).includes('ลิงก์ย่อ'));

    const fullMapsUrl = 'https://www.google.com/maps/place/Test/@13.7500,100.5000,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d13.756331!4d100.501765';
    await editor.locator('#checkin-parse-input-' + newIdx).fill(fullMapsUrl);
    await editor.locator('#checkin-parse-input-' + newIdx).dispatchEvent('change');
    assert.equal(await editor.locator('#checkin-lat-' + newIdx).inputValue(), '13.756331');
    assert.equal(await editor.locator('#checkin-lng-' + newIdx).inputValue(), '100.501765');

    await adminPage.setViewportSize({ width: 1440, height: 900 });
    await adminPage.getByRole('tab', { name: 'ดูผลตอบรับและส่งออกชีต' }).click();
    const readsBeforeResp = await adminPage.evaluate(() => window.mockReads.length);
    await adminPage.locator('#responseActivitySelect').selectOption('checkin-ontime');
    await adminPage.waitForSelector('.checkin-summary-grid');
    const readsDuringResp = await adminPage.evaluate(start => window.mockReads.slice(start), readsBeforeResp);
    assert.equal(readsDuringResp.some(r => r.startsWith('checkin_photos')), false, 'checkin_photos must NOT load lazily until ดูรูป clicked');

    await adminPage.locator('#checkinCheckedContainer tr', { hasText: '66000001' }).getByRole('button', { name: 'ดูรูป', exact: true }).click();
    await adminPage.waitForSelector('#imageModalBody img');
    assert.equal(await adminPage.locator('#imageModalBody a').count(), 0);
    await adminPage.keyboard.press('Escape');

    await adminPage.locator('#checkinAbsentContainer tr', { hasText: '66000003' }).getByRole('button', { name: 'เช็คชื่อ มาสาย', exact: true }).click();
    await adminPage.waitForFunction(() => (document.querySelector('.checkin-summary-card.is-late .checkin-summary-value')?.textContent || '').trim().startsWith('1'));

    await adminPage.locator('#checkinCheckedContainer tr', { hasText: '66000001' }).getByRole('button', { name: 'ยกเลิก', exact: true }).click();
    await adminPage.waitForFunction(() => (document.querySelector('.checkin-summary-card.is-ontime .checkin-summary-value')?.textContent || '').trim().startsWith('0'));

    assert.deepEqual(adminErrors, []);
    await adminPage.close();

    // PART 3: permission-denied fallback to dynamic_submissions
    const deniedList = ['checkins', 'checkin_photos', 'checkin_devices'];
    const fbFixture = createBaseFixture();
    fbFixture.dynamic_submissions = {
      'form-real-1': {
        activityId: 'form-1',
        activityTitle: 'แบบสอบถามทั่วไป',
        studentId: '66000001',
        formData: { หัวข้อ: 'คำตอบจริง' },
        timestamp: { seconds: 1796950000 }
      }
    };
    const { page: fbStudent, errors: fbStudentErrors } = await setupPage(browser, {
      data: fbFixture,
      studentId: '66000001',
      studentName: 'สมชาย ใจดี',
      deniedCollections: deniedList
    });
    await fbStudent.goto(`${srv.base}/activities/checkin-ontime`);
    await fbStudent.waitForSelector('#checkin-loc-btn-checkin-ontime');
    await fbStudent.locator('#checkin-loc-btn-checkin-ontime').click();
    await fbStudent.waitForFunction(() => (document.getElementById('checkin-loc-status-checkin-ontime')?.textContent || '').includes('อยู่ในพื้นที่เช็คชื่อแล้ว'));
    await fbStudent.locator('#checkin-file-checkin-ontime').setInputFiles(SAMPLE_IMAGE_PATH);
    await fbStudent.waitForFunction(() => !document.getElementById('btn-checkin-submit-checkin-ontime')?.disabled);
    await fbStudent.locator('#btn-checkin-submit-checkin-ontime').click();
    await fbStudent.waitForFunction(() => (document.getElementById('checkin-box-checkin-ontime')?.textContent || '').includes('เช็คชื่อเรียบร้อยแล้ว'));
    const fbSaved = await fbStudent.evaluate(() => ({
      rec: window.mockData.dynamic_submissions['checkin-ontime_66000001'],
      sharedDb: window.mockData
    }));
    assert.equal(fbSaved.rec.formType, 'checkin');
    assert.deepEqual(fbStudentErrors, []);
    await fbStudent.close();

    // Verify /history ignores fallback checkin docs
    const { page: fbHistory, errors: fbHistErrors } = await setupPage(browser, {
      data: fbSaved.sharedDb,
      studentId: '66000001',
      studentName: 'สมชาย ใจดี',
      deniedCollections: deniedList
    });
    await fbHistory.goto(`${srv.base}/history`);
    await fbHistory.waitForFunction(() => document.getElementById('booking-details-content')?.getAttribute('aria-busy') === 'false');
    assert.equal(await fbHistory.locator('.history-card').count(), 1);
    assert((await fbHistory.locator('.history-card').first().innerText()).includes('แบบสอบถามทั่วไป'));
    assert.deepEqual(fbHistErrors, []);
    await fbHistory.close();

    assert(fs.readFileSync(path.join(root, 'src', 'services', 'configService.ts'), 'utf8').includes('lookupStudentFast'));
    console.log('SPA Check-in browser suite: deep-link redirect, DE06.time clock-spoof & fail-closed, student check-in, admin responses, dynamic_submissions fallback, and 8 responsive widths passed.');
  } finally {
    await browser.close();
    await srv.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});

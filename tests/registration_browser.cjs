const assert = require('node:assert');
const {
  launchBrowser,
  startDistServer,
  mockFirebaseInitScript,
  routeLocalOnly
} = require('./e2e_browser.cjs');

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
      'reg-main': {
        id: 'reg-main',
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
        regCheckinRequireGeo: false
      },
      'reg-before': {
        id: 'reg-before',
        title: 'ลงทะเบียนรอบล่วงหน้า',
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
        id: 'reg-closed',
        title: 'ลงทะเบียนรอบปิดแล้ว',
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
        id: 'reg-geo',
        title: 'ลงทะเบียนพร้อมเช็คอินพิกัด',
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
        id: 'reg-ci-before',
        title: 'ลงทะเบียนก่อนเวลาเช็คอิน',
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
        id: 'reg-spoof',
        title: 'ลงทะเบียนทดสอบเวลากลาง',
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
        registeredAt: '01/01/2563 09:00:00',
        checkedIn: false
      }
    }
  };
}

function regAddonInitScript(opts) {
  if (typeof opts.clockOffsetMs === 'number' && opts.clockOffsetMs !== 0) {
    const OrigDate = Date;
    const offset = opts.clockOffsetMs;
    const SpoofDate = class extends OrigDate {
      constructor(...args) {
        if (args.length === 0) super(OrigDate.now() + offset);
        else super(...args);
      }
      static now() {
        return OrigDate.now() + offset;
      }
    };
    SpoofDate.parse = OrigDate.parse;
    SpoofDate.UTC = OrigDate.UTC;
    window.Date = SpoofDate;
  }

  window.mockGeoState = {
    mode: 'success',
    coords: { latitude: 13.756331, longitude: 100.501765, accuracy: 12 }
  };
  const fakeGeolocation = {
    getCurrentPosition(success, error) {
      setTimeout(() => {
        const st = window.mockGeoState || {};
        if (st.mode === 'error') {
          if (typeof error === 'function') error({ code: st.errorCode || 1, message: 'Mock geo error' });
          return;
        }
        if (typeof success === 'function') {
          success({ coords: Object.assign({}, st.coords), timestamp: Date.now() });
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
  page.on('pageerror', e => {
    if (!/ViewTransition opt-in disabled/i.test(e.message)) errors.push('pageerror: ' + e.message);
  });
  page.on('console', msg => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!/status of 404 \(Not Found\)/.test(txt)) errors.push('console.error: ' + txt);
    }
  });
  await page.addInitScript(mockFirebaseInitScript, payload);
  await page.addInitScript(regAddonInitScript, payload);
  await routeLocalOnly(page, { apiMock: true });
  return { page, errors };
}

(async () => {
  let serverHeadMode = 'real';
  let serverFixedDateMs = Date.now();

  const srv = await startDistServer({
    onRequest: async (req, res) => {
      if (req.method === 'HEAD' || (req.url || '').includes('?_ts=')) {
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
    // 1. Admin registration creation & validation
    const { page: adminPage, errors: adminErrors } = await setupPage(browser, { data: createBaseFixture() });
    await adminPage.goto(`${srv.base}/admin`);
    await adminPage.locator('#adminLoginInput').fill('fixture-master');
    await adminPage.locator('#adminLoginInput').press('Enter');
    await adminPage.waitForSelector('#adminPanel');
    await adminPage.waitForFunction(() => document.querySelectorAll('#activitiesContainer .task-card-admin').length === 6);

    await adminPage.getByRole('button', { name: 'เพิ่มกิจกรรม', exact: true }).click();
    await adminPage.locator('#activityTypeDialog button[data-activity-type="registration"]').click();
    const newIdx = await adminPage.evaluate(() => document.querySelectorAll('#activitiesContainer .task-card-admin').length - 1);
    const regCard = adminPage.locator('#activity-card-' + newIdx);

    await regCard.locator('input[aria-label="คำนำหน้าเลขลงทะเบียน"]').fill('CAMP-');
    await regCard.locator('#reg-pad-' + newIdx + ' .vp-trigger').click();
    await regCard.locator('#reg-pad-' + newIdx + ' .vp-opt').filter({ hasText: '3 หลัก' }).click();
    await regCard.locator('input[aria-label="เลขเริ่มต้น"]').fill('50');
    await regCard.locator('input[aria-label="เลขสิ้นสุด"]').fill('10');

    // Invalid number range fails save validation
    await adminPage.locator('#btnSaveAllChanges').click();
    await adminPage.waitForFunction(() => (document.getElementById('globalMsg')?.textContent || '').includes('เลขสิ้นสุด'));

    // Fix range & set invalid time window
    await regCard.locator('input[aria-label="เลขสิ้นสุด"]').fill('55');
    await regCard.locator('input[aria-label="เวลาเริ่มเปิดลงทะเบียน"]').fill('2026-12-12T12:00');
    await regCard.locator('input[aria-label="เวลาปิดรับลงทะเบียน"]').fill('2026-12-12T10:00');
    await adminPage.locator('#btnSaveAllChanges').click();
    await adminPage.waitForFunction(() => (document.getElementById('globalMsg')?.textContent || '').includes('เวลาเริ่มเปิดลงทะเบียน'));

    // Enable check-in + require geo without coords -> rejected
    await regCard.locator('input[aria-label="เวลาเริ่มเปิดลงทะเบียน"]').fill('2026-12-12T08:00');
    await regCard.locator('input[aria-label="เวลาปิดรับลงทะเบียน"]').fill('2026-12-12T18:00');
    await adminPage.locator('#reg-checkin-enabled-' + newIdx).check();
    await adminPage.locator('#reg-checkin-geo-' + newIdx).check();
    await adminPage.locator('#btnSaveAllChanges').click();
    await adminPage.waitForFunction(() => (document.getElementById('globalMsg')?.textContent || '').includes('พิกัด'));

    // Valid coords, groups, duplicate lock ID check
    await regCard.locator('input[aria-label="ละติจูด"]').fill(String(TARGET_LAT));
    await regCard.locator('input[aria-label="ลองจิจูด"]').fill(String(TARGET_LNG));
    await adminPage.locator('#reg-group-enabled-' + newIdx).check();
    await regCard.locator('input[aria-label="ชื่อกลุ่มที่ 1"]').fill('ทีม A');
    await regCard.locator('input[aria-label="ชื่อกลุ่มที่ 2"]').fill('ทีม B');
    await regCard.locator('input[aria-label="รหัสนักศึกษาที่ล็อกเข้ากลุ่มที่ 1"]').fill('66000001');
    await regCard.locator('input[aria-label="รหัสนักศึกษาที่ล็อกเข้ากลุ่มที่ 2"]').fill('66000001');
    await adminPage.locator('#btnSaveAllChanges').click();
    await adminPage.waitForFunction(() => (document.getElementById('globalMsg')?.textContent || '').includes('ล็อกซ้ำ'));

    await regCard.locator('input[aria-label="รหัสนักศึกษาที่ล็อกเข้ากลุ่มที่ 2"]').fill('66000002');
    const previewText = await adminPage.locator('#reg-preview-' + newIdx).textContent();
    assert(previewText.includes('CAMP-050') && previewText.includes('CAMP-055') && previewText.includes('6 ที่นั่ง'));
    await adminPage.locator('#btnSaveAllChanges').click();
    await adminPage.waitForFunction(() => (document.getElementById('globalMsg')?.textContent || '').includes('สำเร็จ'));
    assert.deepEqual(adminErrors, []);
    await adminPage.close();

    // 2. Clock-spoof resistance, share link, sequential numbering & geo check-in
    const sharedFixture = createBaseFixture();
    serverHeadMode = 'fixed';
    serverFixedDateMs = Date.UTC(2026, 4, 31, 12, 0, 0);
    const { page: spoofPage, errors: spoofErrors } = await setupPage(browser, {
      data: sharedFixture,
      studentId: '66000001',
      studentName: 'สมชาย ใจดี',
      clockOffsetMs: 365 * 24 * 60 * 60 * 1000
    });
    await spoofPage.goto(`${srv.base}/activities/reg-spoof`);
    await spoofPage.waitForFunction(() => (document.getElementById('reg-box-reg-spoof')?.textContent || '').includes('ยังไม่ถึงเวลาเปิดรับลงทะเบียน'));
    assert.strictEqual(await spoofPage.locator('#btn-reg-submit-reg-spoof').count(), 0);
    assert.deepEqual(spoofErrors, []);
    await spoofPage.close();
    serverHeadMode = 'real';

    const { page: st1Page, errors: st1Errors } = await setupPage(browser, {
      data: sharedFixture,
      studentId: '66000001',
      studentName: 'สมชาย ใจดี'
    });
    await st1Page.goto(`${srv.base}/activities/reg-before`);
    await st1Page.waitForFunction(() => (document.getElementById('reg-box-reg-before')?.textContent || '').includes('ยังไม่ถึงเวลาเปิดรับลงทะเบียน'));

    // reg-main: share button & direct short-link guest login
    await st1Page.goto(`${srv.base}/activities/reg-main`);
    await st1Page.waitForSelector('#btn-reg-submit-reg-main');
    await st1Page.evaluate(() => {
      window.__copiedShareUrl = '';
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async text => { window.__copiedShareUrl = text; } }
      });
    });
    await st1Page.locator('.page-share-btn').click();
    await st1Page.waitForFunction(() => Boolean(window.__copiedShareUrl));
    const sharedUrl = await st1Page.evaluate(() => window.__copiedShareUrl);
    const expectedRegCode = await st1Page.evaluate(() => window.DE06.shortLink.fromId('reg-main'));
    assert.strictEqual(sharedUrl, `${srv.base}/?a=${expectedRegCode}`);

    const { page: shareGuest, errors: shareGuestErrors } = await setupPage(browser, { data: createBaseFixture(), studentId: '' });
    await shareGuest.goto(sharedUrl);
    await shareGuest.locator('#studentId').fill('66000001');
    await Promise.all([
      shareGuest.waitForURL(new RegExp(`/activities/${expectedRegCode}$`)),
      shareGuest.locator('#btnLogin').click()
    ]);
    await shareGuest.waitForSelector('#btn-reg-submit-reg-main');
    assert.deepEqual(shareGuestErrors, []);
    await shareGuest.close();

    // Register student 1 -> DE-010 & locked group หัวใจแดง, then self check-in
    await st1Page.locator('#btn-reg-submit-reg-main').click();
    await st1Page.waitForSelector('#reg-box-reg-main .reg-code-display');
    assert.strictEqual((await st1Page.locator('#reg-box-reg-main .reg-code-display').textContent()).trim(), 'DE-010');
    assert.strictEqual((await st1Page.locator('#reg-box-reg-main .reg-group-badge').textContent()).trim(), 'หัวใจแดง');

    await st1Page.setViewportSize({ width: 390, height: 844 });
    assert.strictEqual(await st1Page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    await st1Page.setViewportSize({ width: 1280, height: 800 });

    await st1Page.locator('#btn-reg-checkin-reg-main').click();
    await st1Page.waitForFunction(() => (document.getElementById('reg-box-reg-main')?.textContent || '').includes('เช็คอินเข้าร่วมงานแล้ว'));

    let liveData = await st1Page.evaluate(() => window.mockData);

    // Closed & check-in-before checks (use SPA client navigation via history/click or fresh page with liveData so mockData isn't reset)
    const { page: st1ClosedPage, errors: st1ClosedErrs } = await setupPage(browser, {
      data: liveData,
      studentId: '66000001',
      studentName: 'สมชาย ใจดี'
    });
    await st1ClosedPage.goto(`${srv.base}/activities/reg-closed`);
    await st1ClosedPage.waitForSelector('#reg-box-reg-closed .reg-code-display');
    assert.strictEqual((await st1ClosedPage.locator('#reg-box-reg-closed .reg-code-display').textContent()).trim(), 'C-03');
    assert((await st1ClosedPage.locator('#reg-box-reg-closed').textContent()).includes('หมดเวลาเช็คอินแล้ว'));

    await st1ClosedPage.goto(`${srv.base}/activities/reg-ci-before`);
    await st1ClosedPage.locator('#btn-reg-submit-reg-ci-before').click();
    await st1ClosedPage.waitForSelector('#reg-box-reg-ci-before .reg-code-display');
    assert((await st1ClosedPage.locator('#reg-box-reg-ci-before').textContent()).includes('ยังไม่ถึงเวลาเปิดเช็คอิน'));
    liveData = await st1ClosedPage.evaluate(() => window.mockData);
    assert.deepEqual(st1ClosedErrs, []);
    await st1ClosedPage.close();
    assert.deepEqual(st1Errors, []);
    await st1Page.close();

    // History page displays DE-010 + เช็คอินแล้ว & skips reg_counter_*
    const { page: histPage, errors: histErrors } = await setupPage(browser, {
      data: liveData,
      studentId: '66000001',
      studentName: 'สมชาย ใจดี'
    });
    await histPage.goto(`${srv.base}/history`);
    await histPage.waitForFunction(() => (document.getElementById('booking-details-content')?.textContent || '').includes('DE-010'));
    const histText = await histPage.locator('#booking-details-content').textContent();
    assert(histText.includes('DE-010') && histText.includes('เช็คอินแล้ว') && !histText.includes('reg_counter'));
    assert.deepEqual(histErrors, []);
    await histPage.close();

    // Student 2 registers -> DE-011 & geo check-in on reg-geo
    const { page: st2Page, errors: st2Errors } = await setupPage(browser, {
      data: liveData,
      studentId: '66000002',
      studentName: 'สมหญิง มานะ'
    });
    await st2Page.goto(`${srv.base}/activities/reg-main`);
    await st2Page.locator('#btn-reg-submit-reg-main').click();
    await st2Page.waitForSelector('#reg-box-reg-main .reg-code-display');
    assert.strictEqual((await st2Page.locator('#reg-box-reg-main .reg-code-display').textContent()).trim(), 'DE-011');
    assert.strictEqual((await st2Page.locator('#reg-box-reg-main .reg-group-badge').textContent()).trim(), 'หัวใจน้ำเงิน');

    const { page: st2GeoPage, errors: st2GeoErrors } = await setupPage(browser, {
      data: await st2Page.evaluate(() => window.mockData),
      studentId: '66000002',
      studentName: 'สมหญิง มานะ'
    });
    await st2GeoPage.goto(`${srv.base}/activities/reg-geo`);
    await st2GeoPage.locator('#btn-reg-submit-reg-geo').click();
    await st2GeoPage.waitForSelector('#reg-loc-btn-reg-geo');
    await st2GeoPage.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.7608, longitude: 100.501765, accuracy: 15 } };
    });
    await st2GeoPage.locator('#reg-loc-btn-reg-geo').click();
    await st2GeoPage.waitForFunction(() => (document.getElementById('reg-loc-status-reg-geo')?.textContent || '').includes('อยู่นอกพื้นที่'));
    assert.strictEqual(await st2GeoPage.locator('#btn-reg-checkin-reg-geo').isDisabled(), true);

    await st2GeoPage.evaluate(() => {
      window.mockGeoState = { mode: 'success', coords: { latitude: 13.75635, longitude: 100.50178, accuracy: 12 } };
    });
    await st2GeoPage.locator('#reg-loc-btn-reg-geo').click();
    await st2GeoPage.waitForFunction(() => !document.getElementById('btn-reg-checkin-reg-geo')?.disabled);
    await st2GeoPage.locator('#btn-reg-checkin-reg-geo').click();
    await st2GeoPage.waitForFunction(() => (document.getElementById('reg-box-reg-geo')?.textContent || '').includes('เช็คอินเข้าร่วมงานแล้ว'));
    liveData = await st2GeoPage.evaluate(() => window.mockData);
    assert.deepEqual(st2GeoErrors, []);
    await st2GeoPage.close();
    assert.deepEqual(st2Errors, []);
    await st2Page.close();

    // Student 3 sees reg-main full
    const { page: st3Page, errors: st3Errors } = await setupPage(browser, {
      data: liveData,
      studentId: '66000003',
      studentName: 'วิชัย รักเรียน'
    });
    await st3Page.goto(`${srv.base}/activities/reg-main`);
    await st3Page.waitForFunction(() => (document.getElementById('reg-box-reg-main')?.textContent || '').includes('ที่นั่งเต็มแล้ว'));
    assert.deepEqual(st3Errors, []);
    await st3Page.close();

    // 3. Admin registration responses management, group reshuffle, manual check-in, delete
    const { page: adminRespPage, errors: adminRespErrors } = await setupPage(browser, { data: liveData });
    await adminRespPage.goto(`${srv.base}/admin`);
    await adminRespPage.locator('#adminLoginInput').fill('fixture-master');
    await adminRespPage.locator('#adminLoginInput').press('Enter');
    await adminRespPage.waitForSelector('#adminPanel');
    await adminRespPage.getByRole('tab', { name: 'ดูผลตอบรับและส่งออกชีต' }).click();
    await adminRespPage.locator('#responseActivitySelect').selectOption('reg-main');
    await adminRespPage.waitForSelector('#regListContainer tbody tr');

    const summaryText = await adminRespPage.locator('.checkin-summary-grid').textContent();
    assert(summaryText.includes('ลงทะเบียนแล้ว') && summaryText.includes('เช็คอินแล้ว') && summaryText.includes('ยังไม่เช็คอิน') && summaryText.includes('ที่นั่งคงเหลือ'));

    await adminRespPage.locator('#regSearchInput').fill('DE-011');
    assert.strictEqual(await adminRespPage.locator('#regListContainer tbody tr').count(), 1);
    await adminRespPage.locator('#regSearchInput').fill('');
    assert.strictEqual(await adminRespPage.locator('#regListContainer tbody tr').count(), 2);

    await adminRespPage.waitForSelector('#participationTrackerSection');
    assert((await adminRespPage.locator('#participationTableContainer').textContent()).includes('66000003'));
    await adminRespPage.locator('#partTabDone').click();
    const doneText = await adminRespPage.locator('#participationTableContainer').textContent();
    assert(doneText.includes('66000001') && doneText.includes('66000002'));

    // Clear group for DE-011 -> randomize unassigned
    await adminRespPage.locator('#regListContainer tbody tr').nth(1).locator('select').selectOption('');
    await adminRespPage.waitForFunction(() => !document.getElementById('btnRegRandomizeUnassigned')?.disabled);
    await adminRespPage.locator('#btnRegRandomizeUnassigned').click();
    await adminRespPage.waitForFunction(() => window.mockData.dynamic_submissions['reg_reg-main_66000002']?.regGroup?.name === 'หัวใจน้ำเงิน');

    // Manual group change -> reshuffle all
    await adminRespPage.locator('#regListContainer tbody tr').nth(1).locator('select').selectOption('0');
    await adminRespPage.waitForFunction(() => window.mockData.dynamic_submissions['reg_reg-main_66000002']?.regGroup?.name === 'หัวใจแดง');
    await adminRespPage.locator('#responsesContent').getByRole('button', { name: 'ตัวเลือก' }).click();
    await adminRespPage.getByRole('menuitem', { name: /สุ่มกลุ่มใหม่ทั้งหมด/ }).click();
    await adminRespPage.waitForFunction(
      () =>
        window.mockData.dynamic_submissions['reg_reg-main_66000001']?.regGroup?.name === 'หัวใจแดง' &&
        window.mockData.dynamic_submissions['reg_reg-main_66000002']?.regGroup?.name === 'หัวใจน้ำเงิน'
    );

    // Manual check-in, cancel check-in, delete
    await adminRespPage.locator('#regListContainer tbody tr').nth(1).getByRole('button', { name: 'เช็คอิน', exact: true }).click();
    await adminRespPage.waitForFunction(() => document.querySelectorAll('#regListContainer tbody tr')[1]?.textContent?.includes('แอดมินเช็คอิน'));
    await adminRespPage.locator('#regListContainer tbody tr').nth(0).getByRole('button', { name: 'ยกเลิกเช็คอิน', exact: true }).click();
    await adminRespPage.waitForFunction(() => document.querySelectorAll('#regListContainer tbody tr')[0]?.textContent?.includes('ยังไม่เช็คอิน'));
    await adminRespPage.locator('#regListContainer tbody tr').nth(0).getByRole('button', { name: 'ลบ', exact: true }).click();
    await adminRespPage.waitForFunction(() => document.querySelectorAll('#regListContainer tbody tr').length === 1);

    assert.deepEqual(adminRespErrors, []);
    await adminRespPage.close();

    console.log('ALL SPA REGISTRATION BROWSER TESTS PASSED!');
  } finally {
    await browser.close();
    await srv.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});

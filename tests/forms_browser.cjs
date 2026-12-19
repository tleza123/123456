// Browser E2E verification for Phase 1 (Admin consolidated tabs + Hide/Show + Copy link),
// Phase 2 (Google Forms 11 question types, multi-section branching, quota/edit, ?activity=/?form= deep links, form stats),
// Phase 3 (Master Sheet sync), and Phase 4 (PWA manifest/push UI). Zero real DB writes.
const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '..');
const SAMPLE_IMAGE_PATH = path.join(root, 'IMG_3131.jpeg');

function createFixture() {
  return {
    config: {
      main: {
        PRICE_PER_SHIRT: 379,
        EXTRA_PRICE: 30,
        ADMIN_PASSWORD: 'fixture-master',
        MASTER_SHEET_URL: 'https://docs.google.com/spreadsheets/d/mock-master/edit',
        VAPID_PUBLIC_KEY: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
        PUSH_WORKER_URL: 'https://push.example.test',
        HOME_ANNOUNCEMENT: { enabled: false }
      }
    },
    activities: {
      'form-pro': {
        title: 'แบบประเมินและลงทะเบียนกิจกรรม DE 06',
        desc: 'แบบฟอร์มหลายส่วนรองรับเงื่อนไขข้ามหน้าและแนบภาพ',
        type: 'form',
        active: true,
        order: 1,
        formMaxResponsesPerStudent: 1,
        formAllowEditResponse: true,
        formConfirmationMsg: 'ส่งแบบประเมินเรียบร้อยแล้ว ขอบคุณครับ',
        formQuestions: [
          { id: 'q_text', type: 'text', label: 'ชื่อเล่น', description: 'กรอกชื่อที่สะดวกเรียก', required: true },
          { id: 'q_radio', type: 'radio', label: 'ต้องการเข้าร่วมเวิร์กชอปหรือไม่', options: ['เข้าร่วม', 'ไม่สะดวก'], allowOther: true, required: true, branchTargets: { '0': 'sec_detail', '1': '__submit__' } },
          { id: 'sec_detail', type: 'section', label: 'รายละเอียดผู้เข้าร่วม', description: 'กรอกข้อมูลเพิ่มเติมสำหรับผู้เข้าร่วม' },
          { id: 'q_textarea', type: 'textarea', label: 'สิ่งที่คาดหวัง', required: true },
          { id: 'q_num', type: 'number', label: 'จำนวนผู้ติดตาม', required: true },
          { id: 'q_cb', type: 'checkbox', label: 'หัวข้อที่สนใจ', options: ['การตลาด', 'เทคโนโลยี'], allowOther: true, required: true },
          { id: 'q_sel', type: 'select', label: 'ชั้นปี', options: ['ปี 1', 'ปี 2', 'ปี 3', 'ปี 4'], required: true },
          { id: 'q_date', type: 'date', label: 'วันที่สะดวก', required: true },
          { id: 'q_time', type: 'time', label: 'เวลาที่สะดวก', required: true },
          { id: 'sec_rate', type: 'section', label: 'ความพึงพอใจและหลักฐาน' },
          { id: 'q_scale', type: 'scale', label: 'ระดับความพร้อม', scaleMin: 1, scaleMax: 5, scaleMinLabel: 'น้อยมาก', scaleMaxLabel: 'มากที่สุด', required: true },
          { id: 'q_img', type: 'image_upload', label: 'แนบภาพบัตรนักศึกษา', required: false }
        ]
      },
      'form-unlimited': {
        title: 'แบบฟอร์มไม่จำกัดจำนวนครั้ง',
        desc: 'ทดสอบโควตาไม่จำกัด',
        type: 'form',
        active: true,
        order: 2,
        formMaxResponsesPerStudent: 0,
        formQuestions: [{ id: 'q_note', type: 'text', label: 'บันทึกเพิ่มเติม', required: true }]
      },
      'poll-sample': {
        title: 'โหวตวันจัดกิจกรรม',
        type: 'poll',
        active: true,
        order: 3,
        pollOptions: ['เสาร์', 'อาทิตย์']
      }
    },
    students: { '66000001': { name: 'สมชาย ใจดี' }, '66000002': { name: 'สมหญิง รักเรียน' } },
    bookings: { '66000001': { studentId: '66000001', studentName: 'สมชาย ใจดี', m: 1, summary: 'M (1)', totalPrice: 379, status: 'paid', paidAmount: 379 } },
    inquiries: { 'inq-1': { studentId: '66000001', studentName: 'สมชาย ใจดี', message: 'สอบถามเรื่องขนาดเสื้อ', status: 'pending' } },
    dynamic_submissions: {},
    push_subscriptions: { 'sub-1': { endpoint: 'https://push.example.test/1', studentId: '66000001' } },
    admin_audit_logs: {}
  };
}

function mockEnv({ data, studentId, studentName }) {
  window.mockData = data;
  window.mockWrites = [];
  window.mockListeners = new Set();
  window.unhandledErrors = [];
  addEventListener('unhandledrejection', e => window.unhandledErrors.push(String(e.reason)));

  function query(name, filters = [], ordering = null, max = Infinity, cursor = null) {
    return {
      where: (k, op, v) => query(name, [...filters, [k, v]], ordering, max, cursor),
      orderBy: (k, dir) => query(name, filters, [k, dir], max, cursor),
      limit: n => query(name, filters, ordering, n, cursor),
      startAfter: doc => query(name, filters, ordering, max, doc.id),
      onSnapshot(next, err) {
        const token = { name, emit: () => this.get().then(s => { if (window.mockListeners.has(token)) next(s); }).catch(err) };
        window.mockListeners.add(token); token.emit(); return () => window.mockListeners.delete(token);
      },
      async get() {
        let entries = Object.entries(window.mockData[name] || {}).filter(([, row]) => filters.every(([k, v]) => row[k] === v));
        if (ordering) entries.sort((a, b) => String(ordering[0] === '__name__' ? a[0] : a[1][ordering[0]]).localeCompare(String(ordering[0] === '__name__' ? b[0] : b[1][ordering[0]])) * (ordering[1] === 'desc' ? -1 : 1));
        if (cursor) entries = entries.slice(entries.findIndex(([id]) => id === cursor) + 1);
        const docs = entries.slice(0, max).map(([id, row]) => ({ id, data: () => structuredClone(row), ref: this.doc(id) }));
        return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) };
      },
      doc(id) {
        return {
          id,
          async get() { const row = window.mockData[name] && window.mockData[name][id]; return { exists: !!row, data: () => structuredClone(row), id }; },
          async set(row, opts) { window.mockWrites.push({ name, id }); window.mockData[name] = window.mockData[name] || {}; window.mockData[name][id] = opts && opts.merge ? Object.assign({}, window.mockData[name][id], row) : structuredClone(row); },
          async update(patch) { window.mockWrites.push({ name, id }); window.mockData[name] = window.mockData[name] || {}; window.mockData[name][id] = Object.assign({}, window.mockData[name][id], patch); },
          async delete() { if (window.mockData[name]) delete window.mockData[name][id]; }
        };
      },
      async add(row) { const ref = this.doc('sub-' + (window.mockWrites.length + 1)); await ref.set(row); return ref; }
    };
  }
  const db = {
    collection: query,
    enablePersistence: async () => {},
    batch: () => ({ set() {}, delete() {}, commit: async () => {} }),
    runTransaction: async fn => {
      const ops = [];
      const res = await fn({ get: r => r.get(), set: (r, row, opts) => ops.push(() => r.set(row, opts)), delete: r => ops.push(() => r.delete()) });
      for (const op of ops) await op();
      return res;
    }
  };
  function firestore() { return db; }
  firestore.FieldValue = { serverTimestamp: () => '2026-12-12T09:00:00Z' };
  firestore.FieldPath = { documentId: () => '__name__' };
  window.firebase = { initializeApp() {}, firestore };
  if (studentId && !localStorage.getItem('de06_current_session')) {
    localStorage.setItem('de06_current_session', JSON.stringify({ studentId, name: studentName || 'สมชาย ใจดี', activeSection: 'home-section' }));
  }
  window.alert = () => {};
  window.confirm = () => true;
}

const server = http.createServer((req, res) => {
  if (req.method === 'HEAD') { res.writeHead(200); res.end(); return; }
  if (req.url === '/mock-sheets-api') {
    req.resume();
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true, gid: 9988, sheetUrl: 'https://docs.google.com/spreadsheets/d/mock-master/edit#gid=9988' }));
    return;
  }
  const reqPath = decodeURIComponent(req.url.split('?')[0] === '/' ? '/index.html' : req.url.split('?')[0]);
  const filename = path.resolve(root, '.' + reqPath);
  if (!filename.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  try {
    const type = filename.endsWith('.html') ? 'text/html; charset=utf-8'
      : filename.endsWith('.js') ? 'application/javascript; charset=utf-8'
      : filename.endsWith('.css') ? 'text/css; charset=utf-8'
      : filename.endsWith('.webmanifest') ? 'application/manifest+json'
      : filename.endsWith('.woff2') ? 'font/woff2'
      : filename.endsWith('.png') ? 'image/png'
      : 'image/jpeg';
    res.setHeader('Content-Type', type);
    res.end(fs.readFileSync(filename));
  } catch { res.writeHead(404); res.end(); }
});

async function makePage(browser, payload) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => { if (!/ViewTransition opt-in disabled/i.test(e.message)) errors.push(e.message); });
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(mockEnv, payload);
  await page.route('**/*', r => /^(?:http:\/\/127\.0\.0\.1|blob:|data:)/.test(r.request().url()) ? r.continue() : r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  return { page, errors };
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'msedge' });
  const screenshotDir = process.env.PHASE_SCREENSHOT_DIR || '';
  if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true });

  try {
    // 1. Deep link ?activity=form-pro (unauthenticated -> login -> activity.html?id=form-pro) and ?form=form-pro (authenticated)
    const { page: guest, errors: guestErrs } = await makePage(browser, { data: createFixture(), studentId: '' });
    await guest.goto(base + '/index.html?activity=form-pro');
    await guest.locator('#studentId').fill('66000001');
    await Promise.all([guest.waitForURL(/activity\.html\?id=form-pro/), guest.locator('#btnLogin').click()]);
    await guest.waitForSelector('#custom-form-form-pro');

    // Authenticated ?form=form-pro redirects immediately
    await guest.goto(base + '/index.html?form=form-pro');
    await guest.waitForURL(/activity\.html\?id=form-pro/);
    await guest.waitForSelector('#custom-form-form-pro');

    // 2. Complete all 3 sections & all 11 question types
    // Section 1: text + radio ('เข้าร่วม' -> branches to sec_detail)
    assert((await guest.locator('#dynamic-form-pro').innerText()).includes('ส่วนที่ 1'));
    await guest.locator('input[name="fq_q_text"]').fill('ชาย');
    await guest.locator('input[name="fq_q_radio"][value="เข้าร่วม"]').check();
    await guest.locator('#btn-next-form-form-pro').click();

    // Section 2: textarea, number, checkbox (+other), select, date, time
    await guest.waitForSelector('textarea[name="fq_q_textarea"]');
    await guest.locator('textarea[name="fq_q_textarea"]').fill('อยากเรียนรู้การทำธุรกิจดิจิทัล');
    await guest.locator('input[name="fq_q_num"]').fill('2');
    await guest.locator('input[name="fq_q_cb"][value="การตลาด"]').check();
    await guest.locator('input[name="fq_q_cb"][value="__other__"]').check();
    await guest.locator('input[name="fq_q_cb__other"]').fill('การเงิน');
    await guest.locator('select[name="fq_q_sel"]').selectOption('ปี 2');
    await guest.locator('input[name="fq_q_date"]').fill('2026-12-20');
    await guest.locator('input[name="fq_q_time"]').fill('10:30');

    // Capture full-window student Phase 2 form screenshot on Section 2
    if (screenshotDir) {
      await guest.setViewportSize({ width: 1280, height: 900 });
      await guest.screenshot({ path: path.join(screenshotDir, 'student-phase2-form.png'), fullPage: true, animations: 'disabled' });
    }
    // Check responsive zero overflow across 320, 390, 768, 1440
    for (const width of [320, 390, 768, 1440]) {
      await guest.setViewportSize({ width, height: 900 });
      assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Student form overflow at ' + width);
    }
    await guest.setViewportSize({ width: 1280, height: 900 });

    await guest.locator('#btn-next-form-form-pro').click();

    // Section 3: scale + image_upload + submit
    await guest.waitForSelector('input[name="fq_q_scale"]');
    await guest.locator('input[name="fq_q_scale"][value="5"]').check();
    await guest.locator('input[type="file"]').setInputFiles(SAMPLE_IMAGE_PATH);
    await guest.waitForFunction(() => document.querySelector('#custom-form-form-pro img') !== null);
    await guest.locator('#btn-submit-form-form-pro').click();

    // Quota reached -> shows confirmation summary + แก้ไขคำตอบเดิม
    await guest.waitForFunction(() => {
      const box = document.getElementById('form-quota-box-form-pro');
      return box && !box.hidden && box.textContent.includes('ส่งแบบประเมินเรียบร้อยแล้ว');
    });
    assert.equal(await guest.locator('#form-quota-box-form-pro .gform-edit-btn').count(), 1, 'Editable form must show แก้ไขคำตอบเดิม');

    // Click แก้ไขคำตอบเดิม -> updates existing submission doc (still 1 doc total!)
    await guest.locator('#form-quota-box-form-pro .gform-edit-btn').click();
    await guest.waitForSelector('input[name="fq_q_text"]');
    assert.equal(await guest.locator('input[name="fq_q_text"]').inputValue(), 'ชาย');
    await guest.locator('input[name="fq_q_text"]').fill('ชาย (อัปเดต)');
    // Branch directly to __submit__ by choosing 'ไม่สะดวก'
    await guest.locator('input[name="fq_q_radio"][value="ไม่สะดวก"]').check();
    await guest.locator('#btn-next-form-form-pro').click();
    await guest.waitForFunction(() => Object.values(mockData.dynamic_submissions || {}).some(r => r.formAnswersById && r.formAnswersById.q_text === 'ชาย (อัปเดต)'));
    const subsAfterEdit = await guest.evaluate(() => Object.values(mockData.dynamic_submissions).filter(r => r.activityId === 'form-pro'));
    assert.equal(subsAfterEdit.length, 1, 'Editing response must update existing doc, not create a duplicate');
    const savedSubmission = subsAfterEdit[0];

    // Unlimited form (formMaxResponsesPerStudent: 0) allows multiple submissions
    await guest.goto(base + '/activity.html?id=form-unlimited');
    await guest.waitForSelector('input[name="fq_q_note"]');
    await guest.locator('input[name="fq_q_note"]').fill('ครั้งที่ 1');
    await guest.locator('#btn-submit-form-form-unlimited').click();
    await guest.waitForFunction(() => Object.values(mockData.dynamic_submissions || {}).filter(r => r.activityId === 'form-unlimited').length === 1);

    assert.deepEqual(guestErrs, [], 'Student form errors: ' + guestErrs.join('\n'));
    await guest.close();

    // 3. Admin Phase 1 + Phase 2 + Phase 3 + Phase 4 E2E
    const adminFixture = createFixture();
    adminFixture.dynamic_submissions = {
      'sub-1': Object.assign({}, savedSubmission, {
        formData: Object.assign({}, savedSubmission.formData, { 'ต้องการเข้าร่วมเวิร์กชอปหรือไม่': 'เข้าร่วม', 'ระดับความพร้อม': '5' }),
        formAnswersById: Object.assign({}, savedSubmission.formAnswersById, { q_radio: 'เข้าร่วม', q_scale: '5' })
      })
    };
    const { page: admin, errors: adminErrs } = await makePage(browser, { data: adminFixture, studentId: '' });
    await admin.goto(base + '/admin.html');
    await admin.locator('#adminLoginInput').fill('fixture-master');
    await admin.locator('#adminLoginInput').press('Enter');
    await admin.waitForFunction(() => isAdminAuthenticated && appActivities.length === 3);

    // Phase 1: 6 consolidated nav tabs, Hide/Show moves card to bottom below divider, Copy Share Link
    assert.equal(await admin.locator('.nav-tab').count(), 6, 'Admin must have 6 consolidated nav tabs');
    await admin.evaluate(() => {
      let copied = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async text => { copied = text; } }
      });
      copyActivityShareLink('form-pro');
      window._getCopied = () => copied;
    });
    await admin.waitForTimeout(30);
    const expectedFormCode = await admin.evaluate(() => DE06.shortLink.codeFor(appActivities.find(a => a.id === 'form-pro') || 'form-pro'));
    assert.equal(await admin.evaluate(() => window._getCopied()), 'https://de06.space/?a=' + expectedFormCode);

    // Verify short link works for both unauthenticated guest (with chat-app tracking params & uppercase code) and authenticated student
    const { page: shortGuest, errors: shortGuestErrs } = await makePage(browser, { data: createFixture(), studentId: '' });
    await shortGuest.goto(base + '/?a=' + expectedFormCode.toUpperCase() + '&fbclid=IwAR_test&openExternalBrowser=1');
    await shortGuest.locator('#studentId').fill('66000001');
    await Promise.all([
      shortGuest.waitForURL(new RegExp('activity\\.html\\?a=' + expectedFormCode)),
      shortGuest.locator('#btnLogin').click()
    ]);
    await shortGuest.waitForSelector('#custom-form-form-pro');
    await shortGuest.reload();
    await shortGuest.waitForSelector('#custom-form-form-pro');
    assert.deepEqual(shortGuestErrs, [], 'Short link guest errors: ' + shortGuestErrs.join('\n'));
    await shortGuest.close();

    // Hide poll-sample -> moves to bottom under hidden divider
    await admin.evaluate(() => toggleHideActivity(0));
    assert.equal(await admin.locator('.activities-hidden-divider').count(), 1);
    assert.equal(await admin.evaluate(() => appActivities[appActivities.length - 1].active), false);

    // Phase 1 & 2: Consolidated Responses tab (__bookings__, __inquiries__, and form analytics stats + lazy photo + Sheet sync)
    await admin.evaluate(() => switchTab('tab-responses'));
    await admin.locator('#responseActivitySelect').selectOption('__bookings__');
    await admin.waitForFunction(() => !document.getElementById('responsesBookingsPanel').hidden);
    await admin.locator('#responseActivitySelect').selectOption('__inquiries__');
    await admin.waitForFunction(() => !document.getElementById('responsesInquiriesPanel').hidden);
    await admin.locator('#responseActivitySelect').selectOption('form-pro');
    await admin.waitForSelector('.form-stats-grid');

    // Capture full-window admin consolidated Responses + Form Analytics screenshot
    if (screenshotDir) {
      await admin.setViewportSize({ width: 1440, height: 1100 });
      await admin.screenshot({ path: path.join(screenshotDir, 'admin-phase1-consolidated.png'), fullPage: false, animations: 'disabled' });
    }

    // Phase 3: Mock Master Sheet sync button
    const syncOk = await admin.evaluate(async () => {
      const origSync = DE06.sheets.syncTab;
      DE06.sheets.syncTab = async (_url, action, payload) => {
        if (action !== 'replaceActivitySheet' || !payload || !Array.isArray(payload.rows)) return { ok: false };
        return { ok: true, gid: 9988, sheetUrl: 'https://docs.google.com/spreadsheets/d/mock-master/edit#gid=9988' };
      };
      try { await syncCurrentResponseToSheet(); } finally { DE06.sheets.syncTab = origSync; }
      return document.getElementById('sheetSyncStatus').textContent || '';
    });
    assert(syncOk.includes('ซิงค์'), 'Sheet sync status should confirm sync, got: ' + syncOk);

    // Phase 4: Announcement tab has Push Sender card with subscriber count
    await admin.evaluate(() => switchTab('tab-announcement'));
    await admin.waitForSelector('#pushSenderCard');
    assert.equal(await admin.locator('#pushSenderCard').count(), 1);

    assert.deepEqual(adminErrs, [], 'Admin phase 1-4 errors: ' + adminErrs.join('\n'));
    await admin.close();

    console.log('Phase 1-4 forms & admin browser suite: deep links (?activity=/?form=), 11 question types, branching, quota/edit, consolidated tabs, hide/show, copy link, form stats, sheet sync, and push card passed.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });

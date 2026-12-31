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
        id: 'form-pro',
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
        id: 'form-unlimited',
        title: 'แบบฟอร์มไม่จำกัดจำนวนครั้ง',
        desc: 'ทดสอบโควตาไม่จำกัด',
        type: 'form',
        active: true,
        order: 2,
        formMaxResponsesPerStudent: 0,
        formQuestions: [{ id: 'q_note', type: 'text', label: 'บันทึกเพิ่มเติม', required: true }]
      },
      'poll-sample': {
        id: 'poll-sample',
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

async function makePage(browser, payload) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => {
    if (!/ViewTransition opt-in disabled/i.test(e.message)) errors.push(e.message);
  });
  page.on('console', m => {
    if (m.type() === 'error') {
      const txt = m.text();
      if (!/status of 404 \(Not Found\)/.test(txt)) errors.push(txt);
    }
  });
  await page.addInitScript(mockFirebaseInitScript, payload);
  await routeLocalOnly(page, {
    apiMock: (route, action, postData) => {
      let parsed = {};
      try {
        parsed = JSON.parse(postData);
      } catch {}
      if (action === 'replaceActivitySheet') {
        assert(Array.isArray(parsed.rows), 'replaceActivitySheet must send rows array');
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            gid: 9988,
            sheetUrl: 'https://docs.google.com/spreadsheets/d/mock-master/edit#gid=9988'
          })
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, success: true })
      });
    }
  });
  return { page, errors };
}

(async () => {
  const srv = await startDistServer();
  const browser = await launchBrowser('chromium');

  try {
    // 1. Deep link ?activity=form-pro (unauthenticated -> login -> /activities/form-pro) and ?form=form-pro
    const { page: guest, errors: guestErrs } = await makePage(browser, { data: createFixture(), studentId: '' });
    await guest.goto(`${srv.base}/?activity=form-pro`);
    await guest.locator('#studentId').fill('66000001');
    await Promise.all([guest.waitForURL(/\/activities\/form-pro$/), guest.locator('#btnLogin').click()]);
    await guest.waitForSelector('#custom-form-form-pro');

    await guest.goto(`${srv.base}/?form=form-pro`);
    await guest.waitForURL(/\/activities\/form-pro$/);
    await guest.waitForSelector('#custom-form-form-pro');

    // 2. Complete all 3 sections & all 11 question types
    assert((await guest.locator('#dynamic-form-pro').innerText()).includes('ส่วนที่ 1'));
    await guest.locator('input[name="fq_q_text"]').fill('ชาย');
    await guest.locator('input[name="fq_q_radio"][value="เข้าร่วม"]').check();
    await guest.locator('#btn-next-form-form-pro').click();

    await guest.waitForSelector('textarea[name="fq_q_textarea"]');
    await guest.locator('textarea[name="fq_q_textarea"]').fill('อยากเรียนรู้การทำธุรกิจดิจิทัล');
    await guest.locator('input[name="fq_q_num"]').fill('2');
    await guest.locator('input[name="fq_q_cb"][value="การตลาด"]').check();
    await guest.locator('input[name="fq_q_cb"][value="__other__"]').check();
    await guest.locator('input[name="fq_q_cb__other"]').fill('การเงิน');
    await guest.locator('select[name="fq_q_sel"]').selectOption('ปี 2');
    await guest.locator('input[name="fq_q_date"]').fill('2026-12-20');
    await guest.locator('input[name="fq_q_time"]').fill('10:30');

    for (const width of [320, 390, 768, 1440]) {
      await guest.setViewportSize({ width, height: 900 });
      assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Student form overflow at ' + width);
    }
    await guest.setViewportSize({ width: 1280, height: 900 });

    await guest.locator('#btn-next-form-form-pro').click();

    await guest.waitForSelector('input[name="fq_q_scale"]');
    await guest.locator('input[name="fq_q_scale"][value="5"]').check();
    await guest.locator('input[type="file"]').setInputFiles(SAMPLE_IMAGE_PATH);
    await guest.waitForFunction(() => document.querySelector('#custom-form-form-pro img') !== null);
    await guest.locator('#btn-submit-form-form-pro').click();

    // Quota reached -> confirmation summary + แก้ไขคำตอบ
    await guest.waitForFunction(() => {
      const box = document.getElementById('form-quota-box-form-pro');
      return box && box.textContent.includes('ส่งแบบประเมินเรียบร้อยแล้ว');
    });
    assert.equal(await guest.locator('#form-quota-box-form-pro .gform-edit-btn').count(), 1, 'Editable form must show edit button');

    await guest.locator('#form-quota-box-form-pro .gform-edit-btn').click();
    await guest.waitForSelector('input[name="fq_q_text"]');
    assert.equal(await guest.locator('input[name="fq_q_text"]').inputValue(), 'ชาย');
    await guest.locator('input[name="fq_q_text"]').fill('ชาย (อัปเดต)');
    await guest.locator('input[name="fq_q_radio"][value="ไม่สะดวก"]').check();
    await guest.locator('#btn-next-form-form-pro').click();
    await guest.waitForFunction(() =>
      Object.values(window.mockData.dynamic_submissions || {}).some(r => r.formAnswersById && r.formAnswersById.q_text === 'ชาย (อัปเดต)')
    );
    const subsAfterEdit = await guest.evaluate(() =>
      Object.values(window.mockData.dynamic_submissions).filter(r => r.activityId === 'form-pro')
    );
    assert.equal(subsAfterEdit.length, 1, 'Editing response must update existing doc, not create a duplicate');
    const savedSubmission = subsAfterEdit[0];

    // Unlimited form
    await guest.goto(`${srv.base}/activities/form-unlimited`);
    await guest.waitForSelector('input[name="fq_q_note"]');
    await guest.locator('input[name="fq_q_note"]').fill('ครั้งที่ 1');
    await guest.locator('#btn-submit-form-form-unlimited').click();
    await guest.waitForFunction(
      () => Object.values(window.mockData.dynamic_submissions || {}).filter(r => r.activityId === 'form-unlimited').length === 1
    );

    assert.deepEqual(guestErrs, [], 'Student form errors: ' + guestErrs.join('\n'));
    await guest.close();

    // 3. Admin Phase 1-4 E2E
    const adminFixture = createFixture();
    adminFixture.dynamic_submissions = {
      'sub-1': {
        ...savedSubmission,
        formData: { ...savedSubmission.formData, 'ต้องการเข้าร่วมเวิร์กชอปหรือไม่': 'เข้าร่วม', 'ระดับความพร้อม': '5' },
        formAnswersById: { ...savedSubmission.formAnswersById, q_radio: 'เข้าร่วม', q_scale: '5' }
      }
    };
    const { page: admin, errors: adminErrs } = await makePage(browser, { data: adminFixture, studentId: '' });
    await admin.goto(`${srv.base}/admin`);
    await admin.locator('#adminLoginInput').fill('fixture-master');
    await admin.locator('#adminLoginInput').press('Enter');
    await admin.waitForSelector('#adminPanel');
    await admin.waitForFunction(() => document.querySelectorAll('#activitiesContainer .task-card-admin').length === 3);

    assert.equal(await admin.locator('.nav-tab').count(), 6, 'Admin must have 6 consolidated nav tabs');
    await admin.evaluate(() => {
      window._copied = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async text => { window._copied = text; } }
      });
    });

    // Copy Share Link from ActionMenu on form-pro card
    await admin.locator('#activity-card-0 button[aria-label="จัดการกิจกรรม"]').click();
    await admin.getByRole('menuitem', { name: 'คัดลอกลิงก์' }).click();
    await admin.waitForFunction(() => Boolean(window._copied));
    const copiedUrl = await admin.evaluate(() => window._copied);
    const expectedFormCode = await admin.evaluate(() => window.DE06.shortLink.fromId('form-pro'));
    assert.equal(copiedUrl, `${srv.base}/?a=${expectedFormCode}`);

    // Guest short link flow with tracking params & uppercase code + F5 reload
    const { page: shortGuest, errors: shortGuestErrs } = await makePage(browser, { data: createFixture(), studentId: '' });
    await shortGuest.goto(`${srv.base}/?a=${expectedFormCode.toUpperCase()}&fbclid=IwAR_test&openExternalBrowser=1`);
    await shortGuest.locator('#studentId').fill('66000001');
    await Promise.all([
      shortGuest.waitForURL(new RegExp(`/activities/${expectedFormCode}$`)),
      shortGuest.locator('#btnLogin').click()
    ]);
    await shortGuest.waitForSelector('#custom-form-form-pro');
    await shortGuest.reload();
    await shortGuest.waitForSelector('#custom-form-form-pro');
    assert.deepEqual(shortGuestErrs, [], 'Short link guest errors: ' + shortGuestErrs.join('\n'));
    await shortGuest.close();

    // Hide activity -> moves to bottom under hidden divider
    await admin.locator('#activity-card-0 .activity-editor').evaluate(el => {
      el.open = true;
    });
    await admin.locator('#activity-card-0').getByRole('switch', { name: /เปิดให้เข้าร่วม|ซ่อนอยู่/ }).uncheck();
    await admin.waitForSelector('.activities-hidden-divider');

    // Consolidated Responses tab (__bookings__, __inquiries__, form-pro stats + Master Sheet sync)
    await admin.getByRole('tab', { name: 'ดูผลตอบรับและส่งออกชีต' }).click();
    await admin.locator('#responseActivitySelect').selectOption('__bookings__');
    await admin.waitForSelector('#responsesBookingsPanel');
    await admin.locator('#responseActivitySelect').selectOption('__inquiries__');
    await admin.waitForSelector('#responsesInquiriesPanel');
    await admin.locator('#responseActivitySelect').selectOption('form-pro');
    await admin.waitForSelector('.form-stats-grid');

    await admin.locator('#btnSyncSheetTab').click();
    await admin.waitForFunction(() => (document.getElementById('sheetSyncStatus')?.textContent || '').includes('ซิงค์'));

    // Announcement tab has Push Sender card
    await admin.getByRole('tab', { name: 'ประกาศด่วนหน้าหลัก' }).click();
    await admin.waitForSelector('#pushSenderCard');
    assert.equal(await admin.locator('#pushSenderCard').count(), 1);

    assert.deepEqual(adminErrs, [], 'Admin phase 1-4 errors: ' + adminErrs.join('\n'));
    await admin.close();

    console.log('SPA Phase 1-4 forms & admin browser suite: deep links (?activity=/?form=/?a=), 11 question types, branching, quota/edit, consolidated tabs, hide/show, copy link, form stats, sheet sync, and push card passed.');
  } finally {
    await browser.close();
    await srv.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});

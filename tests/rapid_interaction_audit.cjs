const assert = require('node:assert');
const { mockFirebaseInitScript, routeLocalOnly } = require('./e2e_browser.cjs');

module.exports = async function auditRapidInteractions(browser, base, fixture) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') {
      const txt = message.text();
      if (!/status of 404 \(Not Found\)/.test(txt)) errors.push(txt);
    }
  });

  await page.addInitScript(mockFirebaseInitScript, {
    data: fixture,
    studentId: '66000000',
    studentName: 'นักศึกษา'
  });
  await routeLocalOnly(page, { apiMock: true });

  try {
    // 1. Rapid DE Shop step transitions (booking <-> upload <-> done)
    await page.goto(`${base}/activities/booking-shirt`);
    await page.waitForSelector('#qty-m');
    await page.locator('#qty-m').fill('1');
    for (let i = 0; i < 10; i++) {
      await page.locator('#btnBook').click();
      await page.waitForSelector('#upload-section');
      await page.getByRole('button', { name: 'แก้ไขรายการ' }).click();
      await page.waitForSelector('#booking-section');
    }
    assert.equal(await page.locator('#booking-section.active').count(), 1);
    assert.equal(await page.evaluate(() => window.mockListeners.size), 0);

    // 2. Poll listener attaches on mount and cleans up cleanly on route navigation
    await page.goto(`${base}/activities/poll`);
    await page.waitForSelector('#dynamic-poll.active');
    await page.waitForFunction(() => window.mockListeners.size === 1);
    await page.getByRole('button', { name: 'กลับหน้าหลัก', exact: true }).click();
    await page.waitForSelector('#home-section.active');
    await page.waitForFunction(() => window.mockListeners.size === 0);

    // 3. Form error HTML escaping, rapid double-submit guard, and edit retry
    await page.goto(`${base}/activities/form`);
    await page.waitForSelector('#custom-form-form input');
    await page.locator('#custom-form-form input').fill('คำตอบทดสอบกดซ้ำ');
    await page.evaluate(() => {
      const origColl = window.firebase.firestore().collection;
      window.__origColl = origColl;
      window.firebase.firestore().collection = name => {
        const q = origColl(name);
        if (name === 'dynamic_submissions') {
          q.add = async () => {
            throw new Error('<img src=x onerror=window.injectedError=true>');
          };
        }
        return q;
      };
    });
    await page.locator('#btn-submit-form-form').click();
    await page.waitForSelector('#form-msg-form');
    assert.equal(await page.locator('#form-msg-form img').count(), 0, 'Failed submission error must be escaped');
    assert.equal(await page.locator('#btn-submit-form-form').isDisabled(), false, 'Failure must allow retry');

    await page.evaluate(() => {
      window.firebase.firestore().collection = window.__origColl;
    });

    const beforeWrites = await page.evaluate(() => window.mockWrites.length);
    await page.evaluate(() => {
      const btn = document.getElementById('btn-submit-form-form');
      for (let i = 0; i < 30; i++) btn.click();
    });
    await page.waitForFunction(b => window.mockWrites.length === b + 1, beforeWrites);
    assert.equal(await page.evaluate(() => window.mockWrites.length), beforeWrites + 1);

    // 4. Login concurrency & logout race on /
    await page.goto(`${base}/`);
    await page.waitForSelector('#home-section');
    await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await page.waitForSelector('#login-section');
    await page.evaluate(() => {
      window.DE06.storage.removeItem('de06_student_66000000');
      window.mockDelay = 120;
    });
    await page.locator('#studentId').fill('66000000');
    const loginReadsBefore = await page.evaluate(() => window.mockReads.filter(k => k === 'students/66000000').length);
    await page.evaluate(() => {
      const btn = document.getElementById('btnLogin');
      for (let i = 0; i < 30; i++) btn.click();
    });
    await page.waitForSelector('#home-section');
    await page.evaluate(() => {
      window.mockDelay = 0;
    });
    assert.equal(
      await page.evaluate(() => window.mockReads.filter(k => k === 'students/66000000').length),
      loginReadsBefore + 1
    );

    // 5. Admin rapid response switches, 90 tab transitions & 10 modal open/Escape cycles
    await page.evaluate(() => {
      sessionStorage.setItem('de06_admin_auth', 'true');
      sessionStorage.setItem('de06_admin_role', 'master');
      sessionStorage.setItem('de06_admin_id', 'master');
      sessionStorage.setItem('de06_admin_name', 'แอดมินหลัก');
    });
    await page.goto(`${base}/admin`);
    await page.waitForSelector('#adminPanel');
    await page.getByRole('tab', { name: 'ดูผลตอบรับและส่งออกชีต' }).click();
    await page.evaluate(() => {
      window.mockDelay = 60;
    });
    for (let i = 0; i < 30; i++) {
      await page.locator('#responseActivitySelect').selectOption(['poll', 'comment', 'form'][i % 3]);
    }
    await page.locator('#responseActivitySelect').selectOption('form');
    await page.waitForFunction(() => (document.getElementById('responsesContent')?.innerText || '').includes('การตอบรับแบบฟอร์ม'));
    await page.evaluate(() => {
      window.mockDelay = 0;
    });

    // 90 tab transitions (30 x 3 tabs)
    const tabActivities = page.getByRole('tab', { name: 'จัดการกิจกรรม' });
    const tabResponses = page.getByRole('tab', { name: 'ดูผลตอบรับและส่งออกชีต' });
    const tabSettings = page.getByRole('tab', { name: 'ตั้งค่าระบบและรหัสผ่าน' });
    for (let i = 0; i < 30; i++) {
      await tabResponses.click();
      await tabActivities.click();
      await tabSettings.click();
    }
    assert.equal(await page.locator('.tab-pane.active').count(), 1);
    assert.equal(await page.evaluate(() => window.mockListeners.size), 0);

    await tabActivities.click();
    for (let i = 0; i < 10; i++) {
      await page.getByRole('button', { name: 'เพิ่มกิจกรรม', exact: true }).click();
      await page.waitForSelector('#activityTypeDialog');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.getElementById('activityTypeDialog'));
    }

    assert.deepEqual(errors, []);
    assert.deepEqual(await page.evaluate(() => window.unhandledErrors), []);
    return 'SPA route transitions, 90 admin tab transitions, 30 repeated logins/submissions/response switches, listener cleanup and 10 modal Escape cycles passed';
  } finally {
    await page.close();
  }
};

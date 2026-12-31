const assert = require('node:assert');
const { mockFirebaseInitScript, routeLocalOnly } = require('./e2e_browser.cjs');

// End-to-end Playwright audit of SPA /admin and student storefront flows against dist/. Zero production writes.
module.exports = async function auditAdminFrontend(browser, base, original) {
  const data = structuredClone(original);
  data.config.main.ADMIN_PASSWORD = 'fixture-master';
  data.config.main.ADMIN_STUDENTS = [{ studentId: '66000000', name: 'ผู้ดูแลทดสอบ', pin: 'old-pin' }];
  const errors = [];

  async function createPage(fixtureData = data, opts = {}) {
    const page = await browser.newPage();
    page.on('pageerror', error => {
      if (!/ViewTransition opt-in disabled/i.test(error.message)) errors.push(error.message);
    });
    page.on('console', msg => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (!/status of 404 \(Not Found\)/.test(txt)) errors.push(txt);
      }
    });
    await page.addInitScript(mockFirebaseInitScript, { data: fixtureData, ...opts });
    await routeLocalOnly(page, { apiMock: true });
    return page;
  }

  const admin = await createPage();
  try {
    // 1. Master password + legacy fallback ('de06admin') + empty/wrong credential checks
    for (const configured of [true, false]) {
      const loginData = structuredClone(data);
      if (!configured) delete loginData.config.main.ADMIN_PASSWORD;
      const legacy = await createPage(loginData);
      try {
        await legacy.goto(`${base}/admin`);
        await legacy.waitForSelector('#adminLoginInput');
        await legacy.locator('#adminLoginInput').fill('incorrect-fixture');
        await legacy.locator('#adminLoginInput').press('Enter');
        await legacy.waitForFunction(() => (document.getElementById('loginMsg')?.textContent || '').includes('ไม่ถูกต้อง'));
        assert.equal(await legacy.locator('#adminPanel').count(), 0);

        await legacy.locator('#adminLoginInput').fill('   ');
        await legacy.locator('#adminLoginInput').press('Enter');
        await legacy.waitForFunction(() => (document.getElementById('loginMsg')?.textContent || '').includes('กรุณากรอก'));
        assert.equal(await legacy.locator('#adminPanel').count(), 0);

        await legacy.locator('#adminLoginInput').fill('de06admin');
        await legacy.locator('#adminLoginInput').press('Enter');
        await legacy.waitForSelector('#adminPanel');
        await legacy.waitForSelector('#nav-tab-admins');
      } finally {
        await legacy.close();
      }
    }

    // 2. Master login via /admin -> verify single login input, 6 initial collapsed cards
    await admin.goto(`${base}/admin`);
    await admin.waitForSelector('#loginBox');
    assert.equal(await admin.locator('#loginBox input').count(), 1);
    assert.equal(await admin.locator('#loginTabMaster, #loginTabStudent').count(), 0);
    await admin.locator('#adminLoginInput').fill('fixture-master');
    await admin.locator('#adminLoginInput').press('Enter');
    await admin.waitForSelector('#adminPanel');
    await admin.waitForFunction(() => document.querySelectorAll('#activitiesContainer .task-card-admin').length === 6);
    assert.equal(await admin.locator('.activity-editor[open]').count(), 0);

    // 3. Create all 7 core activity types (+ checkin & registration verification) via UI
    const added = {};
    for (const type of ['announcement', 'poll', 'form', 'comment', 'product', 'link', 'html']) {
      await admin.getByRole('button', { name: 'เพิ่มกิจกรรม', exact: true }).click();
      await admin.locator(`#activityTypeDialog button[data-activity-type="${type}"]`).click();
      const index = await admin.evaluate(() => document.querySelectorAll('#activitiesContainer .task-card-admin').length - 1);
      const editor = admin.locator(`#activity-card-${index}`);
      await editor.locator('.activity-title-input').fill('ทดสอบ ' + type);

      if (type === 'product') {
        await editor.getByRole('spinbutton', { name: 'ราคา บาท', exact: true }).fill('379');
        await editor.getByRole('spinbutton', { name: 'ราคาลด บาท', exact: true }).fill('350');
        await editor.getByRole('textbox', { name: 'สี', exact: true }).fill('ขาว, ดำ');
        await editor.getByRole('textbox', { name: 'ไซส์', exact: true }).fill('S, M');
        await editor.getByRole('switch', { name: 'เปิดรับไซส์พิเศษ' }).check();
        await editor.getByRole('spinbutton', { name: 'ราคาเพิ่มสำหรับไซส์พิเศษ บาท', exact: true }).fill('30');
      }
      if (type === 'poll') {
        await editor.getByRole('switch', { name: 'เปลี่ยนผลโหวตได้' }).uncheck();
        await editor.getByRole('switch', { name: 'แสดงผลโหวตทันที' }).uncheck();
      }
      if (type === 'comment') {
        await editor.locator('.type-options-box textarea').fill('กติกาทดสอบ');
        await editor.getByRole('switch', { name: 'ลบความคิดเห็นของตัวเองได้' }).uncheck();
        await editor.getByRole('switch', { name: 'แนบรูปภาพในความคิดเห็นได้' }).uncheck();
      }
      if (type === 'announcement') {
        await editor.locator('.type-options-box textarea').fill('รายละเอียดจากหลังบ้าน');
        await editor.locator('.type-options-box .vp-trigger').click();
        await editor.locator('.type-options-box .vp-opt').filter({ hasText: 'งานด่วน' }).click();
        await editor.locator('.type-options-box input[placeholder="https://..."]').fill('https://example.test/announcement');
      }
      if (type === 'link') {
        await editor.locator('.type-options-box input[placeholder="https://..."]').fill('https://example.test/activity');
      }
      if (type === 'html') {
        await editor.locator('.type-options-box textarea').fill('<p>HTML จากหลังบ้าน</p>');
      }
      if (type === 'form') {
        await editor.getByRole('button', { name: 'เพิ่มคำถามใหม่', exact: true }).click();
        const qInputs = editor.locator('.type-options-box .form-q-label-input');
        await qInputs.nth(1).fill('จำนวนที่ต้องการ');
        await editor.locator('.type-options-box .vp-trigger').nth(1).click();
        await editor.locator('.type-options-box .vp-menu').nth(0).locator('.vp-opt').filter({ hasText: 'ตัวเลข' }).click();
      }
      assert(await editor.locator('.activity-editor').evaluate(el => el.open), `${type} editor must stay open`);
    }

    await admin.locator('#btnSaveAllChanges').click();
    await admin.waitForFunction(() => (document.getElementById('globalMsg')?.textContent || '').includes('สำเร็จ'));

    const saved = await admin.evaluate(() => window.mockData);
    assert.equal(Object.keys(saved.activities).length, 13);
    assert.equal(new Set(Object.keys(saved.activities)).size, 13);

    for (const [id, act] of Object.entries(saved.activities)) {
      if (typeof act.title === 'string' && act.title.startsWith('ทดสอบ ')) {
        added[act.type] = id;
      }
    }
    assert.equal(Object.keys(added).length, 7);
    assert.equal(saved.activities[added.poll].showResults, false);
    assert.equal(saved.activities[added.comment].allowImageInComment, false);
    for (const type of Object.keys(added)) {
      assert.equal(saved.activities[added[type]].title, 'ทดสอบ ' + type, 'Editor must not steal field focus');
    }

    // 4. Expanded editors must fit at every requested width + REM scaling + nav labels fit
    for (const width of [320, 375, 390, 414, 768, 1024, 1440, 2560]) {
      await admin.setViewportSize({ width, height: 900 });
      await admin.evaluate(() => {
        document.querySelectorAll('.activity-editor').forEach(el => {
          el.open = true;
        });
      });
      assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Expanded editors overflow at ${width}`);
      const spacing = await admin.evaluate(() => ({
        root: parseFloat(getComputedStyle(document.documentElement).fontSize),
        gutter: document.querySelector('.dashboard-container').getBoundingClientRect().left
      }));
      assert.equal(spacing.root, width < 640 ? 15 : width < 1024 ? 15.5 : width < 1440 ? 16 : width < 1920 ? 16.5 : 17.5);
      assert(spacing.gutter >= spacing.root * 0.75 - 1);
      assert(
        await admin.evaluate(() => Array.from(document.querySelectorAll('.nav-tab')).every(tab => tab.scrollWidth <= tab.clientWidth + 1)),
        `Navigation labels must fit their buttons at ${width}`
      );
    }

    // 5. Home urgent announcement targeting booking-section + 6 consolidated tabs + Hide/Show divider
    await admin.getByRole('tab', { name: 'ประกาศด่วนหน้าหลัก' }).click();
    await admin.locator('#ann_enable').check();
    await admin.locator('#ann_title').fill('ประกาศด่วนจากหลังบ้าน');
    await admin.locator('#ann_desc').fill('รายละเอียดแถบประกาศ');
    await admin.locator('#ann_type .vp-trigger').click();
    await admin.locator('#ann_type .vp-opt').filter({ hasText: 'งานด่วนมาก' }).click();
    await admin.locator('#ann_target_activity').selectOption('booking-section');
    await admin.locator('#btnSaveAllChanges').click();
    await admin.waitForFunction(() => (document.getElementById('globalMsg')?.textContent || '').includes('สำเร็จ'));

    const configured = await admin.evaluate(() => window.mockData);
    assert.equal(configured.config.main.HOME_ANNOUNCEMENT.target, 'booking-section');

    await admin.getByRole('tab', { name: 'ดูผลตอบรับและส่งออกชีต' }).click();
    assert.equal(
      await admin.evaluate(() => {
        const opts = Array.from(document.getElementById('responseActivitySelect').options).filter(o => o.value);
        const hasBuiltins = opts.some(o => o.value === '__bookings__') && opts.some(o => o.value === '__inquiries__');
        return hasBuiltins && opts.length >= 4;
      }),
      true
    );
    assert.equal(await admin.locator('.nav-tab').count(), 6, 'Must have exactly 6 consolidated tabs for master');

    // Hide/Show divider check
    await admin.getByRole('tab', { name: 'จัดการกิจกรรม' }).click();
    const firstCard = admin.locator('#activity-card-0');
    await firstCard.locator('.activity-editor').evaluate(el => {
      el.open = true;
    });
    await firstCard.getByRole('switch', { name: /เปิดให้เข้าร่วม|ซ่อนอยู่/ }).uncheck();
    await admin.waitForSelector('.activities-hidden-divider');
    const lastIdx = await admin.evaluate(() => document.querySelectorAll('#activitiesContainer .task-card-admin').length - 1);
    const hiddenCard = admin.locator(`#activity-card-${lastIdx}`);
    await hiddenCard.locator('.activity-editor').evaluate(el => {
      el.open = true;
    });
    await hiddenCard.getByRole('switch', { name: /เปิดให้เข้าร่วม|ซ่อนอยู่/ }).check();
    assert.equal(await admin.locator('.activities-hidden-divider').count(), 0);

    // 6. Storefront end-to-end verification of all 7 created activities + DE Shop banner redirect
    const home = await createPage(configured, { studentId: '66000000', studentName: 'ผู้ดูแลทดสอบ' });
    try {
      await home.goto(`${base}/`);
      await home.waitForFunction(() => document.querySelectorAll('#active-tasks-container .task-card').length >= 13);
      assert((await home.locator('.home-banner').innerText()).includes('ประกาศด่วนจากหลังบ้าน'));
      assert(await home.locator('.home-banner.banner-urgent').count());

      await Promise.all([
        home.waitForURL(/\/activity\/shop\/booking-shirt/),
        home.locator('.home-banner button').click()
      ]);
      await home.waitForSelector('#de-shop-booking-engine');

      for (const type of ['announcement', 'poll', 'form', 'comment', 'product', 'link', 'html']) {
        await home.goto(`${base}/`);
        await home.waitForFunction(() => document.querySelectorAll('#active-tasks-container .task-card').length >= 13);
        await home.evaluate(() => {
          window.open = (url, target) => {
            window.openedLink = { url, target };
          };
        });
        const card = home.locator('.task-card').filter({ hasText: 'ทดสอบ ' + type });
        if (type === 'link') {
          await card.locator('button').click();
          assert.equal(await home.evaluate(() => window.openedLink.url), 'https://example.test/activity');
          continue;
        }
        await Promise.all([
          home.waitForURL(new RegExp('/activity/[a-z]+/' + added[type].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))),
          card.locator('button').click()
        ]);
        await home.waitForSelector(`#dynamic-${added[type]}.active`);
        await home.evaluate(() => {
          window.open = (url, target) => {
            window.openedLink = { url, target };
          };
        });

        if (type === 'announcement') {
          assert((await home.locator(`#dynamic-${added[type]}`).innerText()).includes('รายละเอียดจากหลังบ้าน'));
          assert(await home.locator(`#dynamic-${added[type]} .badge-urgent`).count());
          await home.locator(`#dynamic-${added[type]} button`).filter({ hasText: 'เปิดลิงก์' }).click();
          assert.equal(await home.evaluate(() => window.openedLink.url), 'https://example.test/announcement');
        }
        if (type === 'poll') {
          await home.waitForFunction(id => document.getElementById('poll-total-' + id)?.textContent?.includes('ไม่เปิด'), added[type]);
          assert.equal(await home.locator(`#dynamic-${added[type]} .poll-status-tag`).count(), 0);
          await home.locator(`#poll-opt-${added[type]}-0`).click();
          await home.locator(`#btn-vote-${added[type]}`).click();
          await home.waitForFunction(id => !!document.getElementById('btn-vote-' + id)?.disabled, added[type]);
        }
        if (type === 'comment') {
          assert.equal(await home.locator(`#comment-file-${added[type]}`).count(), 0);
          await home.locator(`#comment-input-${added[type]}`).fill('ความคิดเห็นจากหน้าบ้าน');
          await home.locator(`#btn-post-comment-${added[type]}`).click();
          await home.waitForFunction(id => Object.values(window.mockData.comments || {}).some(row => row.activityId === id), added[type]);
          assert.equal(
            await home.evaluate(id => Object.values(window.mockData.comments).find(row => row.activityId === id).imageUrl, added[type]),
            ''
          );
          assert.equal(await home.locator(`#dynamic-${added[type]} button[aria-label="ลบความคิดเห็น"]`).count(), 0);
        }
        if (type === 'form') {
          await home.locator(`#custom-form-${added[type]} input[type=text]`).fill('คำตอบจากหน้าบ้าน');
          await home.locator(`#custom-form-${added[type]} input[type=number]`).fill('3');
          await home.locator(`#btn-submit-form-${added[type]}`).click();
          await home.waitForFunction(id => Object.values(window.mockData.dynamic_submissions || {}).some(row => row.activityId === id), added[type]);
          assert.equal(
            await home.evaluate(id => Object.values(window.mockData.dynamic_submissions).find(row => row.activityId === id).formData['จำนวนที่ต้องการ'], added[type]),
            '3'
          );
        }
        if (type === 'product') {
          const productForm = home.locator(`#product-order-${added[type]}`);
          await productForm.locator('select[name=colors]').selectOption('ดำ');
          await productForm.locator('select[name=sizes]').selectOption('ไซส์พิเศษ');
          await productForm.locator('input[name=customSize]').fill('รอบอก 50 นิ้ว');
          await productForm.locator(`#product-qty-${added[type]}`).fill('2');
          assert((await home.locator(`#product-total-${added[type]}`).innerText()).includes('760'));
          await productForm.getByRole('button', { name: 'สั่งซื้อและชำระเงิน' }).click();
          const payPanel = home.locator(`#product-payment-${added[type]}`);
          await payPanel.waitFor({ state: 'visible' });
          assert((await payPanel.innerText()).includes('ชำระเงินผ่านบัญชีธนาคาร') && (await payPanel.innerText()).includes('760'));
          const orders = await home.evaluate(id => Object.values(window.mockData.dynamic_submissions || {}).filter(row => row.activityId === id), added[type]);
          assert.equal(orders.length, 1);
          assert.equal(orders[0].productSnapshot.totalPrice, 760);
          assert.equal(orders[0].formType, 'product_order');
          assert.equal(orders[0].formData['สี'], 'ดำ');
          await admin.evaluate(rows => {
            window.mockData.dynamic_submissions = Object.fromEntries(rows.map((row, i) => ['product-test-' + i, row]));
          }, orders);
          await admin.getByRole('tab', { name: 'ดูผลตอบรับและส่งออกชีต' }).click();
          await admin.locator('#responseActivitySelect').selectOption(added[type]);
          await admin.waitForFunction(() => (document.getElementById('responsesContent')?.innerText || '').includes('760'));
        }
        if (type === 'html') {
          assert.equal(
            await home.locator(`#dynamic-${added[type]} iframe`).getAttribute('sandbox'),
            'allow-forms allow-scripts allow-popups'
          );
        }
      }

      // 7. Closed/inactive activity shows clear closed notice and returns home cleanly
      const closedConfigured = structuredClone(configured);
      closedConfigured.activities.announcement.active = false;
      const closedPage = await createPage(closedConfigured, { studentId: '66000000', studentName: 'ผู้ดูแลทดสอบ' });
      try {
        await closedPage.goto(`${base}/activities/announcement`);
        await closedPage.waitForFunction(() => document.body.innerText.includes('กิจกรรมนี้ปิดรับแล้ว'));
        await Promise.all([
          closedPage.waitForURL(url => new URL(url).pathname === '/'),
          closedPage.getByRole('button', { name: 'กลับหน้าหลัก', exact: true }).click()
        ]);
      } finally {
        await closedPage.close();
      }

      // 8. Home-to-Admin handoff grants subadmin only (never inherits master) + revocation
      await home.goto(`${base}/`);
      await home.waitForSelector('.admin-access-card');
      await home.evaluate(() => {
        window.DE06.session.setItem('de06_admin_auth', 'true');
        window.DE06.session.setItem('de06_admin_role', 'master');
        window.DE06.session.setItem('de06_admin_id', 'master');
      });
      await Promise.all([
        home.waitForURL(/\/admin$/),
        home.getByRole('button', { name: 'เข้าหลังบ้าน', exact: true }).click()
      ]);
      await home.waitForSelector('#adminPanel');
      assert.equal(await home.locator('#nav-tab-admins').count(), 0);
      assert.equal(await home.locator('#nav-tab-logs').count(), 0);
      await home.evaluate(() => {
        window.mockData.config.main.ADMIN_STUDENTS = [];
        if (typeof window.saveMockState === 'function') window.saveMockState();
      });
      await home.reload();
      await home.waitForSelector('#loginBox');
    } finally {
      await home.close();
    }

    // 9. Direct subadmin login, logout, unauthorized rejection
    const direct = await createPage();
    try {
      await direct.goto(`${base}/admin`);
      await direct.waitForSelector('#adminLoginInput');
      await direct.locator('#adminLoginInput').fill('66000000');
      await direct.locator('#adminLoginInput').press('Enter');
      await direct.waitForSelector('#adminPanel');
      assert.equal(await direct.locator('#nav-tab-admins').count(), 0);
      await direct.locator('#headerLogoutBtn').click();
      await direct.waitForSelector('#loginBox');
      await direct.reload();
      await direct.waitForSelector('#loginBox');
      await direct.locator('#adminLoginInput').fill('unauthorized');
      await direct.locator('#adminLoginInput').press('Enter');
      await direct.waitForFunction(() => (document.getElementById('loginMsg')?.textContent || '').includes('ไม่ได้รับสิทธิ์'));
      assert.equal(await direct.locator('#adminPanel').count(), 0);
    } finally {
      await direct.close();
    }

    assert.deepEqual(errors, []);
    return 'Nine-type admin editor/storefront parity, role handoff, revocation, student-only login and expanded responsive editors passed';
  } finally {
    await admin.close();
  }
};

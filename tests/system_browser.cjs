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

const writeReport = process.argv.includes('--write-report');

const fixture = {
  config: {
    main: {
      PRICE_PER_SHIRT: 300,
      EXTRA_PRICE: 50,
      ADMIN_PASSWORD: 'fixture-master',
      HOME_ANNOUNCEMENT: { enabled: false }
    }
  },
  activities: {
    poll: { id: 'poll', title: 'กิจกรรมโหวต', type: 'poll', active: true, order: 1, pollOptions: ['วันเสาร์', 'วันอาทิตย์'], endDate: '2099-12-31T23:59' },
    form: { id: 'form', title: 'แบบสอบถาม', type: 'form', active: true, order: 2, formQuestions: [{ id: 'q1', label: 'ความคิดเห็น', type: 'text' }] },
    comment: { id: 'comment', title: 'พูดคุย', type: 'comment', active: true, order: 3 },
    link: { id: 'link', title: 'ลิงก์', type: 'link', targetUrl: 'https://example.test/', active: true, order: 4 },
    announcement: { id: 'announcement', title: 'ประกาศ', type: 'announcement', taskDetails: 'รายละเอียดประกาศ', actionUrl: 'https://example.test/', active: true, order: 5 },
    html: { id: 'html', title: 'เนื้อหาเดิม', type: 'html', htmlCode: '<p>เนื้อหาประกอบกิจกรรม</p>', active: true, order: 6 }
  },
  bookings: Object.fromEntries(
    Array.from({ length: 650 }, (_, i) => [
      String(66000000 + i),
      {
        studentId: String(66000000 + i),
        studentName: 'นักศึกษา ' + i,
        m: 1,
        summary: 'M (1)',
        totalPrice: 300,
        status: i % 2 ? 'pending' : 'paid',
        paidAmount: i % 2 ? 0 : 150,
        bookedAt: '2026-09-01',
        slips:
          i === 0
            ? [
                { imageUrl: '/IMG_3102.jpeg', fileUrl: '/IMG_3102.jpeg', transferDateTime: '1/9/2569 10:00' },
                { imageUrl: '/IMG_3131.jpeg', fileUrl: '/IMG_3131.jpeg' }
              ]
            : []
      }
    ])
  ),
  votes: { first: { studentId: '66000000', activityId: 'poll', optionIndex: 0, optionText: 'วันเสาร์', votedAt: '2026-09-01' } },
  comments: { first: { studentId: '66000000', studentName: 'นักศึกษา', activityId: 'comment', message: 'ทดสอบข้อความ', createdAt: '2026-09-01' } },
  students: { '66000000': { name: 'นักศึกษา' } }
};

(async () => {
  const srv = await startDistServer();
  const engine = process.env.TEST_ENGINE || 'chromium';
  const browser = await launchBrowser(engine);
  const results = {
    engine,
    browserVersion: browser.version(),
    platform: process.platform,
    fixtureOrders: 650,
    mode: 'updated-spa',
    environment: 'Vite dist/ local HTTP with 404.html SPA fallback, mocked Firebase SDK and in-memory data',
    measurements: [],
    checks: []
  };

  try {
    results.checks.push({
      adminFrontendAudit: await require('./admin_frontend_audit.cjs')(browser, srv.base, fixture)
    });
    results.checks.push({
      rapidInteractionAudit: await require('./rapid_interaction_audit.cjs')(browser, srv.base, fixture)
    });
    if (process.env.ADMIN_AUDIT_ONLY) {
      console.log(JSON.stringify(results.checks));
      return;
    }

    // 1. Legacy URL redirect & 404.html direct deep-link verification
    const navPage = await browser.newPage();
    const navErrors = [];
    navPage.on('pageerror', e => navErrors.push(e.message));
    await navPage.addInitScript(mockFirebaseInitScript, { data: fixture, studentId: '66000000', studentName: 'นักศึกษา' });
    await routeLocalOnly(navPage, { apiMock: true });
    try {
      const legacyRoutes = [
        ['/shop.html', /\/activity\/shop\/booking-shirt$/],
        ['/shop', /\/activity\/shop\/booking-shirt$/],
        ['/shop?catalog=1', /\/$/],
        ['/booking.html', /\/activity\/shop\/booking-shirt$/],
        ['/booking?mode=reupload', /\/activity\/shop\/booking-shirt\?mode=reupload$/],
        ['/activity.html?id=poll', /\/activity\/vote\/poll$/],
        ['/forms.html', /\/$/],
        ['/forms', /\/$/],
        ['/activities', /\/$/],
        ['/activity/inquiry/de06-inquiry', /\/activity\/inquiry\/de06-inquiry$/],
        ['/history.html', /\/history$/],
        ['/activities/booking-shirt', /\/activity\/shop\/booking-shirt$/]
      ];
      for (const [legacyUrl, expectedRe] of legacyRoutes) {
        await navPage.goto(`${srv.base}${legacyUrl}`);
        await navPage.waitForURL(expectedRe);
      }
      assert.deepEqual(navErrors, []);
      results.checks.push({ legacyRedirectsAnd404Fallback: 'passed' });
    } finally {
      await navPage.close();
    }

    // 2. Student SPA & Admin SPA comprehensive audits
    for (const routeTarget of ['/', '/admin']) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', msg => {
        if (msg.type() === 'error') {
          const txt = msg.text();
          if (!/status of 404 \(Not Found\)/.test(txt)) errors.push(txt);
        }
      });

      await page.addInitScript(mockFirebaseInitScript, {
        data: fixture,
        studentId: routeTarget === '/' ? '66000000' : null,
        studentName: routeTarget === '/' ? 'นักศึกษา' : null,
        adminRole: routeTarget === '/admin' ? 'master' : null
      });
      await page.addInitScript(() => {
        window.metrics = { cls: 0, lcp: 0, longTasks: [] };
        for (const [type, cb] of [
          ['layout-shift', e => { if (!e.hadRecentInput) window.metrics.cls += e.value; }],
          ['largest-contentful-paint', e => { window.metrics.lcp = e.startTime; }],
          ['longtask', e => window.metrics.longTasks.push(e.duration)]
        ]) {
          try {
            new PerformanceObserver(list => list.getEntries().forEach(cb)).observe({ type, buffered: true });
          } catch {}
        }
      });
      await routeLocalOnly(page, { apiMock: true });

      const started = Date.now();
      await page.goto(`${srv.base}${routeTarget}`);
      await page.waitForTimeout(350);
      results.measurements.push({
        route: routeTarget,
        coldLoadMs: Date.now() - started,
        ...(await page.evaluate(() => window.metrics))
      });

      if (routeTarget === '/') {
        await page.waitForFunction(() => document.querySelectorAll('#active-tasks-container .task-card').length === 6);

        // Offline cache visible & malformed cache recoverable
        await page.evaluate(async () => {
          window.mockFailure = 'activities';
          localStorage.setItem('de06_cached_acts', '{invalid');
        });
        await page.reload();
        await page.waitForSelector('#configuration-status');
        await page.evaluate(() => {
          window.mockFailure = '';
        });
        await page.reload();
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('de06_cached_acts') || '[]').length === 6);
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('de06_cached_acts')).length), 6);

        // History page: cards
        await page.goto(`${srv.base}/history`);
        await page.waitForFunction(() => document.querySelectorAll('.history-card').length >= 3);

        // DE Shop booking page: 379 / 748 / 808 pricing, 20x submit guard, 10x slip merge, SVG rejection, Canvas upload, API status, 16px mobile input, Tab
        await page.goto(`${srv.base}/activities/booking-shirt`);
        await page.waitForSelector('#qty-m');
        for (const [normal, special, expected] of [
          [0, 0, '0'],
          [1, 0, '379'],
          [2, 0, '748'],
          [0, 2, '808'],
          [-1, 0, '0']
        ]) {
          await page.locator('#qty-m').fill(String(normal));
          await page.locator('#qty-other-num').fill(String(special));
          const amount = await page.locator('#total-price').innerText();
          assert.equal(amount.replace(/,/g, ''), expected);
        }

        await page.locator('#qty-m').fill('1');
        await page.locator('#qty-other-num').fill('0');
        const writesBefore = await page.evaluate(() => window.mockWrites.length);
        await page.evaluate(() => {
          window.mockDelay = 75;
          const btn = document.getElementById('btnBook');
          for (let i = 0; i < 20; i++) btn.click();
        });
        await page.waitForSelector('#upload-section');
        await page.evaluate(() => {
          window.mockDelay = 0;
        });
        assert.equal(await page.evaluate(() => window.mockWrites.length), writesBefore + 1);

        assert.equal(await page.evaluate(() => window.DE06.safeUrl('javascript:alert(1)', true)), '');
        assert.equal(await page.evaluate(() => window.DE06.safeUrl('data:image/svg+xml;base64,AAAA', true)), '');
        assert(
          await page.evaluate(async () => {
            try {
              await window.DE06.compress(new File(['<svg/>'], 'bad.svg', { type: 'image/svg+xml' }));
              return false;
            } catch {
              return true;
            }
          })
        );

        await page.locator('#contact-phone').fill('0812345678');
        await page.locator('#contact-email').fill('student@example.test');
        await page.locator('#slipFileInput').setInputFiles(path.join(root, 'public', 'IMG_3131.jpeg'));
        await page.waitForFunction(() => !document.getElementById('btnUpload')?.disabled);
        const slipImgMeta = await page.evaluate(() => {
          const img = document.querySelector('#upload-section .slip-preview-thumb');
          return img ? [img.naturalWidth, img.naturalHeight] : null;
        });
        assert(slipImgMeta && slipImgMeta[0] > 0 && slipImgMeta[1] > 0);
        await page.evaluate(() => {
          const btn = document.getElementById('btnUpload');
          for (let i = 0; i < 10; i++) btn.click();
        });
        await page.waitForSelector('#done-section');
        assert.equal(await page.evaluate(() => window.mockData.bookings['66000000'].slips.length), 3);
        await page.waitForFunction(() => (document.getElementById('receipt-status')?.textContent || '').includes('ส่งใบเสร็จยืนยันแล้ว'));

        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(`${srv.base}/activities/booking-shirt`);
        await page.waitForSelector('#qty-m');
        assert((await page.locator('#qty-m').evaluate(e => parseFloat(getComputedStyle(e).fontSize))) >= 16);
        await page.locator('#qty-m').focus();
        await page.keyboard.press('Tab');
        assert(await page.evaluate(() => document.activeElement !== document.body));

        // Poll listener & form DOM checks
        await page.goto(`${srv.base}/activities/poll`);
        await page.waitForSelector('#poll-total-poll');
        assert((await page.locator('#poll-total-poll').innerText()).includes('1'));
        assert.equal(await page.evaluate(() => window.mockListeners.size), 1);

        await page.goto(`${srv.base}/activities/form`);
        await page.waitForSelector('#custom-form-form input');
        await page.locator('#custom-form-form input').first().fill('เก็บข้อความที่ยังไม่ได้ส่ง');

        // 8-width responsive + zero emoji + reduced motion across student SPA routes
        const studentRoutes = [
          '/',
          '/activities',
          '/activities/booking-shirt',
          '/forms',
          '/history',
          '/activities/poll',
          '/activities/form',
          '/activities/comment',
          '/activities/announcement',
          '/activities/html'
        ];
        for (const r of studentRoutes) {
          await page.goto(`${srv.base}${r}`);
          await page.waitForTimeout(80);
          const hasEmoji = await page.evaluate(() => /\p{Extended_Pictographic}/u.test(document.body.innerText));
          assert.equal(hasEmoji, false, `${r}: rendered DOM must contain zero emojis`);
          for (const width of [320, 375, 390, 414, 768, 1024, 1440, 2560]) {
            await page.setViewportSize({ width, height: 900 });
            const overflow = await page.evaluate(() =>
              document.documentElement.scrollWidth > innerWidth
                ? Array.from(document.querySelectorAll('body *'))
                    .filter(el => el.getClientRects().length && el.getBoundingClientRect().right > innerWidth + 1)
                    .slice(0, 8)
                    .map(el => el.tagName + '#' + el.id + '.' + el.className)
                : []
            );
            assert.deepEqual(overflow, [], `${r}: overflow at ${width}: ${JSON.stringify(overflow)}`);
          }
        }
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize({ width: 844, height: 390 });
        await page.goto(`${srv.base}/`);
        await page.waitForTimeout(80);
        assert(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), '/: landscape overflow');
        const motion = await page.evaluate(() => getComputedStyle(document.querySelector('.section.active')).animationDuration);
        assert(parseFloat(motion) <= 0.001);

        results.checks.push({
          route: '/',
          dataIntegrity: 'prices 379/748/808, 20x submit, 10x slip merge, Canvas upload, SVG rejection, de06_cached_acts.length=6, 8 widths & reduced motion passed'
        });
      } else {
        // Admin SPA: 650 bookings pagination, search, slip modal, partial failure (bookingsComplete=false), combined scope, save conflict
        await page.waitForSelector('#adminPanel');
        await page.getByRole('tab', { name: 'ดูผลตอบรับและส่งออกชีต' }).click();
        await page.locator('#responseActivitySelect').selectOption('__bookings__');
        await page.waitForFunction(() => document.getElementById('stat_total_shirts')?.innerText === '650');

        assert.equal(await page.locator('#stat_paid_shirts_val').innerText(), '325');
        assert((await page.locator('#stat_total_income').innerText()).includes('48,750'));
        assert(await page.locator('#bookingsTableBody tr').count() <= 50);

        await page.locator('#bookingSearchInput').fill('66000649');
        await page.waitForFunction(() => (document.getElementById('bookingsTableBody')?.innerText || '').includes('66000649'));
        await page.locator('#bookingSearchInput').fill('');
        await page.waitForFunction(() => document.querySelectorAll('#bookingsTableBody tr').length === 50);

        // Open slip modal for 66000000
        await page.locator('#bookingsTableBody tr').first().getByRole('button', { name: /ดูสลิป/ }).click();
        await page.waitForSelector('#imageModalBody img');
        await page.keyboard.press('Escape');

        // Permission-denied on orders_shirts must NOT break 'current' scope, MUST mark bookingsComplete=false on 'combined'
        await page.evaluate(() => {
          window.mockFailure = 'orders_shirts';
          window.mockFailureCode = 'permission-denied';
        });
        await page.locator('#bookingDataScope').selectOption('combined');
        await page.waitForFunction(() => document.getElementById('stat_total_shirts')?.innerText === '—');
        assert((await page.locator('#bookings-status').innerText()).includes('ยังยืนยันยอดรวมไม่ได้'));
        assert.equal(await page.locator('#stat_total_income').innerText(), '—');
        await page.getByRole('button', { name: 'ส่งออก CSV' }).click();
        await page.waitForFunction(() => (document.getElementById('globalMsg')?.innerText || '').includes('ให้ครบ'));

        // Restore orders_shirts with duplicate + legacy student
        await page.evaluate(() => {
          window.mockFailure = '';
          window.mockFailureCode = '';
          window.mockData.orders_shirts = {
            duplicate: { studentId: '66000000', m: 9 },
            legacy: { studentId: 'legacy-student', m: 2, totalPrice: 758 }
          };
        });
        await page.locator('#bookingDataScope').selectOption('current');
        await page.waitForFunction(() => document.getElementById('stat_total_shirts')?.innerText === '650');
        await page.locator('#bookingDataScope').selectOption('combined');
        await page.waitForFunction(() => document.getElementById('stat_total_shirts')?.innerText === '652');
        await page.locator('#bookingDataScope').selectOption('current');

        // Concurrent save conflict detection
        await page.getByRole('tab', { name: 'จัดการกิจกรรม' }).click();
        await page.evaluate(() => {
          window.mockData.activities.poll.title = 'แก้จากอีกเซสชัน';
        });
        await page.locator('#btnSaveAllChanges').click();
        await page.waitForFunction(() => (document.getElementById('globalMsg')?.innerText || '').includes('อีกเซสชัน'));

        // 8-width responsive + landscape + reduced motion across all 6 admin tabs
        const tabLabels = [
          'จัดการกิจกรรม',
          'ประกาศด่วนหน้าหลัก',
          'ดูผลตอบรับและส่งออกชีต',
          'ตั้งค่าระบบและรหัสผ่าน',
          'จัดการแอดมิน',
          'ประวัติการทำงาน'
        ];
        for (const width of [320, 375, 390, 414, 768, 1024, 1440, 2560]) {
          await page.setViewportSize({ width, height: 900 });
          for (const lbl of tabLabels) {
            await page.getByRole('tab', { name: lbl }).click();
            await page.waitForTimeout(20);
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
            assert.equal(overflow, false, `/admin (${lbl}): overflow at ${width}`);
          }
        }
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize({ width: 844, height: 390 });
        for (const lbl of tabLabels) {
          await page.getByRole('tab', { name: lbl }).click();
          assert(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `/admin (${lbl}): landscape overflow`);
        }

        results.checks.push({
          route: '/admin',
          dataIntegrity: '650 totals, 50 rows, global search, partial failure, combined orders_shirts, conflict guard, and 8-width responsive passed'
        });
      }

      // 2 Mbps CDP throttling check
      await page.setViewportSize({ width: 390, height: 844 });
      if (engine === 'chromium') {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 150,
          downloadThroughput: 250000,
          uploadThroughput: 250000
        });
        const slowStart = Date.now();
        await page.goto(`${srv.base}${routeTarget}?slow`);
        await page.waitForTimeout(300);
        if (routeTarget === '/') {
          await page.waitForFunction(() => document.querySelectorAll('#active-tasks-container .task-card').length === 6);
        } else {
          await page.waitForSelector('#adminPanel');
        }
        results.measurements.push({
          route: routeTarget,
          slowNetworkLoadMs: Date.now() - slowStart,
          slowNetworkMetrics: await page.evaluate(() => window.metrics)
        });
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1
        });
      }

      assert.deepEqual(errors, []);
      await page.close();
    }

    if (writeReport) {
      fs.mkdirSync(path.join(root, 'tests', 'reports'), { recursive: true });
      fs.writeFileSync(path.join(root, 'tests', 'reports', `updated-${engine}.json`), JSON.stringify(results, null, 2));
    } else {
      fs.mkdirSync(path.join(root, 'test-results'), { recursive: true });
      fs.writeFileSync(path.join(root, 'test-results', `system-${engine}.json`), JSON.stringify(results, null, 2));
    }
    console.log(JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
    await srv.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});

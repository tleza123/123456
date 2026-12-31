const assert = require('node:assert');
const {
  launchBrowser,
  startDistServer,
  mockFirebaseInitScript,
  routeLocalOnly
} = require('./e2e_browser.cjs');

const ONE_PIXEL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';

const fixture = {
  config: {
    main: {
      PROMPTPAY_NUMBER: '0643040487',
      ACCOUNT_NAME: 'นายพิชยะ ประจิตต์',
      HOME_ANNOUNCEMENT: { enabled: false }
    }
  },
  activities: {
    'poll-1': { id: 'poll-1', title: 'เลือกวันจัดกิจกรรม', type: 'poll', active: true, order: 1, pollOptions: ['วันเสาร์', 'วันอาทิตย์'] },
    'form-1': { id: 'form-1', title: 'แบบสอบถามกิจกรรม', type: 'form', active: true, order: 2, formQuestions: [{ id: 'q1', label: 'อยากเข้าร่วมกิจกรรมอะไร', type: 'text' }] },
    'comment-1': { id: 'comment-1', title: 'กระดานความคิดเห็น', type: 'comment', active: true, order: 3 }
  },
  students: {
    '66000000': { name: 'นักศึกษา ทดสอบ' }
  },
  bookings: {
    '66000000': {
      studentId: '66000000',
      studentName: 'นักศึกษา ทดสอบ',
      m: 1,
      xl: 1,
      summary: 'M (1), XL (1)',
      totalPrice: 748,
      paidAmount: 748,
      status: 'paid',
      bookedAt: '2026-09-12T10:30:00+07:00',
      slips: [{ imageUrl: ONE_PIXEL_PNG, transferDateTime: '12/9/2569 เวลา 10:35 น.' }]
    }
  },
  orders_shirts: {
    'legacy-order': {
      studentId: '66000000',
      studentName: 'นักศึกษา ทดสอบ',
      details: { s: 1, custom: 0 },
      summary: 'S (1)',
      totalPrice: 379,
      paymentStatus: 'paid',
      paidAmount: 379,
      slipUrl: '/IMG_3102.jpeg',
      transferTime: '11/9/2569 เวลา 09:00 น.',
      createdAt: '2026-09-11T09:00:00+07:00'
    }
  },
  votes: {
    'poll-1_66000000': {
      activityId: 'poll-1',
      activityTitle: 'เลือกวันจัดกิจกรรม',
      studentId: '66000000',
      optionText: 'วันเสาร์',
      votedAt: '12/9/2569 11:00'
    }
  },
  dynamic_submissions: {
    'form-1_66000000': {
      activityId: 'form-1',
      activityTitle: 'แบบสอบถามกิจกรรม',
      studentId: '66000000',
      formType: 'form',
      formData: {
        'อยากเข้าร่วมกิจกรรมอะไร': 'การทำธุรกิจออนไลน์',
        'ข้อเสนอแนะเพิ่มเติม': 'ข้อความยาว'.repeat(40)
      },
      timestamp: { seconds: 1789200000 }
    }
  },
  comments: {
    'c-1': {
      activityId: 'comment-1',
      activityTitle: 'กระดานความคิดเห็น',
      studentId: '66000000',
      studentName: 'นักศึกษา ทดสอบ',
      message: 'ขอบคุณสำหรับกิจกรรมครับ',
      createdAt: { seconds: 1789200000 }
    }
  },
  inquiries: {}
};

(async () => {
  const srv = await startDistServer();
  const browser = await launchBrowser('chromium');
  try {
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
      studentId: '66000000',
      studentName: 'นักศึกษา ทดสอบ'
    });
    await page.addInitScript(() => {
      window.__cls = 0;
      try {
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            if (!entry.hadRecentInput) window.__cls += entry.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {}
    });
    await routeLocalOnly(page);

    await page.setViewportSize({ width: 390, height: 844 });
    // Direct load via /history.html legacy redirect
    await page.goto(`${srv.base}/history.html`);
    await page.waitForSelector('.history-card');
    await page.waitForFunction(() => document.querySelectorAll('.history-card').length >= 5);
    const initialCls = await page.evaluate(() => window.__cls);
    assert(initialCls < 0.01, `Expected near-zero initial CLS on /history, got ${initialCls}`);

    const bodyText = await page.evaluate(() => document.body.innerText);
    assert(bodyText.includes('M (1), XL (1)'), 'Current booking summary must render');
    assert(bodyText.includes('S (1)'), 'Legacy orders_shirts summary must render');
    assert(!/\p{Extended_Pictographic}/u.test(bodyText), 'History page must contain zero emojis');

    for (const width of [320, 375, 390, 414, 768, 1024, 1440, 2560]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert(!overflow, 'Overflow at ' + width);
      const targets = await page
        .locator('.history-card summary, .history-refresh')
        .evaluateAll(es => es.map(e => e.getBoundingClientRect().height));
      assert(targets.every(h => h >= 44), 'Touch target < 44px at ' + width);
    }

    await page.setViewportSize({ width: 390, height: 900 });
    await page.locator('.history-card summary').first().focus();
    await page.keyboard.press('Enter');
    assert(await page.locator('.history-card details').first().evaluate(e => e.open));

    // Verify 2 Mbps CDP throttling + aria-busy transition + Zero CLS
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: 250000,
      uploadThroughput: 250000
    });
    await page.evaluate(() => {
      window.mockDelay = 300;
    });
    await page.locator('#btnRefreshHistory').click();
    assert.equal(await page.locator('#booking-details-content').getAttribute('aria-busy'), 'true');
    await page.waitForFunction(
      () => document.getElementById('booking-details-content')?.getAttribute('aria-busy') === 'false'
    );
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1
    });

    assert.equal(errors.length, 0, errors.join('\n'));
    console.log(`SPA History browser audit: legacy /history.html redirect, orders_shirts, 8 widths, 44px targets, keyboard expansion, 2 Mbps loading state, initialCLS=${initialCls.toFixed(4)}, no emojis, no errors passed.`);
  } finally {
    await browser.close();
    await srv.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});

// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { AuthProvider } from '../src/contexts/AuthContext';
import { ConfigProvider } from '../src/contexts/ConfigContext';
import { LightboxProvider } from '../src/contexts/LightboxContext';
import { LightboxModal } from '../src/components/layout/LightboxModal';
import { AppRoutes } from '../src/router';
import { runtime } from '../src/lib/runtime';
import { time } from '../src/lib/time';
import { getSafeNextPath, translateLegacyTargetToSpaPath } from '../src/services/configService';
import { BookingsReportPanel } from '../src/components/admin/BookingsReportPanel';

// Shared mutable store so firebase.ts's cached dbRef sees fresh per-test data
const mockDbState: {
  store: Record<string, Record<string, any>>;
  writes: Array<{ collection: string; id: string; row: any }>;
  failCollection: string;
} = {
  store: {},
  writes: [],
  failCollection: ''
};

function installSharedMockFirebase() {
  function makeQuery(
    collName: string,
    filters: Array<[string, any]> = [],
    ordering: [string, string] | null = null,
    max = Infinity
  ) {
    return {
      where: (k: string, _op: string, v: any) => makeQuery(collName, [...filters, [k, v]], ordering, max),
      orderBy: (k: string, dir = 'asc') => makeQuery(collName, filters, [k, dir], max),
      limit: (n: number) => makeQuery(collName, filters, ordering, n),
      startAfter: () => makeQuery(collName, filters, ordering, max),
      onSnapshot(next: (snap: any) => void) {
        void this.get()
          .then(next)
          .catch(() => {});
        return () => {};
      },
      async get() {
        if (mockDbState.failCollection === collName) {
          const err: any = new Error('permission-denied');
          err.code = 'permission-denied';
          throw err;
        }
        let entries = Object.entries(mockDbState.store[collName] || {}).filter(([, row]) =>
          filters.every(([k, v]) => row && row[k] === v)
        );
        if (ordering) {
          entries.sort((a, b) => {
            const av = ordering[0] === '__name__' ? a[0] : a[1]?.[ordering[0]];
            const bv = ordering[0] === '__name__' ? b[0] : b[1]?.[ordering[0]];
            return String(av ?? '').localeCompare(String(bv ?? '')) * (ordering[1] === 'desc' ? -1 : 1);
          });
        }
        const docs = entries.slice(0, max).map(([id, row]) => ({
          id,
          exists: true,
          metadata: { fromCache: false },
          data: () => structuredClone(row),
          ref: this.doc(id)
        }));
        return {
          docs,
          size: docs.length,
          empty: docs.length === 0,
          forEach: (fn: (d: any) => void) => docs.forEach(fn)
        };
      },
      doc(id: string) {
        return {
          id,
          async get() {
            if (mockDbState.failCollection === collName) {
              const err: any = new Error('permission-denied');
              err.code = 'permission-denied';
              throw err;
            }
            const row = mockDbState.store[collName]?.[id];
            return {
              id,
              exists: Boolean(row),
              metadata: { fromCache: false },
              data: () => structuredClone(row)
            };
          },
          async set(row: any, opts?: { merge?: boolean }) {
            mockDbState.store[collName] ||= {};
            const next = opts?.merge
              ? { ...(mockDbState.store[collName][id] || {}), ...structuredClone(row) }
              : structuredClone(row);
            mockDbState.store[collName][id] = next;
            mockDbState.writes.push({ collection: collName, id, row: next });
          },
          async delete() {
            if (mockDbState.store[collName]) delete mockDbState.store[collName][id];
          }
        };
      },
      async add(row: any) {
        const id = `doc_${mockDbState.writes.length + 1}`;
        const ref = this.doc(id);
        await ref.set(row);
        return ref;
      }
    };
  }

  const db = {
    collection: (name: string) => makeQuery(name),
    enablePersistence: async () => {},
    settings: () => {},
    runTransaction: async (fn: (tx: any) => Promise<any>) => {
      const pending: Array<() => Promise<void>> = [];
      const res = await fn({
        get: (ref: any) => ref.get(),
        set: (ref: any, row: any, opts?: any) => pending.push(() => ref.set(row, opts)),
        delete: (ref: any) => pending.push(() => ref.delete())
      });
      for (const op of pending) await op();
      return res;
    }
  };

  function firestore() {
    return db;
  }
  firestore.FieldValue = { serverTimestamp: () => '2026-10-07T00:00:00Z' };
  firestore.FieldPath = { documentId: () => '__name__' };

  (window as any).__DE06_MOCK_FIREBASE__ = {
    apps: [],
    initializeApp() {
      this.apps = [{}];
    },
    firestore
  };
}

function createBaseFixture(): Record<string, Record<string, any>> {
  return {
    config: {
      main: {
        PROMPTPAY_NUMBER: '0643040487',
        ACCOUNT_NAME: 'นายพิชยะ ประจิตต์',
        BANK_NAME: 'ธนาคารกสิกรไทย',
        ADMIN_PASSWORD: 'fixture-master',
        ADMIN_STUDENTS: [{ studentId: '66000001', name: 'ผู้ดูแลร่วม ทดสอบ' }],
        HOME_ANNOUNCEMENT: { enabled: false }
      }
    },
    students: {
      '66000000': { name: 'สมชาย นักศึกษา' },
      '66000001': { name: 'ผู้ดูแลร่วม ทดสอบ' }
    },
    activities: {
      'booking-shirt': {
        id: 'booking-shirt',
        title: 'จองเสื้อช็อป DE 06',
        desc: 'เปิดระบบให้สั่งจองเสื้อช็อปสาขาวิชา',
        type: 'booking',
        active: true,
        order: 1,
        action: "goToSection('booking-section')"
      },
      'prod-hoodie': {
        id: 'prod-hoodie',
        shortCode: 'hood26',
        title: 'เสื้อกันหนาวรุ่น DE 06',
        desc: 'สั่งซื้อเสื้อกันหนาวประจำรุ่น',
        type: 'product',
        active: true,
        order: 2,
        price: 500,
        salePrice: 450,
        designs: ['รุ่น A', 'รุ่น B'],
        colors: ['กรมท่า', 'ดำ'],
        sizes: ['M', 'L'],
        hasCustomSize: true,
        customSizePrice: 40,
        maxQuantity: 5
      },
      'poll-day': {
        id: 'poll-day',
        shortCode: 'poll26',
        title: 'โหวตวันจัดกิจกรรม',
        desc: 'เลือกวันที่สะดวก',
        type: 'poll',
        active: true,
        order: 3,
        pollOptions: ['วันเสาร์', 'วันอาทิตย์'],
        allowChangeVote: false,
        showResults: true
      },
      'comment-board': {
        id: 'comment-board',
        shortCode: 'talk26',
        title: 'กระดานแลกเปลี่ยนความคิดเห็น',
        desc: 'ร่วมแสดงความเห็น',
        type: 'comment',
        active: true,
        order: 4,
        commentGuidelines: 'ใช้ถ้อยคำสุภาพ',
        allowDeleteOwn: true,
        allowImageInComment: true
      },
      'form-branch': {
        id: 'form-branch',
        shortCode: 'form26',
        title: 'แบบสอบถามแยกส่วน',
        desc: 'ทดสอบแบบสอบถามมีเงื่อนไข',
        type: 'form',
        active: true,
        order: 5,
        formMaxResponsesPerStudent: 1,
        formAllowEditResponse: false,
        formConfirmationMsg: 'ได้รับคำตอบเรียบร้อยแล้ว',
        formQuestions: [
          {
            id: 'q_join',
            type: 'radio',
            label: 'เข้าร่วมกิจกรรมหรือไม่',
            options: ['เข้าร่วม', 'ไม่สะดวก'],
            required: true,
            branchTargets: { '0': 'sec_detail', '1': '__submit__' }
          },
          { id: 'sec_detail', type: 'section', label: 'ข้อมูลเพิ่มเติม' },
          { id: 'q_note', type: 'text', label: 'หมายเหตุ', required: true }
        ]
      },
      'checkin-main': {
        id: 'checkin-main',
        shortCode: 'chk26',
        title: 'เช็คชื่อเข้าเรียน',
        desc: 'เช็คชื่อในพื้นที่',
        type: 'checkin',
        active: true,
        order: 6,
        checkinLat: 13.756331,
        checkinLng: 100.501765,
        checkinRadius: 150,
        checkinMaxAccuracy: 100,
        checkinStart: '2020-01-01T08:00',
        checkinLateAfter: '2099-12-30T09:00',
        checkinPlaceName: 'อาคารเรียนรวม',
        endDate: '2099-12-31T23:59'
      },
      'reg-camp': {
        id: 'reg-camp',
        shortCode: 'reg26',
        title: 'ลงทะเบียนค่ายรับน้อง',
        desc: 'รับหมายเลขลงทะเบียน',
        type: 'registration',
        active: true,
        order: 7,
        regPrefix: 'DE',
        regStartNum: 1,
        regEndNum: 50,
        regPadDigits: 3,
        regStart: '2020-01-01T08:00',
        regEnd: '2099-12-31T23:59',
        regGroupEnabled: true,
        regGroupMode: 'sequential',
        regGroupDisplay: 'both',
        regGroups: [
          { name: 'สีน้ำเงิน', shape: 'star', color: '#133e87', lockedIds: [] },
          { name: 'สีเขียว', shape: 'circle', color: '#047857', lockedIds: [] }
        ],
        regCheckinEnabled: false
      },
      'ann-urgent': {
        id: 'ann-urgent',
        shortCode: 'ann26',
        title: 'ประกาศสำคัญประจำเดือน',
        desc: 'รายละเอียดสั้น',
        type: 'announcement',
        priority: 'urgent',
        taskDetails: 'กรุณาตรวจสอบตารางเวลาใหม่',
        actionUrl: 'https://de06.space/activities',
        active: true,
        order: 8
      },
      'link-ext': {
        id: 'link-ext',
        shortCode: 'lnk26',
        title: 'ลิงก์เอกสารสาขา',
        desc: 'เปิดคู่มือนักศึกษา',
        type: 'link',
        targetUrl: 'https://example.test/handbook',
        openNewTab: true,
        active: true,
        order: 9
      },
      'html-embed': {
        id: 'html-embed',
        shortCode: 'htm26',
        title: 'เนื้อหาแบบกำหนดเอง',
        desc: 'ตัวอย่าง HTML Sandbox',
        type: 'html',
        htmlCode: '<p>เนื้อหาปลอดภัยใน Sandbox</p>',
        active: true,
        order: 10
      }
    },
    bookings: {},
    orders_shirts: {},
    votes: {},
    comments: {},
    dynamic_submissions: {},
    inquiries: {},
    checkins: {},
    checkin_photos: {},
    checkin_devices: {},
    admin_audit_logs: {},
    admin_logs: {}
  };
}

const LocationProbe: React.FC = () => {
  const loc = useLocation();
  return <div data-testid="location-probe">{`${loc.pathname}${loc.search}${loc.hash}`}</div>;
};

function renderSpa(initialEntries: string[]) {
  return render(
    <ConfigProvider>
      <AuthProvider>
        <LightboxProvider>
          <MemoryRouter initialEntries={initialEntries}>
            <LocationProbe />
            <AppRoutes />
            <LightboxModal />
          </MemoryRouter>
        </LightboxProvider>
      </AuthProvider>
    </ConfigProvider>
  );
}

function setLoggedInStudent(studentId = '66000000', name = 'สมชาย นักศึกษา') {
  const payload = JSON.stringify({ studentId, name, activeSection: 'home-section' });
  runtime.storage.setItem('de06_current_session', payload);
  runtime.session.setItem('de06_student', JSON.stringify({ studentId, name }));
}

describe('SPA Integration Suite (M5)', () => {
  beforeEach(() => {
    [
      'de06_current_session',
      'de06_cached_config',
      'de06_cached_acts',
      'de06_audit_logs',
      'de06_admin_logs',
      'de06_device_id',
      'de06_student_66000000'
    ].forEach(k => runtime.storage.removeItem(k));
    [
      'de06_student',
      'de06_pending_next',
      'de06_admin_auth',
      'de06_admin_role',
      'de06_admin_id',
      'de06_admin_name',
      'de06_admin_logged_session',
      'de06_admin_signed_out'
    ].forEach(k => runtime.session.removeItem(k));
    runtime.invalidate('');
    localStorage.clear();
    sessionStorage.clear();

    mockDbState.store = createBaseFixture();
    mockDbState.writes = [];
    mockDbState.failCollection = '';
    installSharedMockFirebase();

    window.scrollTo = vi.fn();
    window.confirm = vi.fn(() => true);
    window.open = vi.fn();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('manifest.webmanifest')) {
        return new Response('', {
          status: 200,
          headers: { date: new Date().toUTCString() }
        });
      }
      if (url.includes('script.google.com')) {
        await new Promise(r => setTimeout(r, 5));
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        if (body.action === 'preUploadImage') {
          return new Response(
            JSON.stringify({
              success: true,
              imageUrl: 'https://example.test/slip.jpg',
              fileUrl: 'https://example.test/slip-file.jpg'
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ success: true, ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-preview');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(runtime, 'compress').mockResolvedValue({
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/',
      width: 800,
      height: 1000,
      mimeType: 'image/jpeg'
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('1. Legacy URL Redirects, Consolidation & 10,000-Cycle State Invariant', () => {
    it.each([
      ['/shop.html', '/activity/shop/booking-shirt'],
      ['/shop', '/activity/shop/booking-shirt'],
      ['/shop?catalog=1', '/activity/shop'],
      ['/booking.html', '/activity/shop/booking-shirt'],
      ['/booking?mode=reupload', '/activity/shop/booking-shirt?mode=reupload'],
      ['/index.html', '/'],
      ['/activity.html?id=poll-day', '/activity/vote/poll-day'],
      ['/activity.html?a=poll26', '/activity/vote/poll-day'],
      ['/activity.html', '/activity'],
      ['/activities', '/activity'],
      ['/activities/form-branch', '/activity/form/form-branch'],
      ['/forms', '/activity/form'],
      ['/forms.html', '/activity/form'],
      ['/activity/poll', '/activity/vote'],
      ['/activity/registration', '/activity/register'],
      ['/history.html', '/history'],
      ['/unknown-legacy-page.xyz', '/']
    ])('redirects %s -> %s seamlessly', async (fromPath, expectedPath) => {
      setLoggedInStudent();
      renderSpa([fromPath]);
      await waitFor(() => {
        expect(screen.getByTestId('location-probe').textContent).toBe(expectedPath);
      });
    });

    it('renders unified inquiry activity under /activity/inquiry and submits to inquiries collection', async () => {
      setLoggedInStudent();
      const { unmount } = renderSpa(['/activity/inquiry']);
      await waitFor(() => {
        expect(screen.getByTestId('location-probe').textContent).toBe('/activity/inquiry');
        expect(screen.getByText('ส่งข้อความสอบถาม')).toBeTruthy();
      });
      unmount();

      renderSpa(['/activity/inquiry/de06-inquiry']);
      await waitFor(() => {
        expect(document.getElementById('inquiryForm')).not.toBeNull();
      });
      fireEvent.change(document.getElementById('inquiryMessage') as HTMLTextAreaElement, {
        target: { value: 'ทดสอบส่งคำถามผ่านกิจกรรมสอบถาม' }
      });
      fireEvent.change(document.getElementById('inquiryContact') as HTMLInputElement, {
        target: { value: '0899999999' }
      });
      fireEvent.click(document.getElementById('btnSubmitInquiry') as HTMLButtonElement);
      await waitFor(() => {
        expect(document.getElementById('inquiryMsg')?.textContent).toContain('ส่งข้อความสอบถามแล้ว');
      });
      const savedInquiries = Object.values(mockDbState.store.inquiries) as Array<{ message?: string }>;
      expect(savedInquiries.some(r => r.message === 'ทดสอบส่งคำถามผ่านกิจกรรมสอบถาม')).toBe(true);
    });

    it('redirects /admin.html?tab=bookings and /admin.html?tab=inquiries to AdminPage with correct response panel', async () => {
      sessionStorage.setItem('de06_admin_auth', 'true');
      sessionStorage.setItem('de06_admin_role', 'master');
      sessionStorage.setItem('de06_admin_id', 'master');
      sessionStorage.setItem('de06_admin_name', 'แอดมินหลัก');
      runtime.session.setItem('de06_admin_auth', 'true');
      runtime.session.setItem('de06_admin_role', 'master');
      runtime.session.setItem('de06_admin_id', 'master');
      runtime.session.setItem('de06_admin_name', 'แอดมินหลัก');

      const { unmount } = renderSpa(['/admin.html?tab=bookings']);
      await waitFor(() => {
        expect(screen.getByTestId('location-probe').textContent).toBe('/admin?tab=bookings');
        expect(document.getElementById('responsesBookingsPanel')).not.toBeNull();
      });
      unmount();

      renderSpa(['/admin.html?tab=inquiries']);
      await waitFor(() => {
        expect(screen.getByTestId('location-probe').textContent).toBe('/admin?tab=inquiries');
        expect(document.getElementById('responsesInquiriesPanel')).not.toBeNull();
      });
    });

    it('maintains 100% deterministic URL translation across 10,000 rapid cycles (ported from stress_and_resilience_test.js)', () => {
      const legacyTargets = [
        'booking.html',
        'shop.html',
        'shop.html?catalog=1',
        'forms.html',
        'history.html',
        'activity.html?id=poll-day',
        'activity.html?a=hood26'
      ];
      for (let i = 0; i < 10000; i++) {
        const t = legacyTargets[i % legacyTargets.length];
        const resolved = translateLegacyTargetToSpaPath(t);
        expect(resolved.startsWith('/')).toBe(true);
        expect(resolved.startsWith('//')).toBe(false);
      }
      expect(getSafeNextPath('?next=//evil.com')).toBe('');
    });
  });

  describe('2. DE Shop (DeShopBookingEngine) 3-Step Checkout & Multi-Slip Merge', () => {
    it('calculates 379 / +30 / -10 live, merges slips via mergeBookingSlipsTransaction, and updates #receipt-status', async () => {
      setLoggedInStudent();
      renderSpa(['/activities/booking-shirt']);

      await waitFor(() => {
        expect(document.getElementById('de-shop-booking-engine')).not.toBeNull();
      });

      const qtyM = document.getElementById('qty-m') as HTMLInputElement;
      const qtyOtherText = document.getElementById('qty-other-text') as HTMLInputElement;
      const qtyOtherNum = document.getElementById('qty-other-num') as HTMLInputElement;

      // 1 standard M -> 379
      fireEvent.change(qtyM, { target: { value: '1' } });
      expect(document.getElementById('total-qty')?.textContent).toBe('1');
      expect(document.getElementById('total-price')?.textContent).toBe('379');

      // 1 standard M + 1 custom 3XL -> 379 + 409 - 10 = 778
      fireEvent.change(qtyOtherText, { target: { value: '3XL' } });
      fireEvent.change(qtyOtherNum, { target: { value: '1' } });
      expect(document.getElementById('total-qty')?.textContent).toBe('2');
      expect(document.getElementById('total-price')?.textContent).toBe('778');

      // Step 1 -> Step 2
      fireEvent.click(document.getElementById('btnBook')!);
      await waitFor(() => {
        expect(document.getElementById('upload-section')).not.toBeNull();
      });
      expect(mockDbState.store.bookings['66000000'].totalPrice).toBe(778);

      // Seed a prior slip to verify mergeBookingSlipsTransaction preserves existing slips
      mockDbState.store.bookings['66000000'].slips = [
        {
          imageUrl: 'https://example.test/prior.jpg',
          fileUrl: 'https://example.test/prior.jpg',
          transferDateTime: '01/10/2026 เวลา 09:00 น.'
        }
      ];

      fireEvent.change(document.getElementById('contact-phone')!, { target: { value: '0812345678' } });
      fireEvent.change(document.getElementById('contact-email')!, { target: { value: 'de06@example.test' } });

      const fileInput = document.getElementById('slipFileInput') as HTMLInputElement;
      const fakeFile = new File(['img'], 'slip1.jpg', { type: 'image/jpeg' });
      fireEvent.change(fileInput, { target: { files: [fakeFile] } });

      await waitFor(() => {
        expect((document.getElementById('btnUpload') as HTMLButtonElement).disabled).toBe(false);
      });

      fireEvent.click(document.getElementById('btnUpload')!);

      await waitFor(() => {
        expect(document.getElementById('done-section')).not.toBeNull();
      });
      expect(mockDbState.store.bookings['66000000'].slips).toHaveLength(2);
      await waitFor(() => {
        expect(document.getElementById('receipt-status')?.textContent).toContain('ส่งใบเสร็จยืนยันแล้ว');
      });
    });

    it('opens Step 2 directly on ?mode=reupload', async () => {
      setLoggedInStudent();
      renderSpa(['/activities/booking-shirt?mode=reupload']);
      await waitFor(() => {
        expect(document.getElementById('upload-section')).not.toBeNull();
      });
    });
  });

  describe('3. ProductOrderEngine 3-Step Checkout & Pending Resume Banner', () => {
    it('computes productQuote and completes 3-step checkout, then shows pending resume banner on prior pending order', async () => {
      setLoggedInStudent();
      const { unmount } = renderSpa(['/activities/prod-hoodie']);

      await waitFor(() => {
        expect(screen.getByText('เสื้อกันหนาวรุ่น DE 06')).toBeTruthy();
      });

      fireEvent.change(screen.getByRole('combobox', { name: 'แบบสินค้า' }), { target: { value: 'รุ่น A' } });
      fireEvent.change(screen.getByRole('combobox', { name: 'สี' }), { target: { value: 'กรมท่า' } });
      fireEvent.change(screen.getByRole('combobox', { name: 'ไซส์' }), { target: { value: 'ไซส์พิเศษ' } });

      const customInput = screen.getByPlaceholderText('ระบุรายละเอียดไซส์พิเศษ');
      fireEvent.change(customInput, { target: { value: 'อก 52' } });

      // 450 + 40 = 490
      await waitFor(() => {
        expect(document.body.textContent).toContain('490');
      });

      fireEvent.click(screen.getByRole('button', { name: /สั่งซื้อและชำระเงิน/ }));

      await waitFor(() => {
        expect(screen.getByText(/ชำระเงินผ่านบัญชีธนาคาร/)).toBeTruthy();
      });
      unmount();

      // Re-mount while order is pending -> pending resume banner must appear
      renderSpa(['/activities/prod-hoodie']);
      await waitFor(() => {
        expect(screen.getByText('รายการสั่งซื้อรอแนบสลิป')).toBeTruthy();
      });
      fireEvent.click(screen.getByRole('button', { name: 'ชำระเงิน' }));
      await waitFor(() => {
        expect(screen.getByText(/ชำระเงินผ่านบัญชีธนาคาร/)).toBeTruthy();
      });

      // Complete Step 2 -> Step 3 (done)
      const slipInput = document.querySelector('#product-engine-prod-hoodie input[type="file"]') as HTMLInputElement;
      fireEvent.change(slipInput, {
        target: { files: [new File(['img'], 'product-slip.jpg', { type: 'image/jpeg' })] }
      });
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /ยืนยันชำระเงิน/ })).toBeTruthy();
      });
      const confirmBtn = screen.getByRole('button', { name: /ยืนยันชำระเงิน/ }) as HTMLButtonElement;
      await waitFor(() => {
        expect(confirmBtn.disabled).toBe(false);
      });
      fireEvent.click(confirmBtn);
      await waitFor(() => {
        expect(screen.getByText('บันทึกการชำระเงินแล้ว')).toBeTruthy();
      });
    });
  });

  describe('4. Activity Engines (Poll, Comment, Form, Checkin, Registration, Announcement, Link, HtmlSandbox)', () => {
    it('PollEngine records vote and enforces allowChangeVote: false lock', async () => {
      setLoggedInStudent();
      renderSpa(['/activities/poll-day']);
      await waitFor(() => {
        expect(document.getElementById('poll-opt-poll-day-0')).not.toBeNull();
      });

      fireEvent.click(document.getElementById('poll-opt-poll-day-0')!);
      fireEvent.click(document.getElementById('btn-vote-poll-day')!);

      await waitFor(() => {
        expect(mockDbState.store.votes['poll-day_66000000']?.optionIndex).toBe(0);
        expect((document.getElementById('btn-vote-poll-day') as HTMLButtonElement).disabled).toBe(true);
      });
    });

    it('CommentEngine displays guidelines, posts a comment, and allows deleting own comment', async () => {
      setLoggedInStudent();
      renderSpa(['/activities/comment-board']);
      await waitFor(() => {
        expect(screen.getByText('ใช้ถ้อยคำสุภาพ')).toBeTruthy();
      });

      const textarea = document.getElementById('comment-input-comment-board') as HTMLTextAreaElement;
      fireEvent.change(textarea, { target: { value: 'ความคิดเห็นทดสอบระบบ' } });
      fireEvent.click(document.getElementById('btn-post-comment-comment-board')!);

      await waitFor(() => {
        expect(screen.getByText('ความคิดเห็นทดสอบระบบ')).toBeTruthy();
      });

      fireEvent.click(screen.getByRole('button', { name: 'ลบความคิดเห็น' }));
      await waitFor(() => {
        expect(screen.queryByText('ความคิดเห็นทดสอบระบบ')).toBeNull();
      });
    });

    it('FormEngine supports conditional branching to __submit__ and saves submission', async () => {
      setLoggedInStudent();
      renderSpa(['/activities/form-branch']);
      await waitFor(() => {
        expect(screen.getByText(/เข้าร่วมกิจกรรมหรือไม่/)).toBeTruthy();
      });

      // Choose 'ไม่สะดวก' which branches straight to __submit__
      const optionBtn = screen.getByLabelText('ไม่สะดวก');
      fireEvent.click(optionBtn);
      fireEvent.click(document.getElementById('btn-next-form-form-branch')!);

      await waitFor(() => {
        expect(screen.getByText('ได้รับคำตอบเรียบร้อยแล้ว')).toBeTruthy();
      });
      expect(mockDbState.store.dynamic_submissions['form-branch_66000000']).toBeTruthy();
    });

    it('CheckinEngine verifies GPS, compresses photo, and saves check-in', async () => {
      setLoggedInStudent();
      await time.sync();
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          getCurrentPosition: (success: PositionCallback) =>
            success({
              coords: {
                latitude: 13.756331,
                longitude: 100.501765,
                accuracy: 12,
                altitude: null,
                altitudeAccuracy: null,
                heading: null,
                speed: null,
                toJSON: () => ({})
              },
              timestamp: Date.now(),
              toJSON: () => ({})
            } as GeolocationPosition)
        }
      });

      renderSpa(['/activities/checkin-main']);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /ตรวจสอบตำแหน่ง/ })).toBeTruthy();
      });

      fireEvent.click(screen.getByRole('button', { name: /ตรวจสอบตำแหน่ง/ }));
      await waitFor(() => {
        expect(screen.getByText(/อยู่ในพื้นที่เช็คชื่อแล้ว/)).toBeTruthy();
      });

      const photoInput = document.getElementById('checkin-file-checkin-main') as HTMLInputElement;
      fireEvent.change(photoInput, {
        target: { files: [new File(['img'], 'selfie.jpg', { type: 'image/jpeg' })] }
      });

      await waitFor(() => {
        expect(screen.getByText('แนบรูปแล้ว')).toBeTruthy();
      });

      fireEvent.click(screen.getByRole('button', { name: /ยืนยันเช็คชื่อ/ }));
      await waitFor(() => {
        expect(mockDbState.store.checkins['checkin-main_66000000']).toBeTruthy();
      });
    });

    it('RegistrationEngine assigns sequential code and group, then renders Digital Pass', async () => {
      setLoggedInStudent();
      await time.sync();
      renderSpa(['/activities/reg-camp']);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /ลงทะเบียนรับหมายเลข/ })).toBeTruthy();
      });

      fireEvent.click(screen.getByRole('button', { name: /ลงทะเบียนรับหมายเลข/ }));
      await waitFor(() => {
        expect(screen.getByText('DE001')).toBeTruthy();
        expect(screen.getByText('สีน้ำเงิน')).toBeTruthy();
      });
    });

    it('AnnouncementView, LinkView, and HtmlSandboxView render safely with iframe sandbox', async () => {
      setLoggedInStudent();

      const { unmount: u1 } = renderSpa(['/activities/ann-urgent']);
      await waitFor(() => {
        expect(screen.getByText('งานด่วน')).toBeTruthy();
        expect(screen.getByText('กรุณาตรวจสอบตารางเวลาใหม่')).toBeTruthy();
      });
      u1();

      const { unmount: u2 } = renderSpa(['/activities/link-ext']);
      await waitFor(() => {
        expect(screen.getByText(/example\.test/)).toBeTruthy();
      });
      u2();

      renderSpa(['/activities/html-embed']);
      await waitFor(() => {
        const iframe = document.querySelector('iframe');
        expect(iframe).not.toBeNull();
        expect(iframe?.getAttribute('sandbox')).toBe('allow-forms allow-scripts allow-popups');
      });
    });
  });

  describe('5. HistoryPage Unified History & Legacy orders_shirts Display', () => {
    it('renders bookings, legacy orders_shirts details/slipUrl, votes, comments, and inquiries', async () => {
      setLoggedInStudent();
      mockDbState.store.orders_shirts['legacy-1'] = {
        studentId: '66000000',
        studentName: 'สมชาย นักศึกษา',
        details: { m: 1, l: 1, custom: 0, customText: '' },
        summary: 'M (1), L (1)',
        totalPrice: 748,
        paymentStatus: 'paid',
        paidAmount: 748,
        slipUrl: 'https://example.test/legacy-slip.jpg',
        transferTime: '01/10/2569 10:30',
        createdAt: '2026-10-01T10:30:00+07:00'
      };
      mockDbState.store.votes['poll-day_66000000'] = {
        activityId: 'poll-day',
        activityTitle: 'โหวตวันจัดกิจกรรม',
        studentId: '66000000',
        optionText: 'วันเสาร์',
        votedAt: '2026-10-02T11:00:00+07:00'
      };

      renderSpa(['/history']);
      await waitFor(() => {
        expect(screen.getByText(/M \(1\), L \(1\)/)).toBeTruthy();
        expect(screen.getByText(/วันเสาร์/)).toBeTruthy();
      });
    });
  });

  describe('6. BookingsReportPanel bookingsComplete = false Safety', () => {
    it('hides KPI totals as "—" and blocks CSV export when combined scope fails to read orders_shirts', async () => {
      mockDbState.store.bookings['66000000'] = {
        studentId: '66000000',
        studentName: 'สมชาย นักศึกษา',
        m: 1,
        summary: 'M (1)',
        totalPrice: 379,
        paidAmount: 379,
        status: 'paid'
      };
      mockDbState.failCollection = 'orders_shirts';

      const onToast = vi.fn();
      const onExportStateChange = vi.fn();

      render(
        <BookingsReportPanel
          active
          adminAuth={{ isAuthenticated: true, role: 'master', adminId: 'master', adminName: 'แอดมินหลัก' }}
          studentsMap={{ '66000000': 'สมชาย นักศึกษา' }}
          onOpenImageModal={vi.fn()}
          onOpenSlipModal={vi.fn()}
          onToast={onToast}
          onExportStateChange={onExportStateChange}
        />
      );

      await waitFor(() => {
        expect(document.getElementById('stat_paid_shirts_val')?.textContent).toBe('1');
      });

      // Switch scope to 'combined' while orders_shirts returns permission-denied
      fireEvent.change(document.getElementById('bookingDataScope')!, { target: { value: 'combined' } });

      await waitFor(() => {
        expect(document.getElementById('stat_paid_shirts_val')?.textContent).toBe('—');
        expect(document.getElementById('stat_total_income')?.textContent).toBe('—');
        expect(document.getElementById('size_summary_badge')?.textContent).toBe('ยังยืนยันยอดไม่ได้');
      });

      // Available bookings row still displays, while export is blocked
      expect(document.getElementById('bookingsTableBody')?.textContent).toContain('66000000');
      fireEvent.click(screen.getByRole('button', { name: 'ส่งออก CSV' }));
      expect(onToast).toHaveBeenCalledWith('กรุณาโหลดข้อมูลให้ครบก่อนส่งออก', 'error');
    });
  });
});

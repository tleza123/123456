// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Link, useLocation } from 'react-router-dom';
import { AuthProvider } from '../src/contexts/AuthContext';
import { ConfigProvider } from '../src/contexts/ConfigContext';
import { LightboxProvider } from '../src/contexts/LightboxContext';
import { LightboxModal } from '../src/components/layout/LightboxModal';
import { AppRoutes } from '../src/router';
import { runtime } from '../src/lib/runtime';
import { time } from '../src/lib/time';
import { shortLink } from '../src/lib/shortLink';
import { getSafeNextPath, resolveActivity, translateLegacyTargetToSpaPath } from '../src/services/configService';

const mockDbState: {
  store: Record<string, Record<string, any>>;
  writes: Array<{ collection: string; id: string; row: any }>;
  failCollection: string;
  activitiesDelayMs: number;
} = {
  store: {},
  writes: [],
  failCollection: '',
  activitiesDelayMs: 0
};

function installMockFirebase() {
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
        if (collName === 'activities' && mockDbState.activitiesDelayMs > 0) {
          await new Promise(r => setTimeout(r, mockDbState.activitiesDelayMs));
        }
        if (mockDbState.failCollection === collName) {
          const err: any = new Error('permission-denied');
          err.code = 'permission-denied';
          throw err;
        }
        const entries = Object.entries(mockDbState.store[collName] || {}).filter(([, row]) =>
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

function createFixture(): Record<string, Record<string, any>> {
  return {
    config: {
      main: {
        PROMPTPAY_NUMBER: '0643040487',
        ACCOUNT_NAME: 'นายพิชยะ ประจิตต์',
        BANK_NAME: 'ธนาคารกสิกรไทย',
        ADMIN_PASSWORD: 'fixture-master',
        ADMIN_STUDENTS: [{ studentId: '66000001', name: 'ผู้ดูแลร่วม' }],
        HOME_ANNOUNCEMENT: { enabled: false }
      }
    },
    students: {
      '66000000': { name: 'สมชาย นักศึกษา' },
      '66000001': { name: 'ผู้ดูแลร่วม' }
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
      'prod-1': {
        id: 'prod-1',
        shortCode: 'prd26',
        title: 'สินค้าทดสอบ',
        desc: 'รายละเอียดสินค้า',
        type: 'product',
        active: true,
        order: 2,
        price: 300,
        salePrice: 250,
        designs: ['A'],
        colors: ['ดำ'],
        sizes: ['M'],
        hasCustomSize: false,
        maxQuantity: 3
      },
      'poll-locked': {
        id: 'poll-locked',
        shortCode: 'pol26',
        title: 'โหวตปิดผล',
        desc: 'ไม่แสดงผลคะแนนและห้ามเปลี่ยน',
        type: 'poll',
        active: true,
        order: 3,
        pollOptions: ['ตัวเลือกหนึ่ง', 'ตัวเลือกสอง'],
        allowChangeVote: false,
        showResults: false
      },
      'form-quota': {
        id: 'form-quota',
        shortCode: 'frm26',
        title: 'ฟอร์มจำกัดสิทธิ์และแก้ไขได้',
        desc: 'ทดสอบโควตาและโหมดแก้ไข',
        type: 'form',
        active: true,
        order: 4,
        formMaxResponsesPerStudent: 1,
        formAllowEditResponse: true,
        formConfirmationMsg: 'ส่งแบบฟอร์มครบแล้ว',
        formQuestions: [
          { id: 'q_txt', type: 'text', label: 'ชื่อเล่น', required: true }
        ]
      },
      'comment-restricted': {
        id: 'comment-restricted',
        shortCode: 'cmt26',
        title: 'กระดานงดรูปและงดลบ',
        desc: 'ทดสอบปิดการแนบรูปและลบข้อความ',
        type: 'comment',
        active: true,
        order: 5,
        allowDeleteOwn: false,
        allowImageInComment: false
      },
      'checkin-strict': {
        id: 'checkin-strict',
        shortCode: 'chk26',
        title: 'เช็คชื่อเข้มงวด',
        desc: 'ทดสอบความแม่นยำและเวลา',
        type: 'checkin',
        active: true,
        order: 6,
        checkinLat: 13.756331,
        checkinLng: 100.501765,
        checkinRadius: 150,
        checkinMaxAccuracy: 50,
        checkinStart: '2020-01-01T08:00',
        checkinLateAfter: '2099-12-30T09:00',
        checkinPlaceName: 'อาคารเรียน',
        endDate: '2099-12-31T23:59'
      },
      'reg-full': {
        id: 'reg-full',
        shortCode: 'regfull',
        title: 'ลงทะเบียนที่นั่งเต็ม',
        desc: 'ทดสอบที่นั่งเต็ม',
        type: 'registration',
        active: true,
        order: 7,
        regPrefix: 'RG',
        regStartNum: 1,
        regEndNum: 2,
        regPadDigits: 2,
        regStart: '2020-01-01T00:00',
        regEnd: '2099-12-31T23:59'
      },
      'ann-1': {
        id: 'ann-1',
        shortCode: 'ann26',
        title: 'ประกาศทดสอบ',
        desc: 'รายละเอียดประกาศ',
        type: 'announcement',
        priority: 'important',
        taskDetails: 'เนื้อหาประกาศ',
        active: true,
        order: 8
      },
      'link-1': {
        id: 'link-1',
        shortCode: 'lnk26',
        title: 'ลิงก์ทดสอบ',
        desc: 'เปิดลิงก์',
        type: 'link',
        targetUrl: 'https://example.test/doc',
        active: true,
        order: 9
      },
      'html-1': {
        id: 'html-1',
        shortCode: 'htm26',
        title: 'HTML ทดสอบ',
        desc: 'เนื้อหา HTML',
        type: 'html',
        htmlCode: '<p>Sandbox Body</p>',
        active: true,
        order: 10
      }
    },
    bookings: {},
    orders_shirts: {},
    votes: {},
    comments: {},
    dynamic_submissions: {
      reg_counter_reg_full_placeholder: {}
    },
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
  return (
    <div>
      <div data-testid="location-probe">{`${loc.pathname}${loc.search}${loc.hash}`}</div>
      <Link to="/" data-testid="nav-home-link">กลับหน้าหลัก</Link>
    </div>
  );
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
  runtime.storage.setItem(
    'de06_current_session',
    JSON.stringify({ studentId, name, activeSection: 'home-section' })
  );
  runtime.session.setItem('de06_student', JSON.stringify({ studentId, name }));
}

function setLoggedInAdmin() {
  runtime.session.setItem('de06_admin_auth', 'true');
  runtime.session.setItem('de06_admin_role', 'master');
  runtime.session.setItem('de06_admin_id', 'master');
  runtime.session.setItem('de06_admin_name', 'แอดมินหลัก');
}

describe('Gate 2 Challenger: Routing, Legacy Redirects, Activity Consolidation & UI Probes', () => {
  let serverDateHeader = new Date().toUTCString();
  let failTimeSync = false;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    runtime.invalidate('');
    document.body.className = '';

    mockDbState.store = createFixture();
    mockDbState.store.dynamic_submissions['reg_counter_reg-full'] = {
      activityId: 'reg-full',
      formType: 'reg_counter',
      nextNumber: 3,
      count: 2
    };
    mockDbState.writes = [];
    mockDbState.failCollection = '';
    mockDbState.activitiesDelayMs = 0;
    installMockFirebase();

    serverDateHeader = new Date().toUTCString();
    failTimeSync = false;

    window.scrollTo = vi.fn();
    window.confirm = vi.fn(() => true);
    window.open = vi.fn();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('manifest.webmanifest') || url.includes('_ts=')) {
        if (failTimeSync) {
          return new Response('', { status: 503 });
        }
        return new Response('', {
          status: 200,
          headers: { date: serverDateHeader }
        });
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    document.body.className = '';
  });

  describe('1. Routing, Legacy Redirects & DE Shop Consolidation', () => {
    it.each([
      ['/shop.html', '/activity/shop/booking-shirt'],
      ['/shop', '/activity/shop/booking-shirt'],
      ['/shop/', '/activity/shop/booking-shirt'],
      ['/shop?catalog=1', '/activity/shop'],
      ['/booking.html', '/activity/shop/booking-shirt'],
      ['/booking?mode=reupload', '/activity/shop/booking-shirt?mode=reupload'],
      ['/index.html', '/'],
      ['/activity.html?id=poll-locked', '/activity/vote/poll-locked'],
      ['/activity.html?a=pol26', '/activity/vote/poll-locked'],
      ['/activity.html', '/activity'],
      ['/activities', '/activity'],
      ['/forms', '/activity/form'],
      ['/forms.html', '/activity/form'],
      ['/history.html', '/history'],
      ['/unknown-route', '/']
    ])('redirects legacy route %s -> %s', async (fromPath, expectedPath) => {
      setLoggedInStudent();
      renderSpa([fromPath]);
      await waitFor(() => {
        expect(screen.getByTestId('location-probe').textContent).toBe(expectedPath);
      });
    });

    it('redirects /admin.html?tab=bookings and /admin.html?tab=inquiries', async () => {
      setLoggedInAdmin();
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

    it('handles /?a=CODE, /?next=booking.html, and rejects /?next=//evil.com', async () => {
      expect(getSafeNextPath('?next=//evil.com')).toBe('');
      expect(getSafeNextPath('?next=https://evil.com')).toBe('');
      expect(translateLegacyTargetToSpaPath('///evil.com')).toBe('');
      expect(getSafeNextPath('?next=booking.html')).toBe('/activity/shop/booking-shirt');
      expect(getSafeNextPath('?a=pol26')).toBe('/activity/item/pol26');

      setLoggedInStudent();
      const { unmount } = renderSpa(['/?a=pol26']);
      await waitFor(() => {
        expect(screen.getByTestId('location-probe').textContent).toBe('/activity/vote/poll-locked');
      });
      unmount();

      const { unmount: u2 } = renderSpa(['/?next=booking.html']);
      await waitFor(() => {
        expect(screen.getByTestId('location-probe').textContent).toBe('/activity/shop/booking-shirt');
      });
      u2();

      renderSpa(['/?next=//evil.com']);
      await waitFor(() => {
        expect(document.getElementById('home-section')).not.toBeNull();
      });
      expect(screen.getByTestId('location-probe').textContent?.startsWith('/?')).toBe(true);
      expect(window.open).not.toHaveBeenCalled();
    });

    it('synthesizes DE Shop when activities has non-empty docs and NO type:booking doc', async () => {
      setLoggedInStudent();
      delete mockDbState.store.activities['booking-shirt'];

      const { unmount } = renderSpa(['/shop']);
      await waitFor(() => {
        expect(screen.getByTestId('location-probe').textContent).toBe('/activity/shop/booking-shirt');
        expect(document.getElementById('de-shop-booking-engine')).not.toBeNull();
      });
      unmount();

      renderSpa(['/activity']);
      await waitFor(() => {
        expect(screen.getByText('จองเสื้อช็อป DE 06')).toBeTruthy();
      });
    });

    it('respects active:false on explicit type:booking doc without bypassing', async () => {
      setLoggedInStudent();
      mockDbState.store.activities['booking-shirt'].active = false;

      renderSpa(['/shop']);
      await waitFor(() => {
        expect(screen.getByTestId('location-probe').textContent).toBe('/activity/shop/booking-shirt');
        expect(screen.getByText('กิจกรรมนี้ปิดรับแล้ว')).toBeTruthy();
      });
      expect(document.getElementById('de-shop-booking-engine')).toBeNull();
    });

    it('resolves /shop on cold load when explicit type:booking doc uses a non-default ID', async () => {
      setLoggedInStudent();
      delete mockDbState.store.activities['booking-shirt'];
      mockDbState.store.activities['custom-de-shop'] = {
        id: 'custom-de-shop',
        title: 'จองเสื้อช็อป DE 06',
        desc: 'เปิดจอง',
        type: 'booking',
        active: true,
        order: 1
      };
      mockDbState.activitiesDelayMs = 40;

      renderSpa(['/shop']);
      await new Promise(r => setTimeout(r, 80));
      await waitFor(() => {
        expect(document.getElementById('de-shop-booking-engine')).not.toBeNull();
      }, { timeout: 2000 });
      expect(screen.queryByText('ไม่พบกิจกรรม')).toBeNull();
    });

    it('removes body.is-admin cleanly when navigating from /admin back to /', async () => {
      setLoggedInStudent();
      setLoggedInAdmin();
      renderSpa(['/admin']);

      await waitFor(() => {
        expect(document.body.classList.contains('is-admin')).toBe(true);
      });

      fireEvent.click(screen.getByTestId('nav-home-link'));
      await waitFor(() => {
        expect(screen.getByTestId('location-probe').textContent).toBe('/');
        expect(document.body.classList.contains('is-admin')).toBe(false);
      });
    });

    it('resolves fallback DE Shop via resolveActivity and /?a=shortCode when activities has other docs and no type:booking doc', async () => {
      setLoggedInStudent();
      delete mockDbState.store.activities['booking-shirt'];
      const shortCode = shortLink.fromId('booking-shirt');
      const otherActivities = Object.values(mockDbState.store.activities) as any[];
      expect(otherActivities.length).toBeGreaterThan(0);
      expect(otherActivities.some(a => a.type === 'booking')).toBe(false);

      const resolved = resolveActivity(otherActivities, shortCode);
      expect(resolved).not.toBeNull();
      expect(resolved?.id).toBe('booking-shirt');
      expect(resolved?.type).toBe('booking');

      renderSpa([`/?a=${shortCode}`]);
      await waitFor(() => {
        expect(screen.getByTestId('location-probe').textContent).toBe('/activity/shop/booking-shirt');
        expect(document.getElementById('de-shop-booking-engine')).not.toBeNull();
      });
    });
  });

  describe('2. Activity Expansion & Edge-Case Probes', () => {
    it.each([
      'prod-1',
      'poll-locked',
      'form-quota',
      'comment-restricted',
      'ann-1',
      'link-1',
      'html-1'
    ])('blocks %s with closed status when endDate is expired', async actId => {
      setLoggedInStudent();
      mockDbState.store.activities[actId].endDate = '2020-01-01T00:00';
      await time.sync();

      renderSpa([`/activities/${actId}`]);
      await waitFor(() => {
        expect(screen.getByText('กิจกรรมนี้ปิดรับแล้ว')).toBeTruthy();
      });
    });

    it('blocks checkin when endDate is expired', async () => {
      setLoggedInStudent();
      mockDbState.store.activities['checkin-strict'].endDate = '2020-01-01T00:00';
      await time.sync();

      renderSpa(['/activities/checkin-strict']);
      await waitFor(() => {
        expect(screen.getByText('ปิดรับเช็คชื่อแล้ว')).toBeTruthy();
      });
    });

    it('blocks registration when top-level endDate is expired even if regEnd is future', async () => {
      setLoggedInStudent();
      mockDbState.store.activities['reg-full'].endDate = '2020-01-01T00:00';
      mockDbState.store.activities['reg-full'].regEnd = '2099-12-31T23:59';
      mockDbState.store.dynamic_submissions['reg_counter_reg-full'].nextNumber = 1;
      await time.sync();

      renderSpa(['/activities/reg-full']);
      await waitFor(() => {
        expect(screen.getByText('ปิดรับลงทะเบียนแล้ว')).toBeTruthy();
      });
    });

    it('poll with showResults:false and allowChangeVote:false hides stats and locks after voting', async () => {
      setLoggedInStudent();
      renderSpa(['/activities/poll-locked']);

      await waitFor(() => {
        expect(document.getElementById('poll-opt-poll-locked-0')).not.toBeNull();
      });

      await waitFor(() => {
        expect(document.getElementById('poll-total-poll-locked')?.textContent).toBe('ไม่เปิดแสดงผลคะแนน');
      });
      expect(document.getElementById('poll-bar-poll-locked-0')).toBeNull();
      expect(document.getElementById('poll-stat-poll-locked-0')).toBeNull();

      fireEvent.click(document.getElementById('poll-opt-poll-locked-0')!);
      fireEvent.click(document.getElementById('btn-vote-poll-locked')!);

      await waitFor(() => {
        expect((document.getElementById('btn-vote-poll-locked') as HTMLButtonElement).disabled).toBe(true);
      });
      expect(document.getElementById('poll-stat-poll-locked-0')).toBeNull();

      // Clicking second option does not change selection once locked
      fireEvent.click(document.getElementById('poll-opt-poll-locked-1')!);
      expect(document.getElementById('poll-opt-poll-locked-0')?.className).toContain('selected');
      expect(document.getElementById('poll-opt-poll-locked-1')?.className).not.toContain('selected');
    });

    it('form quota reached + edit mode loads prior answer and updates existing submission', async () => {
      setLoggedInStudent();
      mockDbState.store.dynamic_submissions['form-quota_66000000'] = {
        activityId: 'form-quota',
        studentId: '66000000',
        formType: 'form',
        formData: { ชื่อเล่น: 'บีม' },
        formAnswersById: { q_txt: 'บีม' },
        submittedAt: '01/10/2569 10:00'
      };

      renderSpa(['/activities/form-quota']);

      await waitFor(() => {
        expect(screen.getByText('ส่งแบบฟอร์มครบจำนวนครั้งที่กำหนดแล้ว')).toBeTruthy();
      });

      fireEvent.click(screen.getByRole('button', { name: /แก้ไขคำตอบ/ }));
      await waitFor(() => {
        expect(screen.getByText('กำลังแก้ไขคำตอบเดิม')).toBeTruthy();
      });

      const input = document.querySelector('input[name="fq_q_txt"]') as HTMLInputElement;
      expect(input.value).toBe('บีม');
      fireEvent.change(input, { target: { value: 'บีมใหม่' } });
      fireEvent.click(document.getElementById('btn-submit-form-form-quota')!);

      await waitFor(() => {
        expect(mockDbState.store.dynamic_submissions['form-quota_66000000'].formData['ชื่อเล่น']).toBe('บีมใหม่');
      });
    });

    it('comment with allowDeleteOwn:false and allowImageInComment:false hides upload & delete controls', async () => {
      setLoggedInStudent();
      mockDbState.store.comments['c-own'] = {
        activityId: 'comment-restricted',
        studentId: '66000000',
        studentName: 'สมชาย นักศึกษา',
        message: 'ข้อความเดิมของฉัน',
        formattedTime: '10:00'
      };

      renderSpa(['/activities/comment-restricted']);

      await waitFor(() => {
        expect(screen.getByText('ข้อความเดิมของฉัน')).toBeTruthy();
      });

      expect(document.getElementById('comment-file-comment-restricted')).toBeNull();
      expect(screen.queryByRole('button', { name: 'ลบความคิดเห็น' })).toBeNull();
    });

    it('checkin fails closed when server time sync fails and rejects spoofed local Date.now', async () => {
      setLoggedInStudent();
      failTimeSync = true;
      // Force time.sync() failure
      await time.sync();

      const { unmount } = renderSpa(['/activities/checkin-strict']);
      await waitFor(() => {
        expect(screen.getByText('ตรวจสอบเวลาไม่สำเร็จ')).toBeTruthy();
      });
      unmount();

      // Now sync server time to an expired timestamp and spoof Date.now() to open window
      failTimeSync = false;
      serverDateHeader = 'Thu, 01 Jan 2020 00:00:00 GMT';
      mockDbState.store.activities['checkin-strict'].checkinStart = '2025-01-01T00:00';
      await time.sync();
      const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-06-01T00:00:00Z'));

      renderSpa(['/activities/checkin-strict']);
      await waitFor(() => {
        expect(screen.getByText('ยังไม่ถึงเวลาเปิดรับเช็คชื่อ')).toBeTruthy();
      });
      nowSpy.mockRestore();
    });

    it('checkin allows coarse GPS accuracy inside radius and records accuracy, while rejecting outside radius', async () => {
      setLoggedInStudent();
      await time.sync();
      vi.spyOn(runtime, 'compress').mockResolvedValue({
        dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/',
        width: 600,
        height: 800,
        mimeType: 'image/jpeg'
      });

      let coords = {
        latitude: 13.756331,
        longitude: 100.501765,
        accuracy: 250 // exceeds checkinMaxAccuracy: 50, but legacy parity allows coarse GPS inside radius
      };
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          getCurrentPosition: (success: PositionCallback) =>
            success({
              coords: {
                ...coords,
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

      renderSpa(['/activities/checkin-strict']);
      await waitFor(() => {
        expect(document.getElementById('checkin-loc-btn-checkin-strict')).not.toBeNull();
      });

      // 1) Coarse GPS accuracy (250m) inside radius succeeds and keeps accuracy hidden from UI
      fireEvent.click(document.getElementById('checkin-loc-btn-checkin-strict')!);
      await waitFor(() => {
        expect(screen.getByText('อยู่ในพื้นที่เช็คชื่อแล้ว')).toBeTruthy();
      });
      expect(document.getElementById('checkin-step-1-checkin-strict')?.classList.contains('is-complete')).toBe(true);
      const locStatusEl = document.querySelector('#checkin-step-1-checkin-strict .checkin-status');
      expect(locStatusEl?.textContent).toContain('อยู่ในพื้นที่เช็คชื่อแล้ว');
      expect(locStatusEl?.textContent).not.toMatch(/ความแม่นยำ|พิกัดไม่แม่นยำ/);
      expect(document.getElementById('checkin-loc-status-checkin-strict')?.textContent).not.toMatch(
        /ความแม่นยำ|พิกัดไม่แม่นยำ/
      );

      // 2) Reading outside radius (even with high accuracy: 15m) is rejected
      coords = {
        latitude: 13.7595,
        longitude: 100.501765,
        accuracy: 15
      };
      fireEvent.click(document.getElementById('checkin-loc-btn-checkin-strict')!);
      await waitFor(() => {
        expect(screen.getByText(/อยู่นอกพื้นที่เช็คชื่อ/)).toBeTruthy();
      });
      expect(document.getElementById('checkin-step-1-checkin-strict')?.classList.contains('is-complete')).toBe(false);
      expect((document.getElementById('btn-checkin-submit-checkin-strict') as HTMLButtonElement).disabled).toBe(true);

      // 3) Coarse GPS accuracy (250m) inside radius + photo submits and records accuracy: 250
      coords = {
        latitude: 13.756331,
        longitude: 100.501765,
        accuracy: 250
      };
      fireEvent.click(document.getElementById('checkin-loc-btn-checkin-strict')!);
      await waitFor(() => {
        expect(screen.getByText('อยู่ในพื้นที่เช็คชื่อแล้ว')).toBeTruthy();
      });

      const fileInput = document.getElementById('checkin-file-checkin-strict') as HTMLInputElement;
      const file = new File(['mock-img'], 'checkin.jpg', { type: 'image/jpeg' });
      fireEvent.change(fileInput, { target: { files: [file] } });
      await waitFor(() => {
        expect(screen.getByText('แนบรูปแล้ว')).toBeTruthy();
      });

      const submitBtn = document.getElementById('btn-checkin-submit-checkin-strict') as HTMLButtonElement;
      expect(submitBtn.disabled).toBe(false);
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(screen.getByText('เช็คชื่อเรียบร้อยแล้ว')).toBeTruthy();
      });
      expect(mockDbState.store.checkins['checkin-strict_66000000']?.accuracy).toBe(250);
    });

    it('registration displays full capacity state when no seats remain', async () => {
      setLoggedInStudent();
      await time.sync();
      renderSpa(['/activities/reg-full']);
      await waitFor(() => {
        expect(screen.getAllByText('ที่นั่งเต็มแล้ว').length).toBeGreaterThan(0);
      });
      expect(document.getElementById('btn-reg-submit-reg-full')).toBeNull();
    });

    it('html activity enforces sandbox without allow-same-origin', async () => {
      setLoggedInStudent();
      renderSpa(['/activities/html-1']);
      await waitFor(() => {
        const iframe = document.querySelector('iframe');
        expect(iframe).not.toBeNull();
        const sandbox = iframe?.getAttribute('sandbox') || '';
        expect(sandbox).toBe('allow-forms allow-scripts allow-popups');
        expect(sandbox).not.toContain('allow-same-origin');
      });
    });

    it('FormEngine pressing Enter on an input in Section 1 of a multi-section form advances to Section 2 instead of submitting', async () => {
      setLoggedInStudent();
      mockDbState.store.activities['form-multi'] = {
        id: 'form-multi',
        shortCode: 'frm2',
        title: 'ฟอร์มหลายส่วน',
        desc: 'ทดสอบการกด Enter ข้ามส่วน',
        type: 'form',
        active: true,
        order: 11,
        formQuestions: [
          { id: 'q_sec1', type: 'text', label: 'คำถามส่วนที่ 1', required: true },
          { id: 'sec_2', type: 'section', label: 'ส่วนที่สอง' },
          { id: 'q_sec2', type: 'text', label: 'คำถามส่วนที่ 2', required: true }
        ]
      };

      renderSpa(['/activities/form-multi']);

      await waitFor(() => {
        expect(document.getElementById('custom-form-form-multi')).not.toBeNull();
        expect(screen.getByText('ส่วนที่ 1 จาก 2')).toBeTruthy();
      });

      const sec1Input = document.querySelector('input[name="fq_q_sec1"]') as HTMLInputElement;
      expect(sec1Input).not.toBeNull();
      fireEvent.change(sec1Input, { target: { value: 'คำตอบแรก' } });

      // Simulate pressing Enter inside Section 1's input (form submission triggers onSubmit)
      fireEvent.keyDown(sec1Input, { key: 'Enter', code: 'Enter', charCode: 13 });
      fireEvent.submit(document.getElementById('custom-form-form-multi')!);

      await waitFor(() => {
        expect(screen.getByText('ส่วนที่ 2 จาก 2')).toBeTruthy();
      });
      expect(document.querySelector('input[name="fq_q_sec2"]')).not.toBeNull();
      expect(mockDbState.writes.filter(w => w.collection === 'dynamic_submissions')).toHaveLength(0);
      expect(document.getElementById('custom-form-form-multi')?.getAttribute('data-complete')).toBeNull();

      // Completing Section 2 and submitting actually persists the submission
      const sec2Input = document.querySelector('input[name="fq_q_sec2"]') as HTMLInputElement;
      fireEvent.change(sec2Input, { target: { value: 'คำตอบสอง' } });
      fireEvent.submit(document.getElementById('custom-form-form-multi')!);

      await waitFor(() => {
        expect(mockDbState.writes.filter(w => w.collection === 'dynamic_submissions')).toHaveLength(1);
        expect(document.getElementById('custom-form-form-multi')?.getAttribute('data-complete')).toBe('true');
      });
    });
  });

  describe('3. Typography, Copy, Security & CSS Rule Probes', () => {
    it('keeps AGENTS.md, CLAUDE.md, and GEMINI.md 100% byte-identical', () => {
      const root = process.cwd();
      const a = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
      const c = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8');
      const g = fs.readFileSync(path.join(root, 'GEMINI.md'), 'utf8');
      expect(a).toBe(c);
      expect(a).toBe(g);
    });

    it('contains no backdrop-filter, negative letter-spacing, GPU text-blur hacks, or dangerouslySetInnerHTML', () => {
      const root = process.cwd();
      const walk = (dir: string): string[] =>
        fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
          const p = path.join(dir, e.name);
          return e.isDirectory() ? walk(p) : [p];
        });
      const files = walk(path.join(root, 'src'));

      for (const f of files) {
        const txt = fs.readFileSync(f, 'utf8');
        expect(txt).not.toMatch(/dangerouslySetInnerHTML/i);
        expect(txt).not.toMatch(/backdrop-filter|backdrop-blur/i);
        expect(txt).not.toMatch(/letter-spacing\s*:\s*-/i);
        expect(txt).not.toMatch(/translateZ\(0\)|will-change\s*:\s*[^;]*transform|backface-visibility\s*:\s*hidden/i);
        expect(txt).not.toMatch(/\p{Extended_Pictographic}/u);
      }
    });

    it('renders student pages, all activity engines, and admin dashboard without emojis, exclamation marks, parenthetical hints, or relative image srcs', async () => {
      setLoggedInStudent();
      const routesToCheck = [
        '/',
        '/activity',
        '/activity/form',
        '/activity/inquiry',
        '/activity/inquiry/de06-inquiry',
        '/history',
        '/activity/shop/booking-shirt',
        '/activity/shop/prod-1',
        '/activity/vote/poll-locked',
        '/activity/form/form-quota',
        '/activity/comment/comment-restricted',
        '/activity/checkin/checkin-strict',
        '/activity/announcement/ann-1',
        '/activity/link/link-1',
        '/activity/html/html-1'
      ];

      await time.sync();
      for (const route of routesToCheck) {
        const { unmount } = renderSpa([route]);
        await waitFor(() => {
          expect(document.body.textContent?.trim().length).toBeGreaterThan(0);
        });

        const text = document.body.textContent || '';
        expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(text).not.toContain('!');
        expect(text).not.toMatch(/\((?:Home|Activities|Settings|Logs|ถ้ามี|สำหรับส่งใบเสร็จยืนยัน)\)/);

        const imgs = Array.from(document.querySelectorAll('img'));
        for (const img of imgs) {
          const src = img.getAttribute('src') || '';
          expect(
            src.startsWith('/') ||
              src.startsWith('http://') ||
              src.startsWith('https://') ||
              src.startsWith('data:') ||
              src.startsWith('blob:')
          ).toBe(true);
        }
        unmount();
      }
    });
  });
});

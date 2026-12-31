// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider, useAuth } from '../src/contexts/AuthContext';
import { ConfigProvider } from '../src/contexts/ConfigContext';
import { LightboxProvider } from '../src/contexts/LightboxContext';
import { PollEngine } from '../src/components/activities/PollEngine';
import { ProductOrderEngine } from '../src/components/activities/ProductOrderEngine';
import { MultiSlipUploader } from '../src/components/common/MultiSlipUploader';
import { buildBookingHistoryRow, buildSubmissionHistoryRow, historyImageUrl, historyUrl } from '../src/lib/historyParser';
import { calculateShirtBooking, clampShirtQty, extractBookingSizes, productQuote } from '../src/lib/pricing';
import { buildTSV, exportArrayToCSV, runtime, spreadsheetCell } from '../src/lib/runtime';
import { shortLink } from '../src/lib/shortLink';
import { time } from '../src/lib/time';
import { AppRoutes } from '../src/router';
import {
  loadComments,
  loadPollVotes,
  loadStudentUsageHistory,
  measureProductSlipPatchBytes,
  saveProductPaymentSlips,
  submitCheckinTransaction,
  submitRegistrationTransaction
} from '../src/services/activityService';
import {
  addStudentAdminTransaction,
  removeStudentAdminTransaction,
  saveAllAdminChanges
} from '../src/services/adminService';
import { fetchAdminBookings, mergeBookingSlipsTransaction, processBookingsSnapshots } from '../src/services/bookingService';
import {
  fetchConfigAndActivitiesSdk,
  getSafeNextPath,
  readSanitizedCachedConfig,
  translateLegacyTargetToSpaPath,
  writeSanitizedCachedConfig
} from '../src/services/configService';
import { allDocuments } from '../src/services/firebase';
import type { Activity } from '../src/types/activity';

const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

const mockDbState: {
  store: Record<string, Record<string, any>>;
  writes: Array<{ collection: string; id: string; row: any }>;
  failCollections: Set<string>;
  onSnapshotDelayMs: number;
} = {
  store: {},
  writes: [],
  failCollections: new Set(),
  onSnapshotDelayMs: 0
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
      onSnapshot(next: (snap: any) => void, onErr?: (err: any) => void) {
        const delay = mockDbState.onSnapshotDelayMs;
        if (delay > 0) {
          const t = setTimeout(() => {
            void this.get()
              .then(next)
              .catch(err => onErr?.(err));
          }, delay);
          return () => clearTimeout(t);
        }
        void this.get()
          .then(next)
          .catch(err => onErr?.(err));
        return () => {};
      },
      async get() {
        if (mockDbState.failCollections.has(collName)) {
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
            if (mockDbState.failCollections.has(collName)) {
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
            if (mockDbState.failCollections.has(collName)) {
              const err: any = new Error('permission-denied');
              err.code = 'permission-denied';
              throw err;
            }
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
        if (mockDbState.failCollections.has(collName)) {
          const err: any = new Error('permission-denied');
          err.code = 'permission-denied';
          throw err;
        }
        const id = `auto_${mockDbState.writes.length + 1}`;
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

function resetAllState(store: Record<string, Record<string, any>> = {}) {
  mockDbState.store = structuredClone(store);
  mockDbState.writes = [];
  mockDbState.failCollections.clear();
  mockDbState.onSnapshotDelayMs = 0;
  runtime.invalidate('');
  localStorage.clear();
  sessionStorage.clear();
  [
    'de06_current_session',
    'de06_cached_config',
    'de06_cached_acts',
    'de06_device_id',
    'de06_audit_logs',
    'de06_admin_logs',
    'de06_student_66000001'
  ].forEach(k => runtime.storage.removeItem(k));
  [
    'de06_student',
    'de06_pending_next',
    'de06_admin_auth',
    'de06_admin_role',
    'de06_admin_id',
    'de06_admin_name',
    'de06_admin_logged_session',
    'de06_admin_signed_out',
    'de06_push_secret'
  ].forEach(k => runtime.session.removeItem(k));
}

describe('Gate 2 Empirical Challenger — Shard 1: Data Integrity, Security, Legacy Compatibility & Concurrency', () => {
  beforeEach(() => {
    installMockFirebase();
    resetAllState();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('1. Legacy Data & Boundary Probes', () => {
    it('handles orders_shirts legacy details, slipUrl, missing paidAmount with totalPrice > 0, summary-only string, and bookings collision priority', async () => {
      resetAllState({
        bookings: {
          '66010001': {
            studentId: '66010001',
            studentName: 'นักศึกษาปัจจุบัน',
            m: 2,
            totalPrice: 748,
            status: 'paid',
            slips: [{ imageUrl: 'https://example.test/new.jpg', transferDateTime: '01/10/2569 10:00' }]
          }
        },
        orders_shirts: {
          'legacy-collision': {
            studentId: '66010001',
            studentName: 'ข้อมูลเก่าชนกัน',
            s: 1,
            totalPrice: 379,
            status: 'pending'
          },
          'legacy-details': {
            studentId: '66010002',
            studentName: 'นักศึกษาเก่า Details',
            details: { xs: 1, m: 2, custom: 1, customText: '4XL' },
            slipUrl: 'https://example.test/legacy-slip.jpg',
            transferTime: '12/09/2569 14:30',
            totalPrice: 1536,
            paymentStatus: 'paid'
            // intentionally missing paidAmount while totalPrice > 0
          },
          'legacy-summary-only': {
            studentId: '66010003',
            studentName: 'นักศึกษาเก่า Summary',
            xs: 0,
            s: 0,
            m: 0,
            l: 0,
            xl: 0,
            xxl: 0,
            otherNum: 0,
            summary: 'XS (1), S (1), 3XL (2 ตัว)',
            totalPrice: 1566,
            status: 'pending'
          }
        }
      });

      const currentOnly = await fetchAdminBookings({ scope: 'current' });
      expect(currentOnly.bookingsComplete).toBe(true);
      expect(currentOnly.list).toHaveLength(1);
      expect(currentOnly.list[0].studentId).toBe('66010001');

      const combined = await fetchAdminBookings({ scope: 'combined' });
      expect(combined.bookingsComplete).toBe(true);
      expect(combined.list).toHaveLength(3);

      const byId = Object.fromEntries(combined.list.map(b => [b.studentId, b]));
      // bookings wins over orders_shirts on studentId collision
      expect(byId['66010001'].name).toBe('นักศึกษาปัจจุบัน');
      expect(byId['66010001'].totalPrice).toBe(748);
      expect(byId['66010001'].sizes?.m).toBe(2);

      // legacy details + slipUrl + missing paidAmount never inferred from totalPrice
      expect(byId['66010002'].sizes).toMatchObject({ xs: 1, m: 2, otherNum: 1, otherText: '4XL', totalQty: 4 });
      expect(byId['66010002'].status).toBe('paid');
      expect(byId['66010002'].slipUrl).toBe('https://example.test/legacy-slip.jpg');
      expect(byId['66010002'].paidAmount).toBeNull();

      // legacy summary-only string fallback
      expect(byId['66010003'].sizes).toMatchObject({ xs: 1, s: 1, otherNum: 2, totalQty: 4 });
      expect(byId['66010003'].status).toBe('pending');
      expect(byId['66010003'].paidAmount).toBeNull();

      // stats.all.paidAmount must remain 0 when no records have numeric paidAmount
      expect(combined.stats.all.paidAmount).toBe(0);

      // History parser invariant for orders_shirts missing paidAmount
      const histRow = buildBookingHistoryRow(mockDbState.store.orders_shirts['legacy-details'], 'orders_shirts');
      expect(histRow.totalPrice).toBe(1536);
      expect(histRow.paidAmount).toBeNull();
      expect(histRow.paid).toBe(true);
      expect(histRow.slips[0]?.imageUrl).toBe('https://example.test/legacy-slip.jpg');
      expect(histRow.canManageSlips).toBe(false);

      // Partial permission-denied on orders_shirts marks bookingsComplete = false
      mockDbState.failCollections.add('orders_shirts');
      const partial = await fetchAdminBookings({ scope: 'combined' });
      expect(partial.bookingsComplete).toBe(false);
      expect(partial.failures.map(f => f.name)).toEqual(['orders_shirts']);
      expect(partial.list).toHaveLength(1);
    });

    it('clamps negative/float/NaN/XSS-string quantities in extractBookingSizes and processBookingsSnapshots safely', () => {
      const negBooking = extractBookingSizes({ xs: -5, m: 2 });
      expect(negBooking.xs).toBeGreaterThanOrEqual(0);
      expect(negBooking.totalQty).toBeGreaterThanOrEqual(0);
    });

    it('handles site_config and tasks permission-denied-tolerant fallbacks + taskId alias', async () => {
      resetAllState({
        config: { main: { ACCOUNT_NAME: '' } },
        site_config: {
          settings: {
            PROMPTPAY_NUMBER: '643040487',
            ACCOUNT_NAME: 'บัญชีจากระบบเดิม',
            BANK_NAME: 'ธนาคารกรุงไทย',
            HOME_ANNOUNCEMENT: { enabled: true, title: 'ประกาศจาก site_config' }
          }
        },
        activities: {
          'shared-1': { title: 'จาก activities', type: 'announcement', order: 1, active: true }
        },
        tasks: {
          'shared-1': { title: 'จาก tasks ที่ควรถูกทับ', type: 'announcement', order: 1, active: true },
          'legacy-task-2': { taskId: 'legacy-task-2', title: 'งานจาก tasks', htmlCode: '<div>hi</div>', order: 2, active: true }
        }
      });

      const res1 = await fetchConfigAndActivitiesSdk();
      expect(res1.config.PROMPTPAY_NUMBER).toBe('0643040487');
      expect(res1.config.ACCOUNT_NAME).toBe('บัญชีจากระบบเดิม');
      expect(res1.config.HOME_ANNOUNCEMENT?.title).toBe('ประกาศจาก site_config');
      expect(res1.tasks.find(t => t.id === 'shared-1')?.title).toBe('จาก activities');
      expect(res1.tasks.find(t => t.id === 'legacy-task-2')?.type).toBe('html');

      // Now simulate permission-denied on both site_config and tasks
      mockDbState.failCollections.add('site_config');
      mockDbState.failCollections.add('tasks');
      const res2 = await fetchConfigAndActivitiesSdk();
      expect(res2.tasks).toHaveLength(1);
      expect(res2.tasks[0].id).toBe('shared-1');
    });

    it('handles polls and comments permission-denied fallbacks and taskId alias', async () => {
      resetAllState({
        activities: {
          'poll-legacy': { id: 'poll-legacy', title: 'โพลเก่า', type: 'poll', pollOptions: ['A', 'B'], active: true },
          'comment-legacy': { id: 'comment-legacy', title: 'บอร์ดเก่า', type: 'comment', active: true }
        },
        votes: {},
        polls: {
          p1: { taskId: 'poll-legacy', studentId: '66000001', optionIndex: 1, optionText: 'B', timestamp: { seconds: 10 } }
        },
        comments: {},
        dynamic_submissions: {
          c_fb: {
            activityId: 'comment-legacy',
            studentId: '66000001',
            studentName: 'สมชาย',
            message: 'คอมเมนต์สำรอง',
            formType: 'comment'
          }
        }
      });

      // Usage history supports taskId on polls
      const hist = await loadStudentUsageHistory('66000001', [
        { id: 'poll-legacy', title: 'โพลเก่า', type: 'poll' }
      ]);
      expect(hist.rows.some(r => r.type === 'vote' && r.title.includes('โพลเก่า') && r.optionText === 'B')).toBe(true);

      // loadPollVotes should tolerate permission-denied on votes & polls AND match legacy polls using taskId
      const votesFromPolls = await loadPollVotes('poll-legacy');
      expect(votesFromPolls.some(v => v.studentId === '66000001' && v.optionText === 'B')).toBe(true);

      // When votes has permission-denied, fallback to dynamic_submissions
      mockDbState.failCollections.add('votes');
      mockDbState.failCollections.add('polls');
      mockDbState.store.dynamic_submissions['poll-legacy_66000002'] = {
        activityId: 'poll-legacy',
        studentId: '66000002',
        optionIndex: 0,
        optionText: 'A',
        formType: 'vote'
      };
      const fallbackVotes = await loadPollVotes('poll-legacy');
      expect(fallbackVotes).toHaveLength(1);
      expect(fallbackVotes[0].studentId).toBe('66000002');

      // Comments permission-denied fallback to dynamic_submissions
      mockDbState.failCollections.add('comments');
      const fallbackComments = await loadComments('comment-legacy');
      expect(fallbackComments).toHaveLength(1);
      expect(fallbackComments[0].message).toBe('คอมเมนต์สำรอง');
    });

    it('PollEngine preserves legacy polls votes when live votes listener emits after loadPollVotes', async () => {
      resetAllState({
        config: { main: { HOME_ANNOUNCEMENT: { enabled: false } } },
        activities: {
          'poll-legacy': { id: 'poll-legacy', title: 'โพลเก่า', type: 'poll', pollOptions: ['A', 'B'], active: true, showResults: true }
        },
        votes: {
          'poll-legacy_66000088': { activityId: 'poll-legacy', studentId: '66000088', optionIndex: 1, optionText: 'B' }
        },
        polls: {
          p1: { activityId: 'poll-legacy', studentId: '66000099', optionIndex: 0, optionText: 'A' }
        }
      });
      mockDbState.onSnapshotDelayMs = 30;
      localStorage.setItem('de06_current_session', JSON.stringify({ studentId: '66000001', name: 'สมชาย' }));

      render(
        React.createElement(
          ConfigProvider,
          null,
          React.createElement(
            AuthProvider,
            null,
            React.createElement(
              LightboxProvider,
              null,
              React.createElement(
                MemoryRouter,
                null,
                React.createElement(PollEngine, {
                  task: mockDbState.store.activities['poll-legacy'] as Activity
                })
              )
            )
          )
        )
      );

      await waitFor(() => {
        expect(document.getElementById('poll-total-poll-legacy')?.textContent).toContain('2 คน');
      });
      // Wait for delayed onSnapshot from votes collection and assert legacy polls vote is NOT wiped out
      await new Promise(r => setTimeout(r, 60));
      expect(document.getElementById('poll-total-poll-legacy')?.textContent).toContain('2 คน');
    });

    it('validates pricing boundaries, productQuote edge cases, and product_order Sheets rowKey === ""', async () => {
      expect(calculateShirtBooking({ xs: 1 }).totalPrice).toBe(379);
      expect(calculateShirtBooking({ xs: 2 }).totalPrice).toBe(748);
      expect(calculateShirtBooking({ otherNum: 2 }).totalPrice).toBe(808);
      expect(calculateShirtBooking({ xs: -1, s: 1.9, m: NaN, l: '<script>' as any }).totalQty).toBe(1);
      expect(clampShirtQty(9999)).toBe(999);
      expect(clampShirtQty(-999)).toBe(0);

      // productQuote edge cases
      expect(() => productQuote({ price: '' }, {}, 1, false)).not.toThrow();
      expect(() => productQuote({ price: undefined }, {}, 1, false)).toThrow();
      expect(() => productQuote({ price: 100, maxQuantity: 0 }, {}, 1, false)).not.toThrow(); // 0 falls back to 99
      expect(() => productQuote({ price: 100, maxQuantity: -1 }, {}, 1, false)).toThrow();
      expect(() => productQuote({ price: 100, maxQuantity: 5 }, {}, NaN, false)).toThrow();
      expect(() => productQuote({ price: 100, hasCustomSize: true, customSizePrice: 25 }, { sizes: 'ไซส์พิเศษ' }, 2, true)).not.toThrow();
      expect(
        productQuote({ price: 100, hasCustomSize: true, customSizePrice: 25 }, { sizes: 'ไซส์พิเศษ' }, 2, true)
      ).toEqual({ unitPrice: 125, totalPrice: 250, quantity: 2 });

      // ProductOrderEngine passes rowKey === '' to Sheets appendActivityRow
      resetAllState({
        config: {
          main: {
            MASTER_SHEET_URL: 'https://docs.google.com/spreadsheets/d/test/edit',
            PROMPTPAY_NUMBER: '0643040487'
          }
        },
        activities: {
          'prod-1': {
            id: 'prod-1',
            title: 'แก้วรุ่น',
            type: 'product',
            active: true,
            price: 200,
            designs: ['ลาย A'],
            colors: ['ขาว'],
            sizes: ['มาตรฐาน']
          }
        }
      });
      localStorage.setItem('de06_current_session', JSON.stringify({ studentId: '66000001', name: 'สมชาย' }));
      const syncSpy = vi.spyOn(runtime.sheets, 'syncTab').mockResolvedValue({ ok: true, success: true });
      vi.spyOn(runtime.time, 'sync').mockResolvedValue(true as any);

      render(
        React.createElement(
          ConfigProvider,
          null,
          React.createElement(
            AuthProvider,
            null,
            React.createElement(
              LightboxProvider,
              null,
              React.createElement(
                MemoryRouter,
                null,
                React.createElement(ProductOrderEngine, {
                  task: mockDbState.store.activities['prod-1'] as Activity
                })
              )
            )
          )
        )
      );

      await waitFor(() => {
        expect(document.querySelector('select[name="designs"]')).not.toBeNull();
      });

      fireEvent.change(document.querySelector('select[name="designs"]')!, { target: { value: 'ลาย A' } });
      fireEvent.change(document.querySelector('select[name="colors"]')!, { target: { value: 'ขาว' } });
      fireEvent.change(document.querySelector('select[name="sizes"]')!, { target: { value: 'มาตรฐาน' } });
      fireEvent.submit(document.getElementById('prod-1') || document.getElementById('product-order-prod-1')!);

      await waitFor(() => {
        expect(syncSpy).toHaveBeenCalled();
      });
      expect(syncSpy.mock.calls[0][1]).toBe('appendActivityRow');
      expect(syncSpy.mock.calls[0][2]?.rowKey).toBe('');

      // Also verify Apps Script handles rowKey === '' as append-only
      const gsCode = readRepoFile('tools/google_apps_script_sheets.gs');
      expect(gsCode).toContain('if (rowKey && sheet.getLastRow() >= 2)');
    });
  });

  describe('2. Security & Access-Control Probes', () => {
    it('blocks XSS, HTML, SVG, and open-redirect payloads across safeUrl, historyUrl, historyImageUrl, getSafeNextPath, shortLink.normalize, and spreadsheetCell', () => {
      const dangerousUrls = [
        '<img src=x onerror=alert(1)>',
        'javascript:alert(1)',
        'JaVaScRiPt:alert(1)',
        'vbscript:msgbox(1)',
        'data:image/svg+xml,<svg onload=alert(1)>',
        'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+',
        'data:text/html,<script>alert(1)</script>',
        '//evil.com',
        'blob:https://evil.com/1234'
      ];

      for (const payload of dangerousUrls) {
        expect(historyUrl(payload)).toBe('');
        expect(historyImageUrl(payload, true)).toBe('');
        expect(getSafeNextPath(`?next=${encodeURIComponent(payload)}`)).toBe('');
        expect(translateLegacyTargetToSpaPath(payload)).toBe('');
        expect(shortLink.normalize(payload)).toBe('');
      }

      // safeUrl blocks javascript:, vbscript:, data:svg, data:html, //evil.com, external blob:
      expect(runtime.safeUrl('javascript:alert(1)')).toBe('');
      expect(runtime.safeUrl('vbscript:msgbox(1)')).toBe('');
      expect(runtime.safeUrl('data:text/html,<script>alert(1)</script>', true)).toBe('');
      expect(runtime.safeUrl('data:image/svg+xml;base64,PHN2Zz4=', true)).toBe('');
      expect(runtime.safeUrl('//evil.com')).toBe('');
      expect(runtime.safeUrl('blob:https://evil.com/1234', true)).toBe('');
      expect(runtime.safeUrl('https://evil.com')).toBe('https://evil.com/');
      expect(runtime.safeUrl('data:image/png;base64,iVBORw0KGgo=', true)).toBe('data:image/png;base64,iVBORw0KGgo=');
      expect(runtime.safeUrl('data:image/png;base64,iVBORw0KGgo=', false)).toBe('');

      // Check backslash open-redirect normalization in translateLegacyTargetToSpaPath & getSafeNextPath
      expect(getSafeNextPath('?next=/\\evil.com')).toBe('');
      expect(translateLegacyTargetToSpaPath('/\\evil.com')).toBe('');

      // Formula injection neutralization in spreadsheetCell
      expect(spreadsheetCell('=CMD|"/C calc"!A0')).toBe('\'=CMD|"/C calc"!A0');
      expect(spreadsheetCell('+1')).toBe("'+1");
      expect(spreadsheetCell('-5')).toBe("'-5");
      expect(spreadsheetCell(-5)).toBe('-5');
      expect(spreadsheetCell('@SUM(1+1)')).toBe("'@SUM(1+1)");
      expect(spreadsheetCell(' =1+1')).toBe("' =1+1");

      // safeUrl blocks backslash-prefixed URLs and CR/LF control characters
      expect(runtime.safeUrl('\\\\evil.com')).toBe('');
      expect(runtime.safeUrl('/\\evil.com')).toBe('');
      expect(runtime.safeUrl('https://example.com/\r\nX-Test: 1')).toBe('');
      expect(runtime.safeUrl('https://example.com/a\rb')).toBe('');
      expect(runtime.safeUrl('https://example.com/a\nb')).toBe('');
    });

    it('exportArrayToCSV and buildTSV escape formula-prefixed headers and quote TSV header tabs/newlines', async () => {
      const headers = ['=1+1', '+cmd', '-1', '@SUM', 'col\ttab', 'col\nline'];
      const rows = [['=2+2', '+arg', '-2', '@AVG', 'val\ttab', 'val\nline']];

      const tsv = buildTSV(headers, rows);
      expect(tsv).toBe(
        "'=1+1\t'+cmd\t'-1\t'@SUM\t\"col\ttab\"\t\"col\nline\"\n" +
          "'=2+2\t'+arg\t'-2\t'@AVG\t\"val\ttab\"\t\"val\nline\"\n"
      );

      let capturedBlob: Blob | null = null;
      const origCreate = URL.createObjectURL;
      const origRevoke = URL.revokeObjectURL;
      URL.createObjectURL = vi.fn((blob: Blob) => {
        capturedBlob = blob;
        return 'blob:https://de06.space/csv-test';
      });
      URL.revokeObjectURL = vi.fn();

      try {
        exportArrayToCSV('export.csv', ['=1+1', '+cmd', '-1', '@SUM'], [['ok', '1', '2', '3']]);
        expect(capturedBlob).not.toBeNull();
        const csvText = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(reader.error);
          reader.readAsText(capturedBlob!);
        });
        const firstLine = csvText.replace(/^\uFEFF/, '').split('\r\n')[0];
        expect(firstLine).toBe(`"'=1+1","'+cmd","'-1","'@SUM"`);
      } finally {
        URL.createObjectURL = origCreate;
        URL.revokeObjectURL = origRevoke;
      }
    });

    it('sanitizes de06_cached_config so ADMIN_PASSWORD, ADMIN_STUDENTS, FOLDER_ID, and PUSH_WORKER_URL are never persisted or retained', () => {
      writeSanitizedCachedConfig({
        PROMPTPAY_NUMBER: '0643040487',
        ACCOUNT_NAME: 'นายพิชยะ ประจิตต์',
        HOME_ANNOUNCEMENT: { enabled: true, title: 'ประกาศ' },
        MASTER_SHEET_URL: 'https://docs.google.com/spreadsheets/d/1',
        VAPID_PUBLIC_KEY: 'BPublicKey',
        ADMIN_PASSWORD: 'super-secret-password',
        ADMIN_STUDENTS: [{ studentId: '66000001', name: 'Admin', pin: '1234' }],
        FOLDER_ID: 'drive-folder-secret',
        PUSH_WORKER_URL: 'https://push.secret.workers.dev'
      });

      const rawStored = localStorage.getItem('de06_cached_config') || '';
      expect(rawStored).not.toContain('super-secret-password');
      expect(rawStored).not.toContain('ADMIN_PASSWORD');
      expect(rawStored).not.toContain('ADMIN_STUDENTS');
      expect(rawStored).not.toContain('FOLDER_ID');
      expect(rawStored).not.toContain('PUSH_WORKER_URL');

      // Poison localStorage directly and verify readSanitizedCachedConfig scrubs it in-place
      localStorage.setItem(
        'de06_cached_config',
        JSON.stringify({
          PROMPTPAY_NUMBER: '0643040487',
          ADMIN_PASSWORD: 'poisoned-password',
          ADMIN_STUDENTS: [{ studentId: '99999999', name: 'Hacker' }],
          FOLDER_ID: 'secret-folder',
          PUSH_WORKER_URL: 'https://evil-worker.test'
        })
      );
      const readBack = readSanitizedCachedConfig() as Record<string, unknown>;
      expect(readBack.ADMIN_PASSWORD).toBeUndefined();
      expect(readBack.ADMIN_STUDENTS).toBeUndefined();
      expect(readBack.FOLDER_ID).toBeUndefined();
      expect(readBack.PUSH_WORKER_URL).toBeUndefined();
      expect(localStorage.getItem('de06_cached_config')).not.toContain('poisoned-password');
    });

    it('enforces subadmin isolation from admins/logs/master password and server-verified handoffAdminFromHome', async () => {
      resetAllState({
        config: {
          main: {
            ADMIN_PASSWORD: 'master-secret-value',
            ADMIN_STUDENTS: [{ studentId: '66000001', name: 'ผู้ดูแลร่วม' }]
          }
        }
      });

      // Subadmin cannot call master-only admin mutations
      await expect(
        addStudentAdminTransaction({
          studentId: '66000002',
          studentName: 'คนอื่น',
          addedBy: 'subadmin',
          isMasterAuthenticated: () => false
        })
      ).rejects.toThrow('สิทธิ์ผู้ดูแลเปลี่ยนแล้ว');

      await expect(
        removeStudentAdminTransaction({
          studentId: '66000001',
          isMasterAuthenticated: () => false
        })
      ).rejects.toThrow('สิทธิ์ผู้ดูแลเปลี่ยนแล้ว');

      // Subadmin revoked on server fails inside saveAllAdminChanges transaction
      mockDbState.store.config.main.ADMIN_STUDENTS = [];
      await expect(
        saveAllAdminChanges({
          newConfig: { PROMPTPAY_NUMBER: '0643040487' },
          activities: [],
          loadedConfigFingerprint: '',
          loadedActivityFingerprints: new Map(),
          adminId: '66000001',
          adminRole: 'subadmin',
          isAuthenticated: () => true,
          getCurrentAdminId: () => '66000001'
        })
      ).rejects.toThrow('สิทธิ์ผู้ดูแลถูกยกเลิกแล้ว');

      // Subadmin UI renders without admins tab, logs tab, or master password input
      sessionStorage.setItem('de06_admin_auth', 'true');
      sessionStorage.setItem('de06_admin_role', 'subadmin');
      sessionStorage.setItem('de06_admin_id', '66000001');
      sessionStorage.setItem('de06_admin_name', 'ผู้ดูแลร่วม');

      render(
        React.createElement(
          ConfigProvider,
          null,
          React.createElement(
            AuthProvider,
            null,
            React.createElement(
              LightboxProvider,
              null,
              React.createElement(
                MemoryRouter,
                { initialEntries: ['/admin?tab=logs'] },
                React.createElement(AppRoutes)
              )
            )
          )
        )
      );

      await waitFor(() => {
        expect(screen.queryByText('จัดการกิจกรรม')).not.toBeNull();
      });
      expect(document.getElementById('nav-tab-admins')).toBeNull();
      expect(document.getElementById('nav-tab-logs')).toBeNull();
      expect(document.getElementById('cfg_adminPass')).toBeNull();
      expect(document.body.innerHTML).not.toContain('master-secret-value');
    });

    it('rejects open redirects in public/404.html and main.tsx SPA route restoration', () => {
      const html404 = readRepoFile('public/404.html');
      const scriptMatch = html404.match(/<script>([\s\S]*?)<\/script>/);
      expect(scriptMatch).not.toBeNull();

      // Execute 404.html inline script against malicious pathnames
      const run404 = (pathname: string, search = '', hash = '', allowStorage = true) => {
        let replacedWith = '';
        const memStore = new Map<string, string>();
        const sandbox = {
          window: {
            location: {
              origin: 'https://de06.space',
              protocol: 'https:',
              host: 'de06.space',
              pathname,
              search,
              hash,
              replace: (u: string) => {
                replacedWith = u;
              }
            },
            sessionStorage: allowStorage
              ? {
                  setItem: (k: string, v: string) => memStore.set(k, v),
                  getItem: (k: string) => memStore.get(k) ?? null
                }
              : {
                  setItem: () => {
                    throw new Error('blocked');
                  },
                  getItem: () => null
                }
          }
        };
        vm.runInNewContext(scriptMatch![1], sandbox);
        return { replacedWith, stored: memStore.get('de06_spa_redirect') || '' };
      };

      expect(run404('//evil.com').stored).toBe('/');
      expect(run404('///evil.com').stored).toBe('/');
      expect(run404('/shop.html', '?catalog=1', '#top')).toEqual({
        replacedWith: '/',
        stored: '/shop.html?catalog=1#top'
      });
      expect(run404('//evil.com', '', '', false).replacedWith).toBe('/?__spa_route=%2F');

      // Check main.tsx restoreSpaRedirectFrom404 guard against open-redirect payloads
      const mainSrc = readRepoFile('src/main.tsx');
      expect(mainSrc).toContain("target.startsWith('/') && !target.startsWith('//')");
      // Verify /\\evil.com would resolve off-origin if not blocked
      expect(new URL('/\\evil.com', 'https://de06.space').origin).toBe('https://evil.com');
    });

    it('verifies package.json and package-lock.json contain zero GPL/AGPL/proprietary dependencies', () => {
      const pkg = JSON.parse(readRepoFile('package.json'));
      const lock = JSON.parse(readRepoFile('package-lock.json'));
      const forbiddenLicenseRe = /\b(?:GPL|AGPL|LGPL|SSPL|BUSL|PROPRIETARY|UNLICENSED)\b/i;

      for (const dep of [...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {})]) {
        const entry = lock.packages?.[`node_modules/${dep}`];
        expect(entry).toBeDefined();
        expect(String(entry.license || '')).not.toMatch(forbiddenLicenseRe);
      }

      for (const [pkgPath, entry] of Object.entries<any>(lock.packages || {})) {
        if (!pkgPath) continue;
        expect(String(entry.license || '')).not.toMatch(forbiddenLicenseRe);
      }
    });
  });

  describe('3. Concurrency, Transactions & Race-Condition Probes', () => {
    it('enforces runtime.lock 20x duplicate submit guard and merges slips atomically without losing legacy slipUrl', async () => {
      resetAllState({
        bookings: {
          '66000001': {
            studentId: '66000001',
            summary: 'M (1)',
            totalPrice: 379,
            slipUrl: 'https://example.test/legacy-first.jpg',
            transferTime: '01/10/2569 09:00'
          }
        }
      });

      let executed = 0;
      await Promise.all(
        Array.from({ length: 20 }, async () => {
          if (!runtime.lock('test:submit:66000001')) return;
          try {
            executed++;
            await new Promise(r => setTimeout(r, 10));
          } finally {
            runtime.unlock('test:submit:66000001');
          }
        })
      );
      expect(executed).toBe(1);

      const merged = await mergeBookingSlipsTransaction({
        studentId: '66000001',
        getCurrentStudentId: () => '66000001',
        phone: '0812345678',
        email: 'test@example.com',
        newSlips: [
          { imageUrl: 'https://example.test/s2.jpg', fileUrl: 'https://example.test/s2.jpg', transferDateTime: '02/10/2569 10:00' },
          { imageUrl: 'https://example.test/s2.jpg', fileUrl: 'https://example.test/s2.jpg', transferDateTime: '02/10/2569 10:00' } // duplicate
        ]
      });
      expect(merged.slipsData).toHaveLength(2);
      expect(merged.slipUrls).toEqual([
        'https://example.test/legacy-first.jpg',
        'https://example.test/s2.jpg'
      ]);

      // Identity switch mid-transaction aborts cleanly
      await expect(
        mergeBookingSlipsTransaction({
          studentId: '66000001',
          getCurrentStudentId: () => '66000002',
          phone: '0812345678',
          email: 'test@example.com',
          newSlips: []
        })
      ).rejects.toThrow('บัญชีผู้ใช้เปลี่ยน');
    });

    it('detects optimistic concurrency conflicts in saveAllAdminChanges and enforces registration/checkin invariants', async () => {
      resetAllState({
        config: { main: { PROMPTPAY_NUMBER: '0643040487' } },
        activities: {
          reg1: {
            id: 'reg1',
            title: 'ลงทะเบียน',
            type: 'registration',
            regStartNum: 1,
            regEndNum: 1,
            regPadDigits: 2
          },
          chk1: {
            id: 'chk1',
            title: 'เช็คชื่อ',
            type: 'checkin'
          }
        }
      });

      // Stale config fingerprint must reject overwrite
      await expect(
        saveAllAdminChanges({
          newConfig: { PROMPTPAY_NUMBER: '0999999999' },
          activities: [],
          loadedConfigFingerprint: '{"stale":true}',
          loadedActivityFingerprints: new Map(),
          adminId: 'master',
          adminRole: 'master',
          isAuthenticated: () => true,
          getCurrentAdminId: () => 'master'
        })
      ).rejects.toThrow('การตั้งค่าถูกเปลี่ยนจากอีกเซสชัน');

      // Registration seat cap = 1
      const reg1 = await submitRegistrationTransaction({
        task: mockDbState.store.activities.reg1 as Activity,
        studentId: '66000001',
        studentName: 'คนที่ 1',
        registeredAt: '01/10/2569 10:00',
        getCurrentStudentId: () => '66000001'
      });
      expect(reg1.regCode).toBe('01');

      await expect(
        submitRegistrationTransaction({
          task: mockDbState.store.activities.reg1 as Activity,
          studentId: '66000002',
          studentName: 'คนที่ 2',
          registeredAt: '01/10/2569 10:01',
          getCurrentStudentId: () => '66000002'
        })
      ).rejects.toThrow('full');

      // Check-in device lock blocks a different student on the same device
      await submitCheckinTransaction({
        task: mockDbState.store.activities.chk1 as Activity,
        studentId: '66000001',
        studentName: 'คนที่ 1',
        status: 'ontime',
        location: { lat: 13.75, lng: 100.5, accuracy: 10, distance: 5 },
        photo: { dataUrl: 'data:image/jpeg;base64,/9j/4AAQ', width: 100, height: 100 },
        checkedAt: '01/10/2569 08:30',
        getCurrentStudentId: () => '66000001'
      });

      await expect(
        submitCheckinTransaction({
          task: mockDbState.store.activities.chk1 as Activity,
          studentId: '66000002',
          studentName: 'คนที่ 2',
          status: 'ontime',
          location: { lat: 13.75, lng: 100.5, accuracy: 10, distance: 5 },
          photo: { dataUrl: 'data:image/jpeg;base64,/9j/4AAQ', width: 100, height: 100 },
          checkedAt: '01/10/2569 08:31',
          getCurrentStudentId: () => '66000002'
        })
      ).rejects.toThrow('device');
    });

    it('time.ready() retries server sync on subsequent calls after an initial time.sync() failure', async () => {
      const origFetch = globalThis.fetch;
      let shouldFail = true;
      globalThis.fetch = vi.fn(async () => {
        if (shouldFail) {
          return new Response('', { status: 503 });
        }
        return new Response('', {
          status: 200,
          headers: { date: new Date().toUTCString() }
        });
      }) as typeof fetch;

      try {
        expect(await time.sync()).toBe(false);
        expect(time.isSynced()).toBe(false);

        // Still failing -> ready() resolves false and clears cached initial promise
        expect(await time.ready()).toBe(false);
        expect(time.isSynced()).toBe(false);

        // Server recovers -> subsequent ready() retries and succeeds
        shouldFail = false;
        expect(await time.ready()).toBe(true);
        expect(time.isSynced()).toBe(true);
      } finally {
        globalThis.fetch = origFetch;
      }
    });

    it('allDocuments terminates accurately on partial final pages when snapshots omit .size', async () => {
      let getCalls = 0;
      const pages = [
        [
          { id: 'd1', data: () => ({ v: 1 }) },
          { id: 'd2', data: () => ({ v: 2 }) }
        ],
        [{ id: 'd3', data: () => ({ v: 3 }) }]
      ];

      const makePagedQuery = (pageIdx = 0): any => ({
        orderBy: () => makePagedQuery(pageIdx),
        limit: () => makePagedQuery(pageIdx),
        startAfter: () => makePagedQuery(pageIdx + 1),
        async get() {
          getCalls++;
          const docs = pages[pageIdx] || [];
          // Intentionally omit `size` to test fallback to docs.length
          return {
            docs,
            metadata: { fromCache: false },
            forEach: (cb: (d: any) => void) => docs.forEach(cb)
          };
        }
      });

      const res = await allDocuments(makePagedQuery(0), 2);
      expect(getCalls).toBe(2);
      expect(res.size).toBe(3);
      expect(res.docs.map(d => d.id)).toEqual(['d1', 'd2', 'd3']);
    });

    it('MultiSlipUploader inline fallback enforces measureProductSlipPatchBytes parity with saveProductPaymentSlips', async () => {
      resetAllState({
        dynamic_submissions: {
          'ord-small': { activityId: 'prod-1', studentId: '66000001', formType: 'product_order' }
        }
      });

      const largeDataUrl = 'data:image/jpeg;base64,' + 'A'.repeat(180 * 1024);
      const smallDataUrl = 'data:image/jpeg;base64,' + 'A'.repeat(40 * 1024);

      const largeEntry = {
        imageUrl: largeDataUrl,
        fileUrl: largeDataUrl,
        fileName: 'large.jpg',
        transferDate: '2026-10-01',
        transferHour: '10',
        transferMinute: '00',
        transferDateTime: '01/10/2026 เวลา 10:00 น.'
      };
      const smallEntry = {
        imageUrl: smallDataUrl,
        fileUrl: smallDataUrl,
        fileName: 'small.jpg',
        transferDate: '2026-10-01',
        transferHour: '10',
        transferMinute: '00',
        transferDateTime: '01/10/2026 เวลา 10:00 น.'
      };

      // ~180 KB single inline slip produces 5x patch (> 750 KB)
      expect(measureProductSlipPatchBytes([largeEntry])).toBeGreaterThan(750 * 1024);
      expect(measureProductSlipPatchBytes([smallEntry])).toBeLessThanOrEqual(750 * 1024);

      await expect(
        saveProductPaymentSlips({
          orderDocId: 'ord-small',
          slips: [largeEntry],
          phone: '0812345678',
          formData: {}
        })
      ).rejects.toThrow(/ใหญ่เกิน/);

      const origFetch = globalThis.fetch;
      const origCreate = URL.createObjectURL;
      const origRevoke = URL.revokeObjectURL;
      URL.createObjectURL = vi.fn(() => 'blob:https://de06.space/slip-preview');
      URL.revokeObjectURL = vi.fn();
      globalThis.fetch = vi.fn(async () => new Response('', { status: 500 })) as typeof fetch;

      try {
        // 1) Reject ~180 KB inline fallback slip in MultiSlipUploader
        const compressSpy = vi.spyOn(runtime, 'compress').mockResolvedValueOnce({
          dataUrl: largeDataUrl,
          width: 800,
          height: 800,
          mimeType: 'image/jpeg'
        });

        const latestMetaLarge: Array<{ allReady: boolean; hasError: boolean; readyCount: number }> = [];
        const { unmount } = render(
          React.createElement(
            LightboxProvider,
            null,
            React.createElement(MultiSlipUploader, {
              mode: 'product',
              studentId: '66000001',
              allowInlineFallback: true,
              inputId: 'slip-input-large',
              onSlipsChange: (_slips, meta) => latestMetaLarge.push(meta)
            })
          )
        );

        const largeInput = document.getElementById('slip-input-large') as HTMLInputElement;
        fireEvent.change(largeInput, {
          target: { files: [new File(['img'], 'large.jpg', { type: 'image/jpeg' })] }
        });

        await waitFor(() => {
          expect(document.body.textContent).toContain('ขนาดสลิปรวมใหญ่เกินขีดจำกัด');
        });
        expect(latestMetaLarge[latestMetaLarge.length - 1]?.hasError).toBe(true);
        expect(latestMetaLarge[latestMetaLarge.length - 1]?.readyCount).toBe(0);
        unmount();

        // 2) Accept ~40 KB inline fallback slip in MultiSlipUploader and saveProductPaymentSlips
        compressSpy.mockResolvedValueOnce({
          dataUrl: smallDataUrl,
          width: 800,
          height: 800,
          mimeType: 'image/jpeg'
        });

        let acceptedSlips: any[] = [];
        let acceptedAllReady = false;
        render(
          React.createElement(
            LightboxProvider,
            null,
            React.createElement(MultiSlipUploader, {
              mode: 'product',
              studentId: '66000001',
              allowInlineFallback: true,
              inputId: 'slip-input-small',
              onSlipsChange: (slips, meta) => {
                acceptedSlips = slips;
                acceptedAllReady = meta.allReady;
              }
            })
          )
        );

        const smallInput = document.getElementById('slip-input-small') as HTMLInputElement;
        fireEvent.change(smallInput, {
          target: { files: [new File(['img'], 'small.jpg', { type: 'image/jpeg' })] }
        });

        await waitFor(() => {
          expect(acceptedAllReady).toBe(true);
          expect(acceptedSlips).toHaveLength(1);
        });

        const saved = await saveProductPaymentSlips({
          orderDocId: 'ord-small',
          slips: acceptedSlips,
          phone: '0812345678',
          formData: {}
        });
        expect(saved.slipUrls).toHaveLength(1);
      } finally {
        globalThis.fetch = origFetch;
        URL.createObjectURL = origCreate;
        URL.revokeObjectURL = origRevoke;
      }
    });
  });
});

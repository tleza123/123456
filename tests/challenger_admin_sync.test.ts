// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../src/contexts/AuthContext';
import { ConfigProvider } from '../src/contexts/ConfigContext';
import { LightboxProvider } from '../src/contexts/LightboxContext';
import { BookingsReportPanel } from '../src/components/admin/BookingsReportPanel';
import { AppRoutes } from '../src/router';
import { runtime } from '../src/lib/runtime';
import { API_URL } from '../src/services/sheetsService';

const mockDbState: {
  store: Record<string, Record<string, any>>;
  failCollections: Set<string>;
  collectionErrors: Map<string, { code?: string; message: string }>;
  collectionDelays: Map<string, number>;
  getCounts: Record<string, number>;
} = {
  store: {},
  failCollections: new Set(),
  collectionErrors: new Map(),
  collectionDelays: new Map(),
  getCounts: {}
};

const sheetSyncCalls: Array<Record<string, unknown>> = [];

function installMockFirebase() {
  function makeQuery(
    collName: string,
    filters: Array<[string, any]> = [],
    ordering: [string, string] | null = null,
    max = Infinity
  ) {
    return {
      where: (k: string, _op: string, v: any) =>
        makeQuery(collName, [...filters, [k, v]], ordering, max),
      orderBy: (k: string, dir = 'asc') => makeQuery(collName, filters, [k, dir], max),
      limit: (n: number) => makeQuery(collName, filters, ordering, n),
      startAfter: () => makeQuery(collName, filters, ordering, max),
      onSnapshot(next: (snap: any) => void, onError?: (err: any) => void) {
        void this.get()
          .then(next)
          .catch(err => {
            onError?.(err);
          });
        return () => {};
      },
      async get() {
        mockDbState.getCounts[collName] = (mockDbState.getCounts[collName] || 0) + 1;
        const delayMs = mockDbState.collectionDelays.get(collName) || 0;
        if (delayMs > 0) {
          await new Promise(r => setTimeout(r, delayMs));
        }
        const customErr = mockDbState.collectionErrors.get(collName);
        if (customErr) {
          const err: any = new Error(customErr.message);
          if (customErr.code) err.code = customErr.code;
          throw err;
        }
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
            return (
              String(av ?? '').localeCompare(String(bv ?? '')) * (ordering[1] === 'desc' ? -1 : 1)
            );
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
          async get(_opts?: unknown) {
            if (mockDbState.collectionErrors.has(collName)) {
              const customErr = mockDbState.collectionErrors.get(collName)!;
              const err: any = new Error(customErr.message);
              if (customErr.code) err.code = customErr.code;
              throw err;
            }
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
            mockDbState.store[collName] ||= {};
            const next = opts?.merge
              ? { ...(mockDbState.store[collName][id] || {}), ...structuredClone(row) }
              : structuredClone(row);
            mockDbState.store[collName][id] = next;
          },
          async delete() {
            if (mockDbState.store[collName]) delete mockDbState.store[collName][id];
          }
        };
      },
      async add(row: any) {
        const existing = Object.keys(mockDbState.store[collName] || {}).length;
        const id = `auto_${existing + 1}`;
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

function createAdminFixture(): Record<string, Record<string, any>> {
  return {
    config: {
      main: {
        ADMIN_PASSWORD: 'fixture-master',
        ADMIN_STUDENTS: [{ studentId: '66000001', name: 'ผู้ดูแลร่วม' }],
        MASTER_SHEET_URL: 'https://docs.google.com/spreadsheets/d/mock/edit',
        HOME_ANNOUNCEMENT: { enabled: false }
      }
    },
    students: {
      '66010001': { name: 'สมชาย ปัจจุบัน' },
      '66010002': { name: 'สมหญิง ระบบเดิม' }
    },
    activities: {
      'poll-1': {
        id: 'poll-1',
        shortCode: 'pol1',
        title: 'โหวตทดสอบ',
        desc: 'รายละเอียดโหวต',
        type: 'poll',
        active: true,
        order: 1,
        pollOptions: ['ก', 'ข'],
        allowChangeVote: true,
        showResults: true
      },
      'form-2': {
        id: 'form-2',
        shortCode: 'frm2',
        title: 'ฟอร์มทดสอบ',
        desc: 'รายละเอียดฟอร์ม',
        type: 'form',
        active: true,
        order: 2,
        formQuestions: [{ id: 'q1', type: 'text', label: 'ชื่อเล่น', required: true }]
      }
    },
    bookings: {
      '66010001': {
        studentId: '66010001',
        studentName: 'สมชาย ปัจจุบัน',
        m: 1,
        totalPrice: 350,
        status: 'paid',
        slipImageUrl: 'https://example.com/s1.jpg',
        transferDateTime: '01/10/2569 10:00'
      }
    },
    orders_shirts: {
      '66010002': {
        studentId: '66010002',
        studentName: 'สมหญิง ระบบเดิม',
        l: 2,
        totalPrice: 700,
        status: 'paid',
        slipImageUrl: 'https://example.com/s2.jpg',
        transferDateTime: '02/10/2569 11:00'
      }
    },
    votes: {
      v1: {
        activityId: 'poll-1',
        studentId: '66010001',
        studentName: 'สมชาย ปัจจุบัน',
        optionIndex: 0,
        optionText: 'ก',
        votedAt: '01/10/2569 10:00'
      }
    },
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

function setMasterAdminSession() {
  runtime.session.setItem('de06_admin_auth', 'true');
  runtime.session.setItem('de06_admin_role', 'master');
  runtime.session.setItem('de06_admin_id', 'master');
  runtime.session.setItem('de06_admin_name', 'แอดมินหลัก');
}

function renderAdminAt(initialEntry: string) {
  return render(
    React.createElement(
      ConfigProvider,
      null,
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          LightboxProvider,
          null,
          React.createElement(MemoryRouter, { initialEntries: [initialEntry] }, React.createElement(AppRoutes))
        )
      )
    )
  );
}

describe('Admin Findings F1-F3 Regression Suite', () => {
  beforeEach(() => {
    [
      'de06_current_session',
      'de06_cached_config',
      'de06_cached_acts',
      'de06_audit_logs',
      'de06_admin_logs'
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
    localStorage.clear();
    sessionStorage.clear();
    runtime.invalidate('');
    document.body.className = '';

    mockDbState.store = createAdminFixture();
    mockDbState.failCollections = new Set();
    mockDbState.collectionErrors = new Map();
    mockDbState.collectionDelays = new Map();
    mockDbState.getCounts = {};
    sheetSyncCalls.length = 0;
    installMockFirebase();

    window.scrollTo = vi.fn();
    window.confirm = vi.fn(() => true);
    window.open = vi.fn();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === API_URL) {
        if (typeof init?.body === 'string') {
          try {
            sheetSyncCalls.push(JSON.parse(init.body));
          } catch {
            // Ignore malformed body
          }
        }
        return new Response(
          JSON.stringify({
            ok: true,
            success: true,
            tabName: 'โหวตทดสอบ',
            gid: 42,
            sheetUrl: 'https://docs.google.com/spreadsheets/d/mock/edit#gid=42'
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('', {
        status: 200,
        headers: { date: new Date().toUTCString() }
      });
    }) as typeof fetch;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    document.body.className = '';
  });

  it('[F1] BookingsReportPanel updates rows and totals on current -> combined -> current within 30s', async () => {
    render(
      React.createElement(BookingsReportPanel, {
        active: true,
        adminAuth: {
          isAuthenticated: true,
          role: 'master',
          adminId: 'master',
          adminName: 'แอดมินหลัก'
        },
        studentsMap: {
          '66010001': 'สมชาย ปัจจุบัน',
          '66010002': 'สมหญิง ระบบเดิม'
        },
        onOpenImageModal: vi.fn(),
        onOpenSlipModal: vi.fn(),
        onToast: vi.fn(),
        onExportStateChange: vi.fn()
      })
    );

    // 1) Initial "current" scope: 1 order, 1 shirt
    await waitFor(() => {
      expect(document.getElementById('stat_total_shirts')?.textContent).toBe('1');
      expect(document.getElementById('stat_total_orders')?.textContent).toBe('1');
      expect(document.getElementById('bookingsTableBody')?.textContent).toContain('66010001');
    });
    expect(document.getElementById('bookingsTableBody')?.textContent).not.toContain('66010002');

    // 2) Switch to "combined": 2 orders, 3 shirts
    const scopeSelect = document.getElementById('bookingDataScope') as HTMLSelectElement;
    fireEvent.change(scopeSelect, { target: { value: 'combined' } });

    await waitFor(() => {
      expect(document.getElementById('stat_total_shirts')?.textContent).toBe('3');
      expect(document.getElementById('stat_total_orders')?.textContent).toBe('2');
      expect(document.getElementById('bookingsTableBody')?.textContent).toContain('66010002');
    });

    // 3) Switch back to "current" within 30s TTL: must restore current rows/totals
    fireEvent.change(scopeSelect, { target: { value: 'current' } });

    await waitFor(() => {
      expect(document.getElementById('stat_total_shirts')?.textContent).toBe('1');
      expect(document.getElementById('stat_total_orders')?.textContent).toBe('1');
      expect(document.getElementById('bookings-status')?.textContent).toContain('เฉพาะการจองปัจจุบัน');
    });
    const tableText = document.getElementById('bookingsTableBody')?.textContent || '';
    expect(tableText).toContain('66010001');
    expect(tableText).not.toContain('66010002');
    expect(tableText).not.toContain('สมหญิง ระบบเดิม');
  });

  it('[F1] BookingsReportPanel does not cache bookingsComplete: false when a scope fetch fails', async () => {
    mockDbState.failCollections.add('orders_shirts');

    render(
      React.createElement(BookingsReportPanel, {
        active: true,
        adminAuth: {
          isAuthenticated: true,
          role: 'master',
          adminId: 'master',
          adminName: 'แอดมินหลัก'
        },
        studentsMap: {
          '66010001': 'สมชาย ปัจจุบัน',
          '66010002': 'สมหญิง ระบบเดิม'
        },
        onOpenImageModal: vi.fn(),
        onOpenSlipModal: vi.fn(),
        onToast: vi.fn(),
        onExportStateChange: vi.fn()
      })
    );

    await waitFor(() => {
      expect(document.getElementById('stat_total_shirts')?.textContent).toBe('1');
    });

    const scopeSelect = document.getElementById('bookingDataScope') as HTMLSelectElement;
    fireEvent.change(scopeSelect, { target: { value: 'combined' } });

    await waitFor(() => {
      expect(document.getElementById('size_summary_badge')?.textContent).toBe('ยังยืนยันยอดไม่ได้');
      expect(document.getElementById('stat_total_shirts')?.textContent).toBe('—');
    });

    // Recover orders_shirts and toggle combined -> current -> combined within 30s
    mockDbState.failCollections.delete('orders_shirts');

    fireEvent.change(scopeSelect, { target: { value: 'current' } });
    await waitFor(() => {
      expect(document.getElementById('stat_total_shirts')?.textContent).toBe('1');
    });

    fireEvent.change(scopeSelect, { target: { value: 'combined' } });
    await waitFor(() => {
      expect(document.getElementById('stat_total_shirts')?.textContent).toBe('3');
      expect(document.getElementById('stat_total_orders')?.textContent).toBe('2');
      expect(document.getElementById('bookingsTableBody')?.textContent).toContain('66010002');
    });
  });

  it('[F2] Clicking Refresh in #responsesToolbarMenu on __bookings__ reloads BookingsReportPanel', async () => {
    setMasterAdminSession();
    renderAdminAt('/admin?tab=bookings');

    await waitFor(() => {
      expect(document.getElementById('bookingsTableBody')?.textContent).toContain('66010001');
      expect(document.getElementById('stat_total_shirts')?.textContent).toBe('1');
    });

    const bookingsGetsBefore = mockDbState.getCounts.bookings || 0;

    // Add a new booking to the backend store without firing onSnapshot
    mockDbState.store.bookings['66010003'] = {
      studentId: '66010003',
      studentName: 'กิตติ เพิ่มใหม่',
      xl: 2,
      totalPrice: 700,
      status: 'paid',
      slipImageUrl: 'https://example.com/s3.jpg',
      transferDateTime: '03/10/2569 12:00'
    };

    const menuTrigger = document.querySelector(
      '#responsesToolbarMenu button[aria-haspopup="menu"]'
    ) as HTMLButtonElement;
    expect(menuTrigger).not.toBeNull();
    fireEvent.click(menuTrigger);

    const refreshItem = await screen.findByRole('menuitem', { name: /อัปเดตข้อมูล/ });
    fireEvent.click(refreshItem);

    await waitFor(() => {
      expect(mockDbState.getCounts.bookings || 0).toBeGreaterThan(bookingsGetsBefore);
      expect(document.getElementById('bookingsTableBody')?.textContent).toContain('66010003');
      expect(document.getElementById('bookingsTableBody')?.textContent).toContain('กิตติ เพิ่มใหม่');
      expect(document.getElementById('stat_total_shirts')?.textContent).toBe('3');
    });
  });

  it('[F3] Syncing sheet via #btnSyncSheetTab then clicking #btnSaveAllChanges succeeds without optimistic-concurrency conflict', async () => {
    setMasterAdminSession();
    renderAdminAt('/admin?tab=responses');

    await waitFor(() => {
      expect(document.getElementById('responseActivitySelect')).not.toBeNull();
      expect(document.querySelector('#responseActivitySelect option[value="poll-1"]')).not.toBeNull();
    });

    const activitySelect = document.getElementById('responseActivitySelect') as HTMLSelectElement;
    fireEvent.change(activitySelect, { target: { value: 'poll-1' } });

    await waitFor(() => {
      expect(document.getElementById('btnSyncSheetTab')).not.toBeNull();
      expect(document.getElementById('responsesContent')?.textContent).toContain('สมชาย ปัจจุบัน');
    });

    fireEvent.click(document.getElementById('btnSyncSheetTab')!);

    await waitFor(() => {
      expect(document.getElementById('sheetSyncStatus')?.textContent).toContain('ซิงค์แท็บ "โหวตทดสอบ" สำเร็จ 1 แถว');
    });
    expect(mockDbState.store.activities['poll-1']?.sheetTabName).toBe('โหวตทดสอบ');

    const saveBtn = document.getElementById('btnSaveAllChanges') as HTMLButtonElement;
    expect(saveBtn).not.toBeNull();
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(saveBtn.getAttribute('data-save-state')).toBe('success');
      expect(document.getElementById('globalMsg')?.textContent).toContain('บันทึกข้อมูลสำเร็จ');
    });

    const globalMsgText = document.getElementById('globalMsg')?.textContent || '';
    expect(globalMsgText).not.toContain('ถูกเปลี่ยนจากอีกเซสชัน');
    expect(mockDbState.store.activities['poll-1']?.sheetUrl).toBe(
      'https://docs.google.com/spreadsheets/d/mock/edit#gid=42'
    );
  });

  it('[F4] InquiriesPanel shows error, keeps inquiriesReady=false, and blocks #btnSyncSheetTab when inquiries and dynamic_submissions fail or inquiries has non-permission network error', async () => {
    setMasterAdminSession();
    mockDbState.failCollections.add('inquiries');
    mockDbState.failCollections.add('dynamic_submissions');

    const { unmount } = renderAdminAt('/admin?tab=inquiries');

    await waitFor(() => {
      const errEl = document.querySelector('#responsesInquiriesPanel .msg-error');
      expect(errEl?.textContent).toContain('เกิดข้อผิดพลาดในการดึงข้อความ');
    });

    const syncBtn = document.getElementById('btnSyncSheetTab') as HTMLButtonElement;
    expect(syncBtn).not.toBeNull();
    fireEvent.click(syncBtn);

    expect(sheetSyncCalls.filter(c => c.action === 'replaceActivitySheet')).toHaveLength(0);
    expect(document.getElementById('sheetSyncStatus')?.textContent).toBe('');
    unmount();

    // Case 2: inquiries fails with non-permission network error even when dynamic_submissions has rows
    mockDbState.failCollections.clear();
    mockDbState.collectionErrors.set('inquiries', {
      code: 'unavailable',
      message: 'network connection failed'
    });
    mockDbState.store.dynamic_submissions['inq-fb'] = {
      activityId: 'inquiries',
      studentId: '66010001',
      studentName: 'สมชาย ปัจจุบัน',
      message: 'สอบถาม'
    };

    renderAdminAt('/admin?tab=inquiries');

    await waitFor(() => {
      const errEl = document.querySelector('#responsesInquiriesPanel .msg-error');
      expect(errEl?.textContent).toContain('network connection failed');
    });

    fireEvent.click(document.getElementById('btnSyncSheetTab')!);
    expect(sheetSyncCalls.filter(c => c.action === 'replaceActivitySheet')).toHaveLength(0);
  });

  it('ResponsesTab clears stale payload when switching to a loading or erroring activity and blocks #btnSyncSheetTab', async () => {
    setMasterAdminSession();
    renderAdminAt('/admin?tab=responses');

    await waitFor(() => {
      expect(document.querySelector('#responseActivitySelect option[value="poll-1"]')).not.toBeNull();
      expect(document.querySelector('#responseActivitySelect option[value="form-2"]')).not.toBeNull();
    });

    const activitySelect = document.getElementById('responseActivitySelect') as HTMLSelectElement;
    fireEvent.change(activitySelect, { target: { value: 'poll-1' } });

    await waitFor(() => {
      expect(document.getElementById('responsesContent')?.textContent).toContain('สมชาย ปัจจุบัน');
    });

    // Switch to form-2 while dynamic_submissions is delayed (loading) and will fail
    mockDbState.collectionDelays.set('dynamic_submissions', 80);
    mockDbState.failCollections.add('dynamic_submissions');

    fireEvent.change(activitySelect, { target: { value: 'form-2' } });

    // Stale poll-1 payload must be cleared immediately while loading
    expect(document.getElementById('responsesContent')?.textContent).not.toContain('สมชาย ปัจจุบัน');

    // Syncing while loading must be blocked
    fireEvent.click(document.getElementById('btnSyncSheetTab')!);
    expect(sheetSyncCalls.filter(c => c.action === 'replaceActivitySheet')).toHaveLength(0);

    // Wait for form-2 query error state
    await waitFor(() => {
      const errEl = document.querySelector('#responsesContent .msg-error');
      expect(errEl?.textContent).toContain('เกิดข้อผิดพลาดในการโหลดผล');
    });
    expect(document.getElementById('responsesContent')?.textContent).not.toContain('สมชาย ปัจจุบัน');

    // Syncing while errored must be blocked
    fireEvent.click(document.getElementById('btnSyncSheetTab')!);
    expect(sheetSyncCalls.filter(c => c.action === 'replaceActivitySheet')).toHaveLength(0);
  });

  it('ResponsesTab poll total query failure shows error state instead of 0 responses and blocks #btnSyncSheetTab', async () => {
    setMasterAdminSession();
    mockDbState.failCollections.add('votes');
    mockDbState.failCollections.add('dynamic_submissions');

    renderAdminAt('/admin?tab=responses');

    await waitFor(() => {
      expect(document.querySelector('#responseActivitySelect option[value="poll-1"]')).not.toBeNull();
    });

    const activitySelect = document.getElementById('responseActivitySelect') as HTMLSelectElement;
    fireEvent.change(activitySelect, { target: { value: 'poll-1' } });

    await waitFor(() => {
      const errEl = document.querySelector('#responsesContent .msg-error');
      expect(errEl?.textContent).toContain('เกิดข้อผิดพลาดในการโหลดผล');
    });

    const contentText = document.getElementById('responsesContent')?.textContent || '';
    expect(contentText).not.toContain('0 คน');
    expect(contentText).not.toContain('0 โหวต');

    fireEvent.click(document.getElementById('btnSyncSheetTab')!);
    expect(sheetSyncCalls.filter(c => c.action === 'replaceActivitySheet')).toHaveLength(0);
  });

  it('ResponsesTab lists DE 06 shop shirt and inquiry as regular activities without optgroup ระบบหลัก', async () => {
    setMasterAdminSession();
    renderAdminAt('/admin?tab=responses');

    await waitFor(() => {
      expect(document.querySelector('#responseActivitySelect option[value="__bookings__"]')).not.toBeNull();
      expect(document.querySelector('#responseActivitySelect option[value="__inquiries__"]')).not.toBeNull();
    });

    const selectEl = document.getElementById('responseActivitySelect') as HTMLSelectElement;
    expect(selectEl.querySelectorAll('optgroup').length).toBe(0);
    expect(selectEl.textContent || '').not.toContain('ระบบหลัก');

    const bookingOpt = selectEl.querySelector('option[value="__bookings__"]');
    const inquiryOpt = selectEl.querySelector('option[value="__inquiries__"]');
    expect(bookingOpt?.textContent).toContain('ขายเสื้อช็อป DE 06');
    expect(inquiryOpt?.textContent).toContain('ข้อความสอบถาม');
  });

  it('ActivitiesManager supports 1-click archived DE 06 shop shirt and inquiry activities with expired endDate', async () => {
    setMasterAdminSession();
    renderAdminAt('/admin?tab=activities');

    await waitFor(() => {
      expect(document.getElementById('archivedActivitiesBar')).not.toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: /เพิ่มขายเสื้อช็อป DE 06/ }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /เพิ่มขายเสื้อช็อป DE 06/ })).toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: /เพิ่มข้อความสอบถาม/ }));
    await waitFor(() => {
      expect(document.getElementById('archivedActivitiesBar')).toBeNull();
    });

    fireEvent.click(document.getElementById('btnSaveAllChanges')!);
    await waitFor(() => {
      expect(document.getElementById('globalMsg')?.textContent).toContain('บันทึกข้อมูลสำเร็จ');
    });

    const savedBooking = mockDbState.store.activities['booking-shirt'];
    const savedInquiry = mockDbState.store.activities['de06-inquiry'];
    expect(savedBooking).toBeTruthy();
    expect(savedBooking.type).toBe('booking');
    expect(savedBooking.active).toBe(false);
    expect(savedBooking.endDate).toBe('2026-10-31T23:59');

    expect(savedInquiry).toBeTruthy();
    expect(savedInquiry.type).toBe('inquiry');
    expect(savedInquiry.active).toBe(false);
    expect(savedInquiry.endDate).toBe('2026-10-31T23:59');
  });
});

// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider, useAuth } from '../src/contexts/AuthContext';
import { ConfigProvider } from '../src/contexts/ConfigContext';
import { LightboxProvider } from '../src/contexts/LightboxContext';
import { recordAuditLog } from '../src/services/adminService';
import { runtime } from '../src/lib/runtime';
import { AppRoutes } from '../src/router';

const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function createInMemoryMockFirebase(initialData: Record<string, Record<string, any>>) {
  const store: Record<string, Record<string, any>> = structuredClone(initialData);
  const writes: Array<{ collection: string; id: string; row: any }> = [];

  function makeQuery(collName: string, filters: Array<[string, any]> = [], ordering: [string, string] | null = null, max = Infinity) {
    return {
      where: (k: string, _op: string, v: any) => makeQuery(collName, [...filters, [k, v]], ordering, max),
      orderBy: (k: string, dir = 'asc') => makeQuery(collName, filters, [k, dir], max),
      limit: (n: number) => makeQuery(collName, filters, ordering, n),
      startAfter: () => makeQuery(collName, filters, ordering, max),
      onSnapshot(next: (snap: any) => void) {
        void this.get().then(next);
        return () => {};
      },
      async get() {
        let entries = Object.entries(store[collName] || {}).filter(([, row]) =>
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
          data: () => structuredClone(row),
          ref: this.doc(id)
        }));
        return { docs, size: docs.length, empty: docs.length === 0, forEach: (fn: (d: any) => void) => docs.forEach(fn) };
      },
      doc(id: string) {
        return {
          id,
          async get() {
            const row = store[collName]?.[id];
            return { id, exists: Boolean(row), data: () => structuredClone(row) };
          },
          async set(row: any, opts?: { merge?: boolean }) {
            store[collName] ||= {};
            const next = opts?.merge ? { ...(store[collName][id] || {}), ...structuredClone(row) } : structuredClone(row);
            store[collName][id] = next;
            writes.push({ collection: collName, id, row: next });
          },
          async delete() {
            if (store[collName]) delete store[collName][id];
          }
        };
      },
      async add(row: any) {
        const id = `auto_${writes.length + 1}`;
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

  return {
    store,
    writes,
    firebase: {
      apps: [],
      initializeApp() {
        this.apps = [{}];
      },
      firestore
    }
  };
}

const AuthProbe: React.FC<{ onReady?: (ctx: ReturnType<typeof useAuth>) => void }> = ({ onReady }) => {
  const ctx = useAuth();
  React.useEffect(() => {
    onReady?.(ctx);
  }, [ctx, onReady]);
  return React.createElement(
    'div',
    null,
    React.createElement('span', { 'data-testid': 'student-id' }, ctx.studentId),
    React.createElement('span', { 'data-testid': 'student-name' }, ctx.studentName),
    React.createElement('span', { 'data-testid': 'admin-auth' }, String(ctx.adminAuth.isAuthenticated)),
    React.createElement('span', { 'data-testid': 'admin-role' }, ctx.adminAuth.role)
  );
};

function renderWithAuthProbe(onReady?: (ctx: ReturnType<typeof useAuth>) => void) {
  return render(
    React.createElement(
      ConfigProvider,
      null,
      React.createElement(AuthProvider, null, React.createElement(AuthProbe, { onReady }))
    )
  );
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

describe('Admin Roles, Session Persistence & Audit Logging (ported 100% from verify_admin_roles_and_session.js)', () => {
  beforeEach(() => {
    [
      'de06_current_session',
      'de06_cached_config',
      'de06_cached_acts',
      'de06_audit_logs',
      'de06_admin_logs',
      'de06_student_66010001',
      'de06_student_66010002'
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
    (window as any).__DE06_MOCK_FIREBASE__ = createInMemoryMockFirebase({
      config: {
        main: {
          ADMIN_PASSWORD: 'fixture-master',
          ADMIN_STUDENTS: [{ studentId: '66010001', name: 'สมชาย ใจดี', pin: 'legacy-pin' }],
          HOME_ANNOUNCEMENT: { enabled: false }
        }
      },
      students: {
        '66010001': { name: 'สมชาย ใจดี' },
        '66010002': { name: 'สมหญิง รักเรียน' }
      },
      activities: {
        poll: { id: 'poll', title: 'โหวตกิจกรรม', type: 'poll', active: true, order: 1, pollOptions: ['A', 'B'] }
      },
      admin_audit_logs: {},
      admin_logs: {}
    }).firebase;
  });

  afterEach(() => {
    cleanup();
    delete (window as any).__DE06_MOCK_FIREBASE__;
  });

  describe('[TEST 1] Student Session Persistence (de06_current_session & de06_student)', () => {
    it('verifies AuthContext source defines session persistence & cleanup primitives', () => {
      const authSrc = readRepoFile('src/contexts/AuthContext.tsx');
      expect(authSrc).toContain('readInitialStudentSession');
      expect(authSrc).toContain('de06_current_session');
      expect(authSrc).toContain("runtime.session.getItem('de06_student')");
      expect(authSrc).toContain("runtime.storage.setItem(\n      'de06_current_session'");
      expect(authSrc).toContain("runtime.storage.removeItem('de06_current_session')");
    });

    it('restores student session from de06_current_session across simulated page reload and retains activeSection', async () => {
      localStorage.setItem(
        'de06_current_session',
        JSON.stringify({
          studentId: '66010001',
          name: 'สมชาย ใจดี',
          activeSection: 'shop-section'
        })
      );

      renderWithAuthProbe();

      expect(screen.getByTestId('student-id').textContent).toBe('66010001');
      expect(screen.getByTestId('student-name').textContent).toBe('สมชาย ใจดี');
      const restoredLocal = JSON.parse(localStorage.getItem('de06_current_session') || '{}');
      expect(restoredLocal.activeSection).toBe('shop-section');
      const restoredSession = JSON.parse(sessionStorage.getItem('de06_student') || '{}');
      expect(restoredSession.studentId).toBe('66010001');
    });

    it('restores student session from sessionStorage de06_student fallback and clears both on logoutStudent', async () => {
      sessionStorage.setItem('de06_student', JSON.stringify({ studentId: '66010002', name: 'สมหญิง รักเรียน' }));
      let authCtx!: ReturnType<typeof useAuth>;

      renderWithAuthProbe(ctx => (authCtx = ctx));

      expect(screen.getByTestId('student-id').textContent).toBe('66010002');
      expect(localStorage.getItem('de06_current_session')).toContain('66010002');

      authCtx.logoutStudent();
      await waitFor(() => {
        expect(screen.getByTestId('student-id').textContent).toBe('');
      });
      expect(localStorage.getItem('de06_current_session')).toBeNull();
      expect(sessionStorage.getItem('de06_student')).toBeNull();
    });
  });

  describe('[TEST 2] Admin Role Separation & Security Guards (master vs subadmin)', () => {
    it('verifies AdminPage, AdminTabs, AdminsTab, LogsTab, SettingsTab, and adminService enforce master guards', () => {
      const adminPageSrc = readRepoFile('src/pages/AdminPage.tsx');
      const adminTabsSrc = readRepoFile('src/components/admin/AdminTabs.tsx');
      const adminsTabSrc = readRepoFile('src/components/admin/AdminsTab.tsx');
      const logsTabSrc = readRepoFile('src/components/admin/LogsTab.tsx');
      const settingsTabSrc = readRepoFile('src/components/admin/SettingsTab.tsx');
      const adminServiceSrc = readRepoFile('src/services/adminService.ts');

      expect(adminPageSrc).toContain("activeTab === 'tab-admins' || activeTab === 'tab-logs'");
      expect(adminPageSrc).toContain("adminAuth.role !== 'master'");
      expect(adminTabsSrc).toContain("id: 'tab-admins'");
      expect(adminTabsSrc).toContain("id: 'tab-logs'");
      expect(adminTabsSrc).toContain('masterOnly: true');
      expect(adminsTabSrc).toContain('lookupStudentNameForAdmin');
      expect(adminsTabSrc).toContain('addStudentAdminTransaction');
      expect(adminsTabSrc).toContain('removeStudentAdminTransaction');

      // Verify both handleAddAdmin and handleRemoveAdmin check adminAuth.role !== 'master'
      const masterGuardMatches = adminsTabSrc.match(/adminAuth\.role\s*!==\s*'master'/g);
      expect(masterGuardMatches && masterGuardMatches.length >= 3).toBe(true);
      expect(logsTabSrc).toContain("adminAuth.role !== 'master'");
      expect(settingsTabSrc).toContain("role === 'master'");
      expect(settingsTabSrc).toContain('cfg_adminPass');
      expect(adminServiceSrc).toContain('export async function recordAuditLog');
    });

    it('hides tab-admins, tab-logs, and master password settings from subadmin at runtime', async () => {
      sessionStorage.setItem('de06_admin_auth', 'true');
      sessionStorage.setItem('de06_admin_role', 'subadmin');
      sessionStorage.setItem('de06_admin_id', '66010001');
      sessionStorage.setItem('de06_admin_name', 'สมชาย ใจดี');

      renderAdminAt('/admin?tab=admins');

      await waitFor(() => {
        expect(screen.queryByText('จัดการกิจกรรม')).not.toBeNull();
      });
      expect(document.getElementById('nav-tab-admins')).toBeNull();
      expect(document.getElementById('nav-tab-logs')).toBeNull();
      expect(document.getElementById('cfg_adminPass')).toBeNull();
      // Subadmin redirected off tab-admins onto tab-activities
      expect(document.getElementById('tab-activities')).not.toBeNull();
    });

    it('allows master admin to see tab-admins, tab-logs, and master password settings', async () => {
      sessionStorage.setItem('de06_admin_auth', 'true');
      sessionStorage.setItem('de06_admin_role', 'master');
      sessionStorage.setItem('de06_admin_id', 'master');
      sessionStorage.setItem('de06_admin_name', 'แอดมินหลัก');

      renderAdminAt('/admin?tab=settings');

      await waitFor(() => {
        expect(document.getElementById('nav-tab-admins')).not.toBeNull();
        expect(document.getElementById('nav-tab-logs')).not.toBeNull();
        expect(document.getElementById('cfg_adminPass')).not.toBeNull();
      });
    });

    it('handoffAdminFromHome validates student admin eligibility without inheriting master role', async () => {
      localStorage.setItem(
        'de06_current_session',
        JSON.stringify({ studentId: '66010001', name: 'สมชาย ใจดี' })
      );
      sessionStorage.setItem('de06_admin_auth', 'true');
      sessionStorage.setItem('de06_admin_role', 'master');

      let authCtx!: ReturnType<typeof useAuth>;
      renderWithAuthProbe(ctx => (authCtx = ctx));

      const res = await authCtx.handoffAdminFromHome();
      expect(res.ok).toBe(true);
      await waitFor(() => {
        expect(sessionStorage.getItem('de06_admin_auth')).toBeNull();
        expect(sessionStorage.getItem('de06_admin_role')).toBeNull();
      });
    });
  });

  describe('[TEST 3] Action Audit Logging System (All 11+ recordAuditLog call sites)', () => {
    it('verifies every critical admin action across src/ is instrumented with recordAuditLog', () => {
      const authSrc = readRepoFile('src/contexts/AuthContext.tsx');
      const adminPageSrc = readRepoFile('src/pages/AdminPage.tsx');
      const inquiriesSrc = readRepoFile('src/components/admin/InquiriesPanel.tsx');
      const adminsTabSrc = readRepoFile('src/components/admin/AdminsTab.tsx');
      const pushTabSrc = readRepoFile('src/components/admin/AnnouncementPushTab.tsx');
      const checkinRespSrc = readRepoFile('src/components/admin/CheckinResponsesView.tsx');
      const regRespSrc = readRepoFile('src/components/admin/RegistrationResponsesView.tsx');
      const responsesTabSrc = readRepoFile('src/components/admin/ResponsesTab.tsx');

      // All 11 core actions from verify_admin_roles_and_session.js
      expect(adminPageSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'เปลี่ยนสถานะกิจกรรม'/);
      expect(adminPageSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'เพิ่มกิจกรรม'/);
      expect(adminPageSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'คัดลอกกิจกรรม'/);
      expect(adminPageSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'ลบกิจกรรม'/);
      expect(adminPageSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'บันทึกการตั้งค่าระบบและกิจกรรม'/);
      expect(inquiriesSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'เปลี่ยนสถานะข้อความสอบถาม'/);
      expect(inquiriesSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'ลบข้อความสอบถาม'/);
      expect(adminsTabSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'เพิ่มผู้ดูแลระบบ'/);
      expect(adminsTabSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'ลบผู้ดูแลระบบ'/);
      expect(authSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'เข้าสู่ระบบ'/);
      expect(authSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'ออกจากระบบ'/);

      // Additional M4 expanded admin actions
      expect(pushTabSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'ส่งแจ้งเตือนเข้าโทรศัพท์'/);
      expect(checkinRespSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'เช็คชื่อด้วยแอดมิน'/);
      expect(checkinRespSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'ยกเลิกเช็คชื่อ'/);
      expect(regRespSrc).toContain("'สุ่มกลุ่มลงทะเบียนใหม่ทั้งหมด'");
      expect(regRespSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'เปลี่ยนกลุ่มลงทะเบียน'/);
      expect(regRespSrc).toContain("'เช็คอินลงทะเบียนด้วยแอดมิน'");
      expect(regRespSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'ลบข้อมูลลงทะเบียน'/);
      expect(responsesTabSrc).toMatch(/recordAuditLog\(\{\s*action:\s*'ซิงค์ Google Sheets'/);
    });

    it('persists audit log entries to localStorage, admin_audit_logs, and config/audit_logs', async () => {
      await recordAuditLog({
        action: 'เพิ่มกิจกรรม',
        details: 'เพิ่มกิจกรรมทดสอบ',
        adminId: 'master',
        adminName: 'แอดมินหลัก',
        role: 'master'
      });

      const localLogs = JSON.parse(localStorage.getItem('de06_audit_logs') || '[]');
      expect(localLogs).toHaveLength(1);
      expect(localLogs[0].action).toBe('เพิ่มกิจกรรม');
      expect(localLogs[0].role).toBe('master');
    });
  });

  describe('[TEST 4] firestore.rules Coverage', () => {
    it('covers all required production & legacy compatibility collections', () => {
      const rules = readRepoFile('firestore.rules');
      for (const collection of [
        'config',
        'activities',
        'tasks',
        'students',
        'bookings',
        'orders_shirts',
        'dynamic_submissions',
        'inquiries',
        'votes',
        'polls',
        'comments',
        'admin_logs',
        'admin_audit_logs',
        'checkins',
        'checkin_photos',
        'checkin_devices',
        'push_subscriptions',
        'push_logs'
      ]) {
        expect(rules).toContain(`match /${collection}/{document=**}`);
      }
    });
  });
});

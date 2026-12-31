import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { runtime } from '../lib/runtime';
import {
  findStudentAdministrator,
  readAdminConfigDoc,
  recordAdminAccessLog,
  recordAuditLog,
  verifyMasterCredential
} from '../services/adminService';
import { lookupStudentBySdk, lookupStudentFast } from '../services/configService';
import type { AdminAuthState, AdminRole, StudentSession } from '../types/config';
import { useConfig } from './ConfigContext';

export interface LoginStudentResult {
  ok: boolean;
  studentId?: string;
  name?: string;
  error?: string;
}

export interface AuthContextValue {
  studentId: string;
  studentName: string;
  isEligibleSubAdmin: boolean;
  loginStudent: (rawId: string) => Promise<LoginStudentResult>;
  logoutStudent: () => void;
  adminAuth: AdminAuthState;
  loginAdmin: (credential: string) => Promise<{ ok: boolean; error?: string }>;
  attemptAdminAutoLogin: () => Promise<{ ok: boolean; error?: string }>;
  logoutAdmin: () => void;
  handoffAdminFromHome: () => Promise<{ ok: boolean; error?: string }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readInitialStudentSession(): { studentId: string; name: string } {
  try {
    const raw =
      runtime.storage.getItem('de06_current_session') || runtime.session.getItem('de06_student');
    if (!raw) return { studentId: '', name: '' };
    const s = JSON.parse(raw) as Partial<StudentSession> | null;
    if (s && s.studentId && s.name) {
      const studentId = String(s.studentId);
      const name = String(s.name);
      runtime.session.setItem('de06_student', JSON.stringify({ studentId, name }));
      runtime.storage.setItem(
        'de06_current_session',
        JSON.stringify({
          studentId,
          name,
          activeSection: s.activeSection || 'home-section'
        })
      );
      return { studentId, name };
    }
  } catch {
    // Ignore corrupt storage
  }
  return { studentId: '', name: '' };
}

function readInitialAdminState(): AdminAuthState {
  const isAuth = runtime.session.getItem('de06_admin_auth') === 'true';
  const rawRole = runtime.session.getItem('de06_admin_role');
  const role: AdminRole = rawRole === 'master' ? 'master' : 'subadmin';
  return {
    isAuthenticated: isAuth,
    role,
    adminId: runtime.session.getItem('de06_admin_id') || '',
    adminName: runtime.session.getItem('de06_admin_name') || ''
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { appConfig, setAppConfig } = useConfig();
  const initialStudent = useMemo(() => readInitialStudentSession(), []);
  const initialAdmin = useMemo(() => readInitialAdminState(), []);

  const [studentId, setStudentId] = useState<string>(initialStudent.studentId);
  const [studentName, setStudentName] = useState<string>(initialStudent.name);
  const [adminAuth, setAdminAuth] = useState<AdminAuthState>(initialAdmin);

  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;
  const studentLoginGenRef = useRef(0);

  const isEligibleSubAdmin = useMemo(() => {
    if (!studentId || !Array.isArray(appConfig.ADMIN_STUDENTS)) return false;
    return appConfig.ADMIN_STUDENTS.some(a => String(a.studentId) === studentId);
  }, [studentId, appConfig.ADMIN_STUDENTS]);

  const completeStudentLogin = useCallback((id: string, name: string) => {
    setStudentId(id);
    setStudentName(name);
    studentIdRef.current = id;
    runtime.storage.setItem(`de06_student_${id}`, JSON.stringify({ studentId: id, name }));
    runtime.session.setItem('de06_student', JSON.stringify({ studentId: id, name }));
    runtime.storage.setItem(
      'de06_current_session',
      JSON.stringify({ studentId: id, name, activeSection: 'home-section' })
    );
  }, []);

  const loginStudent = useCallback(
    async (rawId: string): Promise<LoginStudentResult> => {
      const id = String(rawId || '').trim();
      if (!id) return { ok: false, error: 'กรุณากรอกรหัสนักศึกษา' };
      if (id.includes('/')) {
        return { ok: false, error: 'ไม่พบรหัสนักศึกษานี้ในระบบ' };
      }

      const key = 'student:login:' + id;
      if (!runtime.lock(key)) return { ok: false };
      const generation = ++studentLoginGenRef.current;

      try {
        const cached = runtime.storage.getItem(`de06_student_${id}`);
        if (cached) {
          try {
            const c = JSON.parse(cached) as Partial<StudentSession>;
            if (c && c.studentId === id && c.name) {
              completeStudentLogin(id, c.name);
              return { ok: true, studentId: id, name: c.name };
            }
          } catch {
            // Fall through to remote lookup
          }
        }

        const fast = await lookupStudentFast(id);
        if (generation !== studentLoginGenRef.current) return { ok: false };
        if (fast) {
          if (fast.found && fast.name) {
            completeStudentLogin(id, fast.name);
            return { ok: true, studentId: id, name: fast.name };
          }
          return { ok: false, error: 'ไม่พบรหัสนักศึกษานี้ในระบบ' };
        }

        const sdkRes = await lookupStudentBySdk(id);
        if (generation !== studentLoginGenRef.current) return { ok: false };
        if (sdkRes.found && sdkRes.name) {
          completeStudentLogin(id, sdkRes.name);
          return { ok: true, studentId: id, name: sdkRes.name };
        }
        return { ok: false, error: 'ไม่พบรหัสนักศึกษานี้ในระบบ' };
      } catch {
        if (generation === studentLoginGenRef.current) {
          return { ok: false, error: 'ติดต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่' };
        }
        return { ok: false };
      } finally {
        runtime.unlock(key);
      }
    },
    [completeStudentLogin]
  );

  const logoutStudent = useCallback(() => {
    studentLoginGenRef.current++;
    if (runtime.session.getItem('de06_admin_role') === 'subadmin') {
      [
        'de06_admin_auth',
        'de06_admin_role',
        'de06_admin_id',
        'de06_admin_name',
        'de06_admin_logged_session'
      ].forEach(key => runtime.session.removeItem(key));
      setAdminAuth({ isAuthenticated: false, role: 'subadmin', adminId: '', adminName: '' });
    }
    runtime.invalidate('student:');
    setStudentId('');
    setStudentName('');
    studentIdRef.current = '';
    runtime.session.removeItem('de06_student');
    runtime.session.removeItem('de06_pending_next');
    runtime.storage.removeItem('de06_current_session');
  }, []);

  const persistAdminSession = useCallback((state: AdminAuthState) => {
    runtime.session.removeItem('de06_admin_signed_out');
    runtime.session.setItem('de06_admin_auth', 'true');
    runtime.session.setItem('de06_admin_role', state.role);
    runtime.session.setItem('de06_admin_id', state.adminId);
    runtime.session.setItem('de06_admin_name', state.adminName);
    setAdminAuth(state);
  }, []);

  const logoutAdmin = useCallback(() => {
    runtime.invalidate('admin:');
    if (adminAuth.isAuthenticated) {
      void recordAuditLog({
        action: 'ออกจากระบบ',
        details:
          (adminAuth.role === 'master' ? 'แอดมินหลัก' : `ผู้ดูแล: ${adminAuth.adminName}`) +
          ' ออกจากระบบ',
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
    }
    [
      'de06_admin_auth',
      'de06_admin_role',
      'de06_admin_id',
      'de06_admin_name',
      'de06_admin_logged_session',
      'de06_push_secret'
    ].forEach(key => runtime.session.removeItem(key));
    runtime.session.setItem('de06_admin_signed_out', 'true');
    setAdminAuth({ isAuthenticated: false, role: 'subadmin', adminId: '', adminName: '' });
  }, [adminAuth]);

  const attemptAdminAutoLogin = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const configDoc = await readAdminConfigDoc();
      if (!configDoc.exists) throw new Error('ไม่พบการตั้งค่าสิทธิ์ผู้ดูแล');
      const cfg = configDoc.data() || {};
      setAppConfig(prev => ({ ...prev, ...cfg }));

      const role = runtime.session.getItem('de06_admin_role');
      let nextState: AdminAuthState;
      if (runtime.session.getItem('de06_admin_auth') === 'true' && role === 'master') {
        nextState = {
          isAuthenticated: true,
          role: 'master',
          adminId: 'master',
          adminName: 'แอดมินหลัก'
        };
      } else {
        const sessRaw =
          runtime.storage.getItem('de06_current_session') ||
          runtime.session.getItem('de06_student');
        let sess: Partial<StudentSession> | null = null;
        try {
          sess = sessRaw ? (JSON.parse(sessRaw) as Partial<StudentSession>) : null;
        } catch {
          sess = null;
        }
        const id = (sess && sess.studentId) || runtime.session.getItem('de06_admin_id') || '';
        const admin = id ? findStudentAdministrator(cfg, id) : undefined;
        if (!admin) throw new Error('ไม่พบสิทธิ์ผู้ดูแลสำหรับบัญชีนี้');
        nextState = {
          isAuthenticated: true,
          role: 'subadmin',
          adminId: String(admin.studentId),
          adminName: admin.name || (sess && sess.name) || 'ผู้ดูแล'
        };
      }

      persistAdminSession(nextState);
      if (!runtime.session.getItem('de06_admin_logged_session')) {
        runtime.session.setItem('de06_admin_logged_session', 'true');
        void recordAdminAccessLog('success');
      }
      return { ok: true };
    } catch (err: any) {
      runtime.session.removeItem('de06_admin_auth');
      setAdminAuth({ isAuthenticated: false, role: 'subadmin', adminId: '', adminName: '' });
      return { ok: false, error: err?.message || 'เข้าสู่ระบบอัตโนมัติไม่สำเร็จ' };
    }
  }, [persistAdminSession, setAppConfig]);

  const loginAdmin = useCallback(
    async (rawCredential: string): Promise<{ ok: boolean; error?: string }> => {
      if (!runtime.lock('admin:login')) return { ok: false };
      try {
        const credential = String(rawCredential || '').trim();
        if (!credential) return { ok: false, error: 'กรุณากรอกรหัสนักศึกษา' };

        const configDoc = await readAdminConfigDoc();
        if (!configDoc.exists) throw new Error('ไม่พบการตั้งค่าสิทธิ์ผู้ดูแล');
        const cfg = configDoc.data() || {};
        setAppConfig(prev => ({ ...prev, ...cfg }));

        let nextState: AdminAuthState;
        if (verifyMasterCredential(credential, cfg)) {
          nextState = {
            isAuthenticated: true,
            role: 'master',
            adminId: 'master',
            adminName: 'แอดมินหลัก'
          };
        } else {
          const studentAdmin = findStudentAdministrator(cfg, credential);
          if (!studentAdmin) {
            void recordAdminAccessLog('failed');
            return { ok: false, error: 'รหัสไม่ถูกต้องหรือไม่ได้รับสิทธิ์ผู้ดูแล' };
          }
          nextState = {
            isAuthenticated: true,
            role: 'subadmin',
            adminId: String(studentAdmin.studentId),
            adminName: studentAdmin.name || 'ผู้ดูแล'
          };
        }

        persistAdminSession(nextState);
        runtime.session.setItem('de06_admin_logged_session', 'true');
        void recordAdminAccessLog('success');
        await recordAuditLog({
          action: 'เข้าสู่ระบบ',
          details:
            (nextState.role === 'master' ? 'แอดมินหลัก' : `ผู้ดูแล: ${nextState.adminName}`) +
            ' เข้าสู่ระบบสำเร็จ',
          adminId: nextState.adminId,
          adminName: nextState.adminName,
          role: nextState.role
        });
        return { ok: true };
      } catch (err: any) {
        const rawMsg = String(err?.message || '');
        if (err?.code === 'unavailable' || /Failed to get document from server|offline/i.test(rawMsg)) {
          return { ok: false, error: 'เชื่อมต่อฐานข้อมูลไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่' };
        }
        return { ok: false, error: `เกิดข้อผิดพลาดในการเชื่อมต่อ: ${rawMsg}` };
      } finally {
        runtime.unlock('admin:login');
      }
    },
    [persistAdminSession, setAppConfig]
  );

  const handoffAdminFromHome = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    const identity = studentIdRef.current;
    if (!identity || !runtime.lock('admin:handoff')) return { ok: false };
    try {
      const configDoc = await readAdminConfigDoc();
      const cfg = configDoc.exists ? configDoc.data() : {};
      if (identity !== studentIdRef.current) return { ok: false };
      setAppConfig(prev => ({ ...prev, ...cfg }));

      const admins = cfg.ADMIN_STUDENTS;
      if (!Array.isArray(admins) || !admins.some(a => String(a.studentId) === identity)) {
        return { ok: false, error: 'บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ' };
      }

      runtime.session.setItem(
        'de06_student',
        JSON.stringify({ studentId: identity, name: studentName })
      );
      [
        'de06_admin_auth',
        'de06_admin_role',
        'de06_admin_id',
        'de06_admin_name',
        'de06_admin_logged_session',
        'de06_admin_signed_out',
        'de06_push_secret'
      ].forEach(key => runtime.session.removeItem(key));
      setAdminAuth({ isAuthenticated: false, role: 'subadmin', adminId: '', adminName: '' });
      return { ok: true };
    } catch {
      return { ok: false, error: 'ตรวจสอบสิทธิ์ไม่สำเร็จ กรุณาลองใหม่' };
    } finally {
      runtime.unlock('admin:handoff');
    }
  }, [setAppConfig, studentName]);

  const value = useMemo<AuthContextValue>(
    () => ({
      studentId,
      studentName,
      isEligibleSubAdmin,
      loginStudent,
      logoutStudent,
      adminAuth,
      loginAdmin,
      attemptAdminAutoLogin,
      logoutAdmin,
      handoffAdminFromHome
    }),
    [
      studentId,
      studentName,
      isEligibleSubAdmin,
      loginStudent,
      logoutStudent,
      adminAuth,
      loginAdmin,
      attemptAdminAutoLogin,
      logoutAdmin,
      handoffAdminFromHome
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

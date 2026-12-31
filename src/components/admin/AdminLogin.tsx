import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button';

export interface AdminLoginProps {
  onLogin: (credential: string) => Promise<{ ok: boolean; error?: string }>;
  initialError?: string;
}

export const AdminLogin: React.FC<AdminLoginProps> = ({ onLogin, initialError = '' }) => {
  const [credential, setCredential] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(initialError);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setErrorMsg(initialError);
  }, [initialError]);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = credential.trim();
    if (!trimmed) {
      setErrorMsg('กรุณากรอกรหัสนักศึกษา');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await onLogin(trimmed);
      if (!res.ok) {
        setErrorMsg(res.error || 'รหัสไม่ถูกต้องหรือไม่ได้รับสิทธิ์ผู้ดูแล');
      } else {
        setCredential('');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="box admin-login-box" id="loginBox">
      <div className="box-title">
        <span>เข้าสู่ระบบ Admin Dashboard</span>
      </div>
      <form id="adminLoginForm" onSubmit={handleSubmit}>
        <label htmlFor="adminLoginInput">รหัสนักศึกษา</label>
        <input
          ref={inputRef}
          type="password"
          id="adminLoginInput"
          value={credential}
          onChange={e => setCredential(e.target.value)}
          placeholder="รหัสนักศึกษา"
          autoComplete="current-password"
          disabled={loading}
          required
        />
        <Button
          type="submit"
          id="btnAdminLogin"
          variant="primary"
          block
          loading={loading}
          loadingLabel="กำลังตรวจสอบสิทธิ์..."
        >
          เข้าสู่ระบบ
        </Button>
      </form>
      <div id="loginMsg" role="status" aria-live="polite">
        {loading && <div className="msg-box msg-loading">กำลังตรวจสอบสิทธิ์...</div>}
        {!loading && errorMsg && <div className="msg-box msg-error">{errorMsg}</div>}
      </div>
    </div>
  );
};

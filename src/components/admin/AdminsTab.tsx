import React, { useRef, useState } from 'react';
import { Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { runtime } from '../../lib/runtime';
import {
  addStudentAdminTransaction,
  lookupStudentNameForAdmin,
  recordAuditLog,
  removeStudentAdminTransaction
} from '../../services/adminService';
import type { AdminAuthState, AppConfig } from '../../types/config';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';

export interface AdminsTabProps {
  config: AppConfig;
  adminAuth: AdminAuthState;
  onConfigSaved: (nextConfig: AppConfig) => void;
  onRefresh: () => void;
  onToast: (msg: string, type: 'loading' | 'success' | 'error') => void;
}

export const AdminsTab: React.FC<AdminsTabProps> = ({
  config,
  adminAuth,
  onConfigSaved,
  onRefresh,
  onToast
}) => {
  const [studentIdInput, setStudentIdInput] = useState('');
  const [studentNameInput, setStudentNameInput] = useState('');
  const [lookupStatus, setLookupStatus] = useState<{
    text: string;
    tone: 'muted' | 'success';
  }>({ text: '', tone: 'muted' });
  const [busy, setBusy] = useState(false);
  const lookupGenRef = useRef(0);

  if (adminAuth.role !== 'master') {
    return (
      <div className="box">
        <div className="admin-empty-state">เฉพาะแอดมินหลักเท่านั้นที่เข้าส่วนนี้ได้</div>
      </div>
    );
  }

  const runLookup = async (rawId: string) => {
    const gen = ++lookupGenRef.current;
    const cleanId = rawId.trim();
    if (!cleanId) {
      setLookupStatus({ text: '', tone: 'muted' });
      return;
    }
    if (cleanId.length < 5) return;

    setLookupStatus({ text: 'กำลังค้นหา...', tone: 'muted' });
    try {
      const foundName = await lookupStudentNameForAdmin(cleanId);
      if (gen !== lookupGenRef.current) return;
      if (foundName) {
        setStudentNameInput(foundName);
        setLookupStatus({ text: `พบข้อมูล: ${foundName}`, tone: 'success' });
      } else {
        setLookupStatus({ text: 'ไม่พบรายชื่อ ระบุชื่อเองได้', tone: 'muted' });
      }
    } catch {
      if (gen !== lookupGenRef.current) return;
      setLookupStatus({ text: 'ระบุชื่อเองได้', tone: 'muted' });
    }
  };

  const handleAddAdmin = async () => {
    if (adminAuth.role !== 'master') {
      onToast('เฉพาะแอดมินหลักเท่านั้นที่เพิ่มแอดมินได้', 'error');
      return;
    }
    const cleanId = studentIdInput.trim();
    const cleanName = studentNameInput.trim();
    if (!cleanId) {
      onToast('กรุณากรอกรหัสนักศึกษา', 'error');
      return;
    }
    if (!cleanName) {
      onToast('กรุณากรอกชื่อ-สกุลนักศึกษา', 'error');
      return;
    }

    const currentList = config.ADMIN_STUDENTS || [];
    if (currentList.some(a => a.studentId === cleanId)) {
      onToast('รหัสนักศึกษานี้เป็นแอดมินอยู่แล้ว', 'error');
      return;
    }

    const lockKey = `admin:write:addStudentAdmin:${adminAuth.adminId}:${cleanId}`;
    if (!runtime.lock(lockKey)) return;
    setBusy(true);
    onToast('กำลังบันทึก...', 'loading');

    try {
      const savedConfig = await addStudentAdminTransaction({
        studentId: cleanId,
        studentName: cleanName,
        addedBy: adminAuth.adminName || 'แอดมินหลัก',
        isMasterAuthenticated: () => adminAuth.isAuthenticated && adminAuth.role === 'master'
      });
      onConfigSaved(savedConfig);
      await recordAuditLog({
        action: 'เพิ่มผู้ดูแลระบบ',
        details: `เพิ่มนักศึกษา ${cleanId} ${cleanName} เป็นแอดมินร่วม`,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
      lookupGenRef.current++;
      setStudentIdInput('');
      setStudentNameInput('');
      setLookupStatus({ text: '', tone: 'muted' });
      onToast('เพิ่มแอดมินสำเร็จ', 'success');
    } catch (err) {
      onToast(
        `เกิดข้อผิดพลาด: ${err instanceof Error ? err.message : 'เพิ่มแอดมินไม่สำเร็จ'}`,
        'error'
      );
    } finally {
      setBusy(false);
      runtime.unlock(lockKey);
    }
  };

  const handleRemoveAdmin = async (targetId: string, targetName: string) => {
    if (adminAuth.role !== 'master') {
      onToast('เฉพาะแอดมินหลักเท่านั้นที่ลบแอดมินได้', 'error');
      return;
    }
    if (!window.confirm(`ยกเลิกสิทธิ์แอดมินของ ${targetId} ${targetName} หรือไม่?`)) {
      return;
    }

    const lockKey = `admin:write:removeStudentAdmin:${adminAuth.adminId}:${targetId}`;
    if (!runtime.lock(lockKey)) return;
    setBusy(true);
    onToast('กำลังยกเลิกสิทธิ์...', 'loading');

    try {
      const savedConfig = await removeStudentAdminTransaction({
        studentId: targetId,
        isMasterAuthenticated: () => adminAuth.isAuthenticated && adminAuth.role === 'master'
      });
      onConfigSaved(savedConfig);
      await recordAuditLog({
        action: 'ลบผู้ดูแลระบบ',
        details: `ยกเลิกสิทธิ์แอดมินของนักศึกษา ${targetId} ${targetName}`,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
      onToast('ยกเลิกสิทธิ์สำเร็จ', 'success');
    } catch (err) {
      onToast(
        `เกิดข้อผิดพลาด: ${err instanceof Error ? err.message : 'ยกเลิกสิทธิ์ไม่สำเร็จ'}`,
        'error'
      );
    } finally {
      setBusy(false);
      runtime.unlock(lockKey);
    }
  };

  const adminsList = config.ADMIN_STUDENTS || [];

  return (
    <div className="box">
      <div className="box-title">
        <span>จัดการผู้ดูแลระบบ</span>
      </div>

      <div className="admin-inline-section">
        <h2 className="admin-subheading" style={{ marginBottom: '0.75rem' }}>
          เพิ่มนักศึกษาเป็นผู้ดูแลระบบ
        </h2>
        <div className="field-row">
          <div style={{ flex: 1 }}>
            <label htmlFor="newAdminStudentId">รหัสนักศึกษา</label>
            <div className="admin-lookup-row">
              <input
                type="text"
                id="newAdminStudentId"
                value={studentIdInput}
                placeholder="รหัสนักศึกษา"
                onChange={e => {
                  const val = e.target.value;
                  setStudentIdInput(val);
                  void runLookup(val);
                }}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<Search size={16} strokeWidth={1.75} aria-hidden="true" />}
                onClick={() => void runLookup(studentIdInput)}
              >
                ค้นหา
              </Button>
            </div>
          </div>

          <div style={{ flex: 1 }}>
            <label htmlFor="newAdminStudentName">ชื่อ-สกุล นักศึกษา</label>
            <input
              type="text"
              id="newAdminStudentName"
              value={studentNameInput}
              placeholder="ชื่อ-สกุล"
              style={{ margin: 0 }}
              onChange={e => setStudentNameInput(e.target.value)}
            />
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: '0.875rem',
            flexWrap: 'wrap',
            gap: '0.5rem'
          }}
        >
          <span
            id="newAdminLookupMsg"
            className="admin-muted-text"
            style={
              lookupStatus.tone === 'success'
                ? { color: 'var(--ui-text-success)' }
                : undefined
            }
          >
            {lookupStatus.text}
          </span>
          <Button
            type="button"
            variant="success"
            size="sm"
            disabled={busy}
            icon={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={handleAddAdmin}
          >
            เพิ่มแอดมิน
          </Button>
        </div>
      </div>

      <div className="section-header-row">
        <h2 className="admin-subheading">รายชื่อผู้ดูแลระบบที่เป็นนักศึกษา</h2>
        <IconButton aria-label="รีเฟรชรายชื่อ" title="รีเฟรช" onClick={onRefresh}>
          <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
      </div>

      <div id="studentAdminsTableContainer">
        {adminsList.length === 0 ? (
          <div className="admin-empty-state">ยังไม่มีนักศึกษาผู้ดูแล</div>
        ) : (
          <div className="data-table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="admin-cell-center" style={{ width: '3rem' }}>
                    ลำดับ
                  </th>
                  <th>รหัสนักศึกษา</th>
                  <th>ชื่อ-สกุล</th>
                  <th>วันที่เพิ่มสิทธิ์</th>
                  <th>ผู้เพิ่มสิทธิ์</th>
                  <th className="admin-cell-center">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {adminsList.map((admin, idx) => (
                  <tr key={admin.studentId}>
                    <td className="admin-cell-center admin-table-sub">{idx + 1}</td>
                    <td className="admin-table-primary admin-cell-nowrap">{admin.studentId}</td>
                    <td>{admin.name}</td>
                    <td className="admin-table-sub admin-cell-nowrap">{admin.addedAt || '-'}</td>
                    <td className="admin-table-sub">{admin.addedBy || 'แอดมินหลัก'}</td>
                    <td className="admin-cell-center">
                      <Button
                        type="button"
                        variant="danger-soft"
                        size="sm"
                        disabled={busy}
                        icon={<Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />}
                        onClick={() => handleRemoveAdmin(admin.studentId, admin.name)}
                      >
                        ยกเลิกสิทธิ์
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

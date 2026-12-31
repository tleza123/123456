import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { loadAdminAuditLogs, loadAdminLogs } from '../../services/adminService';
import type { AdminAuthState } from '../../types/config';
import type { AdminLogEntry, AuditLogEntry } from '../../types/history';
import { IconButton } from '../ui/IconButton';
import { Pager } from '../ui/Pager';

export interface LogsTabProps {
  active: boolean;
  adminAuth: AdminAuthState;
}

const PAGE_SIZE = 50;

export const LogsTab: React.FC<LogsTabProps> = ({ active, adminAuth }) => {
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [accessLogs, setAccessLogs] = useState<AdminLogEntry[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [auditPage, setAuditPage] = useState(1);
  const [accessPage, setAccessPage] = useState(1);

  const fetchAudit = useCallback(async () => {
    if (!adminAuth.isAuthenticated || adminAuth.role !== 'master') return;
    setLoadingAudit(true);
    try {
      const list = await loadAdminAuditLogs();
      setAuditLogs(list);
      setAuditPage(1);
    } finally {
      setLoadingAudit(false);
    }
  }, [adminAuth.isAuthenticated, adminAuth.role]);

  const fetchAccess = useCallback(async () => {
    if (!adminAuth.isAuthenticated || adminAuth.role !== 'master') return;
    setLoadingAccess(true);
    try {
      const list = await loadAdminLogs();
      setAccessLogs(list);
      setAccessPage(1);
    } finally {
      setLoadingAccess(false);
    }
  }, [adminAuth.isAuthenticated, adminAuth.role]);

  useEffect(() => {
    if (active && adminAuth.isAuthenticated && adminAuth.role === 'master') {
      void fetchAudit();
      void fetchAccess();
    }
  }, [active, adminAuth.isAuthenticated, adminAuth.role, fetchAudit, fetchAccess]);

  if (adminAuth.role !== 'master') {
    return (
      <div className="box">
        <div className="admin-empty-state">เฉพาะแอดมินหลักเท่านั้นที่เข้าส่วนนี้ได้</div>
      </div>
    );
  }

  const auditTotalPages = Math.max(1, Math.ceil(auditLogs.length / PAGE_SIZE));
  const safeAuditPage = Math.min(auditPage, auditTotalPages);
  const auditSlice = auditLogs.slice(
    (safeAuditPage - 1) * PAGE_SIZE,
    safeAuditPage * PAGE_SIZE
  );

  const accessTotalPages = Math.max(1, Math.ceil(accessLogs.length / PAGE_SIZE));
  const safeAccessPage = Math.min(accessPage, accessTotalPages);
  const accessSlice = accessLogs.slice(
    (safeAccessPage - 1) * PAGE_SIZE,
    safeAccessPage * PAGE_SIZE
  );

  return (
    <div className="box">
      <div className="box-title">
        <span>ประวัติการแก้ไข</span>
        <IconButton
          aria-label="รีเฟรชประวัติการแก้ไข"
          title="รีเฟรช"
          loading={loadingAudit}
          onClick={() => void fetchAudit()}
        >
          <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
      </div>

      <div id="adminAuditLogsContainer" style={{ marginBottom: '1.5rem' }}>
        {loadingAudit ? (
          <div className="admin-loading-state">
            <span className="ui-spinner ui-spinner-lg" aria-hidden="true" />
            <span>กำลังโหลดประวัติการแก้ไข...</span>
          </div>
        ) : auditLogs.length === 0 ? (
          <div className="admin-empty-state">ยังไม่มีประวัติการแก้ไข</div>
        ) : (
          <div className="data-table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="admin-cell-center" style={{ width: '3rem' }}>
                    ลำดับ
                  </th>
                  <th>วัน-เวลา</th>
                  <th>ผู้ทำรายการ</th>
                  <th className="admin-cell-center">สิทธิ์</th>
                  <th>กิจกรรมที่ทำ</th>
                  <th>รายละเอียด</th>
                </tr>
              </thead>
              <tbody>
                {auditSlice.map((log, idx) => (
                  <tr key={log.id || `${log.timestampMs}_${idx}`}>
                    <td className="admin-cell-center admin-table-sub">
                      {(safeAuditPage - 1) * PAGE_SIZE + idx + 1}
                    </td>
                    <td className="admin-cell-nowrap">{log.formattedTime || '-'}</td>
                    <td>
                      <div className="admin-table-primary">{log.adminName || 'ไม่ระบุ'}</div>
                      <div className="admin-table-sub">{log.adminId || ''}</div>
                    </td>
                    <td className="admin-cell-center">
                      {log.role === 'master' ? (
                        <span className="admin-badge is-blue">แอดมินหลัก</span>
                      ) : (
                        <span className="admin-badge is-green">นักศึกษาผู้ดูแล</span>
                      )}
                    </td>
                    <td className="admin-cell-nowrap">{log.action || '-'}</td>
                    <td>{log.details || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager
              page={safeAuditPage}
              totalPages={auditTotalPages}
              totalItems={auditLogs.length}
              onPageChange={setAuditPage}
            />
          </div>
        )}
      </div>

      <div className="box-title box-title-divider">
        <span>ประวัติการเข้าสู่ระบบ</span>
        <IconButton
          aria-label="รีเฟรชประวัติการเข้าสู่ระบบ"
          title="รีเฟรช"
          loading={loadingAccess}
          onClick={() => void fetchAccess()}
        >
          <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
      </div>

      <div id="adminLogsContainer">
        {loadingAccess ? (
          <div className="admin-loading-state">
            <span className="ui-spinner ui-spinner-lg" aria-hidden="true" />
            <span>กำลังโหลดประวัติ...</span>
          </div>
        ) : accessLogs.length === 0 ? (
          <div className="admin-empty-state">ยังไม่มีประวัติการเข้าสู่ระบบ</div>
        ) : (
          <div className="data-table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="admin-cell-center" style={{ width: '3rem' }}>
                    ลำดับ
                  </th>
                  <th>วัน-เวลา</th>
                  <th>IP Address</th>
                  <th>อุปกรณ์</th>
                  <th className="admin-cell-center">สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {accessSlice.map((log, idx) => (
                  <tr key={log.id || `${log.timestampMs}_${idx}`}>
                    <td className="admin-cell-center admin-table-sub">
                      {(safeAccessPage - 1) * PAGE_SIZE + idx + 1}
                    </td>
                    <td className="admin-cell-nowrap">{log.formattedTime || '-'}</td>
                    <td className="admin-cell-mono">{log.ip || 'ไม่ระบุ'}</td>
                    <td>{log.device || log.userAgent || 'ไม่ระบุ'}</td>
                    <td className="admin-cell-center">
                      {log.status === 'success' ? (
                        <span className="admin-badge is-green">เข้าสู่ระบบสำเร็จ</span>
                      ) : (
                        <span className="admin-badge is-red">รหัสผ่านไม่ถูกต้อง</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager
              page={safeAccessPage}
              totalPages={accessTotalPages}
              totalItems={accessLogs.length}
              onPageChange={setAccessPage}
            />
          </div>
        )}
      </div>
    </div>
  );
};

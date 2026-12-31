import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, RefreshCw, Trash2, Undo2 } from 'lucide-react';
import { runtime } from '../../lib/runtime';
import {
  deleteInquiry,
  loadInquiriesData,
  recordAuditLog,
  setInquiryStatus
} from '../../services/adminService';
import type { AdminAuthState } from '../../types/config';
import type { InquiryRecord } from '../../types/history';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Pager } from '../ui/Pager';

export interface InquiriesPanelProps {
  active: boolean;
  adminAuth: AdminAuthState;
  refreshSignal: number;
  onDataLoaded: (rows: (string | number)[][]) => void;
  onReadyChange?: (ready: boolean) => void;
  onToast: (msg: string, type: 'loading' | 'success' | 'error') => void;
}

const PAGE_SIZE = 50;

function formatInquiryTime(inq: InquiryRecord): string {
  if (inq.createdAtStr) return inq.createdAtStr;
  const created = inq.createdAt as { toDate?: () => Date } | string | undefined;
  if (created && typeof created === 'object' && typeof created.toDate === 'function') {
    return created.toDate().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' });
  }
  if (typeof created === 'string' && created) return created;
  return '-';
}

export const InquiriesPanel: React.FC<InquiriesPanelProps> = ({
  active,
  adminAuth,
  refreshSignal,
  onDataLoaded,
  onReadyChange,
  onToast
}) => {
  const [list, setList] = useState<InquiryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [page, setPage] = useState(1);
  const generationRef = useRef(0);

  const loadList = useCallback(async () => {
    if (!adminAuth.isAuthenticated) return;
    const generation = ++generationRef.current;
    setLoading(true);
    setErrorMsg('');
    onReadyChange?.(false);
    try {
      const data = await loadInquiriesData();
      if (generation !== generationRef.current) return;
      setList(data);
      setPage(1);
      onDataLoaded(
        data.map(inq => [
          formatInquiryTime(inq),
          inq.studentId || '',
          inq.studentName || '',
          inq.topic || 'สอบถามทั่วไป',
          inq.message || '',
          inq.contact || '',
          inq.status === 'resolved' ? 'ตอบแล้ว' : 'รอดำเนินการ'
        ])
      );
      onReadyChange?.(true);
    } catch (err) {
      if (generation !== generationRef.current) return;
      onReadyChange?.(false);
      setErrorMsg(
        `เกิดข้อผิดพลาดในการดึงข้อความ: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`
      );
    } finally {
      if (generation === generationRef.current) {
        setLoading(false);
      }
    }
  }, [adminAuth.isAuthenticated, onDataLoaded, onReadyChange]);

  useEffect(() => {
    if (active && adminAuth.isAuthenticated) {
      void loadList();
    } else {
      generationRef.current++;
      onReadyChange?.(false);
    }
    return () => {
      generationRef.current++;
    };
  }, [active, adminAuth.isAuthenticated, refreshSignal, loadList, onReadyChange]);

  const handleToggleStatus = async (inq: InquiryRecord) => {
    if (!adminAuth.isAuthenticated) return;
    const nextStatus = inq.status === 'resolved' ? 'pending' : 'resolved';
    const lockKey = `admin:write:setInquiryStatus:${adminAuth.adminId}:${inq.id}`;
    if (!runtime.lock(lockKey)) return;
    try {
      await setInquiryStatus(inq.id, nextStatus, inq.sourceColl || 'inquiries');
      onToast('อัปเดตสถานะสำเร็จ', 'success');
      await recordAuditLog({
        action: 'เปลี่ยนสถานะข้อความสอบถาม',
        details: `เปลี่ยนสถานะข้อความสอบถาม #${inq.id} เป็น ${
          nextStatus === 'resolved' ? 'ตอบกลับแล้ว' : 'รอดำเนินการ'
        }`,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
      await loadList();
    } catch (err) {
      onToast(
        `ไม่สามารถอัปเดตสถานะได้: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`,
        'error'
      );
    } finally {
      runtime.unlock(lockKey);
    }
  };

  const handleDelete = async (inq: InquiryRecord) => {
    if (!adminAuth.isAuthenticated) return;
    if (!window.confirm('ลบข้อความสอบถามนี้หรือไม่?')) return;
    const lockKey = `admin:write:deleteInquiry:${adminAuth.adminId}:${inq.id}`;
    if (!runtime.lock(lockKey)) return;
    try {
      await deleteInquiry(inq.id, inq.sourceColl || 'inquiries');
      onToast('ลบข้อความสำเร็จ', 'success');
      await recordAuditLog({
        action: 'ลบข้อความสอบถาม',
        details: `ลบข้อความสอบถาม #${inq.id}`,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
      await loadList();
    } catch (err) {
      onToast(
        `เกิดข้อผิดพลาดในการลบ: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`,
        'error'
      );
    } finally {
      runtime.unlock(lockKey);
    }
  };

  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = list.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div id="responsesInquiriesPanel" style={{ marginTop: '1.25rem' }}>
      <div className="box-title">
        <span>ข้อความสอบถามจากนักศึกษา</span>
        <IconButton
          aria-label="รีเฟรชข้อความ"
          title="รีเฟรช"
          loading={loading}
          onClick={() => void loadList()}
        >
          <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
      </div>

      <div id="inquiriesContainer">
        {loading ? (
          <div className="admin-loading-state">
            <span className="ui-spinner ui-spinner-lg" aria-hidden="true" />
            <span>กำลังโหลดข้อความ...</span>
          </div>
        ) : errorMsg ? (
          <div className="msg-box msg-error">{errorMsg}</div>
        ) : list.length === 0 ? (
          <div className="admin-empty-state">ยังไม่มีข้อความสอบถาม</div>
        ) : (
          <div className="data-table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="admin-cell-center" style={{ width: '3rem' }}>
                    ลำดับ
                  </th>
                  <th>วัน-เวลา</th>
                  <th>ผู้สอบถาม</th>
                  <th>หัวข้อ</th>
                  <th>ข้อความสอบถาม</th>
                  <th className="admin-cell-center">สถานะ</th>
                  <th className="admin-cell-center">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((inq, idx) => {
                  const timeStr = formatInquiryTime(inq);
                  const isResolved = inq.status === 'resolved';
                  return (
                    <tr key={inq.id}>
                      <td className="admin-cell-center admin-table-sub">
                        {(safePage - 1) * PAGE_SIZE + idx + 1}
                      </td>
                      <td className="admin-cell-nowrap">{timeStr}</td>
                      <td className="admin-cell-nowrap">
                        <div className="admin-table-primary">{inq.studentName || 'นักศึกษา'}</div>
                        <div className="admin-table-sub">{inq.studentId || '-'}</div>
                      </td>
                      <td>{inq.topic || 'สอบถามทั่วไป'}</td>
                      <td style={{ maxWidth: '20rem', lineHeight: 1.6 }}>
                        {inq.message || ''}
                        {inq.contact && (
                          <div className="admin-table-sub" style={{ marginTop: '0.25rem' }}>
                            <b>ติดต่อ:</b> {inq.contact}
                          </div>
                        )}
                      </td>
                      <td className="admin-cell-center">
                        {isResolved ? (
                          <span className="admin-badge is-green">ตอบแล้ว</span>
                        ) : (
                          <span className="admin-badge is-amber">รอดำเนินการ</span>
                        )}
                      </td>
                      <td className="admin-cell-nowrap">
                        <div className="checkin-action-group">
                          <Button
                            type="button"
                            variant={isResolved ? 'secondary' : 'success'}
                            size="sm"
                            icon={
                              isResolved ? (
                                <Undo2 size={16} strokeWidth={1.75} aria-hidden="true" />
                              ) : (
                                <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                              )
                            }
                            onClick={() => void handleToggleStatus(inq)}
                          >
                            {isResolved ? 'รอดำเนินการ' : 'ตอบแล้ว'}
                          </Button>
                          <IconButton
                            variant="danger"
                            aria-label="ลบข้อความสอบถาม"
                            title="ลบ"
                            onClick={() => void handleDelete(inq)}
                          >
                            <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pager
              page={safePage}
              totalPages={totalPages}
              totalItems={list.length}
              onPageChange={setPage}
            />
          </div>
        )}
      </div>
    </div>
  );
};

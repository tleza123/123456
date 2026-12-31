import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  Download,
  Eye,
  MapPin,
  Menu,
  Users,
  X
} from 'lucide-react';
import { hasValidCheckinCoords } from '../../lib/geo';
import { runtime } from '../../lib/runtime';
import {
  adminCancelCheckinStudent,
  adminManualCheckinStudent,
  adminViewCheckinPhoto,
  recordAuditLog
} from '../../services/adminService';
import type { Activity, CheckinRecord } from '../../types/activity';
import type { AdminAuthState } from '../../types/config';
import { ActionMenu } from '../ui/ActionMenu';
import { Button } from '../ui/Button';
import { Pager } from '../ui/Pager';
import type { StudentRosterItem } from './ParticipationTracker';

export interface CheckinRecordWithDoc extends CheckinRecord {
  docId: string;
}

export interface CheckinResponsesViewProps {
  activity: Activity;
  checkins: CheckinRecordWithDoc[];
  absent: StudentRosterItem[];
  adminAuth: AdminAuthState;
  onRefresh: () => Promise<void>;
  onExportCSV: () => void;
  onCopyClipboard: () => void;
  onOpenImageModal: (url: string, title: string) => void;
  onToast: (msg: string, type: 'loading' | 'success' | 'error') => void;
}

const PAGE_SIZE = 50;

export const CheckinResponsesView: React.FC<CheckinResponsesViewProps> = ({
  activity,
  checkins,
  absent,
  adminAuth,
  onRefresh,
  onExportCSV,
  onCopyClipboard,
  onOpenImageModal,
  onToast
}) => {
  const [checkedPage, setCheckedPage] = useState(1);
  const [absentPage, setAbsentPage] = useState(1);
  const [absentSearch, setAbsentSearch] = useState('');

  const ontimeCount = checkins.filter(r => r.status !== 'late').length;
  const lateCount = checkins.filter(r => r.status === 'late').length;
  const absentCount = absent.length;
  const totalCount = checkins.length + absentCount;
  const pct = totalCount > 0 ? Math.round((checkins.length / totalCount) * 100) : 0;

  const checkedTotalPages = Math.max(1, Math.ceil(checkins.length / PAGE_SIZE));
  const safeCheckedPage = Math.min(checkedPage, checkedTotalPages);
  const checkedSlice = checkins.slice(
    (safeCheckedPage - 1) * PAGE_SIZE,
    safeCheckedPage * PAGE_SIZE
  );

  const filteredAbsent = useMemo(() => {
    const q = absentSearch.trim().toLowerCase();
    if (!q) return absent;
    return absent.filter(
      s => s.studentId.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)
    );
  }, [absent, absentSearch]);

  const absentTotalPages = Math.max(1, Math.ceil(filteredAbsent.length / PAGE_SIZE));
  const safeAbsentPage = Math.min(absentPage, absentTotalPages);
  const absentSlice = filteredAbsent.slice(
    (safeAbsentPage - 1) * PAGE_SIZE,
    safeAbsentPage * PAGE_SIZE
  );

  const handleViewPhoto = async (studentId: string, studentName: string) => {
    const lockKey = `admin:checkinPhoto:${activity.id}:${studentId}`;
    if (!runtime.lock(lockKey)) return;
    try {
      const url = await adminViewCheckinPhoto(activity.id, studentId);
      if (!url) {
        onToast('ไม่พบรูปยืนยัน', 'error');
        return;
      }
      onOpenImageModal(url, `รูปยืนยันเช็คชื่อ ${studentName || studentId}`);
    } catch (err) {
      onToast(
        `ไม่สามารถโหลดรูปยืนยันได้: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`,
        'error'
      );
    } finally {
      runtime.unlock(lockKey);
    }
  };

  const handleManualCheckin = async (
    student: StudentRosterItem,
    status: 'ontime' | 'late'
  ) => {
    if (!adminAuth.isAuthenticated) return;
    if (!navigator.onLine) {
      onToast('ไม่มีการเชื่อมต่ออินเทอร์เน็ต', 'error');
      return;
    }
    const lockKey = `admin:write:manualCheckin:${adminAuth.adminId}:${activity.id}:${student.studentId}`;
    if (!runtime.lock(lockKey)) return;
    try {
      await adminManualCheckinStudent({
        actId: activity.id,
        activityTitle: activity.title || '',
        studentId: student.studentId,
        studentName: student.name || '',
        status,
        adminName: adminAuth.adminId || adminAuth.adminName || 'แอดมิน'
      });
      await recordAuditLog({
        action: 'เช็คชื่อด้วยแอดมิน',
        details: `เช็คชื่อให้ ${student.studentId}${student.name ? ` ${student.name}` : ''} สถานะ ${
          status === 'late' ? 'มาสาย' : 'ตรงเวลา'
        } กิจกรรม ${activity.title || activity.id}`,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
      onToast('เช็คชื่อสำเร็จ', 'success');
      runtime.invalidate('admin:responses:');
      await onRefresh();
    } catch (err) {
      onToast(
        `ไม่สามารถบันทึกการเช็คชื่อได้: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`,
        'error'
      );
    } finally {
      runtime.unlock(lockKey);
    }
  };

  const handleCancelCheckin = async (rec: CheckinRecordWithDoc) => {
    if (!adminAuth.isAuthenticated) return;
    if (!window.confirm(`ยกเลิกเช็คชื่อของ ${rec.studentName || rec.studentId} หรือไม่?`)) {
      return;
    }
    const lockKey = `admin:write:cancelCheckin:${adminAuth.adminId}:${activity.id}:${rec.studentId}`;
    if (!runtime.lock(lockKey)) return;
    try {
      await adminCancelCheckinStudent({
        actId: activity.id,
        studentId: rec.studentId,
        docId: rec.docId,
        deviceId: rec.deviceId || ''
      });
      await recordAuditLog({
        action: 'ยกเลิกเช็คชื่อ',
        details: `ยกเลิกเช็คชื่อ ${rec.studentId}${rec.studentName ? ` ${rec.studentName}` : ''} กิจกรรม ${activity.title || activity.id}`,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
      onToast('ยกเลิกเช็คชื่อสำเร็จ', 'success');
      runtime.invalidate('admin:responses:');
      await onRefresh();
    } catch (err) {
      onToast(
        `ไม่สามารถยกเลิกการเช็คชื่อได้: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`,
        'error'
      );
    } finally {
      runtime.unlock(lockKey);
    }
  };

  return (
    <>
      <div className="resp-dash-header">
        <div className="resp-dash-title">
          <h3>{activity.title || 'สรุปการเช็คชื่อ'}</h3>
          <span className="resp-count-pill">
            {checkins.length} / {totalCount} คน
          </span>
        </div>
        <div className="export-actions-bar">
          <Button
            type="button"
            variant="success"
            size="sm"
            icon={<Download size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={onExportCSV}
          >
            ส่งออก CSV
          </Button>
          <ActionMenu
            triggerLabel="ตัวเลือก"
            ariaLabel="ตัวเลือกเช็คชื่อ"
            triggerIcon={<Menu size={16} strokeWidth={1.75} aria-hidden="true" />}
            items={[
              {
                id: 'copy',
                label: 'คัดลอกไป Google Sheets',
                icon: <Copy size={16} strokeWidth={1.75} aria-hidden="true" />,
                onClick: onCopyClipboard
              }
            ]}
          />
        </div>
      </div>

      <div className="checkin-summary-grid">
        <div className="checkin-summary-card is-ontime">
          <div className="bento-kpi-head">
            <div className="checkin-summary-label">ตรงเวลา</div>
            <span className="bento-kpi-icon" aria-hidden="true">
              <Check size={16} strokeWidth={1.75} />
            </span>
          </div>
          <div className="checkin-summary-value">
            {ontimeCount} <span className="checkin-summary-unit">คน</span>
          </div>
        </div>

        <div className="checkin-summary-card is-late">
          <div className="bento-kpi-head">
            <div className="checkin-summary-label">มาสาย</div>
            <span className="bento-kpi-icon" aria-hidden="true">
              <Clock size={16} strokeWidth={1.75} />
            </span>
          </div>
          <div className="checkin-summary-value">
            {lateCount} <span className="checkin-summary-unit">คน</span>
          </div>
        </div>

        <div className="checkin-summary-card is-absent">
          <div className="bento-kpi-head">
            <div className="checkin-summary-label">ขาด</div>
            <span className="bento-kpi-icon" aria-hidden="true">
              <AlertCircle size={16} strokeWidth={1.75} />
            </span>
          </div>
          <div className="checkin-summary-value">
            {absentCount} <span className="checkin-summary-unit">คน</span>
          </div>
        </div>

        <div className="checkin-summary-card is-total">
          <div className="bento-kpi-head">
            <div className="checkin-summary-label">ทั้งหมด</div>
            <span className="bento-kpi-icon" aria-hidden="true">
              <Users size={16} strokeWidth={1.75} />
            </span>
          </div>
          <div className="checkin-summary-value">
            {totalCount} <span className="checkin-summary-unit">คน</span>
          </div>
          <div className="bento-kpi-bar">
            <div className="bento-kpi-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      <h4 className="checkin-section-heading">เช็คชื่อแล้ว {checkins.length} คน</h4>
      <div id="checkinCheckedContainer">
        <div className="data-table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>รหัสนักศึกษา</th>
                <th>ชื่อ</th>
                <th>เวลา</th>
                <th>สถานะ</th>
                <th>ระยะ ม.</th>
                <th>ความแม่นยำ ม.</th>
                <th>วิธีเช็คชื่อ</th>
                <th>จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {checkedSlice.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    style={{ textAlign: 'center', color: '#64748b', padding: '1.5rem' }}
                  >
                    ยังไม่มีนักศึกษาเช็คชื่อ
                  </td>
                </tr>
              ) : (
                checkedSlice.map(rec => {
                  const coords = hasValidCheckinCoords(rec.lat, rec.lng);
                  return (
                    <tr key={rec.docId || rec.studentId}>
                      <td>
                        <b>{rec.studentId}</b>
                      </td>
                      <td>{rec.studentName || '-'}</td>
                      <td style={{ color: '#64748b', whiteSpace: 'nowrap' }}>
                        {rec.checkedAt || '-'}
                      </td>
                      <td>
                        {rec.status === 'late' ? (
                          <span className="checkin-badge checkin-badge-late">มาสาย</span>
                        ) : (
                          <span className="checkin-badge checkin-badge-ontime">ตรงเวลา</span>
                        )}
                      </td>
                      <td>
                        {rec.distance != null && String(rec.distance) !== ''
                          ? String(rec.distance)
                          : '-'}
                      </td>
                      <td>
                        {rec.accuracy != null && String(rec.accuracy) !== ''
                          ? String(rec.accuracy)
                          : '-'}
                      </td>
                      <td>
                        {rec.isManual ? (
                          <span className="checkin-badge checkin-badge-manual">
                            แอดมินเช็คให้
                          </span>
                        ) : (
                          <span className="checkin-badge checkin-badge-geo">พื้นที่</span>
                        )}
                      </td>
                      <td>
                        <div className="checkin-action-group">
                          {!rec.isManual && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              icon={<Eye size={16} strokeWidth={1.75} aria-hidden="true" />}
                              onClick={() =>
                                void handleViewPhoto(rec.studentId, rec.studentName || '')
                              }
                            >
                              ดูรูป
                            </Button>
                          )}
                          {coords && (
                            <a
                              className="ui-btn ui-btn-secondary ui-btn-sm checkin-action-link"
                              href={`https://www.google.com/maps?q=${encodeURIComponent(
                                `${coords.lat},${coords.lng}`
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
                              <span>แผนที่</span>
                            </a>
                          )}
                          <Button
                            type="button"
                            variant="danger-soft"
                            size="sm"
                            icon={<X size={16} strokeWidth={1.75} aria-hidden="true" />}
                            onClick={() => void handleCancelCheckin(rec)}
                          >
                            ยกเลิก
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          <Pager
            page={safeCheckedPage}
            totalPages={checkedTotalPages}
            totalItems={checkins.length}
            onPageChange={setCheckedPage}
          />
        </div>
      </div>

      <h4 className="checkin-section-heading">ยังไม่เช็คชื่อ {absentCount} คน</h4>
      <div className="checkin-search-row">
        <input
          type="text"
          id="checkinAbsentSearch"
          aria-label="ค้นหานักศึกษาที่ยังไม่เช็คชื่อ"
          placeholder="ค้นหารหัสนักศึกษาหรือชื่อ"
          value={absentSearch}
          onChange={e => {
            setAbsentSearch(e.target.value);
            setAbsentPage(1);
          }}
        />
      </div>

      <div id="checkinAbsentContainer">
        <div className="data-table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>รหัสนักศึกษา</th>
                <th>ชื่อ</th>
                <th>สถานะ</th>
                <th>จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {absentSlice.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    style={{ textAlign: 'center', color: '#64748b', padding: '1.5rem' }}
                  >
                    {absentSearch.trim() ? 'ไม่พบข้อมูล' : 'เช็คชื่อครบทุกคนแล้ว'}
                  </td>
                </tr>
              ) : (
                absentSlice.map(s => (
                  <tr key={s.studentId}>
                    <td>
                      <b>{s.studentId}</b>
                    </td>
                    <td>{s.name || '-'}</td>
                    <td>
                      <span className="checkin-badge checkin-badge-absent">ขาด</span>
                    </td>
                    <td>
                      <div className="checkin-action-group">
                        <Button
                          type="button"
                          variant="success"
                          size="sm"
                          icon={<Check size={16} strokeWidth={1.75} aria-hidden="true" />}
                          onClick={() => void handleManualCheckin(s, 'ontime')}
                        >
                          เช็คชื่อ ตรงเวลา
                        </Button>
                        <Button
                          type="button"
                          variant="warning"
                          size="sm"
                          icon={<AlertCircle size={16} strokeWidth={1.75} aria-hidden="true" />}
                          onClick={() => void handleManualCheckin(s, 'late')}
                        >
                          เช็คชื่อ มาสาย
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <Pager
            page={safeAbsentPage}
            totalPages={absentTotalPages}
            totalItems={filteredAbsent.length}
            onPageChange={setAbsentPage}
          />
        </div>
      </div>
    </>
  );
};

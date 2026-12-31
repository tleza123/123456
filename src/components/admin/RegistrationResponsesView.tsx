import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Menu,
  Shuffle,
  Ticket,
  Trash2,
  Undo2
} from 'lucide-react';
import { registration } from '../../lib/registration';
import { runtime } from '../../lib/runtime';
import { recordAuditLog } from '../../services/adminService';
import { allDocuments, getDb } from '../../services/firebase';
import type { Activity, RegistrationRecord } from '../../types/activity';
import type { AdminAuthState } from '../../types/config';
import { ActionMenu } from '../ui/ActionMenu';
import { Button } from '../ui/Button';
import { Pager } from '../ui/Pager';
import { ParticipationTracker, type StudentRosterItem } from './ParticipationTracker';
import { RegistrationShapeSvg } from './RegistrationGroupEditor';

export interface RegistrationRecordWithDoc extends RegistrationRecord {
  docId: string;
}

export interface RegistrationResponsesViewProps {
  activity: Activity;
  registrations: RegistrationRecordWithDoc[];
  students: StudentRosterItem[];
  remainingSeats: number;
  totalSeats: number;
  adminAuth: AdminAuthState;
  onRefresh: () => Promise<void>;
  onExportCSV: () => void;
  onCopyClipboard: () => void;
  onToast: (msg: string, type: 'loading' | 'success' | 'error') => void;
}

const PAGE_SIZE = 50;

export const RegistrationResponsesView: React.FC<RegistrationResponsesViewProps> = ({
  activity,
  registrations,
  students,
  remainingSeats,
  totalSeats,
  adminAuth,
  onRefresh,
  onExportCSV,
  onCopyClipboard,
  onToast
}) => {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const availGroups = useMemo(
    () => registration.groups(activity).map(g => registration.sanitizeGroup(g)),
    [activity]
  );
  const groupDisplay = activity.regGroupDisplay || 'both';
  const showGroupIcons = groupDisplay !== 'text';

  const regCount = registrations.length;
  const checkedInCount = registrations.filter(r => r.checkedIn).length;
  const notCheckedInCount = regCount - checkedInCount;
  const unassignedGroupCount = registrations.filter(
    r => !r.regGroup || (!r.regGroup.name && !r.regGroup.shape)
  ).length;
  const seatOccupancyPct =
    totalSeats > 0 ? Math.round(((totalSeats - remainingSeats) / totalSeats) * 100) : 0;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return registrations;
    return registrations.filter(
      rec =>
        String(rec.regCode || '')
          .toLowerCase()
          .includes(q) ||
        String(rec.studentId || '')
          .toLowerCase()
          .includes(q) ||
        String(rec.studentName || '')
          .toLowerCase()
          .includes(q) ||
        String(rec.regGroup?.name || '')
          .toLowerCase()
          .includes(q)
    );
  }, [registrations, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleRandomize = async (reshuffleAll: boolean) => {
    if (!adminAuth.isAuthenticated) return;
    const groups = registration.groups(activity);
    if (!groups.length) {
      onToast('กรุณาตั้งค่ากลุ่มและบันทึกก่อน', 'error');
      return;
    }
    const lockKey = `admin:write:regRandomize:${adminAuth.adminId}:${activity.id}`;
    if (!runtime.lock(lockKey)) return;

    try {
      const db = await getDb();
      const snap = await allDocuments(
        db.collection('dynamic_submissions').where('activityId', '==', activity.id)
      );
      const groupCounts: Record<string, number> = {};
      groups.forEach((_, idx) => {
        groupCounts[String(idx)] = 0;
      });
      const targets: Array<{ docId: string; studentId: string; regNumber: number }> = [];

      snap.forEach((doc: any) => {
        const d = doc.data() || {};
        if (d.formType !== 'registration') return;
        const g = d.regGroup;
        if (reshuffleAll || !g || (!g.name && !g.shape)) {
          targets.push({
            docId: doc.id,
            studentId: String(d.studentId || ''),
            regNumber: Number(d.regNumber)
          });
          return;
        }
        let matchIdx = groups.findIndex(
          cfg =>
            String(cfg.name || '').trim() === String(g.name || '').trim() &&
            (cfg.shape || 'heart') === (g.shape || 'heart') &&
            String(cfg.color || '').toLowerCase() === String(g.color || '').toLowerCase()
        );
        if (matchIdx < 0 && g.name) {
          matchIdx = groups.findIndex(
            cfg => String(cfg.name || '').trim() === String(g.name || '').trim()
          );
        }
        if (matchIdx >= 0) {
          groupCounts[String(matchIdx)] = (groupCounts[String(matchIdx)] || 0) + 1;
        }
      });

      if (!targets.length) {
        onToast(reshuffleAll ? 'ยังไม่มีผู้ลงทะเบียน' : 'มีกลุ่มครบทุกคนแล้ว', 'success');
        await onRefresh();
        return;
      }

      const confirmMsg = reshuffleAll
        ? `สุ่มกลุ่มใหม่ทั้งหมด ${targets.length} คนหรือไม่ กลุ่มเดิมจะถูกแทนที่ยกเว้นรหัสที่ล็อกไว้`
        : `สุ่มกลุ่มผู้ที่ยังไม่มีกลุ่ม ${targets.length} คนหรือไม่?`;
      if (!window.confirm(confirmMsg)) return;

      for (let i = targets.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = targets[i];
        targets[i] = targets[j];
        targets[j] = tmp;
      }
      const lockedSet = new Set<string>();
      groups.forEach(g =>
        registration.parseLockedIds(g.lockedIds).forEach(id => lockedSet.add(id))
      );
      targets.sort(
        (a, b) => (lockedSet.has(b.studentId) ? 1 : 0) - (lockedSet.has(a.studentId) ? 1 : 0)
      );

      const randomAct = { ...activity, regGroupMode: 'random' as const };
      const updates: Array<{
        docId: string;
        group: ReturnType<typeof registration.sanitizeGroup>;
      }> = [];
      targets.forEach(rec => {
        const res = registration.assignGroup(randomAct, rec.regNumber, rec.studentId, groupCounts);
        if (!res || !res.group) return;
        groupCounts[String(res.index)] = (groupCounts[String(res.index)] || 0) + 1;
        updates.push({ docId: rec.docId, group: res.group });
      });

      const chunkSize = 400;
      for (let i = 0; i < updates.length; i += chunkSize) {
        const batch = db.batch();
        updates.slice(i, i + chunkSize).forEach(item => {
          batch.set(
            db.collection('dynamic_submissions').doc(item.docId),
            { regGroup: item.group },
            { merge: true }
          );
        });
        await batch.commit();
      }
      await db
        .collection('dynamic_submissions')
        .doc(`reg_counter_${activity.id}`)
        .set({ groupCounts }, { merge: true });

      await recordAuditLog({
        action: reshuffleAll
          ? 'สุ่มกลุ่มลงทะเบียนใหม่ทั้งหมด'
          : 'สุ่มกลุ่มลงทะเบียนย้อนหลัง',
        details: `${
          reshuffleAll ? 'สุ่มกลุ่มใหม่ทั้งหมด ' : 'สุ่มกลุ่มให้ผู้ที่ยังไม่มีกลุ่ม '
        }${updates.length} คน กิจกรรม ${activity.title || activity.id}`,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
      onToast(`สุ่มกลุ่ม ${updates.length} คนสำเร็จ`, 'success');
      runtime.invalidate('admin:responses:');
      await onRefresh();
    } catch (err) {
      onToast(
        `ไม่สามารถสุ่มกลุ่มได้: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`,
        'error'
      );
    } finally {
      runtime.unlock(lockKey);
    }
  };

  const handleSetGroup = async (rec: RegistrationRecordWithDoc, groupIdxStr: string) => {
    if (!adminAuth.isAuthenticated) return;
    const lockKey = `admin:write:regSetGroup:${adminAuth.adminId}:${activity.id}:${rec.studentId}`;
    if (!runtime.lock(lockKey)) return;
    try {
      const db = await getDb();
      const targetDocId = rec.docId || `reg_${activity.id}_${rec.studentId}`;
      const idx = groupIdxStr === '' ? -1 : Number(groupIdxStr);
      const nextGroup =
        idx >= 0 && availGroups[idx] ? registration.sanitizeGroup(availGroups[idx]) : null;
      await db
        .collection('dynamic_submissions')
        .doc(targetDocId)
        .set({ regGroup: nextGroup }, { merge: true });
      await recordAuditLog({
        action: 'เปลี่ยนกลุ่มลงทะเบียน',
        details: `กำหนดกลุ่ม ${nextGroup ? nextGroup.name : 'ไม่ระบุ'} ให้ ${rec.studentId}${
          rec.studentName ? ` ${rec.studentName}` : ''
        } กิจกรรม ${activity.title || activity.id}`,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
      onToast('อัปเดตกลุ่มสำเร็จ', 'success');
      runtime.invalidate('admin:responses:');
      await onRefresh();
    } catch (err) {
      onToast(
        `ไม่สามารถเปลี่ยนกลุ่มได้: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`,
        'error'
      );
    } finally {
      runtime.unlock(lockKey);
    }
  };

  const handleCheckinToggle = async (rec: RegistrationRecordWithDoc, checkIn: boolean) => {
    if (!adminAuth.isAuthenticated) return;
    if (!checkIn && !window.confirm(`ยกเลิกเช็คอินของ ${rec.studentName || rec.studentId} หรือไม่?`)) {
      return;
    }
    const lockKey = `admin:write:regCheckin:${adminAuth.adminId}:${activity.id}:${rec.studentId}`;
    if (!runtime.lock(lockKey)) return;
    try {
      const db = await getDb();
      const targetDocId = rec.docId || `reg_${activity.id}_${rec.studentId}`;
      const patch = checkIn
        ? {
            checkedIn: true,
            checkedInAt: new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }),
            checkedInBy: 'admin',
            checkinLat: null,
            checkinLng: null,
            checkinDistance: null
          }
        : {
            checkedIn: false,
            checkedInAt: '',
            checkedInBy: '',
            checkinLat: null,
            checkinLng: null,
            checkinDistance: null
          };
      await db.collection('dynamic_submissions').doc(targetDocId).set(patch, { merge: true });
      await recordAuditLog({
        action: checkIn ? 'เช็คอินลงทะเบียนด้วยแอดมิน' : 'ยกเลิกเช็คอินลงทะเบียน',
        details: `${checkIn ? 'เช็คอิน ' : 'ยกเลิกเช็คอิน '}${rec.studentId}${
          rec.studentName ? ` ${rec.studentName}` : ''
        } กิจกรรม ${activity.title || activity.id}`,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
      onToast(checkIn ? 'เช็คอินสำเร็จ' : 'ยกเลิกเช็คอินแล้ว', 'success');
      runtime.invalidate('admin:responses:');
      await onRefresh();
    } catch (err) {
      onToast(
        `ไม่สามารถอัปเดตสถานะเช็คอินได้: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`,
        'error'
      );
    } finally {
      runtime.unlock(lockKey);
    }
  };

  const handleDelete = async (rec: RegistrationRecordWithDoc) => {
    if (!adminAuth.isAuthenticated) return;
    if (!window.confirm(`ลบข้อมูลลงทะเบียนของ ${rec.studentName || rec.studentId} หรือไม่?`)) {
      return;
    }
    const lockKey = `admin:write:regDelete:${adminAuth.adminId}:${activity.id}:${rec.studentId}`;
    if (!runtime.lock(lockKey)) return;
    try {
      const db = await getDb();
      const targetDocId = rec.docId || `reg_${activity.id}_${rec.studentId}`;
      await db.collection('dynamic_submissions').doc(targetDocId).delete();
      await recordAuditLog({
        action: 'ลบข้อมูลลงทะเบียน',
        details: `ลบการลงทะเบียนของ ${rec.studentId}${
          rec.studentName ? ` ${rec.studentName}` : ''
        } กิจกรรม ${activity.title || activity.id}`,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
      onToast('ลบข้อมูลสำเร็จ', 'success');
      runtime.invalidate('admin:responses:');
      await onRefresh();
    } catch (err) {
      onToast(
        `ไม่สามารถลบข้อมูลลงทะเบียนได้: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`,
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
          <h3>{activity.title || 'ลงทะเบียน'}</h3>
          <span className="resp-count-pill">
            {regCount} / {totalSeats} คน
          </span>
        </div>
        <div className="export-actions-bar">
          <Button
            type="button"
            id="btnRegRandomizeUnassigned"
            variant={unassignedGroupCount > 0 && availGroups.length > 0 ? 'primary' : 'secondary'}
            size="sm"
            disabled={availGroups.length > 0 && unassignedGroupCount === 0}
            icon={<Shuffle size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => void handleRandomize(false)}
          >
            สุ่มกลุ่มให้คนที่ยังไม่มีกลุ่ม {unassignedGroupCount} คน
          </Button>

          <ActionMenu
            triggerLabel="ตัวเลือก"
            ariaLabel="ตัวเลือกการลงทะเบียน"
            triggerIcon={<Menu size={16} strokeWidth={1.75} aria-hidden="true" />}
            items={[
              {
                id: 'csv',
                label: 'ส่งออก CSV',
                icon: <Download size={16} strokeWidth={1.75} aria-hidden="true" />,
                onClick: onExportCSV
              },
              {
                id: 'copy',
                label: 'คัดลอกไป Google Sheets',
                icon: <Copy size={16} strokeWidth={1.75} aria-hidden="true" />,
                onClick: onCopyClipboard
              },
              ...(regCount > 0
                ? [
                    {
                      id: 'btnRegRandomizeAll',
                      label: `สุ่มกลุ่มใหม่ทั้งหมด ${regCount} คน`,
                      icon: <Shuffle size={16} strokeWidth={1.75} aria-hidden="true" />,
                      dividerBefore: true,
                      onClick: () => void handleRandomize(true)
                    }
                  ]
                : [])
            ]}
          />
        </div>
      </div>

      <div className="checkin-summary-grid">
        <div className="checkin-summary-card is-total">
          <div className="bento-kpi-head">
            <div className="checkin-summary-label">ลงทะเบียนแล้ว</div>
            <span className="bento-kpi-icon" aria-hidden="true">
              <Ticket size={16} strokeWidth={1.75} />
            </span>
          </div>
          <div className="checkin-summary-value">
            {regCount} <span className="checkin-summary-unit">คน</span>
          </div>
        </div>

        <div className="checkin-summary-card is-ontime">
          <div className="bento-kpi-head">
            <div className="checkin-summary-label">เช็คอินแล้ว</div>
            <span className="bento-kpi-icon" aria-hidden="true">
              <Check size={16} strokeWidth={1.75} />
            </span>
          </div>
          <div className="checkin-summary-value">
            {checkedInCount} <span className="checkin-summary-unit">คน</span>
          </div>
        </div>

        <div className="checkin-summary-card is-late">
          <div className="bento-kpi-head">
            <div className="checkin-summary-label">ยังไม่เช็คอิน</div>
            <span className="bento-kpi-icon" aria-hidden="true">
              <Clock size={16} strokeWidth={1.75} />
            </span>
          </div>
          <div className="checkin-summary-value">
            {notCheckedInCount} <span className="checkin-summary-unit">คน</span>
          </div>
        </div>

        <div
          className={`checkin-summary-card ${
            remainingSeats === 0 ? 'is-absent' : 'is-total'
          }`}
        >
          <div className="bento-kpi-head">
            <div className="checkin-summary-label">ที่นั่งคงเหลือ</div>
            <span className="bento-kpi-icon" aria-hidden="true">
              <FileSpreadsheet size={16} strokeWidth={1.75} />
            </span>
          </div>
          <div className="checkin-summary-value">
            {remainingSeats}{' '}
            <span className="checkin-summary-unit">/ {totalSeats}</span>
          </div>
          <div className="bento-kpi-bar">
            <div className="bento-kpi-fill" style={{ width: `${seatOccupancyPct}%` }} />
          </div>
        </div>
      </div>

      <h4 className="checkin-section-heading">รายชื่อผู้ลงทะเบียน {regCount} คน</h4>
      <div className="checkin-search-row">
        <input
          type="text"
          id="regSearchInput"
          aria-label="ค้นหาผู้ลงทะเบียน"
          placeholder="ค้นหาเลขลงทะเบียน รหัส หรือชื่อ"
          value={search}
          onChange={e => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>

      <div id="regListContainer">
        <div className="data-table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>เลขลงทะเบียน</th>
                <th>กลุ่ม</th>
                <th>รหัสนักศึกษา</th>
                <th>ชื่อ</th>
                <th>เวลาลงทะเบียน</th>
                <th>สถานะเช็คอิน</th>
                <th>เวลาเช็คอิน</th>
                <th>จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    style={{ textAlign: 'center', color: '#64748b', padding: '1.5rem' }}
                  >
                    {search.trim() ? 'ไม่พบข้อมูล' : 'ยังไม่มีผู้ลงทะเบียน'}
                  </td>
                </tr>
              ) : (
                pageItems.map(rec => {
                  const hasGroup = Boolean(rec.regGroup && (rec.regGroup.name || rec.regGroup.shape));
                  const curMatchIdx =
                    hasGroup && availGroups.length > 0
                      ? availGroups.findIndex(
                          g =>
                            g.name === (rec.regGroup?.name || '') &&
                            (!showGroupIcons ||
                              ((g.shape || 'heart') === (rec.regGroup?.shape || 'heart') &&
                                g.color === (rec.regGroup?.color || '#133e87')))
                        )
                      : -1;

                  return (
                    <tr key={rec.docId || rec.studentId}>
                      <td>
                        <span className="checkin-badge checkin-badge-geo">
                          {rec.regCode || '-'}
                        </span>
                      </td>
                      <td>
                        {availGroups.length > 0 ? (
                          <div className="reg-group-cell">
                            {showGroupIcons && hasGroup && (
                              <RegistrationShapeSvg
                                shape={rec.regGroup?.shape}
                                color={rec.regGroup?.color}
                                size={18}
                              />
                            )}
                            <select
                              className="reg-group-select"
                              aria-label={`เปลี่ยนกลุ่มของ ${rec.studentId}`}
                              value={curMatchIdx >= 0 ? String(curMatchIdx) : ''}
                              onChange={e => void handleSetGroup(rec, e.target.value)}
                            >
                              <option value="">ยังไม่ระบุกลุ่ม</option>
                              {availGroups.map((g, gi) => (
                                <option key={gi} value={String(gi)}>
                                  {registration.groupLabel(g, gi)}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : hasGroup ? (
                          <span className="reg-group-cell">
                            {showGroupIcons && (
                              <RegistrationShapeSvg
                                shape={rec.regGroup?.shape}
                                color={rec.regGroup?.color}
                                size={18}
                              />
                            )}
                            <span>{registration.groupLabel(rec.regGroup)}</span>
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td>
                        <b>{rec.studentId}</b>
                      </td>
                      <td>{rec.studentName || '-'}</td>
                      <td style={{ color: '#64748b', whiteSpace: 'nowrap' }}>
                        {rec.registeredAt || '-'}
                      </td>
                      <td>
                        {rec.checkedIn ? (
                          <span className="checkin-badge checkin-badge-ontime">เช็คอินแล้ว</span>
                        ) : (
                          <span className="checkin-badge checkin-badge-late">ยังไม่เช็คอิน</span>
                        )}
                      </td>
                      <td>
                        {rec.checkedIn ? (
                          <>
                            <div style={{ color: '#64748b', whiteSpace: 'nowrap' }}>
                              {rec.checkedInAt || '-'}
                            </div>
                            <div style={{ marginTop: '0.25rem' }}>
                              {rec.checkedInBy === 'admin' ? (
                                <span className="checkin-badge checkin-badge-manual">
                                  แอดมินเช็คอิน
                                </span>
                              ) : (
                                <span className="checkin-badge checkin-badge-geo">
                                  ตนเอง
                                  {rec.checkinDistance != null
                                    ? ` · ${rec.checkinDistance} ม.`
                                    : ''}
                                </span>
                              )}
                            </div>
                          </>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td>
                        <div className="checkin-action-group">
                          <Button
                            type="button"
                            variant={rec.checkedIn ? 'warning' : 'success'}
                            size="sm"
                            icon={
                              rec.checkedIn ? (
                                <Undo2 size={16} strokeWidth={1.75} aria-hidden="true" />
                              ) : (
                                <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                              )
                            }
                            onClick={() => void handleCheckinToggle(rec, !rec.checkedIn)}
                          >
                            {rec.checkedIn ? 'ยกเลิกเช็คอิน' : 'เช็คอิน'}
                          </Button>
                          <Button
                            type="button"
                            variant="danger-soft"
                            size="sm"
                            icon={<Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />}
                            onClick={() => void handleDelete(rec)}
                          >
                            ลบ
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
            page={safePage}
            totalPages={totalPages}
            totalItems={filtered.length}
            onPageChange={setPage}
          />
        </div>
      </div>

      <ParticipationTracker
        students={students}
        doneRecords={registrations.map(r => ({
          studentId: r.studentId,
          studentName: r.studentName,
          time: r.registeredAt || ''
        }))}
        doneLabel="ลงทะเบียนแล้ว"
        pendingLabel="ยังไม่ลงทะเบียน"
        defaultTab="pending"
      />
    </>
  );
};

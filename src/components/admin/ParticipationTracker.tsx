import React, { useMemo, useState } from 'react';
import { AlertCircle, Check, Percent, Users } from 'lucide-react';
import { Pager } from '../ui/Pager';

export interface ParticipationDoneRecord {
  studentId: string;
  studentName?: string;
  time?: string;
}

export interface StudentRosterItem {
  studentId: string;
  name: string;
}

export interface ParticipationTrackerProps {
  students: StudentRosterItem[];
  doneRecords: ParticipationDoneRecord[];
  doneLabel?: string;
  pendingLabel?: string;
  defaultTab?: 'done' | 'pending';
  renderSummaryOnly?: boolean;
  renderTrackerOnly?: boolean;
}

const PAGE_SIZE = 50;

export const ParticipationSummaryGrid: React.FC<{
  students: StudentRosterItem[];
  doneRecords: ParticipationDoneRecord[];
  doneLabel?: string;
  pendingLabel?: string;
}> = ({ students, doneRecords, doneLabel = 'ทำแล้ว', pendingLabel = 'ยังไม่ทำ' }) => {
  const { doneCount, pendingCount, totalCount, pct } = useMemo(() => {
    const doneIds = new Set<string>();
    (doneRecords || []).forEach(r => {
      const sid = String(r?.studentId || '').trim();
      if (sid) doneIds.add(sid);
    });
    const pending = (students || []).filter(s => !doneIds.has(s.studentId)).length;
    const total = doneIds.size + pending;
    const rate = total > 0 ? Math.round((doneIds.size / total) * 100) : 0;
    return { doneCount: doneIds.size, pendingCount: pending, totalCount: total, pct: rate };
  }, [students, doneRecords]);

  return (
    <div className="checkin-summary-grid" id="participationSummaryGrid">
      <div className="checkin-summary-card is-ontime">
        <div className="bento-kpi-head">
          <div className="checkin-summary-label">{doneLabel}</div>
          <span className="bento-kpi-icon" aria-hidden="true">
            <Check size={16} strokeWidth={1.75} />
          </span>
        </div>
        <div className="checkin-summary-value">
          {doneCount} <span className="checkin-summary-unit">คน</span>
        </div>
      </div>

      <div className="checkin-summary-card is-absent">
        <div className="bento-kpi-head">
          <div className="checkin-summary-label">{pendingLabel}</div>
          <span className="bento-kpi-icon" aria-hidden="true">
            <AlertCircle size={16} strokeWidth={1.75} />
          </span>
        </div>
        <div className="checkin-summary-value">
          {pendingCount} <span className="checkin-summary-unit">คน</span>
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
      </div>

      <div className="checkin-summary-card is-late">
        <div className="bento-kpi-head">
          <div className="checkin-summary-label">อัตราการทำ</div>
          <span className="bento-kpi-icon" aria-hidden="true">
            <Percent size={16} strokeWidth={1.75} />
          </span>
        </div>
        <div className="checkin-summary-value">{pct}%</div>
        <div className="bento-kpi-bar">
          <div className="bento-kpi-fill" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
        </div>
      </div>
    </div>
  );
};

export const ParticipationTracker: React.FC<ParticipationTrackerProps> = ({
  students,
  doneRecords,
  doneLabel = 'ทำแล้ว',
  pendingLabel = 'ยังไม่ทำ',
  defaultTab = 'done'
}) => {
  const [tab, setTab] = useState<'done' | 'pending'>(defaultTab === 'pending' ? 'pending' : 'done');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const { doneList, pendingList } = useMemo(() => {
    const roster = Array.isArray(students) ? students : [];
    const nameMap: Record<string, string> = {};
    roster.forEach(s => {
      nameMap[s.studentId] = s.name || '';
    });

    const doneMap = new Map<string, { studentId: string; name: string; time: string }>();
    (doneRecords || []).forEach(rec => {
      const sid = String(rec?.studentId || '').trim();
      if (!sid) return;
      const prev = doneMap.get(sid);
      const name = String(rec?.studentName || nameMap[sid] || prev?.name || '').trim();
      const time = String(rec?.time || prev?.time || '').trim();
      doneMap.set(sid, { studentId: sid, name, time });
    });

    const done = Array.from(doneMap.values()).sort((a, b) =>
      a.studentId.localeCompare(b.studentId)
    );
    const pending = roster
      .filter(s => !doneMap.has(s.studentId))
      .map(s => ({ studentId: s.studentId, name: s.name, time: '' }));

    return { doneList: done, pendingList: pending };
  }, [students, doneRecords]);

  const isDone = tab === 'done';
  const activeList = isDone ? doneList : pendingList;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeList;
    return activeList.filter(
      item =>
        item.studentId.toLowerCase().includes(q) || item.name.toLowerCase().includes(q)
    );
  }, [activeList, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const emptyMsg = search.trim()
    ? 'ไม่พบข้อมูล'
    : isDone
      ? 'ยังไม่มีนักศึกษาที่ทำรายการนี้'
      : 'ครบทุกคนแล้ว';

  return (
    <div id="participationTrackerSection" style={{ marginTop: '1.25rem' }}>
      <h4 className="checkin-section-heading">สรุปสถานะรายบุคคล</h4>
      <div className="size-filter-tabs" style={{ marginBottom: '0.75rem' }}>
        <button
          type="button"
          id="partTabDone"
          className={`size-filter-tab${isDone ? ' active' : ''}`}
          onClick={() => {
            setTab('done');
            setPage(1);
          }}
        >
          {doneLabel} {doneList.length} คน
        </button>
        <button
          type="button"
          id="partTabPending"
          className={`size-filter-tab${!isDone ? ' active' : ''}`}
          onClick={() => {
            setTab('pending');
            setPage(1);
          }}
        >
          {pendingLabel} {pendingList.length} คน
        </button>
      </div>

      <div className="checkin-search-row">
        <input
          type="text"
          id="participationSearchInput"
          aria-label="ค้นหารหัสนักศึกษาหรือชื่อในสรุปสถานะ"
          placeholder="ค้นหารหัสนักศึกษาหรือชื่อ"
          value={search}
          onChange={e => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>

      <div id="participationTableContainer">
        <div className="data-table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>รหัสนักศึกษา</th>
                <th>ชื่อ-สกุล</th>
                <th>สถานะ</th>
                {isDone && <th>เวลา</th>}
              </tr>
            </thead>
            <tbody>
              {pageItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={isDone ? 4 : 3}
                    style={{ textAlign: 'center', color: '#64748b', padding: '1.5rem' }}
                  >
                    {emptyMsg}
                  </td>
                </tr>
              ) : (
                pageItems.map(item => (
                  <tr key={item.studentId}>
                    <td>
                      <b>{item.studentId}</b>
                    </td>
                    <td>{item.name || '-'}</td>
                    <td>
                      {isDone ? (
                        <span className="checkin-badge checkin-badge-ontime">{doneLabel}</span>
                      ) : (
                        <span className="checkin-badge checkin-badge-absent">{pendingLabel}</span>
                      )}
                    </td>
                    {isDone && (
                      <td style={{ color: '#64748b', whiteSpace: 'nowrap' }}>
                        {item.time || '-'}
                      </td>
                    )}
                  </tr>
                ))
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
    </div>
  );
};

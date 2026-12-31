import React, { useMemo, useState } from 'react';
import { Copy, Download, Menu } from 'lucide-react';
import { runtime } from '../../lib/runtime';
import type { Activity, PollVoteRecord } from '../../types/activity';
import { ActionMenu } from '../ui/ActionMenu';
import { Button } from '../ui/Button';
import { Pager } from '../ui/Pager';
import {
  ParticipationSummaryGrid,
  ParticipationTracker,
  type StudentRosterItem
} from './ParticipationTracker';

export interface PollResponsesViewProps {
  activity: Activity;
  votes: PollVoteRecord[];
  students: StudentRosterItem[];
  onExportCSV: () => void;
  onCopyClipboard: () => void;
  onOpenImageModal: (url: string, title: string) => void;
}

const PAGE_SIZE = 50;

export const PollResponsesView: React.FC<PollResponsesViewProps> = ({
  activity,
  votes,
  students,
  onExportCSV,
  onCopyClipboard,
  onOpenImageModal
}) => {
  const [page, setPage] = useState(1);

  const counts = useMemo(() => {
    const map: Record<number, number> = {};
    (activity.pollOptions || []).forEach((_, idx) => {
      map[idx] = 0;
    });
    votes.forEach(v => {
      if (map[v.optionIndex] !== undefined) map[v.optionIndex]++;
    });
    return map;
  }, [activity.pollOptions, votes]);

  const totalVotes = votes.length;
  const totalPages = Math.max(1, Math.ceil(votes.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = votes.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <>
      <div className="resp-dash-header">
        <div className="resp-dash-title">
          <h3>ผลโหวต: {activity.title}</h3>
          <span className="resp-count-pill">โหวตทั้งหมด {totalVotes} คน</span>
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
            ariaLabel="ตัวเลือกผลโหวต"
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

      <ParticipationSummaryGrid
        students={students}
        doneRecords={votes.map(v => ({
          studentId: v.studentId,
          studentName: v.studentName,
          time: v.votedAt || ''
        }))}
        doneLabel="โหวตแล้ว"
        pendingLabel="ยังไม่โหวต"
      />

      <div className="admin-poll-results">
        {(activity.pollOptions || []).map((opt, idx) => {
          const count = counts[idx] || 0;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const rawImg = (activity.pollOptionImages && activity.pollOptionImages[idx]) || '';
          const safeImg = runtime.safeUrl(rawImg, true);

          return (
            <div key={idx} style={{ marginBottom: '0.875rem' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '0.875rem',
                  fontWeight: 400,
                  marginBottom: '0.25rem',
                  gap: '0.5rem'
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {safeImg && (
                    <img
                      src={safeImg}
                      className="img-preview-thumb"
                      loading="lazy"
                      alt="ภาพประกอบ DE 06"
                      role="button"
                      tabIndex={0}
                      onClick={() => onOpenImageModal(safeImg, opt)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenImageModal(safeImg, opt);
                        }
                      }}
                    />
                  )}
                  <span>
                    {idx + 1}. {opt}
                  </span>
                </span>
                <span style={{ color: 'var(--ui-text-accent)', whiteSpace: 'nowrap' }}>
                  {count} โหวต · {pct}%
                </span>
              </div>
              <div className="poll-bar-track">
                <div className="poll-bar-fill" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      <h4 className="checkin-section-heading">รายชื่อนักศึกษาที่ร่วมโหวต {votes.length} คน</h4>
      <div id="pollVotesContainer">
        <div className="data-table-container">
          <table className="data-table" id="responseTable">
            <thead>
              <tr>
                <th>รหัสนักศึกษา</th>
                <th>ชื่อ-สกุล</th>
                <th>ตัวเลือกที่โหวต</th>
                <th>เวลา</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: 'var(--ui-text-muted)' }}>
                    ยังไม่มีผู้โหวต
                  </td>
                </tr>
              ) : (
                pageItems.map((v, idx) => (
                  <tr key={`${v.studentId}_${idx}`}>
                    <td>
                      <b>{v.studentId || '-'}</b>
                    </td>
                    <td>{v.studentName || '-'}</td>
                    <td>
                      <span
                        style={{
                          background: '#f1f5f9',
                          padding: '0.25rem 0.5rem',
                          borderRadius: '0.375rem',
                          fontWeight: 400
                        }}
                      >
                        {v.optionText || ''}
                      </span>
                    </td>
                    <td style={{ color: '#64748b', fontSize: '0.75rem' }}>
                      {v.votedAt || '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <Pager
            page={safePage}
            totalPages={totalPages}
            totalItems={votes.length}
            onPageChange={setPage}
          />
        </div>
      </div>

      <ParticipationTracker
        students={students}
        doneRecords={votes.map(v => ({
          studentId: v.studentId,
          studentName: v.studentName,
          time: v.votedAt || ''
        }))}
        doneLabel="โหวตแล้ว"
        pendingLabel="ยังไม่โหวต"
      />
    </>
  );
};

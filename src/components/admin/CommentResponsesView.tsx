import React, { useState } from 'react';
import { Copy, Download, Menu, Trash2 } from 'lucide-react';
import { runtime } from '../../lib/runtime';
import type { Activity, CommentRecord } from '../../types/activity';
import { ActionMenu } from '../ui/ActionMenu';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Pager } from '../ui/Pager';
import {
  ParticipationSummaryGrid,
  ParticipationTracker,
  type StudentRosterItem
} from './ParticipationTracker';

export interface CommentItemWithDoc extends CommentRecord {
  docId: string;
  sourceColl: 'comments' | 'dynamic_submissions';
}

export interface CommentResponsesViewProps {
  activity: Activity;
  comments: CommentItemWithDoc[];
  students: StudentRosterItem[];
  onDeleteComment: (docId: string) => Promise<void>;
  onExportCSV: () => void;
  onCopyClipboard: () => void;
  onOpenImageModal: (url: string, title: string) => void;
}

const PAGE_SIZE = 50;

export const CommentResponsesView: React.FC<CommentResponsesViewProps> = ({
  activity,
  comments,
  students,
  onDeleteComment,
  onExportCSV,
  onCopyClipboard,
  onOpenImageModal
}) => {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(comments.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = comments.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <>
      <div className="resp-dash-header">
        <div className="resp-dash-title">
          <h3>{activity.title || 'กระดานความคิดเห็น'}</h3>
          <span className="resp-count-pill">{comments.length} ข้อความ</span>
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
            ariaLabel="ตัวเลือกความคิดเห็น"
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
        doneRecords={comments.map(c => ({
          studentId: c.studentId,
          studentName: c.studentName,
          time: c.formattedTime || String(c.createdAt || '')
        }))}
        doneLabel="แสดงความเห็นแล้ว"
        pendingLabel="ยังไม่แสดงความเห็น"
      />

      <div
        id="commentsListContainer"
        style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
      >
        {pageItems.length === 0 ? (
          <div className="admin-empty-state">ยังไม่มีความคิดเห็น</div>
        ) : (
          pageItems.map(c => {
            const safeImg = runtime.safeUrl(c.imageUrl, true);
            const timeLabel = c.formattedTime || (typeof c.createdAt === 'string' ? c.createdAt : '');
            return (
              <div key={c.docId} className="admin-comment-card">
                <div className="admin-comment-head">
                  <div>
                    <span className="admin-table-primary" style={{ fontSize: '0.9375rem' }}>
                      {c.studentName || 'นักศึกษา'}
                    </span>
                    {c.studentId && (
                      <span className="admin-muted-text" style={{ marginLeft: '0.5rem' }}>
                        · {c.studentId}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span className="admin-muted-text">{timeLabel}</span>
                    <IconButton
                      variant="danger"
                      aria-label="ลบข้อความ"
                      title="ลบข้อความ"
                      onClick={() => void onDeleteComment(c.docId)}
                    >
                      <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
                <div className="admin-comment-body">{c.message || ''}</div>
                {safeImg && (
                  <div style={{ marginTop: '0.625rem' }}>
                    <img
                      src={safeImg}
                      className="admin-comment-thumb"
                      loading="lazy"
                      alt="ภาพประกอบ DE 06"
                      role="button"
                      tabIndex={0}
                      onClick={() => onOpenImageModal(safeImg, `รูปแนบจาก: ${c.studentName}`)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenImageModal(safeImg, `รูปแนบจาก: ${c.studentName}`);
                        }
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
        <Pager
          page={safePage}
          totalPages={totalPages}
          totalItems={comments.length}
          onPageChange={setPage}
        />
      </div>

      <ParticipationTracker
        students={students}
        doneRecords={comments.map(c => ({
          studentId: c.studentId,
          studentName: c.studentName,
          time: c.formattedTime || String(c.createdAt || '')
        }))}
        doneLabel="แสดงความเห็นแล้ว"
        pendingLabel="ยังไม่แสดงความเห็น"
      />
    </>
  );
};

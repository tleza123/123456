import React from 'react';
import { Bell, ExternalLink, FileText } from 'lucide-react';
import { openExternal, runtime } from '../../lib/runtime';
import type { Activity } from '../../types/activity';
import { CountdownTimer } from '../common/CountdownTimer';
import { SafeImage } from '../common/SafeImage';
import { Button } from '../ui/Button';

export interface AnnouncementViewProps {
  task: Activity;
}

export const AnnouncementView: React.FC<AnnouncementViewProps> = ({ task }) => {
  const safeActionUrl = task.actionUrl ? runtime.safeUrl(task.actionUrl) : '';

  const priorityTag =
    task.priority === 'urgent' ? (
      <span className="badge-urgent">
        <span className="badge-dot red" />
        <span>งานด่วน</span>
      </span>
    ) : task.priority === 'important' ? (
      <span className="badge-important">
        <span className="badge-dot yellow" />
        <span>สำคัญ</span>
      </span>
    ) : (
      <span className="badge-info">
        <span className="badge-dot blue" />
        <span>ประกาศ</span>
      </span>
    );

  return (
    <div className="responsive-two-col">
      <div>
        {task.imageUrl && (
          <SafeImage
            src={task.imageUrl}
            width={task.imageWidth}
            height={task.imageHeight}
            alt={runtime.stripEmojis(task.title)}
            lightbox
            lightboxTitle={runtime.stripEmojis(task.title)}
            className="activity-cover-img"
          />
        )}
        <div className="activity-announce-top">
          <span className="activity-panel-title">
            <Bell size={18} strokeWidth={1.75} aria-hidden="true" />
          </span>
          {priorityTag}
        </div>
        <h2 className="checkin-title">{runtime.stripEmojis(task.title)}</h2>
        {task.desc && <p className="checkin-desc">{runtime.stripEmojis(task.desc)}</p>}
        {task.endDate && (
          <div style={{ marginBottom: '1rem' }}>
            <CountdownTimer endDate={task.endDate} />
          </div>
        )}
      </div>

      <div>
        <div className="activity-detail-card">
          <div className="activity-detail-head">
            <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>รายละเอียด</span>
          </div>
          <div className="activity-detail-body">
            {runtime.stripEmojis(task.taskDetails || task.desc || 'ไม่มีรายละเอียด')}
          </div>
        </div>

        {safeActionUrl && (
          <Button
            variant="success"
            block
            icon={<ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => openExternal(safeActionUrl, task.openNewTab !== false)}
          >
            เปิดลิงก์
          </Button>
        )}
      </div>
    </div>
  );
};

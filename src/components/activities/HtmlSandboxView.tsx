import React, { useState } from 'react';
import { runtime } from '../../lib/runtime';
import type { Activity } from '../../types/activity';
import { CountdownTimer } from '../common/CountdownTimer';
import { SafeImage } from '../common/SafeImage';

export interface HtmlSandboxViewProps {
  task: Activity;
}

export const HtmlSandboxView: React.FC<HtmlSandboxViewProps> = ({ task }) => {
  const [loaded, setLoaded] = useState(false);
  const hasHtml = typeof task.htmlCode === 'string' && task.htmlCode.trim() !== '';

  return (
    <div className="activity-center-wide">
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
      <h2 className="checkin-title activity-center-text">{runtime.stripEmojis(task.title)}</h2>
      {task.desc && (
        <p className="checkin-desc activity-center-text">{runtime.stripEmojis(task.desc)}</p>
      )}
      {task.endDate && (
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1rem' }}>
          <CountdownTimer endDate={task.endDate} />
        </div>
      )}

      {hasHtml ? (
        <div id={`form-${task.id}`} className="activity-html-frame">
          {!loaded && (
            <div className="data-skeleton" aria-busy="true" aria-label="กำลังโหลดเนื้อหากิจกรรม">
              <div className="skeleton-card">
                <div className="skeleton-line" style={{ width: '55%' }} />
                <div className="skeleton-line" style={{ width: '90%' }} />
                <div className="skeleton-line" style={{ width: '75%' }} />
              </div>
            </div>
          )}
          <iframe
            title={runtime.stripEmojis(task.title || 'เนื้อหากิจกรรม')}
            sandbox="allow-forms allow-scripts allow-popups"
            srcDoc={task.htmlCode}
            onLoad={() => setLoaded(true)}
            style={{
              display: loaded ? 'block' : 'none',
              width: '100%',
              height: '37.5rem',
              maxHeight: '75dvh',
              border: 'none'
            }}
          />
        </div>
      ) : (
        <div className="empty-state-box">ยังไม่มีเนื้อหา</div>
      )}
    </div>
  );
};

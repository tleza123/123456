import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, ExternalLink, Globe } from 'lucide-react';
import { copyTextWithFallback, openExternal, runtime } from '../../lib/runtime';
import type { Activity } from '../../types/activity';
import { CountdownTimer } from '../common/CountdownTimer';
import { SafeImage } from '../common/SafeImage';
import { Button } from '../ui/Button';

export interface LinkViewProps {
  task: Activity;
}

export const LinkView: React.FC<LinkViewProps> = ({ task }) => {
  const safeTargetUrl = useMemo(() => runtime.safeUrl(task.targetUrl), [task.targetUrl]);
  const hostname = useMemo(() => {
    if (!safeTargetUrl) return '';
    try {
      return new URL(safeTargetUrl).hostname;
    } catch {
      return '';
    }
  }, [safeTargetUrl]);

  const [copyFeedback, setCopyFeedback] = useState<'success' | 'error' | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (!safeTargetUrl) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    const ok = await copyTextWithFallback(safeTargetUrl);
    setCopyFeedback(ok ? 'success' : 'error');
    timerRef.current = setTimeout(() => setCopyFeedback(null), 2000);
  };

  return (
    <div className="activity-center-wrap activity-center-text">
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

      <div className="activity-link-card">
        <div className="activity-link-icon">
          <Globe size={28} strokeWidth={1.75} aria-hidden="true" />
        </div>
        {hostname && (
          <p className="page-subtitle" style={{ marginBottom: '1rem' }}>
            ปลายทางที่ตรวจสอบแล้ว · {hostname}
          </p>
        )}
        {safeTargetUrl ? (
          <div className="nav-group" style={{ justifyContent: 'center' }}>
            <Button
              variant="success"
              icon={<ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />}
              onClick={() => openExternal(safeTargetUrl, task.openNewTab !== false)}
            >
              เปิดลิงก์
            </Button>
            <Button
              variant="secondary"
              feedback={copyFeedback}
              feedbackLabel={copyFeedback === 'success' ? 'คัดลอกแล้ว' : 'คัดลอกไม่สำเร็จ'}
              icon={<Copy size={16} strokeWidth={1.75} aria-hidden="true" />}
              onClick={handleCopy}
            >
              คัดลอกลิงก์
            </Button>
          </div>
        ) : (
          <div className="checkin-status error">ลิงก์ปลายทางไม่ถูกต้อง</div>
        )}
      </div>
    </div>
  );
};

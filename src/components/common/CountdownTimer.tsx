import React, { useEffect, useRef } from 'react';
import { Clock } from 'lucide-react';
import { useServerTime } from '../../hooks/useServerTime';
import { geo } from '../../lib/geo';

export interface CountdownTimerProps {
  endDate?: string;
  openLabel?: string;
  endedLabel?: string;
  prefixLabel?: string;
  onExpire?: () => void;
  className?: string;
}

export const CountdownTimer: React.FC<CountdownTimerProps> = ({
  endDate,
  openLabel = 'เปิดให้เข้าร่วม',
  endedLabel = 'สิ้นสุดกิจกรรมแล้ว',
  prefixLabel = 'เหลือเวลา',
  onExpire,
  className = ''
}) => {
  const endMs = endDate ? geo.parseTime(endDate) : null;
  const { nowMs } = useServerTime(endMs !== null ? 1000 : 0);
  const expiredFiredRef = useRef(false);

  const diff = endMs !== null ? endMs - nowMs : null;
  const isEnded = diff !== null && diff <= 0;

  useEffect(() => {
    expiredFiredRef.current = false;
  }, [endDate]);

  useEffect(() => {
    if (isEnded && !expiredFiredRef.current) {
      expiredFiredRef.current = true;
      onExpire?.();
    }
  }, [isEnded, onExpire]);

  if (!endDate || endMs === null) {
    return (
      <div className={`task-timer task-timer-open${className ? ` ${className}` : ''}`}>
        <Clock size={14} strokeWidth={1.75} aria-hidden="true" />
        <span>{openLabel}</span>
      </div>
    );
  }

  if (diff !== null && diff <= 0) {
    return (
      <div className={`task-timer task-timer-ended${className ? ` ${className}` : ''}`}>
        <Clock size={14} strokeWidth={1.75} aria-hidden="true" />
        <span>{endedLabel}</span>
      </div>
    );
  }

  const safeDiff = Math.max(0, diff ?? 0);
  const d = Math.floor(safeDiff / 86400000);
  const h = Math.floor((safeDiff % 86400000) / 3600000);
  const m = Math.floor((safeDiff % 3600000) / 60000);
  const s = Math.floor((safeDiff % 60000) / 1000);

  return (
    <div className={`task-timer${className ? ` ${className}` : ''}`}>
      <Clock size={14} strokeWidth={1.75} aria-hidden="true" />
      <span>
        {prefixLabel} {d > 0 ? `${d} วัน ` : ''}
        {h} ชม. {m} นาที {s} วิ
      </span>
    </div>
  );
};

import React from 'react';
import './ui-components.css';

export interface SkeletonLineProps {
  variant?: 'text' | 'title' | 'circle';
  width?: string;
  height?: string;
  className?: string;
}

export const SkeletonLine: React.FC<SkeletonLineProps> = ({
  variant = 'text',
  width,
  height,
  className = ''
}) => {
  const classes = ['ui-skeleton', `ui-skeleton-${variant}`, className]
    .filter(Boolean)
    .join(' ');
  const style: React.CSSProperties = {};
  if (width) style.width = width;
  if (height) style.height = height;

  return <div className={classes} style={style} aria-hidden="true" />;
};

export interface SkeletonCardProps {
  lines?: number;
  className?: string;
}

export const SkeletonCard: React.FC<SkeletonCardProps> = ({ lines = 3, className = '' }) => {
  const safeLines = Math.max(1, Math.min(8, lines));
  return (
    <div className={`skeleton-card${className ? ` ${className}` : ''}`} aria-hidden="true">
      {Array.from({ length: safeLines }, (_, idx) => (
        <div key={idx} className="skeleton-line" />
      ))}
    </div>
  );
};

export interface SkeletonListProps {
  count?: number;
  variant?: 'cards' | 'tasks' | 'sizes';
  label?: string;
  className?: string;
}

export const SkeletonList: React.FC<SkeletonListProps> = ({
  count = 3,
  variant = 'cards',
  label = 'กำลังโหลดข้อมูล',
  className = ''
}) => {
  const safeCount = Math.max(1, Math.min(12, count));
  const items = Array.from({ length: safeCount }, (_, i) => i);

  if (variant === 'tasks') {
    return (
      <div
        id="active-tasks-container"
        aria-busy="true"
        aria-label={label}
        className={className || undefined}
      >
        {items.map(idx => (
          <div key={idx} className="task-card-skeleton" aria-hidden="true">
            <div className="skeleton-line" style={{ width: '58%' }} />
            <div className="skeleton-line" style={{ width: '88%' }} />
            <div className="skeleton-line" style={{ width: '42%', height: '2.9375rem' }} />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'sizes') {
    return (
      <div
        className={`size-grid${className ? ` ${className}` : ''}`}
        aria-busy="true"
        aria-label={label}
      >
        {items.map(idx => (
          <div key={idx} className="size-card skeleton-size-card" aria-hidden="true">
            <div className="skeleton-line" style={{ width: '40%', height: '1.25rem' }} />
            <div className="skeleton-line" style={{ width: '55%', height: '1.75rem' }} />
            <div className="skeleton-line" style={{ width: '65%' }} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className={`data-skeleton${className ? ` ${className}` : ''}`}
      aria-busy="true"
      aria-label={label}
    >
      {items.map(idx => (
        <SkeletonCard key={idx} />
      ))}
    </div>
  );
};

export interface BusyRegionProps extends React.HTMLAttributes<HTMLDivElement> {
  busy: boolean;
  children: React.ReactNode;
}

export const BusyRegion: React.FC<BusyRegionProps> = ({
  busy,
  className = '',
  children,
  ...rest
}) => (
  <div
    className={`ui-busy-region${className ? ` ${className}` : ''}`}
    aria-busy={busy ? 'true' : 'false'}
    {...rest}
  >
    {children}
  </div>
);

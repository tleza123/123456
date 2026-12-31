import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import './ui-components.css';

export type StatusBannerVariant = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export interface StatusBannerProps {
  variant?: StatusBannerVariant;
  title?: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  role?: 'status' | 'alert';
  className?: string;
}

const DEFAULT_ICONS: Record<StatusBannerVariant, React.ReactNode> = {
  info: <Info size={18} strokeWidth={1.75} className="ui-status-banner-icon" aria-hidden="true" />,
  success: (
    <CheckCircle2 size={18} strokeWidth={1.75} className="ui-status-banner-icon" aria-hidden="true" />
  ),
  warning: (
    <AlertTriangle size={18} strokeWidth={1.75} className="ui-status-banner-icon" aria-hidden="true" />
  ),
  danger: (
    <AlertCircle size={18} strokeWidth={1.75} className="ui-status-banner-icon" aria-hidden="true" />
  ),
  neutral: <Info size={18} strokeWidth={1.75} className="ui-status-banner-icon" aria-hidden="true" />
};

export const StatusBanner: React.FC<StatusBannerProps> = ({
  variant = 'info',
  title,
  description,
  icon,
  action,
  role,
  className = ''
}) => {
  const computedRole = role || (variant === 'danger' || variant === 'warning' ? 'alert' : 'status');
  const classes = ['ui-status-banner', `is-${variant}`, className].filter(Boolean).join(' ');

  return (
    <div
      role={computedRole}
      aria-live={computedRole === 'alert' ? 'assertive' : 'polite'}
      className={classes}
    >
      <div className="ui-status-banner-main">
        {icon !== undefined ? icon : DEFAULT_ICONS[variant]}
        <div className="ui-status-banner-body">
          {title !== undefined && title !== null && (
            <div className="ui-status-banner-title">{title}</div>
          )}
          {description !== undefined && description !== null && (
            <div className="ui-status-banner-desc">{description}</div>
          )}
        </div>
      </div>
      {action && <div className="ui-status-banner-action">{action}</div>}
    </div>
  );
};

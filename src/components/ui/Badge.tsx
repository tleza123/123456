import React from 'react';
import './ui-components.css';

export type BadgeVariant = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

export interface BadgeProps {
  variant?: BadgeVariant;
  pill?: boolean;
  dot?: boolean;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  pill = false,
  dot = false,
  icon,
  children,
  className = ''
}) => {
  const classes = [
    'ui-badge',
    `ui-badge-${variant}`,
    pill ? 'is-pill' : '',
    className
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes}>
      {dot && <span className="ui-badge-dot" aria-hidden="true" />}
      {icon}
      <span>{children}</span>
    </span>
  );
};

import React from 'react';
import './ui-components.css';

export type IconButtonVariant =
  | 'default'
  | 'ghost'
  | 'primary'
  | 'accent'
  | 'danger'
  | 'danger-soft';

export type IconButtonSize = 'md' | 'lg';

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  'aria-label': string;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  loading?: boolean;
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      variant = 'default',
      size = 'md',
      loading = false,
      type = 'button',
      disabled,
      className = '',
      children,
      ...rest
    },
    ref
  ) => {
    const classes = [
      'ui-icon-btn',
      variant !== 'default' ? `ui-icon-btn-${variant}` : '',
      size === 'lg' ? 'ui-icon-btn-lg' : '',
      loading ? 'is-loading' : '',
      className
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <button
        ref={ref}
        type={type}
        disabled={Boolean(disabled || loading)}
        aria-busy={loading ? 'true' : undefined}
        className={classes}
        {...rest}
      >
        {children}
      </button>
    );
  }
);

IconButton.displayName = 'IconButton';

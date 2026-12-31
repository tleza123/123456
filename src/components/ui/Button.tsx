import React from 'react';
import { AlertCircle, Check } from 'lucide-react';
import './ui-components.css';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'danger-soft'
  | 'ghost';

export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  icon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
  feedback?: 'success' | 'error' | null;
  feedbackLabel?: string;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      block = false,
      loading = false,
      loadingLabel,
      icon,
      trailingIcon,
      feedback = null,
      feedbackLabel,
      type = 'button',
      disabled,
      className = '',
      children,
      ...rest
    },
    ref
  ) => {
    const classes = [
      'ui-btn',
      `ui-btn-${variant}`,
      `ui-btn-${size}`,
      block ? 'ui-btn-block' : '',
      loading ? 'is-loading' : '',
      !loading && feedback === 'success' ? 'is-feedback-success' : '',
      !loading && feedback === 'error' ? 'is-feedback-error' : '',
      className
    ]
      .filter(Boolean)
      .join(' ');

    const isDisabled = Boolean(disabled || loading);

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading ? 'true' : undefined}
        className={classes}
        {...rest}
      >
        {loading ? (
          <span className="ui-btn-state-in">
            <span className="ui-spinner ui-spinner-sm" aria-hidden="true" />
            <span>{loadingLabel !== undefined ? loadingLabel : children}</span>
          </span>
        ) : feedback ? (
          <span className="ui-btn-state-in">
            {feedback === 'success' ? (
              <Check size={16} strokeWidth={1.75} className="ui-check-draw" aria-hidden="true" />
            ) : (
              <AlertCircle size={16} strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{feedbackLabel !== undefined ? feedbackLabel : children}</span>
          </span>
        ) : (
          <>
            {icon}
            {children !== undefined && children !== null && typeof children === 'string' ? (
              <span>{children}</span>
            ) : (
              children
            )}
            {trailingIcon}
          </>
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';

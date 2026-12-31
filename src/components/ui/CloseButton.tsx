import React from 'react';
import { X } from 'lucide-react';
import './ui-components.css';

export interface CloseButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  onDark?: boolean;
  iconSize?: number;
}

export const CloseButton = React.forwardRef<HTMLButtonElement, CloseButtonProps>(
  (
    {
      onDark = false,
      iconSize = 18,
      type = 'button',
      'aria-label': ariaLabel = 'ปิด',
      className = '',
      ...rest
    },
    ref
  ) => {
    const classes = ['ui-close-btn', onDark ? 'ui-close-btn-on-dark' : '', className]
      .filter(Boolean)
      .join(' ');

    return (
      <button
        ref={ref}
        type={type}
        aria-label={ariaLabel}
        className={classes}
        {...rest}
      >
        <X size={iconSize} strokeWidth={1.75} aria-hidden="true" />
      </button>
    );
  }
);

CloseButton.displayName = 'CloseButton';

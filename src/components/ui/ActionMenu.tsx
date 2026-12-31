import React, { useEffect, useId, useRef, useState } from 'react';
import { MoreVertical } from 'lucide-react';
import { runtime } from '../../lib/runtime';
import './ui-components.css';

export interface ActionMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick?: () => void;
  href?: string;
  target?: string;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
}

export interface ActionMenuProps {
  items: ActionMenuItem[];
  triggerLabel?: string;
  triggerIcon?: React.ReactNode;
  iconOnly?: boolean;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

export const ActionMenu: React.FC<ActionMenuProps> = ({
  items,
  triggerLabel = 'ตัวเลือก',
  triggerIcon,
  iconOnly = false,
  align = 'right',
  size = 'sm',
  ariaLabel,
  disabled = false,
  className = ''
}) => {
  const menuId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const wrapClasses = [
    'am-wrap ui-am-wrap',
    align === 'left' ? 'am-left' : '',
    open ? 'is-open' : '',
    className
  ]
    .filter(Boolean)
    .join(' ');

  const triggerClasses = [
    'am-btn',
    size === 'sm' ? 'btn-sm' : '',
    iconOnly ? 'ui-icon-btn' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={wrapRef} className={wrapClasses}>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClasses}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={ariaLabel || triggerLabel}
        onClick={() => !disabled && setOpen(prev => !prev)}
      >
        {triggerIcon || <MoreVertical size={18} strokeWidth={1.75} aria-hidden="true" />}
        {!iconOnly && <span>{triggerLabel}</span>}
      </button>

      {open && (
        <div id={menuId} className="am-menu ui-am-menu" role="menu">
          {items.map(item => {
            const safeHref = item.href ? runtime.safeUrl(item.href, false) : '';
            return (
              <React.Fragment key={item.id}>
                {item.dividerBefore && <div className="am-divider ui-am-divider" role="separator" />}
                {safeHref ? (
                  <a
                    href={safeHref}
                    target={item.target || '_blank'}
                    rel={item.target === '_self' ? undefined : 'noopener noreferrer'}
                    role="menuitem"
                    aria-disabled={item.disabled ? 'true' : undefined}
                    className={`am-item ui-am-item${item.danger ? ' is-danger' : ''}`}
                    onClick={e => {
                      if (item.disabled) {
                        e.preventDefault();
                        return;
                      }
                      setOpen(false);
                      item.onClick?.();
                    }}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    className={`am-item ui-am-item${item.danger ? ' is-danger' : ''}`}
                    onClick={() => {
                      if (item.disabled) return;
                      setOpen(false);
                      item.onClick?.();
                    }}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import './ui-components.css';

export interface VisualSelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  preview?: React.ReactNode;
  dotColor?: string;
  disabled?: boolean;
}

export interface VisualSelectProps<T extends string = string> {
  options: VisualSelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
  mode?: 'cards' | 'dropdown';
  label?: string;
  placeholder?: string;
  id?: string;
  compact?: boolean;
  columns?: 1 | 2 | 3;
  disabled?: boolean;
  className?: string;
}

export function VisualSelect<T extends string = string>({
  options,
  value,
  onChange,
  mode = 'cards',
  label,
  placeholder = 'เลือกรายการ',
  id,
  compact = false,
  columns = 1,
  disabled = false,
  className = ''
}: VisualSelectProps<T>): React.ReactElement {
  const autoId = useId();
  const groupId = id || autoId;
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  const selectedOption = options.find(opt => opt.value === value) || null;

  useEffect(() => {
    if (mode !== 'dropdown' || !open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [mode, open]);

  if (mode === 'dropdown') {
    const wrapClasses = [
      'vp-wrap',
      compact ? 'vp-compact' : '',
      open ? 'is-open' : '',
      className
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div ref={wrapRef} id={groupId} className={wrapClasses}>
        {label && (
          <span id={`${groupId}-label`} className="ui-vselect-label">
            {label}
          </span>
        )}
        <button
          ref={triggerRef}
          type="button"
          className="vp-trigger"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby={label ? `${groupId}-label` : undefined}
          onClick={() => !disabled && setOpen(prev => !prev)}
        >
          <span className="vp-label">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          <span className="vp-right">
            {selectedOption?.dotColor && (
              <span
                className="vp-dot"
                style={{ backgroundColor: selectedOption.dotColor }}
                aria-hidden="true"
              />
            )}
            {selectedOption?.preview && (
              <span className="vp-preview">{selectedOption.preview}</span>
            )}
            <ChevronDown size={16} strokeWidth={1.75} className="vp-caret" aria-hidden="true" />
          </span>
        </button>

        {open && (
          <div className="vp-menu" role="listbox" aria-labelledby={label ? `${groupId}-label` : undefined}>
            {options.map(opt => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  className={`vp-opt${isSelected ? ' is-selected' : ''}`}
                  onClick={() => {
                    if (opt.disabled) return;
                    onChange(opt.value);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                >
                  <span>{opt.label}</span>
                  <span className="vp-right">
                    {opt.dotColor && (
                      <span
                        className="vp-dot"
                        style={{ backgroundColor: opt.dotColor }}
                        aria-hidden="true"
                      />
                    )}
                    {opt.preview && <span className="vp-preview">{opt.preview}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const enabledOptions = options.filter(o => !o.disabled);

  const handleCardKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentVal: T) => {
    if (disabled || !enabledOptions.length) return;
    let delta = 0;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') delta = 1;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') delta = -1;
    if (!delta) return;
    e.preventDefault();
    const curIdx = enabledOptions.findIndex(o => o.value === currentVal);
    const nextIdx = (curIdx + delta + enabledOptions.length) % enabledOptions.length;
    onChange(enabledOptions[nextIdx].value);
  };

  return (
    <div id={groupId} className={className}>
      {label && (
        <span id={`${groupId}-label`} className="ui-vselect-label">
          {label}
        </span>
      )}
      <div
        role="radiogroup"
        aria-labelledby={label ? `${groupId}-label` : undefined}
        className={`ui-vselect-grid${columns > 1 ? ` cols-${columns}` : ''}`}
      >
        {options.map(opt => {
          const isSelected = opt.value === value;
          const isDisabled = Boolean(disabled || opt.disabled);
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={isDisabled}
              className={`ui-vselect-card${isSelected ? ' is-selected' : ''}`}
              onClick={() => !isDisabled && onChange(opt.value)}
              onKeyDown={e => handleCardKeyDown(e, opt.value)}
            >
              <span className="ui-vselect-card-text">
                <span>{opt.label}</span>
                {opt.description && (
                  <span className="ui-vselect-card-desc">{opt.description}</span>
                )}
              </span>
              <span className="vp-right">
                {opt.dotColor && (
                  <span
                    className="vp-dot"
                    style={{ backgroundColor: opt.dotColor }}
                    aria-hidden="true"
                  />
                )}
                {opt.preview}
                {isSelected && <Check size={16} strokeWidth={1.75} aria-hidden="true" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

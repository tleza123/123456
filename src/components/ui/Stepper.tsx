import React, { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import './ui-components.css';

export interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  block?: boolean;
  id?: string;
  inputId?: string;
  ariaLabel?: string;
  decrementLabel?: string;
  incrementLabel?: string;
  allowDirectInput?: boolean;
  className?: string;
}

function clampValue(raw: number, min: number, max: number): number {
  if (!Number.isFinite(raw) || Number.isNaN(raw)) return min;
  return Math.max(min, Math.min(max, Math.trunc(raw)));
}

export const Stepper: React.FC<StepperProps> = ({
  value,
  onChange,
  min = 0,
  max = 999,
  step = 1,
  disabled = false,
  block = false,
  id,
  inputId,
  ariaLabel = 'จำนวน',
  decrementLabel = 'ลดจำนวน',
  incrementLabel = 'เพิ่มจำนวน',
  allowDirectInput = true,
  className = ''
}) => {
  const clamped = clampValue(value, min, max);
  const [draft, setDraft] = useState<string>(String(clamped));

  useEffect(() => {
    setDraft(String(clamped));
  }, [clamped]);

  const commit = (next: number) => {
    const safe = clampValue(next, min, max);
    setDraft(String(safe));
    if (safe !== value) onChange(safe);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw === '') {
      setDraft('');
      onChange(min);
      return;
    }
    const cleaned = raw.replace(/[^0-9-]/g, '');
    setDraft(cleaned);
    const parsed = parseInt(cleaned, 10);
    if (!Number.isNaN(parsed)) {
      onChange(clampValue(parsed, min, max));
    }
  };

  const handleBlur = () => {
    const parsed = parseInt(draft, 10);
    commit(Number.isNaN(parsed) ? min : parsed);
  };

  const classes = ['ui-stepper', block ? 'ui-stepper-block' : '', className]
    .filter(Boolean)
    .join(' ');

  return (
    <div id={id} className={classes} role="group" aria-label={ariaLabel}>
      <button
        type="button"
        className="ui-stepper-btn"
        aria-label={decrementLabel}
        disabled={disabled || clamped <= min}
        onClick={() => commit(clamped - step)}
      >
        <Minus size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>

      {allowDirectInput ? (
        <input
          id={inputId}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={step}
          value={draft}
          disabled={disabled}
          aria-label={ariaLabel}
          className="ui-stepper-val"
          onChange={handleInputChange}
          onBlur={handleBlur}
        />
      ) : (
        <span id={inputId} className="ui-stepper-val" aria-live="polite">
          {clamped}
        </span>
      )}

      <button
        type="button"
        className="ui-stepper-btn"
        aria-label={incrementLabel}
        disabled={disabled || clamped >= max}
        onClick={() => commit(clamped + step)}
      >
        <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
};

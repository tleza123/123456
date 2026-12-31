import React, { useId } from 'react';
import './ui-components.css';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  variant?: 'primary' | 'success';
  disabled?: boolean;
  id?: string;
  name?: string;
  'aria-label'?: string;
  className?: string;
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  label,
  variant = 'primary',
  disabled = false,
  id,
  name,
  'aria-label': ariaLabel,
  className = ''
}) => {
  const autoId = useId();
  const inputId = id || autoId;

  const classes = [
    'ui-switch',
    variant === 'success' ? 'ui-switch-success' : '',
    className
  ]
    .filter(Boolean)
    .join(' ');

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !disabled) {
      event.preventDefault();
      onChange(!checked);
    }
  };

  return (
    <label htmlFor={inputId} className={classes}>
      <input
        id={inputId}
        name={name}
        type="checkbox"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel || (typeof label === 'string' ? label : undefined)}
        checked={checked}
        disabled={disabled}
        onChange={e => onChange(e.target.checked)}
        onKeyDown={handleKeyDown}
      />
      <span className="ui-switch-track" aria-hidden="true" />
      {label !== undefined && label !== null && <span className="ui-switch-label">{label}</span>}
    </label>
  );
};

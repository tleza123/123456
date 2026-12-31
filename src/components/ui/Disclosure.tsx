import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import './ui-components.css';

export interface DisclosureProps {
  summary: React.ReactNode;
  children: React.ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  mode?: 'details' | 'button';
  id?: string;
  className?: string;
  summaryClassName?: string;
  contentClassName?: string;
}

export const Disclosure: React.FC<DisclosureProps> = ({
  summary,
  children,
  open,
  defaultOpen = false,
  onOpenChange,
  mode,
  id,
  className = '',
  summaryClassName = '',
  contentClassName = ''
}) => {
  const autoId = useId();
  const panelId = `${id || autoId}-panel`;
  const isControlled = open !== undefined;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const currentOpen = isControlled ? open : internalOpen;
  const resolvedMode = mode || (isControlled ? 'button' : 'details');

  const toggle = () => {
    const next = !currentOpen;
    if (!isControlled) setInternalOpen(next);
    onOpenChange?.(next);
  };

  if (resolvedMode === 'button') {
    return (
      <div id={id} className={className || undefined}>
        <button
          type="button"
          className={`ui-disclosure-btn${currentOpen ? ' is-open' : ''}${summaryClassName ? ` ${summaryClassName}` : ''}`}
          aria-expanded={currentOpen}
          aria-controls={panelId}
          onClick={toggle}
        >
          <span>{summary}</span>
          <ChevronDown size={18} strokeWidth={1.75} className="ui-chevron" aria-hidden="true" />
        </button>
        <div
          id={panelId}
          hidden={!currentOpen}
          className={`ui-panel-in${contentClassName ? ` ${contentClassName}` : ''}`}
        >
          {children}
        </div>
      </div>
    );
  }

  return (
    <details
      id={id}
      open={currentOpen}
      className={className || undefined}
      onToggle={e => {
        const next = (e.currentTarget as HTMLDetailsElement).open;
        if (!isControlled) setInternalOpen(next);
        onOpenChange?.(next);
      }}
    >
      <summary className={`ui-disclosure-btn${summaryClassName ? ` ${summaryClassName}` : ''}`}>
        <span>{summary}</span>
        <ChevronDown size={18} strokeWidth={1.75} className="ui-chevron" aria-hidden="true" />
      </summary>
      <div className={contentClassName || undefined}>{children}</div>
    </details>
  );
};

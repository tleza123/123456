import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';
import './ui-components.css';

export interface PagerProps {
  page: number;
  totalPages: number;
  totalItems?: number;
  onPageChange: (nextPage: number) => void;
  disabled?: boolean;
  hideOnSinglePage?: boolean;
  className?: string;
}

export const Pager: React.FC<PagerProps> = ({
  page,
  totalPages,
  totalItems,
  onPageChange,
  disabled = false,
  hideOnSinglePage = true,
  className = ''
}) => {
  const safeTotal = Math.max(1, Math.trunc(totalPages));
  const safePage = Math.max(1, Math.min(safeTotal, Math.trunc(page)));

  if (hideOnSinglePage && safeTotal <= 1) {
    return null;
  }

  return (
    <nav
      className={`pager${className ? ` ${className}` : ''}`}
      aria-label="แบ่งหน้า"
    >
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled || safePage <= 1}
        icon={<ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />}
        onClick={() => onPageChange(safePage - 1)}
      >
        ก่อนหน้า
      </Button>

      <span className="pager-info" aria-live="polite">
        หน้า {safePage} / {safeTotal}
        {totalItems !== undefined ? ` · ${totalItems.toLocaleString()} รายการ` : ''}
      </span>

      <Button
        variant="secondary"
        size="sm"
        disabled={disabled || safePage >= safeTotal}
        trailingIcon={<ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />}
        onClick={() => onPageChange(safePage + 1)}
      >
        ถัดไป
      </Button>
    </nav>
  );
};

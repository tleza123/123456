import React from 'react';
import { SkeletonList } from './Skeleton';
import './ui-components.css';

export interface DataTableColumn<T> {
  key: string;
  header: React.ReactNode;
  render: (row: T, index: number) => React.ReactNode;
  align?: 'left' | 'center' | 'right';
  numeric?: boolean;
  nowrap?: boolean;
  width?: string;
  className?: string;
  headerClassName?: string;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  emptyMessage?: string;
  emptyIcon?: React.ReactNode;
  loading?: boolean;
  skeletonCount?: number;
  caption?: string;
  stickyHeader?: boolean;
  onRowClick?: (row: T, index: number) => void;
  footer?: React.ReactNode;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyMessage = 'ยังไม่มีข้อมูล',
  emptyIcon,
  loading = false,
  skeletonCount = 3,
  caption,
  stickyHeader = false,
  onRowClick,
  footer,
  className = ''
}: DataTableProps<T>): React.ReactElement {
  if (loading && rows.length === 0) {
    return <SkeletonList count={skeletonCount} variant="cards" label="กำลังโหลดตารางข้อมูล" />;
  }

  if (!loading && rows.length === 0) {
    return (
      <div className={`empty-state-box${className ? ` ${className}` : ''}`}>
        {emptyIcon && <div style={{ marginBottom: '0.5rem' }}>{emptyIcon}</div>}
        <div>{emptyMessage}</div>
      </div>
    );
  }

  return (
    <div className={`data-table-container ui-table-wrap${className ? ` ${className}` : ''}`}>
      <table className={`data-table ui-data-table${stickyHeader ? ' is-sticky' : ''}`}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map(col => {
              const thClasses = [
                col.numeric || col.align === 'right' ? 'ui-table-num' : '',
                col.align === 'center' ? 'ui-table-center' : '',
                col.nowrap ? 'ui-table-nowrap' : '',
                col.headerClassName || ''
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <th
                  key={col.key}
                  scope="col"
                  className={thClasses || undefined}
                  style={col.width ? { width: col.width } : undefined}
                >
                  {col.header}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr
              key={rowKey(row, rowIndex)}
              className={onRowClick ? 'is-clickable' : undefined}
              onClick={onRowClick ? () => onRowClick(row, rowIndex) : undefined}
            >
              {columns.map(col => {
                const tdClasses = [
                  col.numeric || col.align === 'right' ? 'ui-table-num' : '',
                  col.align === 'center' ? 'ui-table-center' : '',
                  col.nowrap ? 'ui-table-nowrap' : '',
                  col.className || ''
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <td key={col.key} className={tdClasses || undefined}>
                    {col.render(row, rowIndex)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {footer}
    </div>
  );
}

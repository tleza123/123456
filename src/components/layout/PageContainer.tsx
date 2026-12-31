import React from 'react';
import '../ui/ui-components.css';

export interface PageContainerProps {
  children: React.ReactNode;
  reading?: boolean;
  id?: string;
  skipToContent?: boolean;
  className?: string;
}

export const PageContainer: React.FC<PageContainerProps> = ({
  children,
  reading = false,
  id = 'main-container',
  skipToContent = true,
  className = ''
}) => {
  const classes = [
    'container safe-area-pb',
    reading ? 'container-reading' : '',
    className
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      {skipToContent && (
        <a href="#main-content" className="sr-only skip-to-content">
          ข้ามไปยังเนื้อหาหลัก
        </a>
      )}
      <main id={id} className={classes}>
        <div id="main-content" tabIndex={-1} className="section active">
          {children}
        </div>
      </main>
    </>
  );
};

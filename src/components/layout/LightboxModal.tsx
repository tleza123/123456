import React, { useEffect, useRef } from 'react';
import { useLightbox } from '../../contexts/LightboxContext';
import { CloseButton } from '../ui/CloseButton';
import '../ui/ui-components.css';

export const LightboxModal: React.FC = () => {
  const { isOpen, imageUrl, title, closeLightbox } = useLightbox();
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusTimer = requestAnimationFrame(() => {
      closeBtnRef.current?.focus({ preventScroll: true });
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeLightbox();
        return;
      }
      if (e.key === 'Tab' && overlayRef.current) {
        const focusables = Array.from(
          overlayRef.current.querySelectorAll<HTMLElement>(
            'button, a[href], input, select, textarea, [tabindex="0"]'
          )
        ).filter(el => !(el as HTMLButtonElement).disabled);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected) {
        prev.focus({ preventScroll: true });
      }
    };
  }, [isOpen, closeLightbox]);

  if (!isOpen || !imageUrl) return null;

  return (
    <div
      ref={overlayRef}
      id="lightboxOverlay"
      className="lightbox-overlay"
      style={{ display: 'flex' }}
      role="dialog"
      aria-modal="true"
      aria-label={title || 'ภาพขยาย'}
      tabIndex={-1}
      onClick={closeLightbox}
    >
      <CloseButton
        ref={closeBtnRef}
        onDark
        className="lightbox-close-btn"
        aria-label="ปิดภาพขยาย"
        onClick={closeLightbox}
      />
      <div className="lightbox-inner" onClick={e => e.stopPropagation()}>
        <img
          id="lightboxImage"
          src={imageUrl}
          alt={title || 'ภาพขยาย'}
          className="lightbox-content"
          style={{ height: 'auto', maxWidth: '100%', objectFit: 'contain' }}
        />
        {title && title !== 'ภาพขยาย' && <p className="lightbox-caption">{title}</p>}
      </div>
    </div>
  );
};

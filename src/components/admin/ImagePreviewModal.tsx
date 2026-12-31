import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { runtime } from '../../lib/runtime';
import type { SlipEntry } from '../../types/booking';
import { CloseButton } from '../ui/CloseButton';

export interface ImagePreviewState {
  open: boolean;
  title: string;
  imageUrl?: string;
  slips?: SlipEntry[];
  fallbackTransferDateTime?: string;
}

export interface ImagePreviewModalProps {
  preview: ImagePreviewState;
  onClose: () => void;
}

export const ImagePreviewModal: React.FC<ImagePreviewModalProps> = ({ preview, onClose }) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (preview.open) {
      setSelectedIndex(0);
    }
  }, [preview.open, preview.title, preview.imageUrl, preview.slips]);

  useEffect(() => {
    if (!preview.open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const rafId = requestAnimationFrame(() => {
      closeBtnRef.current?.focus({ preventScroll: true });
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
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
        if (e.shiftKey && (document.activeElement === first || document.activeElement === overlayRef.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (document.activeElement === last || document.activeElement === overlayRef.current)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', handleKeyDown);
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected) {
        prev.focus({ preventScroll: true });
      }
    };
  }, [preview.open, onClose]);

  if (!preview.open) return null;

  const slips = Array.isArray(preview.slips) ? preview.slips : [];
  const hasSlips = slips.length > 0;
  const activeSlip = hasSlips ? slips[selectedIndex] || slips[0] : null;
  const rawImageUrl = hasSlips
    ? activeSlip?.imageUrl || activeSlip?.fileUrl || activeSlip?.url || ''
    : preview.imageUrl || '';
  const rawLinkUrl = hasSlips
    ? activeSlip?.fileUrl || activeSlip?.imageUrl || activeSlip?.url || ''
    : preview.imageUrl || '';
  const safeImageUrl = runtime.safeUrl(rawImageUrl, true);
  const safeLinkUrl = runtime.safeUrl(rawLinkUrl, true);
  const showExternalLink = Boolean(safeLinkUrl && !safeLinkUrl.startsWith('data:'));

  const slipWidth =
    activeSlip?.width && Number.isFinite(Number(activeSlip.width)) && Number(activeSlip.width) > 0
      ? Math.round(Number(activeSlip.width))
      : undefined;
  const slipHeight =
    activeSlip?.height && Number.isFinite(Number(activeSlip.height)) && Number(activeSlip.height) > 0
      ? Math.round(Number(activeSlip.height))
      : undefined;

  return (
    <div
      ref={overlayRef}
      id="imagePreviewModal"
      className="modal-overlay"
      style={{ display: 'flex' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="imageModalTitle"
      tabIndex={-1}
      onClick={onClose}
    >
      <div className="modal-content" onClick={e => e.stopPropagation()}>
        <div className="ui-dialog-header">
          <h2 id="imageModalTitle" className="ui-dialog-title">
            {preview.title || 'ดูรูปภาพ'}
          </h2>
          <CloseButton ref={closeBtnRef} aria-label="ปิด" title="ปิด" onClick={onClose} />
        </div>

        <div id="imageModalBody" style={{ textAlign: 'center' }}>
          {hasSlips && (
            <select
              aria-label="เลือกสลิป"
              value={String(selectedIndex)}
              onChange={e => setSelectedIndex(Number(e.target.value) || 0)}
            >
              {slips.map((_, idx) => (
                <option key={idx} value={String(idx)}>
                  {`สลิป ${idx + 1} / ${slips.length}`}
                </option>
              ))}
            </select>
          )}

          <div className="admin-slip-preview">
            {hasSlips && (
              <p className="admin-muted-text" style={{ margin: 0 }}>
                {activeSlip?.transferDateTime ||
                  activeSlip?.transferTime ||
                  preview.fallbackTransferDateTime ||
                  'ไม่มีเวลาโอนที่บันทึกไว้'}
              </p>
            )}

            {safeImageUrl ? (
              <img
                src={safeImageUrl}
                width={slipWidth}
                height={slipHeight}
                loading="lazy"
                decoding="async"
                alt={hasSlips ? 'สลิปชำระเงิน' : preview.title || 'รูปภาพ'}
                style={{ height: 'auto', maxWidth: '100%', objectFit: 'contain' }}
              />
            ) : (
              <div className="admin-empty-state">ไม่สามารถแสดงรูปภาพนี้ได้</div>
            )}

            {showExternalLink && (
              <a
                href={safeLinkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ui-btn ui-btn-primary ui-btn-sm"
              >
                <ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>เปิดรูปขนาดเต็ม</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

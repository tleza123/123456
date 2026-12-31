import React, { useEffect, useRef } from 'react';
import {
  BarChart3,
  Bell,
  Code2,
  FileText,
  HelpCircle,
  Link2,
  MapPin,
  MessageSquare,
  ShoppingBag,
  Ticket
} from 'lucide-react';
import type { ActivityType } from '../../types/activity';
import { CloseButton } from '../ui/CloseButton';

export interface ActivityTypeDialogProps {
  open: boolean;
  onClose: () => void;
  onChoose: (type: ActivityType) => void;
}

const CHOICES: Array<{
  type: ActivityType;
  title: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    type: 'announcement',
    title: 'ประกาศ',
    desc: 'ข่าวสารและกำหนดการ',
    icon: <Bell size={18} strokeWidth={1.75} />
  },
  {
    type: 'poll',
    title: 'โหวต',
    desc: 'ตัวเลือกและรูปประกอบ',
    icon: <BarChart3 size={18} strokeWidth={1.75} />
  },
  {
    type: 'form',
    title: 'แบบฟอร์ม',
    desc: 'คำถามและรับสมัคร',
    icon: <FileText size={18} strokeWidth={1.75} />
  },
  {
    type: 'inquiry',
    title: 'สอบถาม',
    desc: 'รับคำถามและข้อเสนอแนะ',
    icon: <HelpCircle size={18} strokeWidth={1.75} />
  },
  {
    type: 'comment',
    title: 'พูดคุย',
    desc: 'ความคิดเห็นและรูปภาพ',
    icon: <MessageSquare size={18} strokeWidth={1.75} />
  },
  {
    type: 'product',
    title: 'เพิ่มการขายสินค้า',
    desc: 'ราคา แบบ สี และไซส์',
    icon: <ShoppingBag size={18} strokeWidth={1.75} />
  },
  {
    type: 'checkin',
    title: 'เช็คชื่อ',
    desc: 'พิกัด รัศมี และเวลา',
    icon: <MapPin size={18} strokeWidth={1.75} />
  },
  {
    type: 'registration',
    title: 'ลงทะเบียน',
    desc: 'รันเลขที่นั่งและเช็คอิน',
    icon: <Ticket size={18} strokeWidth={1.75} />
  },
  {
    type: 'link',
    title: 'ลิงก์',
    desc: 'เว็บไซต์หรือแบบฟอร์มภายนอก',
    icon: <Link2 size={18} strokeWidth={1.75} />
  },
  {
    type: 'html',
    title: 'HTML',
    desc: 'เนื้อหากำหนดเอง',
    icon: <Code2 size={18} strokeWidth={1.75} />
  }
];

export const ActivityTypeDialog: React.FC<ActivityTypeDialogProps> = ({
  open,
  onClose,
  onChoose
}) => {
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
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
      cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', handleKeyDown);
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected) {
        prev.focus({ preventScroll: true });
      }
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={overlayRef}
      id="activityTypeDialog"
      className="activity-type-overlay"
      style={{ display: 'flex' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="activityTypeTitle"
      tabIndex={-1}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="activity-type-panel" onClick={e => e.stopPropagation()}>
        <div className="ui-dialog-header">
          <h2 id="activityTypeTitle" className="ui-dialog-title">
            เพิ่มกิจกรรม
          </h2>
          <CloseButton ref={closeBtnRef} aria-label="ปิด" title="ปิด" onClick={onClose} />
        </div>
        <div className="activity-type-grid">
          {CHOICES.map(choice => (
            <button
              key={choice.type}
              type="button"
              data-activity-type={choice.type}
              onClick={() => onChoose(choice.type)}
            >
              <span className="activity-type-text">
                <strong>{choice.title}</strong>
                <span>{choice.desc}</span>
              </span>
              <span className="activity-type-icon" aria-hidden="true">
                {choice.icon}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

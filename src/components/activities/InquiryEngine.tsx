import React, { useMemo, useRef, useState } from 'react';
import { Check, MessageSquare, Send } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { runtime } from '../../lib/runtime';
import { time } from '../../lib/time';
import { submitDirectInquiry } from '../../services/activityService';
import { isActivityOpenNow, isTimeGatedActivity } from '../../services/configService';
import type { Activity } from '../../types/activity';
import { CountdownTimer } from '../common/CountdownTimer';
import { SafeImage } from '../common/SafeImage';
import { Button } from '../ui/Button';

export interface InquiryEngineProps {
  task: Activity;
}

const DEFAULT_INQUIRY_TOPICS = [
  { value: 'เสื้อช็อปและการชำระเงิน', label: 'การจองเสื้อช็อปและการชำระเงิน' },
  { value: 'กิจกรรมและโพลล์', label: 'กิจกรรมและโพลล์' },
  { value: 'ปัญหาการใช้งานระบบ', label: 'ปัญหาการใช้งานระบบ' },
  { value: 'ข้อเสนอแนะทั่วไป', label: 'ข้อเสนอแนะและอื่นๆ' }
];

function parseTopics(raw: unknown): Array<{ value: string; label: string }> {
  const list = Array.isArray(raw)
    ? raw.map(item => String(item || '').trim()).filter(Boolean)
    : typeof raw === 'string'
      ? raw
          .split(/\r?\n|,/)
          .map(item => item.trim())
          .filter(Boolean)
      : [];
  if (!list.length) return DEFAULT_INQUIRY_TOPICS;
  return list.map(label => ({ value: label, label }));
}

export const InquiryEngine: React.FC<InquiryEngineProps> = ({ task }) => {
  const { studentId, studentName } = useAuth();
  const topics = useMemo(() => parseTopics(task.inquiryTopics), [task.inquiryTopics]);

  const [topic, setTopic] = useState(topics[0].value);
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;

  const selectedTopic = topics.some(t => t.value === topic) ? topic : topics[0].value;

  const handleSubmitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    const identity = studentId;
    if (!identity) return;
    setFeedback(null);

    const cleanMsg = message.trim();
    const cleanContact = contact.trim();
    if (!cleanMsg || !cleanContact) {
      setFeedback({ type: 'err', text: 'กรุณากรอกข้อความและช่องทางติดต่อกลับ' });
      return;
    }
    if (navigator.onLine === false) {
      setFeedback({ type: 'err', text: 'ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่' });
      return;
    }

    const lockKey = `student:write:submitInquiry:${identity}:${task.id}`;
    if (!runtime.lock(lockKey)) return;
    setSubmitting(true);

    try {
      if (isTimeGatedActivity(task)) {
        await time.sync();
        if (studentIdRef.current !== identity) return;
        if (!isActivityOpenNow(task)) {
          setFeedback({ type: 'err', text: 'กิจกรรมนี้ปิดรับแล้ว' });
          return;
        }
      }

      await submitDirectInquiry({
        studentId: identity,
        studentName,
        topic: selectedTopic,
        message: cleanMsg,
        contact: cleanContact
      });
      if (studentIdRef.current !== identity) return;
      setMessage('');
      setContact('');
      setFeedback({ type: 'ok', text: 'ส่งข้อความสอบถามแล้ว' });
    } catch (err) {
      if (studentIdRef.current === identity) {
        setFeedback({
          type: 'err',
          text: `ส่งข้อความไม่สำเร็จ: ${err instanceof Error ? err.message : 'กรุณาลองใหม่'}`
        });
      }
    } finally {
      runtime.unlock(lockKey);
      setSubmitting(false);
    }
  };

  return (
    <div id={`dynamic-${task.id}`} className="section active">
      {task.imageUrl && (
        <SafeImage
          src={task.imageUrl}
          width={task.imageWidth}
          height={task.imageHeight}
          alt={runtime.stripEmojis(task.title)}
          lightbox
          className="activity-cover-img"
        />
      )}

      <div className="page-header">
        <h1>{runtime.stripEmojis(task.title || 'ส่งข้อความสอบถาม')}</h1>
        {task.desc && <p className="page-subtitle">{runtime.stripEmojis(task.desc)}</p>}
      </div>

      <CountdownTimer endDate={task.endDate} />

      <div className="inquiry-box">
        <h2 className="section-subhead">
          <MessageSquare size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>ส่งข้อความสอบถาม</span>
        </h2>

        <form id="inquiryForm" onSubmit={handleSubmitInquiry}>
          <div className="form-group-dynamic">
            <label htmlFor="inquiryTopic">
              หัวข้อ <span className="required-mark">*</span>
            </label>
            <select
              id="inquiryTopic"
              required
              value={selectedTopic}
              disabled={submitting}
              onChange={e => setTopic(e.target.value)}
            >
              {topics.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group-dynamic">
            <label htmlFor="inquiryMessage">
              ข้อความ <span className="required-mark">*</span>
            </label>
            <textarea
              id="inquiryMessage"
              placeholder="พิมพ์ข้อความ"
              required
              style={{ minHeight: '6.25rem' }}
              value={message}
              disabled={submitting}
              onChange={e => setMessage(e.target.value)}
            />
          </div>

          <div className="form-group-dynamic">
            <label htmlFor="inquiryContact">
              ช่องทางติดต่อกลับ <span className="required-mark">*</span>
            </label>
            <input
              type="text"
              id="inquiryContact"
              placeholder="เบอร์โทร หรือ Line ID"
              required
              value={contact}
              disabled={submitting}
              onChange={e => setContact(e.target.value)}
            />
          </div>

          <Button
            id="btnSubmitInquiry"
            type="submit"
            variant="success"
            block
            loading={submitting}
            loadingLabel="กำลังส่ง..."
            icon={<Send size={16} strokeWidth={1.75} aria-hidden="true" />}
          >
            ส่งคำถาม
          </Button>

          <div id="inquiryMsg" className="form-feedback-msg" role="status" aria-live="polite">
            {feedback && (
              <span className={feedback.type === 'ok' ? 'activity-inline-ok' : 'activity-inline-err'}>
                {feedback.type === 'ok' && <Check size={14} strokeWidth={1.75} aria-hidden="true" />}
                <span>{feedback.text}</span>
              </span>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

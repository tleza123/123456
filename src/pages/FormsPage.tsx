import React, { useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, FileText, MessageSquare, Send } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageContainer } from '../components/layout/PageContainer';
import { TopBar } from '../components/layout/TopBar';
import { Button } from '../components/ui/Button';
import { SkeletonList } from '../components/ui/Skeleton';
import { useAuth } from '../contexts/AuthContext';
import { useConfig } from '../contexts/ConfigContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { runtime } from '../lib/runtime';
import { submitDirectInquiry } from '../services/activityService';
import { activityIsOpen } from '../services/configService';

const INQUIRY_TOPICS = [
  { value: 'เสื้อช็อปและการชำระเงิน', label: 'การจองเสื้อช็อปและการชำระเงิน' },
  { value: 'กิจกรรมและโพลล์', label: 'กิจกรรมและโพลล์' },
  { value: 'ปัญหาการใช้งานระบบ', label: 'ปัญหาการใช้งานระบบ' },
  { value: 'ข้อเสนอแนะทั่วไป', label: 'ข้อเสนอแนะและอื่นๆ' }
];

export const FormsPage: React.FC = () => {
  const { studentId, studentName } = useAuth();
  const { allTasks, loading } = useConfig();
  const navigate = useNavigate();

  useDocumentTitle('แบบฟอร์มและการสอบถาม');

  const [topic, setTopic] = useState(INQUIRY_TOPICS[0].value);
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;

  const formTasks = useMemo(
    () => allTasks.filter(t => t.type === 'form' && activityIsOpen(t)),
    [allTasks]
  );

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

    const lockKey = `student:write:submitInquiry:${identity}`;
    if (!runtime.lock(lockKey)) return;
    setSubmitting(true);

    try {
      await submitDirectInquiry({
        studentId: identity,
        studentName,
        topic,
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
    <PageContainer reading>
      <TopBar showBack backTo="/" />

      <div id="forms-section" className="section active">
        <div className="page-header">
          <h1>แบบฟอร์มและการสอบถาม</h1>
        </div>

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
                value={topic}
                disabled={submitting}
                onChange={e => setTopic(e.target.value)}
              >
                {INQUIRY_TOPICS.map(opt => (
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

        <div className="forms-list-header">
          <h2>แบบสอบถามที่เปิดรับ</h2>
        </div>

        {loading && allTasks.length === 0 ? (
          <SkeletonList variant="tasks" count={2} label="กำลังโหลดแบบสอบถาม" />
        ) : formTasks.length === 0 ? (
          <div id="active-forms-list-container">
            <div className="empty-state-box">ยังไม่มีแบบสอบถามที่เปิดรับในขณะนี้</div>
          </div>
        ) : (
          <div id="active-forms-list-container" className="ui-stagger">
            {formTasks.map(f => (
              <div key={f.id} className="task-card">
                <div>
                  <div className="task-title">
                    <span className="task-card-title-group">
                      <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
                      <span>{runtime.stripEmojis(f.title)}</span>
                    </span>
                    <span className="task-type-tag">แบบสอบถาม</span>
                  </div>
                  {f.desc && (
                    <div className="task-desc">{runtime.stripEmojis(f.desc)}</div>
                  )}
                </div>
                <Button
                  variant="success"
                  block
                  className="task-btn"
                  trailingIcon={<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />}
                  onClick={() => navigate(`/activities/${encodeURIComponent(f.id)}`)}
                >
                  ทำแบบสอบถาม
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </PageContainer>
  );
};

export default FormsPage;

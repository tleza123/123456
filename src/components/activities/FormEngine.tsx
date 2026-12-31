import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Edit3,
  Send,
  Trash2
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useConfig } from '../../contexts/ConfigContext';
import { formEngine } from '../../lib/formEngine';
import { runtime } from '../../lib/runtime';
import { formatBangkokNow, time } from '../../lib/time';
import {
  loadStudentFormSubmissions,
  submitFormResponse
} from '../../services/activityService';
import { isActivityOpenNow } from '../../services/configService';
import { syncRowToMasterSheet } from '../../services/sheetsService';
import type { Activity } from '../../types/activity';
import type { FormAnswersMap, FormQuestion } from '../../types/form';
import { CountdownTimer } from '../common/CountdownTimer';
import { SafeImage } from '../common/SafeImage';
import { Button } from '../ui/Button';

export interface FormEngineProps {
  task: Activity;
}

function getFormMaxResponses(task: Activity): number {
  if (
    task.formMaxResponsesPerStudent === undefined ||
    task.formMaxResponsesPerStudent === null ||
    task.formMaxResponsesPerStudent === ''
  ) {
    return 0;
  }
  const parsed = parseInt(String(task.formMaxResponsesPerStudent), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export const FormEngine: React.FC<FormEngineProps> = ({ task }) => {
  const { studentId, studentName } = useAuth();
  const { appConfig } = useConfig();

  const sections = useMemo(
    () => formEngine.splitSections(task.formQuestions || task.questions || []),
    [task.formQuestions, task.questions]
  );
  const allFlatQuestions = useMemo(
    () => sections.flatMap(s => s.questions),
    [sections]
  );
  const maxResponses = useMemo(() => getFormMaxResponses(task), [task]);

  const [currentSectionIdx, setCurrentSectionIdx] = useState(0);
  const [historyStack, setHistoryStack] = useState<number[]>([]);
  const [answers, setAnswers] = useState<FormAnswersMap>({});
  const [priorDocs, setPriorDocs] = useState<Array<{ id: string; data: Record<string, unknown> }>>([]);
  const [editingDocId, setEditingDocId] = useState('');
  const [quotaReached, setQuotaReached] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [formMsg, setFormMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [imgStatus, setImgStatus] = useState<Record<string, { type: 'ok' | 'warn' | 'err'; text: string }>>({});

  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;
  const photoGenRef = useRef<Record<string, number>>({});
  const initGenRef = useRef(0);

  useEffect(() => {
    setCurrentSectionIdx(0);
    setHistoryStack([]);
    setAnswers({});
    setPriorDocs([]);
    setEditingDocId('');
    setQuotaReached(false);
    setCompleted(false);
    setFormMsg(null);
    setImgStatus({});
  }, [task.id, studentId]);

  useEffect(() => {
    if (!studentId || !task.id) return;
    if (maxResponses === 0 && task.formAllowEditResponse !== true) return;
    const identity = studentId;
    const gen = ++initGenRef.current;

    void loadStudentFormSubmissions(task.id, identity)
      .then(docs => {
        if (studentIdRef.current !== identity || initGenRef.current !== gen) return;
        setPriorDocs(docs);
        if (maxResponses > 0 && docs.length >= maxResponses) {
          setQuotaReached(true);
        }
      })
      .catch(() => {
        // Ignore prior read errors
      });
  }, [maxResponses, studentId, task.formAllowEditResponse, task.id]);

  const setAnswer = (qId: string, value: unknown) => {
    setCompleted(false);
    setFormMsg(null);
    setAnswers(prev => ({ ...prev, [qId]: value }));
  };

  const setOtherAnswer = (qId: string, text: string, mode: 'radio' | 'checkbox') => {
    setCompleted(false);
    setFormMsg(null);
    setAnswers(prev => {
      const next: FormAnswersMap = { ...prev, [`${qId}__other`]: text };
      if (text.trim()) {
        if (mode === 'radio') {
          next[qId] = '__other__';
        } else {
          const arr = Array.isArray(prev[qId]) ? [...(prev[qId] as string[])] : [];
          if (!arr.includes('__other__')) arr.push('__other__');
          next[qId] = arr;
        }
      }
      return next;
    });
  };

  const toggleCheckbox = (qId: string, optValue: string, checked: boolean) => {
    setCompleted(false);
    setFormMsg(null);
    setAnswers(prev => {
      const arr = Array.isArray(prev[qId]) ? [...(prev[qId] as string[])] : [];
      const idx = arr.indexOf(optValue);
      if (checked && idx === -1) arr.push(optValue);
      else if (!checked && idx !== -1) arr.splice(idx, 1);
      return { ...prev, [qId]: arr };
    });
  };

  const handleImageSelect = async (qId: string, file: File | null) => {
    const identity = studentId;
    if (!identity || !file) return;
    const gen = (photoGenRef.current[qId] = (photoGenRef.current[qId] || 0) + 1);
    const fileType = String(file.type || '').toLowerCase();
    const fileName = String(file.name || '');
    const allowed =
      /^image\/(jpeg|jpg|png|webp|heic|heif)$/.test(fileType) ||
      (!fileType && /\.(jpe?g|png|webp|heic|heif)$/i.test(fileName));
    if (!allowed) {
      setAnswer(qId, '');
      setImgStatus(prev => ({
        ...prev,
        [qId]: { type: 'err', text: 'รองรับเฉพาะไฟล์ JPEG, PNG, WebP หรือ HEIC' }
      }));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setAnswer(qId, '');
      setImgStatus(prev => ({
        ...prev,
        [qId]: { type: 'err', text: 'ขนาดไฟล์ต้องไม่เกิน 12 MB' }
      }));
      return;
    }

    setImgStatus(prev => ({ ...prev, [qId]: { type: 'warn', text: 'กำลังเตรียมรูป...' } }));
    try {
      const compressed = await runtime.compress(file, 800, 0.7);
      if (studentIdRef.current !== identity || photoGenRef.current[qId] !== gen) return;
      setAnswer(qId, compressed.dataUrl);
      setImgStatus(prev => ({ ...prev, [qId]: { type: 'ok', text: 'แนบรูปแล้ว' } }));
    } catch {
      if (studentIdRef.current !== identity || photoGenRef.current[qId] !== gen) return;
      setAnswer(qId, '');
      setImgStatus(prev => ({
        ...prev,
        [qId]: {
          type: 'err',
          text: 'ไม่สามารถอ่านไฟล์ภาพนี้ได้ หากเป็น HEIC กรุณาแปลงเป็น JPG แล้วลองใหม่'
        }
      }));
    }
  };

  const clearFormImage = (qId: string) => {
    photoGenRef.current[qId] = (photoGenRef.current[qId] || 0) + 1;
    setAnswer(qId, '');
    setImgStatus(prev => {
      const next = { ...prev };
      delete next[qId];
      return next;
    });
  };

  const startEditResponse = () => {
    if (!priorDocs.length) return;
    const latest = priorDocs[0];
    const nextAnswers: FormAnswersMap = {};
    const d = latest.data;
    if (d.formAnswersById && typeof d.formAnswersById === 'object' && !Array.isArray(d.formAnswersById)) {
      const byId = d.formAnswersById as Record<string, unknown>;
      Object.keys(byId).forEach(k => {
        const v = byId[k];
        nextAnswers[k] = Array.isArray(v) ? [...v] : v;
      });
    } else if (d.formData && typeof d.formData === 'object' && !Array.isArray(d.formData)) {
      const fd = d.formData as Record<string, unknown>;
      allFlatQuestions.forEach((q, idx) => {
        const key = q.label || `คำถามที่ ${idx + 1}`;
        if (fd[key] !== undefined && fd[key] !== '-') {
          nextAnswers[q.id] = fd[key];
        }
      });
    }
    setEditingDocId(latest.id);
    setAnswers(nextAnswers);
    setCurrentSectionIdx(0);
    setHistoryStack([]);
    setQuotaReached(false);
    setCompleted(false);
    setFormMsg(null);
  };

  const currentSec = sections[currentSectionIdx] || { id: 'sec_0', title: '', description: '', questions: [] };
  const totalSections = sections.length;

  let qOffset = 0;
  for (let s = 0; s < currentSectionIdx; s++) {
    qOffset += (sections[s]?.questions || []).length;
  }

  const submitAll = async () => {
    const identity = studentId;
    if (!identity || completed) return;
    const check = formEngine.validateSection(currentSec.questions, answers);
    if (!check.ok) {
      setFormMsg({ type: 'err', text: check.message || 'กรุณาตอบคำถามให้ครบ' });
      return;
    }
    if (navigator.onLine === false) {
      setFormMsg({ type: 'err', text: 'ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่' });
      return;
    }

    const lockKey = `student:write:handleDynamicFormSubmit:${identity}:${task.id}`;
    if (!runtime.lock(lockKey)) return;
    setSubmitting(true);
    setFormMsg(null);

    try {
      await time.sync();
      if (studentIdRef.current !== identity) return;
      if (!isActivityOpenNow(task)) {
        setFormMsg({ type: 'err', text: 'กิจกรรมนี้ปิดรับแล้ว' });
        return;
      }

      if (maxResponses > 0 && !editingDocId) {
        const liveDocs = await loadStudentFormSubmissions(task.id, identity);
        if (studentIdRef.current !== identity) return;
        setPriorDocs(liveDocs);
        if (liveDocs.length >= maxResponses) {
          setQuotaReached(true);
          return;
        }
      }

      const answersByLabel: Record<string, unknown> = {};
      const sheetHeaders = ['รหัสนักศึกษา', 'ชื่อนักศึกษา', 'เวลาส่ง'];
      const submittedAt = formatBangkokNow(time.now());
      const sheetValues: unknown[] = [identity, studentName || '', submittedAt];

      allFlatQuestions.forEach((q, idx) => {
        const labelKey = q.label || `คำถามที่ ${idx + 1}`;
        const raw = answers[q.id];
        const otherText = String(answers[`${q.id}__other`] || '').trim();
        let savedVal: unknown;
        if (q.type === 'checkbox') {
          const arr = Array.isArray(raw)
            ? raw.map(item => (item === '__other__' ? otherText : String(item))).filter(Boolean)
            : [];
          savedVal = arr.length ? arr : '-';
        } else if (q.type === 'radio') {
          savedVal = raw === '__other__' ? otherText || '-' : raw || '-';
        } else if (q.type === 'image_upload') {
          savedVal = typeof raw === 'string' && raw ? raw : '-';
        } else {
          savedVal = raw !== undefined && raw !== null && String(raw).trim() !== '' ? String(raw) : '-';
        }
        answersByLabel[labelKey] = savedVal;
        sheetHeaders.push(labelKey);
        sheetValues.push(savedVal === '-' ? '' : formEngine.formatAnswer(q, savedVal));
      });

      const { docId, payload } = await submitFormResponse({
        task,
        studentId: identity,
        studentName,
        answersByLabel,
        formAnswersById: answers,
        submittedAt,
        editingDocId: editingDocId || undefined,
        maxResponses,
        getCurrentStudentId: () => studentIdRef.current
      });
      if (studentIdRef.current !== identity) return;

      const formRowKey = maxResponses === 1 ? identity : '';
      syncRowToMasterSheet(appConfig, task, formRowKey, sheetHeaders, sheetValues);

      const nextPrior = editingDocId
        ? priorDocs.map((d, i) => (i === 0 && d.id === docId ? { id: docId, data: payload } : d))
        : [{ id: docId, data: payload }, ...priorDocs];
      setPriorDocs(nextPrior);
      setEditingDocId('');

      if (maxResponses > 0 && nextPrior.length >= maxResponses) {
        setQuotaReached(true);
        return;
      }

      const confirmMsg = String(task.formConfirmationMsg || '').trim() || 'บันทึกคำตอบแล้ว';
      setCompleted(true);
      setFormMsg({ type: 'ok', text: runtime.stripEmojis(confirmMsg) });
      setAnswers({});
      setCurrentSectionIdx(0);
      setHistoryStack([]);
      setImgStatus({});
    } catch (err) {
      if (studentIdRef.current !== identity) return;
      const msg = err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ';
      if (msg === 'identity') return;
      if (msg === 'quota_exceeded') {
        const refreshed = await loadStudentFormSubmissions(task.id, identity).catch(() => []);
        setPriorDocs(refreshed);
        setQuotaReached(true);
        return;
      }
      setFormMsg({ type: 'err', text: `เกิดข้อผิดพลาด: ${msg}` });
    } finally {
      runtime.unlock(lockKey);
      setSubmitting(false);
    }
  };

  const handleNextSection = () => {
    const check = formEngine.validateSection(currentSec.questions, answers);
    if (!check.ok) {
      setFormMsg({ type: 'err', text: check.message || 'กรุณาตอบคำถามให้ครบ' });
      return;
    }
    const nextIdx = formEngine.nextSectionIndex(sections, currentSectionIdx, answers);
    if (nextIdx === -1) {
      void submitAll();
      return;
    }
    setHistoryStack(prev => [...prev, currentSectionIdx]);
    setCurrentSectionIdx(nextIdx);
    setFormMsg(null);
  };

  const handlePrevSection = () => {
    if (!historyStack.length) return;
    const prevIdx = historyStack[historyStack.length - 1];
    setHistoryStack(prev => prev.slice(0, -1));
    setCurrentSectionIdx(prevIdx);
    setFormMsg(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLastSection) {
      handleNextSection();
      return;
    }
    void submitAll();
  };

  const renderQuestion = (q: FormQuestion, displayNum: number) => {
    const fieldName = `fq_${q.id}`;
    const val = answers[q.id];
    const otherVal = String(answers[`${q.id}__other`] || '');
    const hasSingleControl =
      ['text', 'textarea', 'number', 'date', 'time', 'select'].includes(q.type) ||
      !['textarea', 'number', 'date', 'time', 'select', 'radio', 'checkbox', 'scale', 'image_upload', 'section'].includes(q.type);
    const cleanLabel = runtime.stripEmojis(q.label || '');

    return (
      <div key={q.id} className="form-group-dynamic gform-question" data-qid={q.id}>
        <label className="gform-q-label" htmlFor={hasSingleControl ? fieldName : undefined}>
          {displayNum}. {cleanLabel}
          {q.required && <span className="required-mark"> *</span>}
        </label>
        {q.description && <p className="gform-q-desc">{runtime.stripEmojis(q.description)}</p>}
        {q.imageUrl && (
          <SafeImage
            src={q.imageUrl}
            alt="ภาพประกอบคำถาม"
            lightbox
            className="gform-q-image"
          />
        )}

        {q.type === 'textarea' && (
          <textarea
            id={fieldName}
            name={fieldName}
            data-qid={q.id}
            placeholder="พิมพ์คำตอบ"
            required={q.required}
            style={{ minHeight: '5.625rem' }}
            value={String(val ?? '')}
            onChange={e => setAnswer(q.id, e.target.value)}
          />
        )}

        {q.type === 'number' && (
          <input
            type="number"
            step="any"
            id={fieldName}
            name={fieldName}
            data-qid={q.id}
            placeholder="ตัวเลข"
            required={q.required}
            value={val == null ? '' : String(val)}
            onChange={e => setAnswer(q.id, e.target.value)}
          />
        )}

        {q.type === 'date' && (
          <input
            type="date"
            id={fieldName}
            name={fieldName}
            data-qid={q.id}
            required={q.required}
            value={String(val ?? '')}
            onChange={e => setAnswer(q.id, e.target.value)}
          />
        )}

        {q.type === 'time' && (
          <input
            type="time"
            id={fieldName}
            name={fieldName}
            data-qid={q.id}
            required={q.required}
            value={String(val ?? '')}
            onChange={e => setAnswer(q.id, e.target.value)}
          />
        )}

        {q.type === 'select' && (
          <select
            id={fieldName}
            name={fieldName}
            data-qid={q.id}
            required={q.required}
            value={String(val ?? '')}
            onChange={e => setAnswer(q.id, e.target.value)}
          >
            <option value="">เลือกคำตอบ</option>
            {q.options.map(opt => (
              <option key={opt} value={opt}>
                {runtime.stripEmojis(opt)}
              </option>
            ))}
          </select>
        )}

        {q.type === 'radio' && (
          <div className="gform-choices" role="radiogroup" aria-label={cleanLabel || undefined}>
            {q.options.map((opt, optIdx) => (
              <label key={opt} className="gform-choice">
                <input
                  type="radio"
                  name={fieldName}
                  value={opt}
                  checked={String(val || '') === opt}
                  required={q.required && optIdx === 0}
                  onChange={() => setAnswer(q.id, opt)}
                />
                <span>{runtime.stripEmojis(opt)}</span>
              </label>
            ))}
            {q.allowOther && (
              <div className="gform-other-wrap">
                <label className="gform-choice">
                  <input
                    type="radio"
                    name={fieldName}
                    value="__other__"
                    checked={String(val || '') === '__other__'}
                    onChange={() => setAnswer(q.id, '__other__')}
                  />
                  <span>อื่นๆ</span>
                </label>
                <input
                  type="text"
                  className="gform-other-input"
                  name={`${fieldName}__other`}
                  placeholder="ระบุเพิ่มเติม"
                  value={otherVal}
                  onChange={e => setOtherAnswer(q.id, e.target.value, 'radio')}
                />
              </div>
            )}
          </div>
        )}

        {q.type === 'checkbox' && (
          <div className="gform-choices">
            {q.options.map(opt => {
              const selectedArr = Array.isArray(val) ? (val as string[]) : [];
              return (
                <label key={opt} className="gform-choice">
                  <input
                    type="checkbox"
                    name={fieldName}
                    value={opt}
                    checked={selectedArr.includes(opt)}
                    onChange={e => toggleCheckbox(q.id, opt, e.target.checked)}
                  />
                  <span>{runtime.stripEmojis(opt)}</span>
                </label>
              );
            })}
            {q.allowOther && (
              <div className="gform-other-wrap">
                <label className="gform-choice">
                  <input
                    type="checkbox"
                    name={fieldName}
                    value="__other__"
                    checked={Array.isArray(val) && (val as string[]).includes('__other__')}
                    onChange={e => toggleCheckbox(q.id, '__other__', e.target.checked)}
                  />
                  <span>อื่นๆ</span>
                </label>
                <input
                  type="text"
                  className="gform-other-input"
                  name={`${fieldName}__other`}
                  placeholder="ระบุเพิ่มเติม"
                  value={otherVal}
                  onChange={e => setOtherAnswer(q.id, e.target.value, 'checkbox')}
                />
              </div>
            )}
          </div>
        )}

        {q.type === 'scale' && (
          <div className="gform-scale-wrap">
            <div className="gform-scale-row" role="radiogroup" aria-label={cleanLabel || undefined}>
              {Array.from(
                { length: Math.max(1, q.scaleMax - q.scaleMin + 1) },
                (_, idx) => q.scaleMin + idx
              ).map(n => {
                const isSel = String(val) === String(n);
                return (
                  <label key={n} className={`gform-scale-opt${isSel ? ' is-selected' : ''}`}>
                    <input
                      type="radio"
                      name={fieldName}
                      value={String(n)}
                      checked={isSel}
                      required={q.required && n === q.scaleMin}
                      onChange={() => setAnswer(q.id, String(n))}
                    />
                    <span>{n}</span>
                  </label>
                );
              })}
            </div>
            {(q.scaleMinLabel || q.scaleMaxLabel) && (
              <div className="gform-scale-labels">
                <span>{runtime.stripEmojis(q.scaleMinLabel || '')}</span>
                <span>{runtime.stripEmojis(q.scaleMaxLabel || '')}</span>
              </div>
            )}
          </div>
        )}

        {q.type === 'image_upload' && (
          <div className="gform-upload-wrap">
            <label
              className="checkin-upload-label"
              htmlFor={`form-file-${task.id}-${q.id}`}
              tabIndex={0}
              role="button"
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  document.getElementById(`form-file-${task.id}-${q.id}`)?.click();
                }
              }}
            >
              <Camera size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>เลือกรูปภาพ</span>
            </label>
            <input
              type="file"
              id={`form-file-${task.id}-${q.id}`}
              className="checkin-file-input"
              accept="image/*"
              onChange={e => {
                void handleImageSelect(q.id, e.target.files?.[0] || null);
                e.target.value = '';
              }}
            />
            {imgStatus[q.id] && (
              <div id={`form-img-msg-${task.id}-${q.id}`} className="checkin-feedback" aria-live="polite">
                <div
                  className={`checkin-status ${imgStatus[q.id].type === 'ok' ? 'ok' : imgStatus[q.id].type === 'warn' ? 'warn' : 'error'}`}
                >
                  {imgStatus[q.id].type === 'ok' && <Check size={14} strokeWidth={1.75} aria-hidden="true" />}
                  <span> {imgStatus[q.id].text}</span>
                </div>
              </div>
            )}
            {typeof val === 'string' && val && (
              <div
                id={`form-img-preview-box-${task.id}-${q.id}`}
                className="checkin-photo-preview"
                style={{ display: 'block' }}
              >
                <SafeImage
                  id={`form-img-preview-${task.id}-${q.id}`}
                  src={val}
                  alt="ตัวอย่างภาพที่แนบ"
                  lightbox
                />
                <Button
                  variant="danger-soft"
                  size="sm"
                  className="checkin-clear-photo-btn"
                  icon={<Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />}
                  onClick={() => clearFormImage(q.id)}
                >
                  ลบรูป
                </Button>
              </div>
            )}
          </div>
        )}

        {(q.type === 'text' || !['textarea', 'number', 'date', 'time', 'select', 'radio', 'checkbox', 'scale', 'image_upload', 'section'].includes(q.type)) && (
          <input
            type="text"
            id={fieldName}
            name={fieldName}
            data-qid={q.id}
            placeholder="พิมพ์คำตอบ"
            required={q.required}
            value={val == null ? '' : String(val)}
            onChange={e => setAnswer(q.id, e.target.value)}
          />
        )}
      </div>
    );
  };

  const confirmText = runtime.stripEmojis(String(task.formConfirmationMsg || '').trim() || 'บันทึกคำตอบแล้ว');
  const latestSubmittedAt = priorDocs[0]?.data?.submittedAt ? String(priorDocs[0].data.submittedAt) : '';
  const isLastSection = currentSectionIdx >= totalSections - 1;

  return (
    <div className="responsive-two-col">
      <div>
        {task.imageUrl && (
          <SafeImage
            src={task.imageUrl}
            width={task.imageWidth}
            height={task.imageHeight}
            alt={runtime.stripEmojis(task.title)}
            lightbox
            lightboxTitle={runtime.stripEmojis(task.title)}
            className="activity-cover-img"
          />
        )}
        <h2 className="checkin-title">{runtime.stripEmojis(task.title)}</h2>
        {task.desc && <p className="checkin-desc">{runtime.stripEmojis(task.desc)}</p>}
        <div style={{ marginBottom: '1rem' }}>
          <CountdownTimer endDate={task.endDate} />
        </div>
      </div>

      <div>
        {(quotaReached || (maxResponses === 0 && task.formAllowEditResponse === true && priorDocs.length > 0 && !editingDocId)) && (
          <div id={`form-quota-box-${task.id}`} className="gform-quota-box" aria-live="polite" style={{ marginBottom: '1rem' }}>
            <div className="checkin-status ok">
              <strong>
                <Check size={16} strokeWidth={1.75} aria-hidden="true" />{' '}
                {quotaReached ? confirmText : `ส่งคำตอบแล้ว ${priorDocs.length} ครั้ง`}
              </strong>
              {quotaReached && <p>ส่งแบบฟอร์มครบจำนวนครั้งที่กำหนดแล้ว</p>}
              {latestSubmittedAt && (
                <p className="gform-quota-meta">ส่งล่าสุดเมื่อ {latestSubmittedAt}</p>
              )}
            </div>
            {task.formAllowEditResponse === true && priorDocs.length > 0 && (
              <Button
                variant="secondary"
                block
                className="gform-edit-btn"
                icon={<Edit3 size={16} strokeWidth={1.75} aria-hidden="true" />}
                onClick={startEditResponse}
              >
                แก้ไขคำตอบ
              </Button>
            )}
          </div>
        )}

        {!quotaReached && (
          <form
            id={`custom-form-${task.id}`}
            className="gform-card"
            data-complete={completed ? 'true' : undefined}
            noValidate
            onSubmit={handleSubmit}
          >
            <div id={`form-body-${task.id}`}>
              {totalSections > 1 && (
                <div className="gform-stepper">
                  ส่วนที่ {currentSectionIdx + 1} จาก {totalSections}
                </div>
              )}
              {currentSec.title && (
                <h3 className="gform-section-title">{runtime.stripEmojis(currentSec.title)}</h3>
              )}
              {currentSec.description && (
                <p className="gform-section-desc">{runtime.stripEmojis(currentSec.description)}</p>
              )}
              {editingDocId && (
                <div className="checkin-status warn" style={{ marginBottom: '1rem' }}>
                  กำลังแก้ไขคำตอบเดิม
                </div>
              )}

              {currentSec.questions.map((q, qIdx) => renderQuestion(q, qOffset + qIdx + 1))}

              <div className="gform-actions">
                {historyStack.length > 0 && (
                  <Button
                    variant="secondary"
                    className="gform-prev-btn"
                    icon={<ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />}
                    onClick={handlePrevSection}
                  >
                    ย้อนกลับ
                  </Button>
                )}
                {!isLastSection ? (
                  <Button
                    id={`btn-next-form-${task.id}`}
                    variant="primary"
                    className="gform-next-btn"
                    trailingIcon={<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />}
                    onClick={handleNextSection}
                  >
                    ถัดไป
                  </Button>
                ) : (
                  <Button
                    id={`btn-submit-form-${task.id}`}
                    type="submit"
                    variant="success"
                    className="gform-submit-btn"
                    loading={submitting}
                    loadingLabel="กำลังบันทึก..."
                    icon={
                      completed ? (
                        <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Send size={16} strokeWidth={1.75} aria-hidden="true" />
                      )
                    }
                  >
                    {completed ? 'บันทึกแล้ว' : editingDocId ? 'บันทึกการแก้ไข' : 'ส่งแบบฟอร์ม'}
                  </Button>
                )}
              </div>
            </div>

            {formMsg && (
              <div id={`form-msg-${task.id}`} className="gform-msg" role="status" aria-live="polite">
                {formMsg.type === 'ok' ? (
                  <span className="activity-inline-ok">
                    <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>{formMsg.text}</span>
                  </span>
                ) : (
                  <div className="checkin-status error">{formMsg.text}</div>
                )}
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
};

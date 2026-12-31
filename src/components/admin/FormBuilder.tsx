import React from 'react';
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  Calendar,
  CheckSquare,
  ChevronDownSquare,
  CircleDot,
  Clock,
  Hash,
  Image as ImageIcon,
  Minus,
  Plus,
  Scissors,
  SlidersHorizontal,
  Trash2,
  Type,
  Upload
} from 'lucide-react';
import { runtime } from '../../lib/runtime';
import type { Activity } from '../../types/activity';
import type { FormQuestion, FormQuestionType } from '../../types/form';
import { ActionMenu } from '../ui/ActionMenu';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Stepper } from '../ui/Stepper';
import { Switch } from '../ui/Switch';
import { VisualSelect, type VisualSelectOption } from '../ui/VisualSelect';

const QUESTION_TYPE_OPTIONS: VisualSelectOption<FormQuestionType>[] = [
  {
    value: 'text',
    label: 'ข้อความสั้น',
    preview: <Type size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'textarea',
    label: 'ข้อความยาว',
    preview: <AlignLeft size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'number',
    label: 'ตัวเลข',
    preview: <Hash size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'radio',
    label: 'ตัวเลือกเดียว',
    preview: <CircleDot size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'checkbox',
    label: 'หลายตัวเลือก',
    preview: <CheckSquare size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'select',
    label: 'รายการเลือก',
    preview: <ChevronDownSquare size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'date',
    label: 'วันที่',
    preview: <Calendar size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'time',
    label: 'เวลา',
    preview: <Clock size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'scale',
    label: 'สเกลคะแนน',
    preview: <SlidersHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'image_upload',
    label: 'อัปโหลดรูปภาพ',
    preview: <ImageIcon size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'section',
    label: 'แบ่งส่วนหน้าใหม่',
    preview: <Scissors size={16} strokeWidth={1.75} aria-hidden="true" />
  }
];

function createDefaultQuestion(label: string, type: FormQuestionType = 'text'): FormQuestion {
  return {
    id: `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    type,
    label,
    description: '',
    imageUrl: '',
    required: type !== 'section',
    options: ['radio', 'checkbox', 'select'].includes(type) ? ['ตัวเลือก 1', 'ตัวเลือก 2'] : [],
    allowOther: false,
    scaleMin: 1,
    scaleMax: 5,
    scaleMinLabel: '',
    scaleMaxLabel: '',
    branchTargets: {}
  };
}

export interface FormBuilderProps {
  activity: Activity;
  activityIndex: number;
  onChange: (patch: Partial<Activity>) => void;
  onToast: (msg: string, type: 'loading' | 'success' | 'error') => void;
  onOpenImageModal: (url: string, title: string) => void;
}

export const FormBuilder: React.FC<FormBuilderProps> = ({
  activity,
  activityIndex,
  onChange,
  onToast,
  onOpenImageModal
}) => {
  const questions: FormQuestion[] =
    Array.isArray(activity.formQuestions) && activity.formQuestions.length > 0
      ? activity.formQuestions
      : [createDefaultQuestion('คำถามที่ 1', 'text')];

  const sections = questions.filter(q => q.type === 'section');
  const maxResp =
    activity.formMaxResponsesPerStudent === undefined ||
    activity.formMaxResponsesPerStudent === ''
      ? 1
      : Number(activity.formMaxResponsesPerStudent);

  const updateQuestions = (next: FormQuestion[]) => {
    onChange({ formQuestions: next });
  };

  const updateQuestion = (qIdx: number, patch: Partial<FormQuestion>) => {
    const next = questions.map((q, idx) => (idx === qIdx ? { ...q, ...patch } : q));
    updateQuestions(next);
  };

  const handleTypeChange = (qIdx: number, newType: FormQuestionType) => {
    const current = questions[qIdx];
    if (!current) return;
    const patch: Partial<FormQuestion> = { type: newType };
    if (
      ['radio', 'checkbox', 'select'].includes(newType) &&
      (!Array.isArray(current.options) || current.options.length === 0)
    ) {
      patch.options = ['ตัวเลือก 1', 'ตัวเลือก 2'];
    }
    if (newType === 'scale') {
      if (current.scaleMin == null) patch.scaleMin = 1;
      if (current.scaleMax == null) patch.scaleMax = 5;
    }
    if (newType === 'section') {
      patch.required = false;
    }
    updateQuestion(qIdx, patch);
  };

  const moveQuestion = (qIdx: number, direction: -1 | 1) => {
    const target = qIdx + direction;
    if (target < 0 || target >= questions.length) return;
    const next = [...questions];
    const tmp = next[qIdx];
    next[qIdx] = next[target];
    next[target] = tmp;
    updateQuestions(next);
  };

  const removeQuestion = (qIdx: number) => {
    if (questions.length <= 1) {
      onToast('แบบฟอร์มต้องมีคำถามอย่างน้อย 1 ข้อ', 'error');
      return;
    }
    updateQuestions(questions.filter((_, idx) => idx !== qIdx));
  };

  const addQuestion = () => {
    const existingLabels = new Set(questions.map(q => String(q?.label || '').trim()));
    let nextNum = questions.filter(q => q.type !== 'section').length + 1;
    while (existingLabels.has(`คำถามที่ ${nextNum}`)) nextNum++;
    updateQuestions([...questions, createDefaultQuestion(`คำถามที่ ${nextNum}`, 'text')]);
  };

  const addSection = () => {
    const nextSec = sections.length + 2;
    const secQ = createDefaultQuestion(`ส่วนที่ ${nextSec}`, 'section');
    secQ.id = `sec_${Date.now().toString(36)}_${nextSec}`;
    updateQuestions([...questions, secQ]);
  };

  const handleQuestionImageUpload = async (
    qIdx: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onToast('กำลังประมวลผลรูป...', 'loading');
    try {
      const compressed = await runtime.compress(file, 800, 0.8);
      updateQuestion(qIdx, { imageUrl: compressed.dataUrl });
      onToast('อัปโหลดรูปสำเร็จ', 'success');
    } catch (err) {
      onToast(err instanceof Error && err.message ? err.message : 'ไฟล์ภาพไม่ถูกต้อง', 'error');
    }
  };

  let questionCounter = 0;

  return (
    <div className="type-options-box">
      <div className="form-builder-settings">
        <div className="field-row">
          <div>
            <label>จำนวนครั้งที่ตอบได้ต่อคน</label>
            <Stepper
              block
              className="field-stepper-wrap"
              ariaLabel="จำนวนครั้งที่ตอบได้ต่อคน"
              value={Number.isFinite(maxResp) ? maxResp : 1}
              min={0}
              max={99}
              step={1}
              onChange={val => onChange({ formMaxResponsesPerStudent: val })}
            />
          </div>
          <div>
            <label>ข้อความยืนยันหลังส่ง</label>
            <input
              type="text"
              aria-label="ข้อความยืนยันหลังส่ง"
              value={activity.formConfirmationMsg || ''}
              placeholder="บันทึกคำตอบเรียบร้อยแล้ว"
              onChange={e => onChange({ formConfirmationMsg: e.target.value })}
              style={{ marginBottom: '0.375rem' }}
            />
          </div>
        </div>
        <Switch
          checked={Boolean(activity.formAllowEditResponse)}
          onChange={checked => onChange({ formAllowEditResponse: checked })}
          label="แก้ไขคำตอบเดิมได้"
        />
      </div>

      <label
        style={{
          color: 'var(--ui-text-accent)',
          fontSize: '0.875rem',
          fontWeight: 600,
          marginBottom: '0.625rem'
        }}
      >
        ข้อคำถามและส่วนแบ่งหน้า
      </label>

      <div id={`form-questions-list-${activityIndex}`}>
        {questions.map((q, qIdx) => {
          const qType: FormQuestionType = q.type || 'text';
          const isSection = qType === 'section';
          if (!isSection) questionCounter++;
          const hasOptions = ['radio', 'checkbox', 'select'].includes(qType);
          const canBranch = qType === 'radio' || qType === 'select';
          const opts =
            Array.isArray(q.options) && q.options.length > 0
              ? q.options
              : ['ตัวเลือก 1', 'ตัวเลือก 2'];
          const branches =
            q.branchTargets && typeof q.branchTargets === 'object' ? q.branchTargets : {};
          const safeImg = runtime.safeUrl(q.imageUrl, true);

          return (
            <div
              key={q.id || qIdx}
              className={`form-q-card${isSection ? ' is-section-break' : ''}`}
            >
              <div className="form-q-header">
                <span className="form-q-title">
                  {isSection ? 'ส่วนแบ่งหน้าใหม่' : `คำถามที่ ${questionCounter}`}
                </span>
                <ActionMenu
                  iconOnly
                  ariaLabel="จัดการคำถาม"
                  items={[
                    {
                      id: 'up',
                      label: 'เลื่อนขึ้น',
                      icon: <ArrowUp size={16} strokeWidth={1.75} aria-hidden="true" />,
                      disabled: qIdx === 0,
                      onClick: () => moveQuestion(qIdx, -1)
                    },
                    {
                      id: 'down',
                      label: 'เลื่อนลง',
                      icon: <ArrowDown size={16} strokeWidth={1.75} aria-hidden="true" />,
                      disabled: qIdx === questions.length - 1,
                      onClick: () => moveQuestion(qIdx, 1)
                    },
                    {
                      id: 'del',
                      label: 'ลบคำถามนี้',
                      icon: <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />,
                      danger: true,
                      dividerBefore: true,
                      onClick: () => removeQuestion(qIdx)
                    }
                  ]}
                />
              </div>

              <div className="field-row">
                <div style={{ flex: 2 }}>
                  <label>{isSection ? 'ชื่อส่วน' : `หัวข้อคำถามที่ ${questionCounter}`}</label>
                  <input
                    type="text"
                    className="form-q-label-input"
                    value={q.label || ''}
                    placeholder={isSection ? 'ชื่อส่วน' : 'หัวข้อคำถาม'}
                    onChange={e => updateQuestion(qIdx, { label: e.target.value })}
                    style={{ marginBottom: '0.375rem' }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label>ประเภทคำตอบ</label>
                  <VisualSelect<FormQuestionType>
                    mode="dropdown"
                    compact
                    value={qType}
                    options={QUESTION_TYPE_OPTIONS}
                    onChange={val => handleTypeChange(qIdx, val)}
                  />
                </div>
              </div>

              <label>คำอธิบายเพิ่มเติม</label>
              <input
                type="text"
                value={q.description || ''}
                placeholder="คำอธิบายเพิ่มเติม"
                onChange={e => updateQuestion(qIdx, { description: e.target.value })}
                style={{ marginBottom: '0.5rem' }}
              />

              {!isSection && (
                <div
                  className="admin-thumb-group"
                  style={{ flexWrap: 'wrap', marginBottom: '0.625rem' }}
                >
                  <label className="upload-btn-label">
                    <Upload size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>แนบรูปประกอบ</span>
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={e => handleQuestionImageUpload(qIdx, e)}
                    />
                  </label>
                  {safeImg && (
                    <>
                      <img
                        src={safeImg}
                        className="img-preview-thumb"
                        loading="lazy"
                        alt="รูปประกอบคำถาม"
                        role="button"
                        tabIndex={0}
                        onClick={() => onOpenImageModal(safeImg, q.label || 'รูปประกอบคำถาม')}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenImageModal(safeImg, q.label || 'รูปประกอบคำถาม');
                          }
                        }}
                      />
                      <IconButton
                        variant="danger-soft"
                        aria-label="ลบรูปประกอบคำถาม"
                        title="ลบรูป"
                        onClick={() => updateQuestion(qIdx, { imageUrl: '' })}
                      >
                        <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                      </IconButton>
                    </>
                  )}
                </div>
              )}

              {hasOptions && (
                <div className="admin-form-opt-box">
                  <label style={{ color: 'var(--ui-text-accent)', fontWeight: 600 }}>
                    รายการตัวเลือก
                  </label>
                  {opts.map((optText, optIdx) => (
                    <div key={optIdx} className="form-opt-row">
                      <input
                        type="text"
                        value={optText}
                        placeholder={`ตัวเลือกที่ ${optIdx + 1}`}
                        onChange={e => {
                          const nextOpts = [...opts];
                          nextOpts[optIdx] = e.target.value;
                          updateQuestion(qIdx, { options: nextOpts });
                        }}
                      />
                      {canBranch && (
                        <select
                          aria-label="ข้ามไปยังส่วน"
                          value={branches[String(optIdx)] || ''}
                          onChange={e => {
                            const target = e.target.value;
                            const nextBranches = { ...branches };
                            if (target) nextBranches[String(optIdx)] = target;
                            else delete nextBranches[String(optIdx)];
                            updateQuestion(qIdx, { branchTargets: nextBranches });
                          }}
                        >
                          <option value="">ไปส่วนถัดไปตามปกติ</option>
                          {sections.map(sec => (
                            <option key={sec.id} value={sec.id}>
                              ไปส่วน: {sec.label || sec.id}
                            </option>
                          ))}
                          <option value="__submit__">ส่งแบบฟอร์มทันที</option>
                        </select>
                      )}
                      <IconButton
                        variant="danger"
                        aria-label={`ลบตัวเลือกที่ ${optIdx + 1}`}
                        title="ลบ"
                        onClick={() => {
                          if (opts.length <= 1) {
                            onToast('ต้องมีตัวเลือกอย่างน้อย 1 ข้อ', 'error');
                            return;
                          }
                          const nextOpts = opts.filter((_, i) => i !== optIdx);
                          const nextBranches: Record<string, string> = {};
                          Object.entries(branches).forEach(([k, v]) => {
                            const idx = Number(k);
                            if (idx < optIdx) nextBranches[String(idx)] = v;
                            else if (idx > optIdx) nextBranches[String(idx - 1)] = v;
                          });
                          updateQuestion(qIdx, {
                            options: nextOpts,
                            branchTargets: nextBranches
                          });
                        }}
                      >
                        <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                      </IconButton>
                    </div>
                  ))}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                      marginTop: '0.5rem'
                    }}
                  >
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      icon={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
                      onClick={() =>
                        updateQuestion(qIdx, {
                          options: [...opts, `ตัวเลือกที่ ${opts.length + 1}`]
                        })
                      }
                    >
                      เพิ่มตัวเลือก
                    </Button>
                    {qType !== 'select' && (
                      <Switch
                        checked={Boolean(q.allowOther)}
                        onChange={checked => updateQuestion(qIdx, { allowOther: checked })}
                        label="เพิ่มช่อง อื่นๆ"
                      />
                    )}
                  </div>
                </div>
              )}

              {qType === 'scale' && (
                <>
                  <div className="field-row" style={{ marginBottom: '0.375rem' }}>
                    <div>
                      <label>ค่าต่ำสุด</label>
                      <Stepper
                        block
                        className="field-stepper-wrap"
                        ariaLabel="ค่าต่ำสุด"
                        value={q.scaleMin ?? 1}
                        min={0}
                        max={5}
                        step={1}
                        onChange={val => updateQuestion(qIdx, { scaleMin: val })}
                      />
                    </div>
                    <div>
                      <label>ค่าสูงสุด</label>
                      <Stepper
                        block
                        className="field-stepper-wrap"
                        ariaLabel="ค่าสูงสุด"
                        value={q.scaleMax ?? 5}
                        min={2}
                        max={10}
                        step={1}
                        onChange={val => updateQuestion(qIdx, { scaleMax: val })}
                      />
                    </div>
                  </div>
                  <div className="field-row" style={{ marginBottom: '0.375rem' }}>
                    <div>
                      <label>คำอธิบายค่าต่ำสุด</label>
                      <input
                        type="text"
                        value={q.scaleMinLabel || ''}
                        placeholder="เช่น น้อยที่สุด"
                        onChange={e => updateQuestion(qIdx, { scaleMinLabel: e.target.value })}
                        style={{ marginBottom: '0.375rem' }}
                      />
                    </div>
                    <div>
                      <label>คำอธิบายค่าสูงสุด</label>
                      <input
                        type="text"
                        value={q.scaleMaxLabel || ''}
                        placeholder="เช่น มากที่สุด"
                        onChange={e => updateQuestion(qIdx, { scaleMaxLabel: e.target.value })}
                        style={{ marginBottom: '0.375rem' }}
                      />
                    </div>
                  </div>
                </>
              )}

              {!isSection && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginTop: '0.25rem'
                  }}
                >
                  <Switch
                    checked={q.required !== false}
                    onChange={checked => updateQuestion(qIdx, { required: checked })}
                    label="บังคับตอบ"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="checkin-action-group" style={{ marginTop: '0.5rem' }}>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          icon={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
          onClick={addQuestion}
        >
          เพิ่มคำถามใหม่
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          icon={<Minus size={16} strokeWidth={1.75} aria-hidden="true" />}
          onClick={addSection}
        >
          เพิ่มส่วนแบ่งหน้า
        </Button>
      </div>
    </div>
  );
};

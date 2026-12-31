import React, { useMemo, useState } from 'react';
import { Copy, Download, Eye, Menu } from 'lucide-react';
import { formEngine } from '../../lib/formEngine';
import { runtime } from '../../lib/runtime';
import type { Activity } from '../../types/activity';
import type { SlipEntry } from '../../types/booking';
import type { FormQuestion } from '../../types/form';
import { ActionMenu } from '../ui/ActionMenu';
import { Button } from '../ui/Button';
import { Pager } from '../ui/Pager';
import {
  ParticipationSummaryGrid,
  ParticipationTracker,
  type StudentRosterItem
} from './ParticipationTracker';

export interface FormSubmissionItem extends Record<string, unknown> {
  docId: string;
  studentId?: string;
  studentName?: string;
  submittedAt?: string;
  formData?: Record<string, unknown>;
  formAnswersById?: Record<string, unknown>;
  formAnswers?: Record<string, unknown>;
  slips?: SlipEntry[];
  slipImageUrl?: string;
  slipFileUrl?: string;
  status?: string;
}

export interface FormResponsesViewProps {
  activity: Activity;
  submissions: FormSubmissionItem[];
  students: StudentRosterItem[];
  headers: string[];
  rows: (string | number)[][];
  onExportCSV: () => void;
  onCopyClipboard: () => void;
  onOpenImageModal: (url: string, title: string) => void;
}

const PAGE_SIZE = 50;

function resolveByIdFormValue(
  map: Record<string, unknown> | undefined,
  q: FormQuestion
): { found: boolean; value: unknown } {
  if (!map || !Object.prototype.hasOwnProperty.call(map, q.id)) {
    return { found: false, value: '' };
  }
  const raw = map[q.id];
  const otherText = String(map[`${q.id}__other`] ?? '').trim();
  if (Array.isArray(raw)) {
    return {
      found: true,
      value: raw
        .map(v => (v === '__other__' ? otherText || 'อื่นๆ' : v))
        .filter(v => String(v ?? '').trim() !== '')
    };
  }
  if (raw === '__other__') {
    return { found: true, value: otherText || 'อื่นๆ' };
  }
  return { found: true, value: raw };
}

export function extractFormSubmissionValue(sub: FormSubmissionItem, q: FormQuestion): unknown {
  if (sub) {
    const fromById = resolveByIdFormValue(sub.formAnswersById, q);
    if (fromById.found) return fromById.value;
    const fromAnswers = resolveByIdFormValue(sub.formAnswers, q);
    if (fromAnswers.found) return fromAnswers.value;
    if (sub.formData && Object.prototype.hasOwnProperty.call(sub.formData, q.label)) {
      const legacy = sub.formData[q.label];
      return legacy === '-' ? '' : legacy;
    }
  }
  return '';
}

function extractFormImageSrc(rawVal: unknown): string {
  if (!rawVal) return '';
  if (typeof rawVal === 'string') return runtime.safeUrl(rawVal.trim(), true);
  if (typeof rawVal === 'object') {
    const obj = rawVal as Record<string, unknown>;
    return runtime.safeUrl(String(obj.dataUrl || obj.imageUrl || obj.url || '').trim(), true);
  }
  return '';
}

export const FormResponsesView: React.FC<FormResponsesViewProps> = ({
  activity,
  submissions,
  students,
  headers,
  rows,
  onExportCSV,
  onCopyClipboard,
  onOpenImageModal
}) => {
  const [page, setPage] = useState(1);
  const isProduct = activity.type === 'product';
  const productLabels = ['แบบสินค้า', 'สี', 'ไซส์', 'จำนวน', 'ราคาต่อชิ้น', 'ยอดสั่งซื้อ', 'สถานะ'];

  const formQuestions = useMemo(() => {
    if (isProduct) return [];
    return (activity.formQuestions || [])
      .map((q, idx) => formEngine.normalizeQuestion(q, idx))
      .filter(q => q.type !== 'section');
  }, [activity.formQuestions, isProduct]);

  const statCards = useMemo(() => {
    if (isProduct || !submissions.length) return [];
    const statQuestions = formQuestions.filter(q =>
      ['radio', 'checkbox', 'select', 'scale'].includes(q.type)
    );
    return statQuestions.map(q => {
      const counts = new Map<string, number>();
      const orderedKeys: string[] = [];
      let answeredCount = 0;
      let scaleSum = 0;

      if (q.type === 'scale') {
        for (let n = q.scaleMin; n <= q.scaleMax; n++) {
          const key = String(n);
          orderedKeys.push(key);
          counts.set(key, 0);
        }
      } else {
        (q.options || []).forEach(opt => {
          if (!counts.has(opt)) {
            orderedKeys.push(opt);
            counts.set(opt, 0);
          }
        });
      }

      const bump = (key: string) => {
        if (!counts.has(key)) {
          orderedKeys.push(key);
          counts.set(key, 0);
        }
        counts.set(key, (counts.get(key) || 0) + 1);
      };

      submissions.forEach(s => {
        const raw = extractFormSubmissionValue(s, q);
        if (q.type === 'checkbox') {
          let vals: string[] = [];
          if (Array.isArray(raw)) {
            vals = raw.map(v => String(v ?? ''));
          } else if (raw && typeof raw === 'object' && Array.isArray((raw as { values?: unknown[] }).values)) {
            vals = ((raw as { values: unknown[] }).values || []).map(v =>
              v === '__other__' ? 'อื่นๆ' : String(v ?? '').trim()
            );
          } else if (typeof raw === 'string' && raw.trim()) {
            vals = raw.split(',').map(v => v.trim());
          }
          const clean = vals.map(v => v.trim()).filter(Boolean);
          if (clean.length) {
            answeredCount++;
            clean.forEach(v => bump(counts.has(v) ? v : q.allowOther ? 'อื่นๆ' : v));
          }
        } else if (q.type === 'scale') {
          const rawStr =
            raw && typeof raw === 'object'
              ? String((raw as { value?: unknown }).value ?? '')
              : String(raw ?? '').trim();
          const num = Number(rawStr);
          if (rawStr !== '' && Number.isFinite(num)) {
            answeredCount++;
            scaleSum += num;
            bump(String(Math.round(num)));
          }
        } else {
          let val = '';
          if (raw && typeof raw === 'object') {
            const rawV = String((raw as { value?: unknown }).value ?? '');
            val = rawV === '__other__' ? 'อื่นๆ' : rawV.trim();
          } else {
            val = String(raw ?? '').trim();
          }
          if (val) {
            answeredCount++;
            bump(counts.has(val) ? val : q.allowOther ? 'อื่นๆ' : val);
          }
        }
      });

      const metaExtra =
        q.type === 'scale' && answeredCount > 0
          ? ` · เฉลี่ย ${(scaleSum / answeredCount).toFixed(1)}`
          : '';

      return {
        id: q.id,
        label: q.label,
        answeredCount,
        metaExtra,
        bars: orderedKeys.map(key => {
          const count = counts.get(key) || 0;
          const pct = answeredCount > 0 ? Math.round((count / answeredCount) * 100) : 0;
          return { key, count, pct };
        })
      };
    });
  }, [formQuestions, isProduct, submissions]);

  const totalPages = Math.max(1, Math.ceil(submissions.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const pageItems = submissions.slice(startIdx, startIdx + PAGE_SIZE);

  return (
    <>
      <div className="resp-dash-header">
        <div className="resp-dash-title">
          <h3>{isProduct ? 'รายการสั่งซื้อ' : 'การตอบรับแบบฟอร์ม'}</h3>
          <span className="resp-count-pill">{submissions.length} รายการ</span>
        </div>
        <div className="export-actions-bar">
          <Button
            type="button"
            variant="success"
            size="sm"
            icon={<Download size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={onExportCSV}
          >
            ส่งออก CSV
          </Button>
          <ActionMenu
            triggerLabel="ตัวเลือก"
            ariaLabel="ตัวเลือกแบบฟอร์ม"
            triggerIcon={<Menu size={16} strokeWidth={1.75} aria-hidden="true" />}
            items={[
              {
                id: 'copy',
                label: 'คัดลอกไป Google Sheets',
                icon: <Copy size={16} strokeWidth={1.75} aria-hidden="true" />,
                onClick: onCopyClipboard
              }
            ]}
          />
        </div>
      </div>

      <ParticipationSummaryGrid
        students={students}
        doneRecords={submissions.map(s => ({
          studentId: String(s.studentId || ''),
          studentName: String(s.studentName || ''),
          time: String(s.submittedAt || '')
        }))}
        doneLabel={isProduct ? 'สั่งซื้อแล้ว' : 'ทำแล้ว'}
        pendingLabel={isProduct ? 'ยังไม่สั่งซื้อ' : 'ยังไม่ทำ'}
      />

      {statCards.length > 0 && (
        <div className="form-stats-grid">
          {statCards.map(card => (
            <div key={card.id} className="form-stat-card">
              <div className="form-stat-heading">{card.label}</div>
              <div
                style={{
                  fontSize: '0.75rem',
                  color: 'var(--text-muted)',
                  marginBottom: '0.5rem'
                }}
              >
                ตอบแล้ว {card.answeredCount} จาก {submissions.length} คน{card.metaExtra}
              </div>
              {card.bars.map(bar => (
                <div key={bar.key} className="form-stat-bar-row">
                  <div className="form-stat-meta">
                    <span>{bar.key}</span>
                    <span>
                      {bar.count} คน · {bar.pct}%
                    </span>
                  </div>
                  <div className="form-stat-track">
                    <div className="form-stat-fill" style={{ width: `${bar.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      <div id="formSubsContainer">
        <div className="data-table-container">
          <table className="data-table">
            <thead>
              <tr>
                {headers.map((h, i) => (
                  <th key={i}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={headers.length}
                    style={{ textAlign: 'center', color: 'var(--ui-text-muted)' }}
                  >
                    ยังไม่มีคำตอบ
                  </td>
                </tr>
              ) : (
                pageItems.map((s, idx) => {
                  const rowValues = rows[startIdx + idx] || [];
                  if (isProduct) {
                    const pSlips: SlipEntry[] =
                      Array.isArray(s.slips) && s.slips.length
                        ? s.slips
                        : s.slipImageUrl || s.slipFileUrl
                          ? [
                              {
                                imageUrl: String(s.slipImageUrl || s.slipFileUrl),
                                fileUrl: String(s.slipFileUrl || s.slipImageUrl)
                              }
                            ]
                          : [];
                    const slipColIdx = 2 + productLabels.length;
                    return (
                      <tr key={s.docId || idx}>
                        {rowValues.map((cell, cIdx) => {
                          if (cIdx === slipColIdx) {
                            if (!pSlips.length) return <td key={cIdx}>-</td>;
                            return (
                              <td key={cIdx}>
                                <div className="checkin-action-group">
                                  {pSlips.map((sl, si) => {
                                    const src = runtime.safeUrl(sl.imageUrl || sl.fileUrl || '', true);
                                    if (!src) return null;
                                    return (
                                      <Button
                                        key={si}
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        icon={<Eye size={16} strokeWidth={1.75} aria-hidden="true" />}
                                        onClick={() =>
                                          onOpenImageModal(
                                            src,
                                            `สลิปที่ ${si + 1} - ${s.studentName || s.studentId || ''}`
                                          )
                                        }
                                      >
                                        {pSlips.length > 1 ? `ดูสลิป ${si + 1}` : 'ดูสลิป'}
                                      </Button>
                                    );
                                  })}
                                </div>
                              </td>
                            );
                          }
                          return (
                            <td key={cIdx}>
                              {cIdx === 0 ? <b>{String(cell ?? '')}</b> : String(cell ?? '')}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  }

                  return (
                    <tr key={s.docId || idx}>
                      <td>
                        <b>{s.studentId || ''}</b>
                      </td>
                      <td>{s.studentName || ''}</td>
                      {formQuestions.map((q, qIdx) => {
                        if (q.type === 'image_upload') {
                          const imgSrc = extractFormImageSrc(extractFormSubmissionValue(s, q));
                          return (
                            <td key={q.id}>
                              {imgSrc ? (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  icon={<Eye size={16} strokeWidth={1.75} aria-hidden="true" />}
                                  onClick={() =>
                                    onOpenImageModal(
                                      imgSrc,
                                      `${q.label} - ${s.studentName || s.studentId || ''}`
                                    )
                                  }
                                >
                                  ดูรูป
                                </Button>
                              ) : (
                                '-'
                              )}
                            </td>
                          );
                        }
                        return <td key={q.id}>{String(rowValues[qIdx + 2] || '-')}</td>;
                      })}
                      <td>{s.submittedAt || ''}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          <Pager
            page={safePage}
            totalPages={totalPages}
            totalItems={submissions.length}
            onPageChange={setPage}
          />
        </div>
      </div>

      <ParticipationTracker
        students={students}
        doneRecords={submissions.map(s => ({
          studentId: String(s.studentId || ''),
          studentName: String(s.studentName || ''),
          time: String(s.submittedAt || '')
        }))}
        doneLabel={isProduct ? 'สั่งซื้อแล้ว' : 'ทำแล้ว'}
        pendingLabel={isProduct ? 'ยังไม่สั่งซื้อ' : 'ยังไม่ทำ'}
      />
    </>
  );
};

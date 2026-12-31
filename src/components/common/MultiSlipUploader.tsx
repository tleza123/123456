import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Check, Clock, Plus, RefreshCw, Upload } from 'lucide-react';
import { runtime } from '../../lib/runtime';
import { getBangkokDateParts, time } from '../../lib/time';
import { measureProductSlipPatchBytes } from '../../services/activityService';
import { preUploadImage } from '../../services/sheetsService';
import type { SlipEntry } from '../../types/booking';
import { Button } from '../ui/Button';
import { CloseButton } from '../ui/CloseButton';
import { SafeImage } from './SafeImage';

export const MAX_SLIP_FILE_BYTES = 12 * 1024 * 1024;
export const MAX_FIRESTORE_SLIP_PAYLOAD_BYTES = 750 * 1024; // 768,000 bytes

export interface UploadedSlipItem {
  id: string;
  file?: File;
  fileName: string;
  previewUrl: string;
  imageUrl: string;
  fileUrl: string;
  width?: number;
  height?: number;
  status: 'uploading' | 'done' | 'error';
  error: string;
  isInlineFallback?: boolean;
  transferDate: string;
  transferHour: string;
  transferMinute: string;
}

export interface MultiSlipStatusMeta {
  hasUploading: boolean;
  hasError: boolean;
  readyCount: number;
  totalCount: number;
  allReady: boolean;
}

export interface MultiSlipUploaderProps {
  mode: 'booking' | 'product';
  studentId: string;
  allowInlineFallback?: boolean;
  maxPayloadBytes?: number;
  basePayloadBytes?: number;
  onSlipsChange?: (slips: SlipEntry[], meta: MultiSlipStatusMeta) => void;
  disabled?: boolean;
  title?: string;
  note?: string;
  inputId?: string;
  className?: string;
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function isAllowedSlipFile(file: File): boolean {
  const fileType = String(file.type || '').toLowerCase();
  const fileName = String(file.name || '').toLowerCase();
  if (fileType.includes('svg') || fileName.endsWith('.svg')) return false;
  const allowedMime = /^image\/(?:jpeg|jpg|png|webp|gif|heic|heif)$/.test(fileType);
  const allowedExt = fileType === '' && /\.(?:jpe?g|png|webp|gif|heic|heif)$/i.test(fileName);
  return (allowedMime || allowedExt) && file.size <= MAX_SLIP_FILE_BYTES;
}

function formatSlipDateTime(date: string, hour: string, minute: string): string {
  if (!date) return '';
  const parts = date.split('-');
  const dateDisplay = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : date;
  const hh = hour || '00';
  const mm = minute || '00';
  return `${dateDisplay} เวลา ${hh}:${mm} น.`;
}

function toSlipEntry(item: UploadedSlipItem): SlipEntry {
  const entry: SlipEntry = {
    imageUrl: item.imageUrl,
    fileUrl: item.fileUrl || item.imageUrl,
    fileName: item.fileName,
    transferDate: item.transferDate,
    transferHour: item.transferHour,
    transferMinute: item.transferMinute,
    transferDateTime: formatSlipDateTime(item.transferDate, item.transferHour, item.transferMinute)
  };
  if (item.width && item.height) {
    entry.width = item.width;
    entry.height = item.height;
  }
  return entry;
}

export const MultiSlipUploader: React.FC<MultiSlipUploaderProps> = ({
  mode,
  studentId,
  allowInlineFallback,
  maxPayloadBytes = MAX_FIRESTORE_SLIP_PAYLOAD_BYTES,
  basePayloadBytes = 0,
  onSlipsChange,
  disabled = false,
  title = 'แนบสลิปชำระเงิน',
  note,
  inputId,
  className = ''
}) => {
  const autoId = useId();
  const resolvedInputId = inputId || `slip-input-${autoId}`;
  const resolvedAllowInline =
    allowInlineFallback !== undefined ? allowInlineFallback : mode === 'product';
  const maxDimension = mode === 'booking' ? 1600 : 1000;
  const quality = mode === 'booking' ? 0.85 : 0.78;

  const [items, setItems] = useState<UploadedSlipItem[]>([]);
  const [selectionError, setSelectionError] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<UploadedSlipItem[]>([]);
  itemsRef.current = items;
  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;
  const onSlipsChangeRef = useRef(onSlipsChange);
  onSlipsChangeRef.current = onSlipsChange;
  const mountedRef = useRef(true);
  const queueRunningRef = useRef(false);
  const activeUploadIdsRef = useRef(new Set<string>());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      itemsRef.current.forEach(item => {
        if (item.previewUrl && item.previewUrl.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(item.previewUrl);
          } catch {
            // Ignore revoke error
          }
        }
      });
    };
  }, []);

  // Reset queue when student account changes
  useEffect(() => {
    setItems(prev => {
      prev.forEach(item => {
        if (item.previewUrl && item.previewUrl.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(item.previewUrl);
          } catch {
            // Ignore
          }
        }
      });
      return [];
    });
    activeUploadIdsRef.current.clear();
    setSelectionError('');
  }, [studentId]);

  // Emit clean SlipEntry[] + status metadata
  useEffect(() => {
    const doneSlips = items
      .filter(
        s =>
          s.status === 'done' &&
          Boolean(s.imageUrl || s.fileUrl) &&
          Boolean(s.transferDate && s.transferHour !== '' && s.transferMinute !== '')
      )
      .map(toSlipEntry);
    const hasUploading = items.some(s => s.status === 'uploading');
    const hasError = items.some(s => s.status === 'error');
    const readyCount = items.filter(s => s.status === 'done').length;
    const totalCount = items.length;
    onSlipsChangeRef.current?.(doneSlips, {
      hasUploading,
      hasError,
      readyCount,
      totalCount,
      allReady: totalCount > 0 && !hasUploading && !hasError && doneSlips.length === totalCount
    });
  }, [items]);

  const uploadSingle = useCallback(
    async (targetId: string, uploadStudentId: string) => {
      const target = itemsRef.current.find(s => s.id === targetId);
      if (!target || !target.file) return;

      try {
        const compressed = await runtime.compress(target.file, maxDimension, quality);
        if (!mountedRef.current || studentIdRef.current !== uploadStudentId) return;

        let imageUrl = '';
        let fileUrl = '';
        let isInlineFallback = false;

        try {
          const res = await preUploadImage({
            studentId: uploadStudentId,
            base64Data: compressed.dataUrl.split(',')[1] || '',
            fileName: target.fileName.replace(/\.[^.]+$/, '') + '.jpg',
            mimeType: compressed.mimeType
          });
          imageUrl = res.imageUrl;
          fileUrl = res.fileUrl;
        } catch (uploadErr) {
          if (!resolvedAllowInline) {
            throw uploadErr;
          }
          const existingDoneEntries = itemsRef.current
            .filter(s => s.id !== targetId && s.status === 'done')
            .map(toSlipEntry);
          const candidateEntry: SlipEntry = {
            ...toSlipEntry(target),
            imageUrl: compressed.dataUrl,
            fileUrl: compressed.dataUrl,
            width: compressed.width,
            height: compressed.height
          };
          const projectedBytes =
            basePayloadBytes +
            measureProductSlipPatchBytes([...existingDoneEntries, candidateEntry]);

          if (projectedBytes > maxPayloadBytes) {
            throw new Error('ขนาดสลิปรวมใหญ่เกินขีดจำกัด กรุณาลองอัปโหลดใหม่');
          }
          imageUrl = compressed.dataUrl;
          fileUrl = compressed.dataUrl;
          isInlineFallback = true;
        }

        if (!mountedRef.current || studentIdRef.current !== uploadStudentId) return;

        setItems(prev =>
          prev.map(s =>
            s.id === targetId
              ? {
                  ...s,
                  imageUrl,
                  fileUrl,
                  width: compressed.width,
                  height: compressed.height,
                  isInlineFallback,
                  status: 'done',
                  error: ''
                }
              : s
          )
        );
      } catch (err) {
        if (!mountedRef.current || studentIdRef.current !== uploadStudentId) return;
        const message = err instanceof Error && err.message ? err.message : 'อัปโหลดภาพไม่สำเร็จ';
        setItems(prev =>
          prev.map(s =>
            s.id === targetId
              ? {
                  ...s,
                  status: 'error',
                  error: message
                }
              : s
          )
        );
      }
    },
    [basePayloadBytes, maxDimension, maxPayloadBytes, quality, resolvedAllowInline]
  );

  const processQueue = useCallback(async () => {
    if (queueRunningRef.current) return;
    queueRunningRef.current = true;
    try {
      while (mountedRef.current) {
        const nextItem = itemsRef.current.find(
          s => s.status === 'uploading' && !activeUploadIdsRef.current.has(s.id)
        );
        if (!nextItem) break;
        activeUploadIdsRef.current.add(nextItem.id);
        await uploadSingle(nextItem.id, studentIdRef.current);
      }
    } finally {
      queueRunningRef.current = false;
      if (
        mountedRef.current &&
        itemsRef.current.some(
          s => s.status === 'uploading' && !activeUploadIdsRef.current.has(s.id)
        )
      ) {
        void processQueue();
      }
    }
  }, [uploadSingle]);

  useEffect(() => {
    const uploadingIds = new Set(items.filter(s => s.status === 'uploading').map(s => s.id));
    for (const activeId of activeUploadIdsRef.current) {
      if (!uploadingIds.has(activeId)) {
        activeUploadIdsRef.current.delete(activeId);
      }
    }
    if (items.some(s => s.status === 'uploading' && !activeUploadIdsRef.current.has(s.id))) {
      void processQueue();
    }
  }, [items, processQueue]);

  const handleFiles = (fileList: FileList | null) => {
    if (disabled || !fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const nowParts = getBangkokDateParts(time.now());
    const validItems: UploadedSlipItem[] = [];
    let rejectedCount = 0;

    files.forEach((file, idx) => {
      if (!isAllowedSlipFile(file)) {
        rejectedCount++;
        return;
      }
      const id = `slip_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 8)}`;
      validItems.push({
        id,
        file,
        fileName: file.name || `slip-${idx + 1}.jpg`,
        previewUrl: URL.createObjectURL(file),
        imageUrl: '',
        fileUrl: '',
        status: 'uploading',
        error: '',
        transferDate: nowParts.date,
        transferHour: nowParts.hour,
        transferMinute: nowParts.minute
      });
    });

    if (rejectedCount > 0) {
      setSelectionError('รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WEBP ขนาดไม่เกิน 12 MB');
    } else {
      setSelectionError('');
    }

    if (validItems.length > 0) {
      setItems(prev => [...prev, ...validItems]);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (disabled) return;
    handleFiles(e.dataTransfer?.files || null);
  };

  const updateMeta = (
    id: string,
    field: 'transferDate' | 'transferHour' | 'transferMinute',
    value: string
  ) => {
    setItems(prev => prev.map(s => (s.id === id ? { ...s, [field]: value } : s)));
  };

  const removeSlip = (id: string) => {
    setItems(prev => {
      const target = prev.find(s => s.id === id);
      if (target && target.previewUrl && target.previewUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(target.previewUrl);
        } catch {
          // Ignore
        }
      }
      return prev.filter(s => s.id !== id);
    });
    activeUploadIdsRef.current.delete(id);
  };

  const retrySlip = (id: string) => {
    activeUploadIdsRef.current.delete(id);
    setItems(prev =>
      prev.map(s => (s.id === id ? { ...s, status: 'uploading', error: '' } : s))
    );
  };

  return (
    <div className={`slip-upload-card${className ? ` ${className}` : ''}`}>
      <div className="slip-upload-head">
        <label htmlFor={resolvedInputId} className="slip-upload-title">
          {title}
        </label>
        <span className="slip-upload-tag">แนบได้หลายใบ</span>
      </div>
      {note && <p className="slip-upload-note">{note}</p>}

      <input
        ref={fileInputRef}
        id={resolvedInputId}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
        multiple
        disabled={disabled}
        className="sr-only"
        onChange={handleInputChange}
      />

      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled ? 'true' : undefined}
        className={`slip-dropzone${isDragOver ? ' is-dragover' : ''}`}
        onClick={() => !disabled && fileInputRef.current?.click()}
        onKeyDown={e => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={e => {
          e.preventDefault();
          if (!disabled) setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
      >
        <div className="slip-dropzone-title">
          <Upload size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>เลือกรูปสลิป</span>
        </div>
        <div className="slip-dropzone-sub">JPG, PNG, WEBP ไม่เกิน 12 MB</div>
      </div>

      {selectionError && (
        <p className="error" role="alert">
          {selectionError}
        </p>
      )}

      {items.length > 0 && (
        <>
          <div className="slip-preview-list">
            {items.map((item, idx) => {
              const displayImg = item.imageUrl || item.previewUrl;
              return (
                <div key={item.id} className="slip-item-card is-new">
                  <div className="slip-item-head">
                    <div className="slip-item-meta">
                      <span className="slip-item-index">สลิปที่ {idx + 1}</span>
                      {item.status === 'uploading' && (
                        <span className="slip-badge-uploading">
                          <span className="ui-spinner ui-spinner-sm" aria-hidden="true" />
                          <span>กำลังอัปโหลด...</span>
                        </span>
                      )}
                      {item.status === 'done' && (
                        <span className="slip-badge-done">
                          <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                          <span>พร้อมส่งแล้ว</span>
                        </span>
                      )}
                      {item.status === 'error' && (
                        <>
                          <span className="slip-badge-error">{item.error || 'อัปโหลดไม่สำเร็จ'}</span>
                          <Button
                            variant="secondary"
                            size="sm"
                            className="slip-retry-inline"
                            disabled={disabled}
                            icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
                            onClick={() => retrySlip(item.id)}
                          >
                            ลองใหม่
                          </Button>
                        </>
                      )}
                    </div>
                    <CloseButton
                      className="slip-remove-btn"
                      aria-label={`ลบสลิปที่ ${idx + 1}`}
                      disabled={disabled}
                      onClick={() => removeSlip(item.id)}
                    />
                  </div>

                  <div className="slip-item-body">
                    <div className="slip-thumb-col">
                      <SafeImage
                        src={displayImg}
                        alt={`ภาพสลิปที่ ${idx + 1}`}
                        lightbox
                        lightboxTitle={`ภาพสลิปที่ ${idx + 1}`}
                        className="slip-item-thumb slip-preview-thumb"
                      />
                      <div className="slip-file-name" title={item.fileName}>
                        {item.fileName}
                      </div>
                    </div>

                    <div className="slip-datetime-col">
                      <label className="slip-datetime-label" htmlFor={`${item.id}-date`}>
                        <Clock size={14} strokeWidth={1.75} aria-hidden="true" />
                        <span>วันและเวลาที่โอน สลิปที่ {idx + 1}</span>
                      </label>
                      <div className="slip-datetime-inputs">
                        <input
                          id={`${item.id}-date`}
                          type="date"
                          aria-label={`วันที่โอนสลิปที่ ${idx + 1}`}
                          value={item.transferDate}
                          disabled={disabled}
                          onChange={e => updateMeta(item.id, 'transferDate', e.target.value)}
                        />
                        <select
                          aria-label={`ชั่วโมงที่โอนสลิปที่ ${idx + 1}`}
                          value={item.transferHour}
                          disabled={disabled}
                          onChange={e => updateMeta(item.id, 'transferHour', e.target.value)}
                        >
                          <option value="">ชม.</option>
                          {HOURS.map(h => (
                            <option key={h} value={h}>
                              {h} น.
                            </option>
                          ))}
                        </select>
                        <span className="slip-time-sep">:</span>
                        <select
                          aria-label={`นาทีที่โอนสลิปที่ ${idx + 1}`}
                          value={item.transferMinute}
                          disabled={disabled}
                          onChange={e => updateMeta(item.id, 'transferMinute', e.target.value)}
                        >
                          <option value="">นาที</option>
                          {MINUTES.map(m => (
                            <option key={m} value={m}>
                              {m} นาที
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <Button
            variant="secondary"
            block
            disabled={disabled}
            className="slip-add-more-btn"
            style={{ display: 'flex' }}
            icon={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => fileInputRef.current?.click()}
          >
            เพิ่มสลิปอีกใบ
          </Button>
        </>
      )}
    </div>
  );
};

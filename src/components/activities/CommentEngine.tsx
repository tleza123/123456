import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, Info, MessageSquare, RefreshCw, Send, Trash2, User } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useActivityListener } from '../../hooks/useActivityListener';
import { runtime } from '../../lib/runtime';
import { time } from '../../lib/time';
import {
  deleteOwnCommentRecord,
  loadComments,
  postCommentRecord
} from '../../services/activityService';
import { isActivityOpenNow } from '../../services/configService';
import type { Activity, CommentRecord } from '../../types/activity';
import { CountdownTimer } from '../common/CountdownTimer';
import { SafeImage } from '../common/SafeImage';
import { Button } from '../ui/Button';
import { CloseButton } from '../ui/CloseButton';
import { IconButton } from '../ui/IconButton';

export interface CommentEngineProps {
  task: Activity;
}

function mergeComments(
  liveRows: CommentRecord[] | null,
  fallbackRows: CommentRecord[],
  seenLiveIds: Set<string>
): CommentRecord[] {
  const byId = new Map<string, CommentRecord>();
  if (liveRows !== null) {
    for (const row of liveRows) {
      if (row?.id) byId.set(row.id, row);
    }
  }
  for (const row of fallbackRows) {
    if (!row?.id) continue;
    if (liveRows !== null && seenLiveIds.has(row.id)) continue;
    if (!byId.has(row.id)) {
      byId.set(row.id, row);
    }
  }
  return Array.from(byId.values());
}

export const CommentEngine: React.FC<CommentEngineProps> = ({ task }) => {
  const { studentId, studentName } = useAuth();
  const [comments, setComments] = useState<CommentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [messageText, setMessageText] = useState('');
  const [attachedImg, setAttachedImg] = useState('');
  const [posting, setPosting] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;
  const liveCommentsRef = useRef<CommentRecord[] | null>(null);
  const fallbackCommentsRef = useRef<CommentRecord[]>([]);
  const seenLiveCommentIdsRef = useRef<Set<string>>(new Set());

  const allowImage = task.allowImageInComment !== false;
  const allowDelete = task.allowDeleteOwn !== false;

  const fetchComments = useCallback(
    async (isRefresh = false) => {
      const identity = studentId;
      if (!identity || !task.id) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(false);

      try {
        const rows = await runtime.request(
          `student:comments:${identity}:${task.id}`,
          () => loadComments(task.id),
          isRefresh ? 0 : 15000,
          isRefresh
        );
        if (studentIdRef.current !== identity) return;
        fallbackCommentsRef.current = rows;
        setComments(mergeComments(liveCommentsRef.current, rows, seenLiveCommentIdsRef.current));
      } catch {
        if (studentIdRef.current === identity) setLoadError(true);
      } finally {
        if (studentIdRef.current === identity) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [studentId, task.id]
  );

  useEffect(() => {
    liveCommentsRef.current = null;
    fallbackCommentsRef.current = [];
    seenLiveCommentIdsRef.current.clear();
    void fetchComments(false);
  }, [fetchComments]);

  useActivityListener<CommentRecord>({
    enabled: Boolean(studentId && task.id),
    collectionName: 'comments',
    activityId: task.id,
    studentId,
    onData: useCallback((rows: CommentRecord[]) => {
      for (const row of rows) {
        if (row?.id) seenLiveCommentIdsRef.current.add(row.id);
      }
      liveCommentsRef.current = rows;
      setComments(mergeComments(rows, fallbackCommentsRef.current, seenLiveCommentIdsRef.current));
      setLoading(false);
      setLoadError(false);
    }, [])
  });

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !allowImage) return;
    if (!isActivityOpenNow(task)) return;

    const identity = studentId;
    try {
      const compressed = await runtime.compress(file, 800, 0.7);
      if (studentIdRef.current !== identity || !allowImage) return;
      setAttachedImg(compressed.dataUrl);
      setFeedback(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'กรุณาเลือกภาพขนาดไม่เกิน 12 MB'
      });
    }
  };

  const handlePost = async () => {
    const identity = studentId;
    if (!identity) {
      setFeedback({ type: 'err', text: 'กรุณาเข้าสู่ระบบก่อนแสดงความคิดเห็น' });
      return;
    }
    const cleanText = messageText.trim();
    const imgToSave = allowImage ? attachedImg : '';
    if (!cleanText && !imgToSave) {
      setFeedback({ type: 'err', text: 'กรุณาพิมพ์ข้อความหรือแนบรูป' });
      return;
    }
    if (navigator.onLine === false) {
      setFeedback({ type: 'err', text: 'ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่' });
      return;
    }

    const lockKey = `student:write:postComment:${identity}:${task.id}`;
    if (!runtime.lock(lockKey)) return;
    setPosting(true);
    setFeedback(null);

    try {
      await time.sync();
      if (studentIdRef.current !== identity) return;
      if (!isActivityOpenNow(task)) {
        setFeedback({ type: 'err', text: 'กิจกรรมนี้ปิดรับแล้ว' });
        return;
      }

      const created = await postCommentRecord({
        task,
        studentId: identity,
        studentName,
        message: cleanText,
        imageUrl: imgToSave
      });
      if (studentIdRef.current !== identity) return;

      fallbackCommentsRef.current = [
        created,
        ...fallbackCommentsRef.current.filter(c => c.id !== created.id)
      ];
      if (liveCommentsRef.current !== null) {
        liveCommentsRef.current = [
          created,
          ...liveCommentsRef.current.filter(c => c.id !== created.id)
        ];
      }
      setComments(prev => [created, ...prev.filter(c => c.id !== created.id)]);
      setMessageText('');
      setAttachedImg('');
      setFeedback({ type: 'ok', text: 'ส่งความคิดเห็นแล้ว' });
    } catch (err) {
      if (studentIdRef.current === identity) {
        setFeedback({
          type: 'err',
          text: `เกิดข้อผิดพลาด: ${err instanceof Error ? err.message : 'ส่งไม่สำเร็จ'}`
        });
      }
    } finally {
      runtime.unlock(lockKey);
      setPosting(false);
    }
  };

  const handleDelete = async (docId: string) => {
    const identity = studentId;
    if (!identity || !allowDelete) return;
    if (!window.confirm('ลบความคิดเห็นนี้?')) return;
    setDeletingId(docId);
    try {
      const ok = await deleteOwnCommentRecord({ docId, activityId: task.id, studentId: identity });
      if (ok && studentIdRef.current === identity) {
        fallbackCommentsRef.current = fallbackCommentsRef.current.filter(c => c.id !== docId);
        if (liveCommentsRef.current) {
          liveCommentsRef.current = liveCommentsRef.current.filter(c => c.id !== docId);
        }
        setComments(prev => prev.filter(c => c.id !== docId));
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'ลบความคิดเห็นไม่สำเร็จ'
      });
    } finally {
      setDeletingId('');
    }
  };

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
        <div style={{ marginBottom: '0.75rem' }}>
          <CountdownTimer endDate={task.endDate} />
        </div>

        {task.commentGuidelines && (
          <div
            className="checkin-meta-card"
            style={{
              padding: '0.75rem 1rem',
              fontSize: '0.875rem',
              color: 'var(--text-body)',
              lineHeight: 1.65
            }}
          >
            <span className="activity-panel-title" style={{ fontSize: '0.875rem' }}>
              <Info size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>ข้อตกลง</span>
            </span>
            <span>{runtime.stripEmojis(task.commentGuidelines)}</span>
          </div>
        )}

        <div className="comment-form-card">
          <label
            htmlFor={`comment-input-${task.id}`}
            className="activity-panel-title"
            style={{ fontSize: '0.875rem', marginBottom: '0.5rem' }}
          >
            <MessageSquare size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>แสดงความคิดเห็น</span>
          </label>

          <textarea
            id={`comment-input-${task.id}`}
            placeholder="พิมพ์ความคิดเห็น..."
            style={{ minHeight: '5.625rem', marginBottom: '0.75rem' }}
            value={messageText}
            disabled={posting}
            onChange={e => setMessageText(e.target.value)}
          />

          {allowImage && (
            <>
              <div className="comment-attach-bar">
                <label
                  className="checkin-upload-label"
                  htmlFor={`comment-file-${task.id}`}
                  tabIndex={0}
                  role="button"
                  style={{ margin: 0, width: 'auto' }}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                >
                  <Camera size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>แนบรูปภาพ</span>
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  id={`comment-file-${task.id}`}
                  accept="image/*"
                  className="sr-only"
                  onChange={handleImageSelect}
                />
              </div>

              {attachedImg && (
                <div
                  id={`comment-img-preview-box-${task.id}`}
                  className="img-attach-preview-box"
                  style={{ display: 'flex' }}
                >
                  <SafeImage
                    id={`comment-img-preview-${task.id}`}
                    src={attachedImg}
                    alt="ตัวอย่างรูปแนบ"
                    lightbox
                    className="img-attach-preview-thumb"
                  />
                  <span className="comment-attach-label">รูปภาพที่แนบ</span>
                  <CloseButton
                    aria-label="ลบรูปที่แนบ"
                    onClick={() => setAttachedImg('')}
                  />
                </div>
              )}
            </>
          )}

          <Button
            id={`btn-post-comment-${task.id}`}
            variant="success"
            block
            loading={posting}
            loadingLabel="กำลังส่ง..."
            icon={<Send size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={handlePost}
          >
            ส่งความคิดเห็น
          </Button>

          <div
            id={`comment-msg-${task.id}`}
            className="activity-inline-msg"
            role="status"
            aria-live="polite"
          >
            {feedback && (
              <span className={feedback.type === 'ok' ? 'activity-inline-ok' : 'activity-inline-err'}>
                {feedback.type === 'ok' && <Check size={14} strokeWidth={1.75} aria-hidden="true" />}
                <span>{feedback.text}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      <div>
        <div className="activity-panel-head">
          <h3 className="activity-panel-title">ข้อความทั้งหมด</h3>
          <div className="activity-panel-meta">
            <span id={`comment-count-${task.id}`} className="activity-panel-count">
              {loading ? 'กำลังโหลด...' : `${comments.length} ความคิดเห็น`}
            </span>
            <Button
              id={`btn-comment-refresh-${task.id}`}
              variant="secondary"
              size="sm"
              loading={refreshing}
              loadingLabel="กำลังโหลด..."
              icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
              onClick={() => void fetchComments(true)}
            >
              รีเฟรช
            </Button>
          </div>
        </div>

        <div id={`comment-list-${task.id}`} className="comment-list-scroll">
          {loadError ? (
            <div style={{ textAlign: 'center', padding: '1.25rem', color: 'var(--danger)' }}>
              โหลดความคิดเห็นไม่สำเร็จ กรุณาลองใหม่
            </div>
          ) : comments.length === 0 && !loading ? (
            <div className="empty-state-dashed">ยังไม่มีความคิดเห็น</div>
          ) : (
            comments.map(c => {
              const isMine = String(c.studentId) === String(studentId);
              return (
                <div key={c.id} className="comment-card">
                  <div className="comment-header">
                    <div className="comment-user">
                      <span className="comment-avatar">
                        <User size={14} strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <span>{runtime.stripEmojis(c.studentName || 'นักศึกษา')}</span>
                      {isMine && <span className="comment-self-tag">คุณ</span>}
                    </div>
                    <div className="comment-header-actions">
                      <span className="comment-time">{c.formattedTime || ''}</span>
                      {isMine && allowDelete && (
                        <IconButton
                          variant="danger"
                          aria-label="ลบความคิดเห็น"
                          disabled={deletingId === c.id}
                          onClick={() => void handleDelete(c.id)}
                        >
                          <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                        </IconButton>
                      )}
                    </div>
                  </div>
                  {c.message && <div className="comment-body">{c.message}</div>}
                  {c.imageUrl && (
                    <SafeImage
                      src={c.imageUrl}
                      alt="ภาพประกอบความคิดเห็น"
                      lightbox
                      className="comment-img-attachment"
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

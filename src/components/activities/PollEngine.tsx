import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Check, RefreshCw } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useActivityListener } from '../../hooks/useActivityListener';
import { runtime } from '../../lib/runtime';
import { time } from '../../lib/time';
import { loadPollVotes, submitPollVoteTransaction } from '../../services/activityService';
import { isActivityOpenNow } from '../../services/configService';
import type { Activity, PollVoteRecord } from '../../types/activity';
import { CountdownTimer } from '../common/CountdownTimer';
import { SafeImage } from '../common/SafeImage';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

export interface PollEngineProps {
  task: Activity;
}

function mergePollVotes(
  liveRows: PollVoteRecord[] | null,
  fallbackRows: PollVoteRecord[],
  seenLiveStudentIds: Set<string>
): PollVoteRecord[] {
  const byStudent = new Map<string, PollVoteRecord>();
  const anonymousRows: PollVoteRecord[] = [];
  for (const row of fallbackRows) {
    const sid = row?.studentId ? String(row.studentId) : '';
    if (!sid) {
      anonymousRows.push(row);
      continue;
    }
    if (liveRows !== null && seenLiveStudentIds.has(sid)) continue;
    byStudent.set(sid, row);
  }
  if (liveRows !== null) {
    for (const row of liveRows) {
      const sid = row?.studentId ? String(row.studentId) : '';
      if (!sid) {
        anonymousRows.push(row);
        continue;
      }
      byStudent.set(sid, row);
    }
  }
  return [...byStudent.values(), ...anonymousRows];
}

export const PollEngine: React.FC<PollEngineProps> = ({ task }) => {
  const { studentId, studentName } = useAuth();
  const options = useMemo(
    () => (Array.isArray(task.pollOptions) && task.pollOptions.length ? task.pollOptions : ['เห็นด้วย', 'ไม่เห็นด้วย']),
    [task.pollOptions]
  );
  const optionImages = useMemo(
    () => (Array.isArray(task.pollOptionImages) ? task.pollOptionImages : []),
    [task.pollOptionImages]
  );

  const [votes, setVotes] = useState<PollVoteRecord[]>([]);
  const [loadingVotes, setLoadingVotes] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;
  const liveVotesRef = useRef<PollVoteRecord[] | null>(null);
  const fallbackVotesRef = useRef<PollVoteRecord[]>([]);
  const seenLiveStudentIdsRef = useRef<Set<string>>(new Set());

  const fetchVotes = useCallback(
    async (isRefresh = false) => {
      const identity = studentId;
      if (!identity || !task.id) return;
      if (isRefresh) setRefreshing(true);
      else setLoadingVotes(true);
      setLoadError(false);

      try {
        const rows = await runtime.request(
          `student:poll:${identity}:${task.id}`,
          () => loadPollVotes(task.id),
          isRefresh ? 0 : 15000,
          isRefresh
        );
        if (studentIdRef.current !== identity) return;
        fallbackVotesRef.current = rows;
        setVotes(mergePollVotes(liveVotesRef.current, rows, seenLiveStudentIdsRef.current));
      } catch {
        if (studentIdRef.current === identity) setLoadError(true);
      } finally {
        if (studentIdRef.current === identity) {
          setLoadingVotes(false);
          setRefreshing(false);
        }
      }
    },
    [studentId, task.id]
  );

  useEffect(() => {
    liveVotesRef.current = null;
    fallbackVotesRef.current = [];
    seenLiveStudentIdsRef.current.clear();
    void fetchVotes(false);
  }, [fetchVotes]);

  useActivityListener<PollVoteRecord>({
    enabled: Boolean(studentId && task.id),
    collectionName: 'votes',
    activityId: task.id,
    studentId,
    onData: useCallback((rows: PollVoteRecord[]) => {
      for (const row of rows) {
        if (row?.studentId) seenLiveStudentIdsRef.current.add(String(row.studentId));
      }
      liveVotesRef.current = rows;
      setVotes(mergePollVotes(rows, fallbackVotesRef.current, seenLiveStudentIdsRef.current));
      setLoadingVotes(false);
      setLoadError(false);
    }, [])
  });

  const myVote = useMemo(
    () => votes.find(v => String(v.studentId) === String(studentId)) || null,
    [studentId, votes]
  );

  useEffect(() => {
    if (myVote && Number.isInteger(myVote.optionIndex) && selectedIndex === null) {
      setSelectedIndex(myVote.optionIndex);
    }
  }, [myVote, selectedIndex]);

  const counts = useMemo(() => {
    const map: Record<number, number> = {};
    options.forEach((_, idx) => {
      map[idx] = 0;
    });
    votes.forEach(v => {
      if (map[v.optionIndex] !== undefined) map[v.optionIndex]++;
    });
    return map;
  }, [options, votes]);

  const totalVotes = votes.length;
  const allowChange = task.allowChangeVote !== false;
  const showResults = task.showResults !== false;
  const lockedByVote = Boolean(myVote && !allowChange);
  const activeSelected = selectedIndex !== null ? selectedIndex : myVote ? myVote.optionIndex : null;

  const handleSelectOption = (idx: number) => {
    if (!isActivityOpenNow(task) || lockedByVote || submitting) return;
    setSelectedIndex(idx);
    setFeedback(null);
  };

  const handleSubmitVote = async () => {
    const identity = studentId;
    if (!identity) {
      setFeedback({ type: 'err', text: 'กรุณาเข้าสู่ระบบก่อนโหวต' });
      return;
    }
    if (activeSelected === null || !Number.isInteger(activeSelected) || activeSelected < 0 || activeSelected >= options.length) {
      setFeedback({ type: 'err', text: 'กรุณาเลือกตัวเลือกก่อนโหวต' });
      return;
    }
    if (lockedByVote) {
      setFeedback({ type: 'err', text: 'กิจกรรมนี้ไม่อนุญาตให้เปลี่ยนผลโหวต' });
      return;
    }
    if (navigator.onLine === false) {
      setFeedback({ type: 'err', text: 'ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่' });
      return;
    }

    const lockKey = `student:write:submitSelectedVote:${identity}:${task.id}`;
    if (!runtime.lock(lockKey)) return;
    setSubmitting(true);
    setFeedback(null);

    try {
      await time.sync();
      if (studentIdRef.current !== identity) return;
      if (!isActivityOpenNow(task)) {
        setFeedback({ type: 'err', text: 'กิจกรรมนี้ปิดรับแล้ว' });
        return;
      }

      const voteData = await submitPollVoteTransaction({
        task,
        studentId: identity,
        studentName,
        optionIndex: activeSelected,
        optionText: options[activeSelected] || '',
        getCurrentStudentId: () => studentIdRef.current,
        isActivityStillOpen: () => isActivityOpenNow(task)
      });
      if (studentIdRef.current !== identity) return;

      fallbackVotesRef.current = [
        ...fallbackVotesRef.current.filter(v => String(v.studentId) !== identity),
        voteData
      ];
      if (liveVotesRef.current !== null) {
        liveVotesRef.current = [
          ...liveVotesRef.current.filter(v => String(v.studentId) !== identity),
          voteData
        ];
      }
      setVotes(prev => {
        const next = prev.filter(v => String(v.studentId) !== identity);
        next.push(voteData);
        return next;
      });
      setFeedback({
        type: 'ok',
        text: `บันทึกผลโหวตแล้ว ข้อ ${activeSelected + 1}: ${runtime.stripEmojis(options[activeSelected])}`
      });
    } catch (err) {
      if (studentIdRef.current === identity) {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'บันทึกผลโหวตไม่สำเร็จ'
        });
      }
    } finally {
      runtime.unlock(lockKey);
      setSubmitting(false);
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

        <div className="poll-meta-row">
          <CountdownTimer endDate={task.endDate} />
          <Badge variant={allowChange ? 'primary' : 'neutral'}>
            {allowChange ? 'เปลี่ยนโหวตได้' : 'โหวตได้ครั้งเดียว'}
          </Badge>
          <Badge variant={showResults ? 'success' : 'neutral'}>
            {showResults ? 'แสดงผลคะแนน' : 'ไม่เปิดแสดงผลคะแนน'}
          </Badge>
        </div>
      </div>

      <div>
        <div className="poll-box" style={{ marginTop: 0 }}>
          <div className="activity-panel-head">
            <span className="activity-panel-title">
              <BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />
              <span>ตัวเลือกโหวต</span>
            </span>
            <div className="activity-panel-meta">
              <span id={`poll-total-${task.id}`} className="activity-panel-count">
                {loadingVotes
                  ? 'กำลังโหลด...'
                  : loadError
                    ? 'โหลดคะแนนไม่สำเร็จ'
                    : !showResults
                      ? 'ไม่เปิดแสดงผลคะแนน'
                      : `โหวตแล้ว ${totalVotes} คน`}
              </span>
              <Button
                id={`btn-poll-refresh-${task.id}`}
                variant="secondary"
                size="sm"
                loading={refreshing}
                loadingLabel="กำลังอัปเดต..."
                icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
                onClick={() => void fetchVotes(true)}
              >
                อัปเดต
              </Button>
            </div>
          </div>

          <div id={`poll-options-container-${task.id}`}>
            {options.map((opt, idx) => {
              const count = counts[idx] || 0;
              const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
              const isSelected = activeSelected === idx;
              const optImg = optionImages[idx] || '';
              return (
                <div
                  key={idx}
                  id={`poll-opt-${task.id}-${idx}`}
                  role="button"
                  tabIndex={lockedByVote ? -1 : 0}
                  aria-pressed={isSelected}
                  aria-disabled={lockedByVote ? 'true' : undefined}
                  className={`poll-option-card${isSelected ? ' selected' : ''}`}
                  onClick={() => handleSelectOption(idx)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectOption(idx);
                    }
                  }}
                >
                  {showResults && (
                    <div
                      id={`poll-bar-${task.id}-${idx}`}
                      className="poll-bar-bg"
                      style={{ width: '100%', transform: `scaleX(${pct / 100})`, transformOrigin: 'left center' }}
                    />
                  )}
                  <div className="poll-option-content">
                    <span className="poll-opt-label">
                      {optImg && (
                        <SafeImage
                          src={optImg}
                          alt={`ภาพประกอบตัวเลือกที่ ${idx + 1}`}
                          lightbox
                          lightboxTitle={runtime.stripEmojis(opt)}
                          className="poll-opt-thumb"
                        />
                      )}
                      <span className="poll-opt-num">{idx + 1}.</span>
                      <span>{runtime.stripEmojis(opt)}</span>
                    </span>
                    {showResults && (
                      <span id={`poll-stat-${task.id}-${idx}`} className="poll-status-tag">
                        {count} โหวต · {pct}%
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div id={`poll-action-box-${task.id}`} style={{ marginTop: '1rem' }}>
            <Button
              id={`btn-vote-${task.id}`}
              variant="success"
              block
              disabled={lockedByVote || submitting}
              loading={submitting}
              loadingLabel="กำลังบันทึก..."
              icon={
                myVote && !allowChange ? (
                  <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                ) : myVote ? (
                  <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                )
              }
              onClick={handleSubmitVote}
            >
              {myVote ? (allowChange ? 'เปลี่ยนโหวต' : 'โหวตแล้ว') : 'ยืนยันโหวต'}
            </Button>
          </div>

          <div id={`poll-msg-${task.id}`} className="activity-inline-msg" role="status" aria-live="polite">
            {feedback ? (
              <span className={feedback.type === 'ok' ? 'activity-inline-ok' : 'activity-inline-err'}>
                {feedback.type === 'ok' && <Check size={14} strokeWidth={1.75} aria-hidden="true" />}
                <span>{feedback.text}</span>
              </span>
            ) : myVote ? (
              <span className="activity-inline-ok">
                <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  คุณโหวตแล้ว ข้อ {myVote.optionIndex + 1}: {runtime.stripEmojis(myVote.optionText)}
                </span>
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Check, Clock, MapPin, RefreshCw, Ticket } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useConfig } from '../../contexts/ConfigContext';
import { useServerTime } from '../../hooks/useServerTime';
import { formatScheduleTime, geo, hasValidCheckinCoords } from '../../lib/geo';
import { getRegBounds, registration } from '../../lib/registration';
import { runtime } from '../../lib/runtime';
import { formatBangkokNow, time } from '../../lib/time';
import {
  readRegDocFresh,
  submitRegistrationCheckinTransaction,
  submitRegistrationTransaction
} from '../../services/activityService';
import { syncRowToMasterSheet } from '../../services/sheetsService';
import type { Activity, RegistrationRecord, RegistrationShape } from '../../types/activity';
import { SafeImage } from '../common/SafeImage';
import { Button } from '../ui/Button';

export interface RegistrationEngineProps {
  task: Activity;
}

const CHECKIN_LOCATION_TTL_MS = 120000;

export const RegistrationShapeSvg: React.FC<{
  shape?: RegistrationShape | string;
  color?: string;
  size?: number;
}> = ({ shape = 'heart', color = '#133e87', size = 20 }) => {
  const safeColor = typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : '#133e87';
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={safeColor}
      aria-hidden="true"
      style={{ verticalAlign: 'middle', flexShrink: 0 }}
    >
      {shape === 'star' ? (
        <path d="M12 2.5l2.9 6.2 6.6.7-5 4.5 1.4 6.6L12 17.2l-5.9 3.3 1.4-6.6-5-4.5 6.6-.7z" />
      ) : shape === 'circle' ? (
        <circle cx="12" cy="12" r="9" />
      ) : shape === 'square' ? (
        <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      ) : shape === 'triangle' ? (
        <path d="M12 3l9.5 17h-19z" />
      ) : shape === 'diamond' ? (
        <path d="M12 2.5l9 9.5-9 9.5-9-9.5z" />
      ) : (
        <path d="M12 21s-7.5-4.6-9.6-9.2C1 8.6 3 5 6.5 5c2 0 3.5 1.1 5.5 3.2C14 6.1 15.5 5 17.5 5 21 5 23 8.6 21.6 11.8 19.5 16.4 12 21 12 21z" />
      )}
    </svg>
  );
};

function regCacheKey(actId: string, studentId: string): string {
  return `de06_reg_pass_${actId}_${studentId}`;
}

export const RegistrationEngine: React.FC<RegistrationEngineProps> = ({ task }) => {
  const { studentId, studentName } = useAuth();
  const { appConfig } = useConfig();
  const { retrySync } = useServerTime(0);

  const bounds = useMemo(() => getRegBounds(task), [task]);
  const startCode = useMemo(() => registration.formatCode(task, bounds.startNum), [bounds.startNum, task]);
  const endCode = useMemo(() => registration.formatCode(task, bounds.endNum), [bounds.endNum, task]);
  const regOpenText = formatScheduleTime(task.regStart);
  const regCloseText = formatScheduleTime(task.regEnd || task.endDate);
  const ciOpenText = formatScheduleTime(task.regCheckinStart);
  const ciCloseText = formatScheduleTime(task.regCheckinEnd);

  const [phase, setPhase] = useState<'loading' | 'time_error' | 'pass' | 'before' | 'closed' | 'full' | 'register' | 'load_error'>('loading');
  const [passRecord, setPassRecord] = useState<RegistrationRecord | null>(null);
  const [remainingSeats, setRemainingSeats] = useState<number>(bounds.total);
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regMsg, setRegMsg] = useState('');

  const [ciLoc, setCiLoc] = useState<{ lat: number; lng: number; distance: number; fetchedAt: number } | null>(null);
  const [ciLocating, setCiLocating] = useState(false);
  const [ciLocStatus, setCiLocStatus] = useState<{ type: 'ok' | 'warn' | 'err'; text: string; distance?: number } | null>(null);
  const [ciSubmitting, setCiSubmitting] = useState(false);
  const [ciMsg, setCiMsg] = useState<{ type: 'warn' | 'err'; text: string } | null>(null);

  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;
  const reqGenRef = useRef(0);

  const initReg = useCallback(
    async (forceResync = false) => {
      const identity = studentId;
      if (!identity || !task.id) return;
      const gen = ++reqGenRef.current;
      setPhase('loading');
      setRegMsg('');
      setCiMsg(null);

      try {
        await runtime.request(
          `student:reg:${identity}:${task.id}`,
          async () => {
            const ok = forceResync ? await retrySync() : await time.ready();
            if (studentIdRef.current !== identity || reqGenRef.current !== gen) return;
            if (!ok && !time.isSynced()) {
              setPhase('time_error');
              return;
            }

            const regId = `reg_${task.id}_${identity}`;
            const cntId = `reg_counter_${task.id}`;
            const [regSnap, cntSnap] = await Promise.all([
              readRegDocFresh(regId),
              readRegDocFresh(cntId)
            ]);
            if (studentIdRef.current !== identity || reqGenRef.current !== gen) return;

            if (regSnap && regSnap.exists) {
              const rec = regSnap.data() as RegistrationRecord;
              runtime.write(regCacheKey(task.id, identity), rec);
              setPassRecord(rec);
              setPhase('pass');
              return;
            }

            const fromCache = Boolean(regSnap && regSnap.metadata && regSnap.metadata.fromCache);
            if (fromCache) {
              const cached = runtime.read<RegistrationRecord>(
                regCacheKey(task.id, identity),
                v => Boolean(v && typeof v === 'object')
              );
              if (cached) {
                setPassRecord(cached);
                setPhase('pass');
                return;
              }
            } else {
              runtime.storage.removeItem(regCacheKey(task.id, identity));
            }

            const cntData = cntSnap && cntSnap.exists ? (cntSnap.data() as Record<string, unknown>) : {};
            const nextNum = Number.isFinite(Number(cntData.nextNumber))
              ? Math.max(bounds.startNum, Number(cntData.nextNumber))
              : bounds.startNum;
            const remaining = Math.max(0, bounds.endNum - nextNum + 1);
            setRemainingSeats(remaining);

            const win = registration.regWindow(task, time.now());
            if (win === 'before') {
              setPhase('before');
              return;
            }
            if (win === 'closed') {
              setPhase('closed');
              return;
            }
            if (remaining <= 0) {
              setPhase('full');
              return;
            }
            setPhase('register');
          },
          0,
          forceResync
        );
      } catch {
        if (studentIdRef.current === identity && reqGenRef.current === gen) {
          setPhase('load_error');
        }
      }
    },
    [bounds.endNum, bounds.startNum, retrySync, studentId, task]
  );

  useEffect(() => {
    setCiLoc(null);
    setCiLocStatus(null);
    void initReg(false);
  }, [initReg]);

  const handleRetry = async () => {
    runtime.invalidate(`student:reg:${studentId}:${task.id}`);
    await initReg(true);
  };

  const handleSubmitRegistration = async () => {
    const identity = studentId;
    if (!identity) return;
    setRegMsg('');
    if (navigator.onLine === false) {
      setRegMsg('ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่');
      return;
    }

    const lockKey = `student:write:reg:${identity}:${task.id}`;
    if (!runtime.lock(lockKey)) return;
    setRegSubmitting(true);

    try {
      const timeOk = await retrySync();
      if (studentIdRef.current !== identity) return;
      if (!timeOk) {
        setPhase('time_error');
        return;
      }
      if (registration.regWindow(task, time.now()) !== 'open') {
        await initReg(false);
        return;
      }

      const registeredAt = formatBangkokNow(time.now());
      const created = await submitRegistrationTransaction({
        task,
        studentId: identity,
        studentName,
        registeredAt,
        getCurrentStudentId: () => studentIdRef.current
      });
      if (studentIdRef.current !== identity) return;

      runtime.write(regCacheKey(task.id, identity), created);
      syncRowToMasterSheet(
        appConfig,
        task,
        created.regCode,
        ['เลขลงทะเบียน', 'รหัสนักศึกษา', 'ชื่อ', 'เวลาลงทะเบียน', 'สถานะเช็คอิน', 'เวลาเช็คอิน', 'วิธีเช็คอิน', 'กลุ่ม'],
        [
          created.regCode,
          identity,
          studentName || '',
          registeredAt,
          'ยังไม่เช็คอิน',
          '',
          '',
          created.regGroup ? registration.groupLabel(created.regGroup) : ''
        ]
      );
      setPassRecord(created);
      setPhase('pass');
    } catch (err) {
      if (studentIdRef.current !== identity) return;
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'already_registered' || msg === 'full') {
        runtime.invalidate(`student:reg:${identity}:${task.id}`);
        void initReg(true);
        return;
      }
      if (msg === 'identity') return;
      setRegMsg('ลงทะเบียนไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      runtime.unlock(lockKey);
      setRegSubmitting(false);
    }
  };

  const handleLocateForCheckin = () => {
    const identity = studentId;
    if (!identity || ciLocating || ciSubmitting) return;
    setCiMsg(null);

    if (!time.isSynced()) {
      setPhase('time_error');
      return;
    }

    const coordsCfg = hasValidCheckinCoords(task.checkinLat, task.checkinLng);
    if (!coordsCfg) {
      setCiLoc(null);
      setCiLocStatus({
        type: 'err',
        text: 'ยังไม่ได้ตั้งค่าพิกัดจุดเช็คชื่อ กรุณาติดต่อผู้ดูแลระบบ'
      });
      return;
    }

    if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
      setCiLoc(null);
      setCiLocStatus({ type: 'err', text: 'เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง' });
      return;
    }

    const radius = Number(task.checkinRadius) || 100;
    setCiLocating(true);
    setCiLocStatus({ type: 'warn', text: 'กำลังค้นหาตำแหน่ง...' });

    navigator.geolocation.getCurrentPosition(
      pos => {
        if (studentIdRef.current !== identity) return;
        setCiLocating(false);
        const lat = Number(pos?.coords?.latitude);
        const lng = Number(pos?.coords?.longitude);
        if (!geo.valid(lat, lng)) {
          setCiLoc(null);
          setCiLocStatus({
            type: 'err',
            text: 'พิกัดที่ได้รับไม่ถูกต้อง กรุณาลองตรวจสอบตำแหน่งอีกครั้ง'
          });
          return;
        }
        const rawDist = geo.distance(lat, lng, coordsCfg.lat, coordsCfg.lng);
        if (!Number.isFinite(rawDist)) {
          setCiLoc(null);
          setCiLocStatus({
            type: 'err',
            text: 'ไม่สามารถคำนวณระยะห่างได้ กรุณาติดต่อผู้ดูแลระบบ'
          });
          return;
        }
        const distance = Math.round(rawDist * 10) / 10;
        if (rawDist > radius) {
          const outsideBy = Math.max(0.1, Math.round((rawDist - radius) * 10) / 10);
          setCiLoc(null);
          setCiLocStatus({
            type: 'err',
            distance,
            text: `อยู่นอกพื้นที่เช็คชื่อ ห่างจากขอบเขต ${outsideBy} เมตร`
          });
        } else {
          setCiLoc({ lat, lng, distance, fetchedAt: time.now() });
          setCiLocStatus({ type: 'ok', distance, text: 'อยู่ในพื้นที่เช็คชื่อแล้ว' });
        }
      },
      err => {
        if (studentIdRef.current !== identity) return;
        setCiLocating(false);
        setCiLoc(null);
        let msg = 'ตรวจสอบตำแหน่งไม่สำเร็จ ลองใหม่อีกครั้ง';
        if (err && err.code === 1) msg = 'ไม่ได้รับสิทธิ์เข้าถึงตำแหน่ง กรุณาเปิดสิทธิ์ตำแหน่งแล้วลองใหม่';
        else if (err && err.code === 2) msg = 'หาตำแหน่งไม่ได้ กรุณาเปิดบริการตำแหน่งแล้วลองใหม่';
        else if (err && err.code === 3) msg = 'หมดเวลาค้นหาตำแหน่ง ลองตรวจสอบตำแหน่งอีกครั้ง';
        setCiLocStatus({ type: 'err', text: msg });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleSubmitRegCheckin = async () => {
    const identity = studentId;
    if (!identity) return;
    setCiMsg(null);
    if (navigator.onLine === false) {
      setCiMsg({ type: 'err', text: 'ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่' });
      return;
    }

    const lockKey = `student:write:regcheckin:${identity}:${task.id}`;
    if (!runtime.lock(lockKey)) return;
    setCiSubmitting(true);

    try {
      const timeOk = await retrySync();
      if (studentIdRef.current !== identity) return;
      if (!timeOk) {
        setPhase('time_error');
        return;
      }

      const nowMs = time.now();
      if (registration.checkinWindow(task, nowMs) !== 'open') {
        await initReg(false);
        return;
      }

      if (task.regCheckinRequireGeo && (!ciLoc || nowMs - ciLoc.fetchedAt > CHECKIN_LOCATION_TTL_MS)) {
        setCiLoc(null);
        setCiLocStatus({ type: 'warn', text: 'ตำแหน่งหมดอายุ กรุณาตรวจสอบตำแหน่งใหม่' });
        setCiMsg({ type: 'warn', text: 'ตำแหน่งหมดอายุ กรุณาตรวจสอบตำแหน่งใหม่' });
        return;
      }

      const checkedInAt = formatBangkokNow(nowMs);
      const updated = await submitRegistrationCheckinTransaction({
        task,
        studentId: identity,
        checkedInAt,
        location: ciLoc,
        getCurrentStudentId: () => studentIdRef.current
      });
      if (studentIdRef.current !== identity) return;

      runtime.write(regCacheKey(task.id, identity), updated);
      syncRowToMasterSheet(
        appConfig,
        task,
        updated.regCode || String(updated.regNumber || identity),
        ['เลขลงทะเบียน', 'รหัสนักศึกษา', 'ชื่อ', 'เวลาลงทะเบียน', 'สถานะเช็คอิน', 'เวลาเช็คอิน', 'วิธีเช็คอิน', 'กลุ่ม'],
        [
          updated.regCode || '',
          identity,
          updated.studentName || studentName || '',
          updated.registeredAt || '',
          'เช็คอินแล้ว',
          checkedInAt,
          'ตนเอง',
          updated.regGroup ? registration.groupLabel(updated.regGroup) : ''
        ]
      );
      setPassRecord(updated);
      setCiLoc(null);
    } catch (err) {
      if (studentIdRef.current !== identity) return;
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'already_checked_in' || msg === 'not_registered') {
        runtime.invalidate(`student:reg:${identity}:${task.id}`);
        void initReg(true);
        return;
      }
      if (msg === 'identity') return;
      setCiMsg({ type: 'err', text: 'เช็คอินไม่สำเร็จ กรุณาลองใหม่' });
    } finally {
      runtime.unlock(lockKey);
      setCiSubmitting(false);
    }
  };

  const radius = Number(task.checkinRadius) || 100;
  const ciHasFreshLoc = Boolean(ciLoc && time.now() - ciLoc.fetchedAt <= CHECKIN_LOCATION_TTL_MS);
  const ciWin = task.regCheckinEnabled ? registration.checkinWindow(task, time.now()) : 'disabled';

  const renderGroupBadge = () => {
    if (!passRecord?.regGroup || task.regGroupDisplay === 'hidden') return null;
    const grp = passRecord.regGroup;
    if (!grp.name && !grp.shape) return null;
    const grpDisp = ['both', 'icon', 'text'].includes(String(task.regGroupDisplay))
      ? String(task.regGroupDisplay)
      : 'both';
    const grpNameText = runtime.stripEmojis(grp.name || '').trim();
    const showIcon = grpDisp !== 'text';
    const showText = grpDisp !== 'icon' && Boolean(grpNameText);
    if (!showIcon && !showText) return null;
    return (
      <div
        className="reg-group-badge"
        style={showIcon ? { borderColor: grp.color || '#133e87' } : undefined}
        aria-label={showIcon && !showText ? registration.groupLabel(grp) : undefined}
      >
        {showIcon && (
          <RegistrationShapeSvg
            shape={grp.shape}
            color={grp.color}
            size={showText ? 28 : 36}
          />
        )}
        {showText && <span>{grpNameText}</span>}
      </div>
    );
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

        <div className="checkin-meta-card">
          <div className="checkin-meta-row">
            <span className="checkin-meta-label">
              <Ticket size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>ช่วงเลขลงทะเบียน</span>
            </span>
            <span className="checkin-meta-value">
              {startCode} - {endCode}
            </span>
          </div>
          {regOpenText && (
            <div className="checkin-meta-row">
              <span className="checkin-meta-label">
                <Clock size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>เปิดลงทะเบียน</span>
              </span>
              <span className="checkin-meta-value">{regOpenText}</span>
            </div>
          )}
          {regCloseText && (
            <div className="checkin-meta-row">
              <span className="checkin-meta-label">
                <Calendar size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>ปิดลงทะเบียน</span>
              </span>
              <span className="checkin-meta-value">{regCloseText}</span>
            </div>
          )}
          {task.regCheckinEnabled && (
            <>
              {ciOpenText && (
                <div className="checkin-meta-row">
                  <span className="checkin-meta-label">
                    <Clock size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>เริ่มเช็คอิน</span>
                  </span>
                  <span className="checkin-meta-value">{ciOpenText}</span>
                </div>
              )}
              {ciCloseText && (
                <div className="checkin-meta-row">
                  <span className="checkin-meta-label">
                    <Calendar size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>ปิดเช็คอิน</span>
                  </span>
                  <span className="checkin-meta-value">{ciCloseText}</span>
                </div>
              )}
              {task.regCheckinRequireGeo && task.checkinPlaceName && (
                <div className="checkin-meta-row">
                  <span className="checkin-meta-label">
                    <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>สถานที่เช็คอิน</span>
                  </span>
                  <span className="checkin-meta-value">
                    {runtime.stripEmojis(task.checkinPlaceName)}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div>
        <div
          id={`reg-box-${task.id}`}
          className="checkin-box"
          aria-live="polite"
          aria-busy={phase === 'loading' ? 'true' : 'false'}
        >
          {phase === 'loading' && (
            <div className="checkin-skeleton" aria-hidden="true">
              <div className="ui-skeleton ui-skeleton-title" style={{ width: '55%' }} />
              <div className="ui-skeleton" style={{ width: '100%', height: '4.5rem', marginTop: '0.75rem' }} />
              <div className="ui-skeleton" style={{ width: '100%', height: '3rem', marginTop: '0.75rem' }} />
            </div>
          )}

          {phase === 'time_error' && (
            <div className="checkin-status error" role="alert">
              <strong>ตรวจสอบเวลาไม่สำเร็จ</strong>
              <p>ไม่สามารถยืนยันเวลากลางจากเซิร์ฟเวอร์ได้ กรุณาลองใหม่</p>
              <Button
                variant="secondary"
                block
                className="checkin-retry-btn"
                icon={<RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />}
                onClick={() => void handleRetry()}
              >
                ลองใหม่
              </Button>
            </div>
          )}

          {phase === 'load_error' && (
            <div className="checkin-status error" role="alert">
              <strong>โหลดข้อมูลลงทะเบียนไม่สำเร็จ</strong>
              <p>ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่</p>
              <Button
                variant="secondary"
                block
                className="checkin-retry-btn"
                icon={<RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />}
                onClick={() => void handleRetry()}
              >
                ลองใหม่
              </Button>
            </div>
          )}

          {(phase === 'before' || phase === 'closed' || phase === 'full' || phase === 'register') && (
            <>
              <div className="reg-seat-row">
                <span>สิทธิ์คงเหลือ</span>
                <span className="reg-seat-val">
                  {remainingSeats > 0
                    ? `เหลือ ${remainingSeats.toLocaleString('th-TH')} จาก ${bounds.total.toLocaleString('th-TH')} ที่นั่ง`
                    : 'ที่นั่งเต็มแล้ว'}
                </span>
              </div>

              {phase === 'before' && (
                <div className="checkin-status warn">
                  <strong>ยังไม่ถึงเวลาเปิดรับลงทะเบียน</strong>
                  <p>{regOpenText ? `เปิดลงทะเบียนเวลา ${regOpenText}` : 'กรุณารอจนถึงเวลาเปิดลงทะเบียน'}</p>
                  <Button
                    variant="secondary"
                    block
                    className="checkin-retry-btn"
                    icon={<RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />}
                    onClick={() => void handleRetry()}
                  >
                    ตรวจสอบเวลาอีกครั้ง
                  </Button>
                </div>
              )}

              {phase === 'closed' && (
                <div className="checkin-status error">
                  <strong>ปิดรับลงทะเบียนแล้ว</strong>
                </div>
              )}

              {phase === 'full' && (
                <div className="checkin-status error">
                  <strong>ที่นั่งเต็มแล้ว</strong>
                </div>
              )}

              {phase === 'register' && (
                <>
                  <Button
                    id={`btn-reg-submit-${task.id}`}
                    variant="success"
                    block
                    loading={regSubmitting}
                    loadingLabel="กำลังลงทะเบียน..."
                    icon={<Ticket size={16} strokeWidth={1.75} aria-hidden="true" />}
                    onClick={handleSubmitRegistration}
                  >
                    ลงทะเบียนรับหมายเลข
                  </Button>
                  {regMsg && (
                    <div id={`reg-msg-${task.id}`} className="checkin-feedback" aria-live="polite">
                      <div className="checkin-status error">{regMsg}</div>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {phase === 'pass' && passRecord && (
            <>
              <div className="reg-pass-card">
                <div className="reg-pass-label">หมายเลขลงทะเบียนของคุณ</div>
                <div className="reg-code-display">
                  {passRecord.regCode ||
                    registration.formatCode(task, passRecord.regNumber) ||
                    String(passRecord.regNumber || '-')}
                </div>
                {renderGroupBadge()}
                <div className="checkin-confirmed-grid">
                  <div className="checkin-confirmed-item">
                    <span className="checkin-meta-label">ผู้ลงทะเบียน</span>
                    <span className="checkin-meta-value">
                      {runtime.stripEmojis(passRecord.studentName || studentName || '-')}
                    </span>
                  </div>
                  <div className="checkin-confirmed-item">
                    <span className="checkin-meta-label">รหัสนักศึกษา</span>
                    <span className="checkin-meta-value">
                      {passRecord.studentId || studentId || '-'}
                    </span>
                  </div>
                  <div className="checkin-confirmed-item">
                    <span className="checkin-meta-label">เวลาลงทะเบียน</span>
                    <span className="checkin-meta-value">{passRecord.registeredAt || '-'}</span>
                  </div>
                </div>
              </div>

              {task.regCheckinEnabled && (
                <div className="reg-checkin-box">
                  {passRecord.checkedIn ? (
                    <>
                      <div className="checkin-status ok">
                        <div className="checkin-confirmed-head">
                          <span className="checkin-confirmed-title">
                            <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                            <span>เช็คอินเข้าร่วมงานแล้ว</span>
                          </span>
                          <span className="checkin-badge-ontime">
                            {passRecord.checkedInBy && passRecord.checkedInBy !== 'self'
                              ? 'แอดมินเช็คอินให้'
                              : 'เช็คอินแล้ว'}
                          </span>
                        </div>
                      </div>
                      <div className="checkin-confirmed-grid" style={{ marginTop: '0.5rem' }}>
                        <div className="checkin-confirmed-item">
                          <span className="checkin-meta-label">เวลาเช็คอิน</span>
                          <span className="checkin-meta-value">{passRecord.checkedInAt || '-'}</span>
                        </div>
                      </div>
                    </>
                  ) : ciWin === 'before' ? (
                    <div className="checkin-status warn">
                      <strong>ยังไม่ถึงเวลาเปิดเช็คอิน</strong>
                      <p>{ciOpenText ? `เปิดเช็คอินเวลา ${ciOpenText}` : 'กรุณารอจนถึงเวลาเปิดเช็คอิน'}</p>
                      <Button
                        variant="secondary"
                        block
                        className="checkin-retry-btn"
                        icon={<RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />}
                        onClick={() => void handleRetry()}
                      >
                        ตรวจสอบเวลาอีกครั้ง
                      </Button>
                    </div>
                  ) : ciWin === 'closed' ? (
                    <div className="checkin-status error">
                      <strong>หมดเวลาเช็คอินแล้ว</strong>
                    </div>
                  ) : ciWin === 'open' ? (
                    <>
                      {task.regCheckinRequireGeo && (
                        <>
                          <Button
                            id={`reg-loc-btn-${task.id}`}
                            variant="primary"
                            block
                            className="checkin-action-btn"
                            style={{ marginBottom: '0.5rem' }}
                            loading={ciLocating}
                            loadingLabel="กำลังตรวจสอบตำแหน่ง..."
                            icon={<MapPin size={16} strokeWidth={1.75} aria-hidden="true" />}
                            onClick={handleLocateForCheckin}
                          >
                            {ciHasFreshLoc ? 'ตรวจสอบตำแหน่งอีกครั้ง' : 'ตรวจสอบตำแหน่ง'}
                          </Button>
                          {ciLocStatus && (
                            <div
                              id={`reg-loc-status-${task.id}`}
                              className="checkin-feedback"
                              aria-live="polite"
                            >
                              {ciLocStatus.distance !== undefined && (
                                <div className="checkin-meter">
                                  <div className="checkin-meter-item">
                                    <span className="checkin-meter-label">ระยะห่างจากจุดเช็คชื่อ</span>
                                    <span
                                      className={`checkin-meter-val ${ciLocStatus.distance <= radius ? 'is-ok' : 'is-bad'}`}
                                    >
                                      {ciLocStatus.distance} ม. / {radius} ม.
                                    </span>
                                  </div>
                                </div>
                              )}
                              <div
                                className={`checkin-status ${ciLocStatus.type === 'ok' ? 'ok' : ciLocStatus.type === 'warn' ? 'warn' : 'error'}`}
                              >
                                {ciLocStatus.type === 'ok' && (
                                  <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                                )}{' '}
                                {ciLocStatus.text}
                              </div>
                            </div>
                          )}
                        </>
                      )}

                      <Button
                        id={`btn-reg-checkin-${task.id}`}
                        variant="success"
                        block
                        style={{ marginTop: '0.25rem' }}
                        disabled={
                          Boolean(task.regCheckinRequireGeo && !ciHasFreshLoc) ||
                          ciLocating ||
                          ciSubmitting
                        }
                        loading={ciSubmitting}
                        loadingLabel="กำลังเช็คอิน..."
                        icon={<Check size={16} strokeWidth={1.75} aria-hidden="true" />}
                        onClick={handleSubmitRegCheckin}
                      >
                        เช็คอินเข้าร่วมงาน
                      </Button>

                      {ciMsg && (
                        <div
                          id={`reg-checkin-msg-${task.id}`}
                          className="checkin-feedback"
                          aria-live="polite"
                        >
                          <div className={`checkin-status ${ciMsg.type === 'warn' ? 'warn' : 'error'}`}>
                            {ciMsg.text}
                          </div>
                        </div>
                      )}
                    </>
                  ) : null}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

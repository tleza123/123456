import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  Clock,
  Info,
  MapPin,
  RefreshCw,
  Trash2
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useConfig } from '../../contexts/ConfigContext';
import { useServerTime } from '../../hooks/useServerTime';
import { formatScheduleTime, geo, hasValidCheckinCoords } from '../../lib/geo';
import { runtime } from '../../lib/runtime';
import { formatBangkokNow, time } from '../../lib/time';
import {
  isCheckinDeviceLocked,
  readStudentCheckinRecord,
  submitCheckinTransaction
} from '../../services/activityService';
import { syncRowToMasterSheet } from '../../services/sheetsService';
import type { Activity, CheckinRecord } from '../../types/activity';
import { SafeImage } from '../common/SafeImage';
import { Button } from '../ui/Button';

export interface CheckinEngineProps {
  task: Activity;
}

const CHECKIN_LOCATION_TTL_MS = 120000;

interface CheckinLocState {
  lat: number;
  lng: number;
  accuracy: number | null;
  distance: number;
  fetchedAt: number;
}

interface CheckinPhotoState {
  dataUrl: string;
  width: number;
  height: number;
}

export const CheckinEngine: React.FC<CheckinEngineProps> = ({ task }) => {
  const { studentId, studentName } = useAuth();
  const { appConfig } = useConfig();
  const { synced, retrySync } = useServerTime(0);

  const [phase, setPhase] = useState<'loading' | 'time_error' | 'confirmed' | 'device_locked' | 'before' | 'closed' | 'no_coords' | 'flow' | 'load_error'>('loading');
  const [confirmedRecord, setConfirmedRecord] = useState<CheckinRecord | null>(null);
  const [loadErrDetail, setLoadErrDetail] = useState('');

  const [location, setLocation] = useState<CheckinLocState | null>(null);
  const [locating, setLocating] = useState(false);
  const [locStatus, setLocStatus] = useState<{
    type: 'ok' | 'warn' | 'err';
    text: string;
    distance?: number;
  } | null>(null);

  const [photo, setPhoto] = useState<CheckinPhotoState | null>(null);
  const [photoMsg, setPhotoMsg] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState<{ type: 'warn' | 'err'; text: string } | null>(null);

  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;
  const reqGenRef = useRef(0);
  const photoGenRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const radius = Number(task.checkinRadius) || 100;
  const openText = formatScheduleTime(task.checkinStart);
  const lateText = formatScheduleTime(task.checkinLateAfter);
  const closeText = formatScheduleTime(task.endDate);

  const initCheckin = useCallback(
    async (forceResync = false) => {
      const identity = studentId;
      if (!identity || !task.id) return;
      const gen = ++reqGenRef.current;
      setPhase('loading');
      setSubmitMsg(null);

      try {
        await runtime.request(
          `student:checkin:${identity}:${task.id}`,
          async () => {
            const ok = forceResync ? await retrySync() : await time.ready();
            if (studentIdRef.current !== identity || reqGenRef.current !== gen) return;
            if (!ok && !time.isSynced()) {
              setPhase('time_error');
              return;
            }

            const existingRec = await readStudentCheckinRecord(task.id, identity);
            if (studentIdRef.current !== identity || reqGenRef.current !== gen) return;
            if (existingRec) {
              setConfirmedRecord(existingRec);
              setPhase('confirmed');
              return;
            }

            const locked = await isCheckinDeviceLocked(task.id, identity);
            if (studentIdRef.current !== identity || reqGenRef.current !== gen) return;
            if (locked) {
              setPhase('device_locked');
              return;
            }

            const win = geo.window(task, time.now());
            if (win === 'before') {
              setPhase('before');
              return;
            }
            if (win === 'closed') {
              setPhase('closed');
              return;
            }

            if (!hasValidCheckinCoords(task.checkinLat, task.checkinLng)) {
              setPhase('no_coords');
              return;
            }

            setPhase('flow');
          },
          0,
          forceResync
        );
      } catch (err) {
        if (studentIdRef.current !== identity || reqGenRef.current !== gen) return;
        setLoadErrDetail(
          runtime.isPermissionError(err)
            ? 'ไม่มีสิทธิ์เข้าถึงข้อมูลเช็คชื่อ กรุณาติดต่อผู้ดูแลระบบ'
            : 'ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'
        );
        setPhase('load_error');
      }
    },
    [retrySync, studentId, task]
  );

  useEffect(() => {
    setLocation(null);
    setLocStatus(null);
    setPhoto(null);
    setPhotoMsg(null);
    setSubmitMsg(null);
    void initCheckin(false);
  }, [initCheckin]);

  const handleRetry = async () => {
    runtime.invalidate('student:checkin:');
    await initCheckin(true);
  };

  const handleLocate = () => {
    const identity = studentId;
    if (!identity || locating || submitting) return;
    setSubmitMsg(null);

    if (!synced && !time.isSynced()) {
      setPhase('time_error');
      return;
    }

    const win = geo.window(task, time.now());
    if (win !== 'open') {
      setPhase(win);
      return;
    }

    const coordsCfg = hasValidCheckinCoords(task.checkinLat, task.checkinLng);
    if (!coordsCfg) {
      setLocation(null);
      setLocStatus({
        type: 'err',
        text: 'ยังไม่ได้ตั้งค่าพิกัดจุดเช็คชื่อ กรุณาติดต่อผู้ดูแลระบบ'
      });
      return;
    }

    if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
      setLocation(null);
      setLocStatus({ type: 'err', text: 'เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง' });
      return;
    }

    setLocating(true);
    setLocStatus({ type: 'warn', text: 'กำลังค้นหาตำแหน่ง...' });

    navigator.geolocation.getCurrentPosition(
      pos => {
        if (studentIdRef.current !== identity) return;
        setLocating(false);
        const lat = Number(pos?.coords?.latitude);
        const lng = Number(pos?.coords?.longitude);
        const rawAcc = Number(pos?.coords?.accuracy);

        if (!geo.valid(lat, lng)) {
          setLocation(null);
          setLocStatus({
            type: 'err',
            text: 'พิกัดที่ได้รับไม่ถูกต้อง กรุณาลองตรวจสอบตำแหน่งอีกครั้ง'
          });
          return;
        }

        const rawDist = geo.distance(lat, lng, coordsCfg.lat, coordsCfg.lng);
        if (!Number.isFinite(rawDist)) {
          setLocation(null);
          setLocStatus({
            type: 'err',
            text: 'ไม่สามารถคำนวณระยะห่างได้ กรุณาติดต่อผู้ดูแลระบบ'
          });
          return;
        }

        const distance = Math.round(rawDist * 10) / 10;
        const accuracy = Number.isFinite(rawAcc) ? Math.round(rawAcc * 10) / 10 : null;

        if (rawDist > radius) {
          const outsideBy = Math.max(0.1, Math.round((rawDist - radius) * 10) / 10);
          setLocation(null);
          setLocStatus({
            type: 'err',
            distance,
            text: `อยู่นอกพื้นที่เช็คชื่อ ห่างจากขอบเขต ${outsideBy} เมตร`
          });
        } else {
          setLocation({
            lat,
            lng,
            accuracy,
            distance,
            fetchedAt: time.now()
          });
          setLocStatus({
            type: 'ok',
            distance,
            text: 'อยู่ในพื้นที่เช็คชื่อแล้ว'
          });
        }
      },
      err => {
        if (studentIdRef.current !== identity) return;
        setLocating(false);
        setLocation(null);
        let msg = 'ตรวจสอบตำแหน่งไม่สำเร็จ ลองใหม่อีกครั้ง';
        if (err && err.code === 1) msg = 'ไม่ได้รับสิทธิ์เข้าถึงตำแหน่ง กรุณาเปิดสิทธิ์ตำแหน่งแล้วลองใหม่';
        else if (err && err.code === 2) msg = 'หาตำแหน่งไม่ได้ กรุณาเปิดบริการตำแหน่งแล้วลองใหม่';
        else if (err && err.code === 3) msg = 'หมดเวลาค้นหาตำแหน่ง ลองตรวจสอบตำแหน่งอีกครั้ง';
        setLocStatus({ type: 'err', text: msg });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const identity = studentId;
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!identity || !file) return;

    const gen = ++photoGenRef.current;
    const fileType = String(file.type || '').toLowerCase();
    const fileName = String(file.name || '');
    const allowed =
      /^image\/(jpeg|jpg|png|webp|heic|heif)$/.test(fileType) ||
      (!fileType && /\.(jpe?g|png|webp|heic|heif)$/i.test(fileName));

    if (!allowed) {
      setPhoto(null);
      setPhotoMsg({ type: 'err', text: 'รองรับเฉพาะไฟล์ JPEG, PNG, WebP หรือ HEIC' });
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setPhoto(null);
      setPhotoMsg({ type: 'err', text: 'ขนาดไฟล์ต้องไม่เกิน 12 MB' });
      return;
    }

    setPhotoMsg({ type: 'warn', text: 'กำลังเตรียมรูป...' });
    try {
      const compressed = await runtime.compress(file, 800, 0.7);
      if (studentIdRef.current !== identity || photoGenRef.current !== gen) return;
      setPhoto({
        dataUrl: compressed.dataUrl,
        width: compressed.width,
        height: compressed.height
      });
      setPhotoMsg({ type: 'ok', text: 'แนบรูปแล้ว' });
    } catch {
      if (studentIdRef.current !== identity || photoGenRef.current !== gen) return;
      setPhoto(null);
      setPhotoMsg({
        type: 'err',
        text: 'ไม่สามารถอ่านไฟล์ภาพนี้ได้ หากเป็น HEIC กรุณาแปลงเป็น JPG แล้วลองใหม่'
      });
    }
  };

  const clearPhoto = () => {
    photoGenRef.current++;
    setPhoto(null);
    setPhotoMsg(null);
  };

  const handleSubmitCheckin = async () => {
    const identity = studentId;
    if (!identity) return;
    setSubmitMsg(null);
    if (navigator.onLine === false) {
      setSubmitMsg({ type: 'err', text: 'ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่' });
      return;
    }

    const lockKey = `student:write:checkin:${identity}:${task.id}`;
    if (!runtime.lock(lockKey)) return;

    try {
      setSubmitting(true);
      const timeOk = await time.sync();
      if (studentIdRef.current !== identity) return;
      if (!timeOk) {
        setSubmitMsg({ type: 'err', text: 'ตรวจสอบเวลาจากเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่' });
        return;
      }

      const nowMs = time.now();
      const win = geo.window(task, nowMs);
      if (win !== 'open') {
        setPhase(win);
        return;
      }

      const locked = await isCheckinDeviceLocked(task.id, identity);
      if (studentIdRef.current !== identity) return;
      if (locked) {
        setPhase('device_locked');
        return;
      }

      if (!location || nowMs - location.fetchedAt > CHECKIN_LOCATION_TTL_MS) {
        setLocation(null);
        setLocStatus({ type: 'warn', text: 'ตำแหน่งหมดอายุ กรุณาตรวจสอบตำแหน่งใหม่' });
        setSubmitMsg({ type: 'warn', text: 'ตำแหน่งหมดอายุ กรุณาตรวจสอบตำแหน่งใหม่' });
        return;
      }

      if (!photo || !photo.dataUrl) {
        setSubmitMsg({ type: 'warn', text: 'กรุณาแนบรูปก่อนยืนยันเช็คชื่อ' });
        return;
      }

      const status = geo.status(task, nowMs);
      const checkedAt = formatBangkokNow(nowMs);

      const record = await submitCheckinTransaction({
        task,
        studentId: identity,
        studentName,
        status,
        location,
        photo,
        checkedAt,
        getCurrentStudentId: () => studentIdRef.current
      });
      if (studentIdRef.current !== identity) return;

      syncRowToMasterSheet(
        appConfig,
        task,
        identity,
        ['รหัสนักศึกษา', 'ชื่อ', 'สถานะ', 'เวลา', 'ระยะ ม.', 'ความแม่นยำ ม.', 'Lat', 'Lng', 'วิธีเช็คชื่อ'],
        [
          identity,
          studentName || '',
          status === 'late' ? 'มาสาย' : 'ตรงเวลา',
          checkedAt,
          record.distance,
          record.accuracy != null ? String(record.accuracy) : '',
          record.lat,
          record.lng,
          'พื้นที่'
        ]
      );

      setConfirmedRecord(record);
      setPhase('confirmed');
    } catch (err) {
      if (studentIdRef.current !== identity) return;
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'already') {
        void initCheckin(true);
        return;
      }
      if (msg === 'device') {
        setPhase('device_locked');
        return;
      }
      if (msg === 'identity') return;
      setSubmitMsg({
        type: 'err',
        text: runtime.isPermissionError(err)
          ? 'ไม่มีสิทธิ์บันทึกเช็คชื่อ กรุณาติดต่อผู้ดูแลระบบ'
          : 'เช็คชื่อไม่สำเร็จ กรุณาลองใหม่'
      });
    } finally {
      runtime.unlock(lockKey);
      setSubmitting(false);
    }
  };

  const locValid = Boolean(location && time.now() - location.fetchedAt <= CHECKIN_LOCATION_TTL_MS);
  const photoValid = Boolean(photo && photo.dataUrl);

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
          {task.checkinPlaceName && (
            <div className="checkin-meta-row">
              <span className="checkin-meta-label">
                <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>สถานที่</span>
              </span>
              <span className="checkin-meta-value">
                {runtime.stripEmojis(task.checkinPlaceName)}
              </span>
            </div>
          )}
          <div className="checkin-meta-row">
            <span className="checkin-meta-label">
              <Info size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>รัศมีพื้นที่</span>
            </span>
            <span className="checkin-meta-value">{radius} เมตร</span>
          </div>
          {openText && (
            <div className="checkin-meta-row">
              <span className="checkin-meta-label">
                <Clock size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>เปิดรับเช็คชื่อ</span>
              </span>
              <span className="checkin-meta-value">{openText}</span>
            </div>
          )}
          {lateText && (
            <div className="checkin-meta-row">
              <span className="checkin-meta-label">
                <Clock size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>เริ่มนับมาสาย</span>
              </span>
              <span className="checkin-meta-value">{lateText}</span>
            </div>
          )}
          {closeText && (
            <div className="checkin-meta-row">
              <span className="checkin-meta-label">
                <Calendar size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>ปิดรับเช็คชื่อ</span>
              </span>
              <span className="checkin-meta-value">{closeText}</span>
            </div>
          )}
        </div>
      </div>

      <div>
        <div
          id={`checkin-box-${task.id}`}
          className="checkin-box"
          aria-live="polite"
          aria-busy={phase === 'loading' ? 'true' : 'false'}
        >
          {phase === 'loading' && (
            <div className="checkin-skeleton" aria-hidden="true">
              <div className="ui-skeleton ui-skeleton-title" style={{ width: '55%' }} />
              <div className="ui-skeleton" style={{ width: '100%', height: '4.5rem', marginTop: '0.75rem' }} />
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
              <strong>โหลดสถานะเช็คชื่อไม่สำเร็จ</strong>
              <p>{loadErrDetail}</p>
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

          {phase === 'device_locked' && (
            <div className="checkin-status error">
              <strong>อุปกรณ์นี้ถูกใช้เช็คชื่อรอบนี้แล้ว</strong>
              <p>กรุณาใช้เครื่องของตนเองในการเช็คชื่อ</p>
            </div>
          )}

          {phase === 'before' && (
            <div className="checkin-status warn">
              <strong>ยังไม่ถึงเวลาเปิดรับเช็คชื่อ</strong>
              <p>{openText ? `เปิดรับเช็คชื่อเวลา ${openText}` : 'กรุณารอจนถึงเวลาเปิดรับเช็คชื่อ'}</p>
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
              <strong>ปิดรับเช็คชื่อแล้ว</strong>
            </div>
          )}

          {phase === 'no_coords' && (
            <div className="checkin-status error">
              <strong>ยังไม่ได้ตั้งค่าพิกัดจุดเช็คชื่อ</strong>
              <p>กรุณาติดต่อผู้ดูแลระบบ</p>
            </div>
          )}

          {phase === 'confirmed' && confirmedRecord && (
            <div className="checkin-confirmed-card">
              <div className="checkin-status ok">
                <div className="checkin-confirmed-head">
                  <span className="checkin-confirmed-title">
                    <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>เช็คชื่อเรียบร้อยแล้ว</span>
                  </span>
                  <span
                    className={
                      confirmedRecord.status === 'late'
                        ? 'checkin-badge-late'
                        : 'checkin-badge-ontime'
                    }
                  >
                    {confirmedRecord.status === 'late' ? 'มาสาย' : 'ตรงเวลา'}
                  </span>
                </div>
              </div>

              <div className="checkin-confirmed-grid">
                <div className="checkin-confirmed-item">
                  <span className="checkin-meta-label">ผู้เช็คชื่อ</span>
                  <span className="checkin-meta-value">
                    {runtime.stripEmojis(confirmedRecord.studentName || studentName || '-')}
                  </span>
                </div>
                <div className="checkin-confirmed-item">
                  <span className="checkin-meta-label">รหัสนักศึกษา</span>
                  <span className="checkin-meta-value">
                    {confirmedRecord.studentId || studentId || '-'}
                  </span>
                </div>
                <div className="checkin-confirmed-item">
                  <span className="checkin-meta-label">เวลาเช็คชื่อ</span>
                  <span className="checkin-meta-value">{confirmedRecord.checkedAt || '-'}</span>
                </div>
                <div className="checkin-confirmed-item">
                  <span className="checkin-meta-label">สถานะ</span>
                  <span className="checkin-meta-value">
                    {confirmedRecord.status === 'late' ? 'มาสาย' : 'ตรงเวลา'}
                  </span>
                </div>
                {confirmedRecord.isManual ? (
                  <div className="checkin-confirmed-item">
                    <span className="checkin-meta-label">วิธีเช็คชื่อ</span>
                    <span className="checkin-meta-value">แอดมินเช็คให้</span>
                  </div>
                ) : (
                  confirmedRecord.distance !== null &&
                  confirmedRecord.distance !== undefined &&
                  Number.isFinite(Number(confirmedRecord.distance)) && (
                    <div className="checkin-confirmed-item">
                      <span className="checkin-meta-label">ระยะห่างจากจุดเช็คชื่อ</span>
                      <span className="checkin-meta-value">
                        {Number(confirmedRecord.distance)} เมตร
                      </span>
                    </div>
                  )
                )}
              </div>
            </div>
          )}

          {phase === 'flow' && (
            <>
              <div
                id={`checkin-step-1-${task.id}`}
                className={`checkin-step${locValid ? ' is-complete' : ''}`}
              >
                <div className="checkin-step-header">
                  <span id={`checkin-step-num-1-${task.id}`} className="checkin-step-num">
                    {locValid ? <Check size={14} strokeWidth={1.75} aria-hidden="true" /> : '1'}
                  </span>
                  <span className="checkin-step-title">ตรวจสอบตำแหน่ง</span>
                </div>

                <Button
                  id={`checkin-loc-btn-${task.id}`}
                  variant="primary"
                  block
                  className="checkin-action-btn"
                  loading={locating}
                  loadingLabel="กำลังตรวจสอบตำแหน่ง..."
                  icon={<MapPin size={16} strokeWidth={1.75} aria-hidden="true" />}
                  onClick={handleLocate}
                >
                  {locValid ? 'ตรวจสอบตำแหน่งอีกครั้ง' : 'ตรวจสอบตำแหน่ง'}
                </Button>

                {locStatus && (
                  <div
                    id={`checkin-loc-status-${task.id}`}
                    className="checkin-feedback"
                    aria-live="polite"
                  >
                    {locStatus.distance !== undefined && (
                      <div className="checkin-meter">
                        <div className="checkin-meter-item">
                          <span className="checkin-meter-label">ระยะห่างจากจุดเช็คชื่อ</span>
                          <span
                            className={`checkin-meter-val ${locStatus.distance <= radius ? 'is-ok' : 'is-bad'}`}
                          >
                            {locStatus.distance} ม. / {radius} ม.
                          </span>
                        </div>
                      </div>
                    )}
                    <div
                      className={`checkin-status ${locStatus.type === 'ok' ? 'ok' : locStatus.type === 'warn' ? 'warn' : 'error'}`}
                    >
                      {locStatus.type === 'ok' && (
                        <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                      )}{' '}
                      {locStatus.text}
                    </div>
                  </div>
                )}
              </div>

              <div
                id={`checkin-step-2-${task.id}`}
                className={`checkin-step${photoValid ? ' is-complete' : ''}`}
              >
                <div className="checkin-step-header">
                  <span id={`checkin-step-num-2-${task.id}`} className="checkin-step-num">
                    {photoValid ? <Check size={14} strokeWidth={1.75} aria-hidden="true" /> : '2'}
                  </span>
                  <span className="checkin-step-title">แนบรูปยืนยันตัวตน</span>
                </div>

                <label
                  className="checkin-upload-label"
                  htmlFor={`checkin-file-${task.id}`}
                  tabIndex={0}
                  role="button"
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                >
                  <Camera size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>เลือกรูปภาพ</span>
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  id={`checkin-file-${task.id}`}
                  className="checkin-file-input"
                  accept="image/*"
                  onChange={handlePhotoSelect}
                />

                {photoMsg && (
                  <div
                    id={`checkin-photo-msg-${task.id}`}
                    className="checkin-feedback"
                    aria-live="polite"
                  >
                    <div
                      className={`checkin-status ${photoMsg.type === 'ok' ? 'ok' : photoMsg.type === 'warn' ? 'warn' : 'error'}`}
                    >
                      {photoMsg.type === 'ok' && (
                        <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                      )}{' '}
                      {photoMsg.text}
                    </div>
                  </div>
                )}

                {photo && (
                  <div
                    id={`checkin-photo-preview-box-${task.id}`}
                    className="checkin-photo-preview"
                    style={{ display: 'block' }}
                  >
                    <SafeImage
                      id={`checkin-photo-preview-${task.id}`}
                      src={photo.dataUrl}
                      width={photo.width}
                      height={photo.height}
                      alt="ตัวอย่างภาพยืนยันตัวตน"
                      lightbox
                    />
                    <Button
                      variant="danger-soft"
                      size="sm"
                      className="checkin-clear-photo-btn"
                      icon={<Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />}
                      onClick={clearPhoto}
                    >
                      ลบรูป
                    </Button>
                  </div>
                )}
              </div>

              <div id={`checkin-step-3-${task.id}`} className="checkin-step">
                <div className="checkin-step-header">
                  <span className="checkin-step-num">3</span>
                  <span className="checkin-step-title">ยืนยันเช็คชื่อ</span>
                </div>

                <Button
                  id={`btn-checkin-submit-${task.id}`}
                  variant="success"
                  block
                  className="checkin-submit-btn"
                  disabled={!locValid || !photoValid || locating || submitting}
                  loading={submitting}
                  loadingLabel="กำลังบันทึก..."
                  icon={<Check size={16} strokeWidth={1.75} aria-hidden="true" />}
                  onClick={handleSubmitCheckin}
                >
                  ยืนยันเช็คชื่อ
                </Button>

                {submitMsg && (
                  <div
                    id={`checkin-submit-msg-${task.id}`}
                    className="checkin-feedback"
                    aria-live="polite"
                  >
                    <div className={`checkin-status ${submitMsg.type === 'warn' ? 'warn' : 'error'}`}>
                      {submitMsg.text}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

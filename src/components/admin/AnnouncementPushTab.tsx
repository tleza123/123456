import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Send } from 'lucide-react';
import { runtime } from '../../lib/runtime';
import { shortLink } from '../../lib/shortLink';
import {
  loadPushSubscriberCount,
  recordAuditLog,
  sendAdminPushNotification
} from '../../services/adminService';
import type { Activity } from '../../types/activity';
import type { AdminAuthState, AnnouncementType, AppConfig, HomeAnnouncement } from '../../types/config';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Switch } from '../ui/Switch';
import { VisualSelect } from '../ui/VisualSelect';

export interface AnnouncementPushTabProps {
  active: boolean;
  config: AppConfig;
  activities: Activity[];
  adminAuth: AdminAuthState;
  onUpdateAnnouncement: (patch: Partial<HomeAnnouncement>) => void;
  onToast: (msg: string, type: 'loading' | 'success' | 'error') => void;
}

export const AnnouncementPushTab: React.FC<AnnouncementPushTabProps> = ({
  active,
  config,
  activities,
  adminAuth,
  onUpdateAnnouncement,
  onToast
}) => {
  const ann: HomeAnnouncement = config.HOME_ANNOUNCEMENT || {
    enabled: false,
    title: '',
    desc: '',
    type: 'info',
    target: ''
  };
  const annType: AnnouncementType =
    ann.type === 'urgent' ||
    ann.type === 'important' ||
    ann.type === 'success'
      ? ann.type
      : 'info';

  const [subCountText, setSubCountText] = useState('กำลังตรวจสอบ...');
  const [loadingCount, setLoadingCount] = useState(false);

  const [pushTitle, setPushTitle] = useState('');
  const [pushBody, setPushBody] = useState('');
  const [pushTarget, setPushTarget] = useState('');
  const [pushSecret, setPushSecret] = useState(
    () => runtime.session.getItem('de06_push_secret') || ''
  );
  const [sendingPush, setSendingPush] = useState(false);
  const [pushStatus, setPushStatus] = useState('');

  const refreshSubCount = useCallback(async () => {
    if (!adminAuth.isAuthenticated) return;
    setLoadingCount(true);
    setSubCountText('กำลังตรวจสอบ...');
    try {
      const count = await loadPushSubscriberCount();
      setSubCountText(`อุปกรณ์รับแจ้งเตือน ${count} เครื่อง`);
    } catch {
      setSubCountText('อุปกรณ์รับแจ้งเตือน 0 เครื่อง');
    } finally {
      setLoadingCount(false);
    }
  }, [adminAuth.isAuthenticated]);

  useEffect(() => {
    if (active && adminAuth.isAuthenticated) {
      void refreshSubCount();
    }
  }, [active, adminAuth.isAuthenticated, refreshSubCount]);

  const resolvePushTargetUrl = (targetVal: string): string => {
    const base =
      typeof location !== 'undefined' && location.origin && location.origin !== 'null'
        ? `${location.origin}/`
        : 'https://de06.space/';
    if (!targetVal) return base;
    if (targetVal === 'booking-section') return `${base}booking`;
    if (targetVal.startsWith('dynamic-')) {
      const actId = targetVal.slice('dynamic-'.length);
      const act = activities.find(a => a && a.id === actId);
      return shortLink.buildUrl(act || actId, base);
    }
    return base;
  };

  const handleSendPush = async () => {
    if (!adminAuth.isAuthenticated) return;
    const workerRaw = String(config.PUSH_WORKER_URL || '').trim();
    const workerUrl = workerRaw ? runtime.safeUrl(workerRaw).replace(/\/+$/, '') : '';
    const title = pushTitle.trim();
    const body = pushBody.trim();
    const secret = pushSecret.trim();

    if (!workerUrl) {
      onToast('กรุณาระบุ Push Worker URL ในแท็บตั้งค่าระบบก่อนส่ง', 'error');
      return;
    }
    if (!title) {
      onToast('กรุณาระบุหัวข้อแจ้งเตือน', 'error');
      return;
    }
    if (!body) {
      onToast('กรุณาระบุข้อความแจ้งเตือน', 'error');
      return;
    }
    if (!secret) {
      onToast('กรุณาระบุรหัสส่งแจ้งเตือน', 'error');
      return;
    }

    runtime.session.setItem('de06_push_secret', secret);
    const targetUrl = resolvePushTargetUrl(pushTarget);

    setSendingPush(true);
    setPushStatus('กำลังส่งแจ้งเตือน...');
    onToast('กำลังส่งแจ้งเตือน...', 'loading');

    try {
      const data = await sendAdminPushNotification({
        workerUrl,
        secret,
        title,
        body,
        url: targetUrl
      });
      const summary = `ส่งแจ้งเตือนสำเร็จ ${data.sent} เครื่อง · ล้มเหลว ${data.failed} เครื่อง · ล้างอุปกรณ์หมดอายุ ${data.pruned} เครื่อง`;
      setPushStatus(summary);
      onToast('ส่งแจ้งเตือนสำเร็จ', 'success');
      void recordAuditLog({
        action: 'ส่งแจ้งเตือนเข้าโทรศัพท์',
        details: `${title} · ${summary}`,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });
      void refreshSubCount();
    } catch (err) {
      const errText = `ส่งแจ้งเตือนไม่สำเร็จ: ${
        err instanceof Error && err.message
          ? err.message
          : 'ไม่สามารถเชื่อมต่อ Push Worker ได้'
      }`;
      setPushStatus(errText);
      onToast(errText, 'error');
    } finally {
      setSendingPush(false);
    }
  };

  const renderTargetOptions = (selectedVal: string, emptyLabel: string) => {
    const bookingAct = activities.find(act => act.type === 'booking');
    return (
      <>
        <option value="">{emptyLabel}</option>
        <option value="booking-section">
          {bookingAct ? bookingAct.title : 'ขายเสื้อช็อป DE 06'}
        </option>
        {activities
          .filter(act => act.type !== 'booking' || selectedVal === `dynamic-${act.id}`)
          .map(act => (
            <option key={act.id} value={`dynamic-${act.id}`}>
              {act.title}
            </option>
          ))}
      </>
    );
  };

  return (
    <>
      <div className="box">
        <div className="box-title">
          <span>ประกาศด่วนหน้าหลัก</span>
        </div>

        <div className="announcement-toggle-row">
          <div style={{ fontWeight: 600, color: 'var(--ui-text-accent)' }}>
            แสดงแถบแจ้งเตือนบนหน้าหลัก
          </div>
          <Switch
            id="ann_enable"
            variant="success"
            checked={Boolean(ann.enabled)}
            aria-label="แสดงแถบแจ้งเตือนบนหน้าหลัก"
            onChange={checked => onUpdateAnnouncement({ enabled: checked })}
          />
        </div>

        <div className="field-row">
          <div>
            <label htmlFor="ann_title">หัวข้อประกาศด่วน</label>
            <input
              type="text"
              id="ann_title"
              value={ann.title || ''}
              placeholder="หัวข้อประกาศ"
              onChange={e => onUpdateAnnouncement({ title: e.target.value })}
            />
          </div>
        </div>

        <label htmlFor="ann_desc">รายละเอียดประกาศ</label>
        <textarea
          id="ann_desc"
          value={ann.desc || ''}
          placeholder="รายละเอียดประกาศ"
          onChange={e => onUpdateAnnouncement({ desc: e.target.value })}
        />

        <div className="field-row">
          <div>
            <label htmlFor="ann_type">ระดับความสำคัญ</label>
            <VisualSelect<AnnouncementType>
              id="ann_type"
              mode="dropdown"
              value={annType}
              onChange={val => onUpdateAnnouncement({ type: val })}
              options={[
                { value: 'urgent', label: 'งานด่วนมาก', dotColor: '#dc2626' },
                { value: 'important', label: 'สำคัญ', dotColor: '#d97706' },
                { value: 'info', label: 'ประกาศทั่วไป', dotColor: '#133e87' },
                { value: 'success', label: 'ข่าวดีหรือเสร็จสิ้น', dotColor: '#047857' }
              ]}
            />
          </div>
          <div>
            <label htmlFor="ann_target_activity">ปุ่มลิงก์ไปยัง</label>
            <select
              id="ann_target_activity"
              value={ann.target || ''}
              onChange={e => onUpdateAnnouncement({ target: e.target.value })}
            >
              {renderTargetOptions(ann.target || '', 'ไม่มีปุ่มลิงก์')}
            </select>
          </div>
        </div>
      </div>

      <div className="box" id="pushSenderCard">
        <div className="box-title">
          <span>ส่งแจ้งเตือนเข้าโทรศัพท์</span>
          <div className="responses-toolbar-actions">
            <span id="pushSubCount" className="task-type-badge">
              {subCountText}
            </span>
            <IconButton
              id="btnRefreshPushCount"
              aria-label="รีเฟรชจำนวนอุปกรณ์"
              title="รีเฟรช"
              loading={loadingCount}
              onClick={refreshSubCount}
            >
              <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
            </IconButton>
          </div>
        </div>

        <label htmlFor="push_title">หัวข้อแจ้งเตือน</label>
        <input
          type="text"
          id="push_title"
          value={pushTitle}
          placeholder="หัวข้อแจ้งเตือน"
          onChange={e => setPushTitle(e.target.value)}
        />

        <label htmlFor="push_body">ข้อความแจ้งเตือน</label>
        <textarea
          id="push_body"
          value={pushBody}
          placeholder="ข้อความแจ้งเตือน"
          onChange={e => setPushBody(e.target.value)}
        />

        <div className="field-row">
          <div>
            <label htmlFor="push_target">ลิงก์ปลายทาง</label>
            <select
              id="push_target"
              value={pushTarget}
              onChange={e => setPushTarget(e.target.value)}
            >
              {renderTargetOptions(pushTarget, 'หน้าหลักนักศึกษา')}
            </select>
          </div>
          <div>
            <label htmlFor="push_secret">รหัสส่งแจ้งเตือน</label>
            <input
              type="password"
              id="push_secret"
              value={pushSecret}
              placeholder="รหัสส่งแจ้งเตือน"
              autoComplete="off"
              onChange={e => setPushSecret(e.target.value)}
            />
          </div>
        </div>

        <div className="checkin-action-group">
          <Button
            type="button"
            id="btnSendPush"
            variant="success"
            loading={sendingPush}
            loadingLabel="กำลังส่งแจ้งเตือน..."
            icon={<Send size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={handleSendPush}
          >
            ส่งแจ้งเตือน
          </Button>
        </div>

        <p
          id="pushSendStatus"
          className="data-status"
          aria-live="polite"
          style={{ marginTop: '0.75rem' }}
        >
          {pushStatus}
        </p>
      </div>
    </>
  );
};

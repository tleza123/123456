import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Calendar,
  Check,
  Download,
  RefreshCw,
  Shield
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ActivityIcon } from '../components/common/ActivityIcon';
import { CountdownTimer } from '../components/common/CountdownTimer';
import { PageContainer } from '../components/layout/PageContainer';
import { TopBar } from '../components/layout/TopBar';
import { Button } from '../components/ui/Button';
import { SkeletonList } from '../components/ui/Skeleton';
import { useAuth } from '../contexts/AuthContext';
import { useConfig } from '../contexts/ConfigContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useServerTime } from '../hooks/useServerTime';
import { geo } from '../lib/geo';
import { openExternal, runtime } from '../lib/runtime';
import { savePushSubscription } from '../services/activityService';
import {
  activityIsOpen,
  getActivityTypeLabel,
  getSafeNextPath,
  sectionToSpaPath
} from '../services/configService';
import type { Activity } from '../types/activity';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isIosNonStandalone(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone =
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches) ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return isIos && !standalone;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) output[i] = rawData.charCodeAt(i);
  return output;
}

function getActionLabel(type: string): string {
  switch (type) {
    case 'checkin':
      return 'เช็คชื่อ';
    case 'booking':
      return 'จองเสื้อช็อป';
    case 'product':
      return 'สั่งซื้อสินค้า';
    case 'poll':
      return 'ร่วมโหวต';
    case 'comment':
      return 'เปิดพูดคุย';
    case 'form':
      return 'ทำแบบฟอร์ม';
    case 'inquiry':
      return 'ส่งคำถาม';
    case 'registration':
      return 'ลงทะเบียน';
    default:
      return 'เปิดกิจกรรม';
  }
}

function isBookingOrShopRoute(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith('//')) return false;
  try {
    const url = new URL(
      trimmed.startsWith('/') ? trimmed : '/' + trimmed.replace(/^\.\//, ''),
      'https://de06.space'
    );
    const p = url.pathname.toLowerCase();
    if (p === '/shop' || p === '/shop/' || p === '/shop.html') {
      return url.searchParams.get('catalog') !== '1';
    }
    return p === '/booking' || p === '/booking/' || p === '/booking.html';
  } catch {
    return false;
  }
}

export const HomePage: React.FC = () => {
  const {
    studentId,
    studentName,
    isEligibleSubAdmin,
    loginStudent,
    handoffAdminFromHome
  } = useAuth();
  const { appConfig, allTasks, loading, configFreshLoaded, syncStatus, syncMessage } = useConfig();
  const { synced: timeSynced, retrySync } = useServerTime(0);
  const location = useLocation();
  const navigate = useNavigate();

  useDocumentTitle(studentId ? 'หน้าหลัก' : 'เข้าสู่ระบบนักศึกษา');

  const [inputId, setInputId] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [adminHandoffLoading, setAdminHandoffLoading] = useState(false);
  const [adminHandoffError, setAdminHandoffError] = useState('');

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [pushSubscribing, setPushSubscribing] = useState(false);
  const [pushNotice, setPushNotice] = useState('');
  const [pushEnabled, setPushEnabled] = useState<boolean>(() => {
    const canPush =
      typeof Notification !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window;
    return (
      canPush &&
      Notification.permission === 'granted' &&
      runtime.storage.getItem('de06_push_enabled') === '1'
    );
  });

  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;

  // Store ?next= / ?a= / ?activity= / ?form= when logged out
  useEffect(() => {
    if (studentId) return;
    const nextRaw = new URLSearchParams(location.search).get('next') || '';
    if (loading && !configFreshLoaded && isBookingOrShopRoute(nextRaw)) return;
    const pending = getSafeNextPath(location.search, '', allTasks);
    if (pending) {
      runtime.session.setItem('de06_pending_next', pending);
    }
  }, [allTasks, configFreshLoaded, loading, location.search, studentId]);

  // Perform deep-link redirect once logged in
  useEffect(() => {
    if (!studentId) return;
    const nextRaw = new URLSearchParams(location.search).get('next') || '';
    const storedPending = runtime.session.getItem('de06_pending_next') || '';
    if (loading && !configFreshLoaded && isBookingOrShopRoute(nextRaw || storedPending)) {
      return;
    }
    const nextPath = getSafeNextPath(location.search, storedPending, allTasks);
    if (nextPath && nextPath !== '/') {
      runtime.session.removeItem('de06_pending_next');
      navigate(nextPath, { replace: true });
    }
  }, [allTasks, configFreshLoaded, loading, location.search, navigate, studentId]);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleLogin = async () => {
    const trimmed = inputId.trim();
    if (!trimmed) {
      setLoginError('กรุณากรอกรหัสนักศึกษา');
      return;
    }
    setLoggingIn(true);
    setLoginError('');
    try {
      const res = await loginStudent(trimmed);
      if (!res.ok) {
        if (res.error) setLoginError(res.error);
        return;
      }
      const nextRaw = new URLSearchParams(location.search).get('next') || '';
      const storedPending = runtime.session.getItem('de06_pending_next') || '';
      if (loading && !configFreshLoaded && isBookingOrShopRoute(nextRaw || storedPending)) {
        return;
      }
      const nextPath = getSafeNextPath(location.search, storedPending, allTasks);
      if (nextPath && nextPath !== '/') {
        runtime.session.removeItem('de06_pending_next');
        navigate(nextPath, { replace: true });
      }
    } finally {
      setLoggingIn(false);
    }
  };

  const handleOpenAdmin = async () => {
    setAdminHandoffError('');
    setAdminHandoffLoading(true);
    try {
      const res = await handoffAdminFromHome();
      if (res.ok) {
        navigate('/admin');
      } else if (res.error) {
        setAdminHandoffError(res.error);
      }
    } finally {
      setAdminHandoffLoading(false);
    }
  };

  const handleInstallApp = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      await deferredPrompt.userChoice;
    } catch {
      // Ignore prompt errors
    }
    setDeferredPrompt(null);
  };

  const vapidKey = String(appConfig.VAPID_PUBLIC_KEY || '').trim();
  const canPush =
    Boolean(vapidKey) &&
    typeof Notification !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window;
  const iosTip = useMemo(() => isIosNonStandalone(), []);

  const handleEnablePush = async () => {
    const identity = studentId;
    if (!identity || pushSubscribing || !canPush) return;
    setPushSubscribing(true);
    setPushNotice('');
    try {
      const permission = await Notification.requestPermission();
      if (studentIdRef.current !== identity) return;
      if (permission !== 'granted') {
        setPushNotice('ยังไม่ได้เปิดสิทธิ์การแจ้งเตือน');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource
        });
      }
      const subJson = sub && typeof sub.toJSON === 'function' ? sub.toJSON() : null;
      if (!subJson || !subJson.endpoint || !subJson.keys) {
        throw new Error('ตั้งค่าแจ้งเตือนไม่สำเร็จ');
      }
      await savePushSubscription({
        endpoint: subJson.endpoint,
        keys: subJson.keys as Record<string, string>,
        studentId: identity,
        studentName
      });
      if (studentIdRef.current !== identity) return;
      runtime.storage.setItem('de06_push_enabled', '1');
      setPushEnabled(true);
      setPushNotice('เปิดแจ้งเตือนแล้ว');
    } catch {
      if (studentIdRef.current === identity) {
        setPushNotice('เปิดแจ้งเตือนไม่สำเร็จ กรุณาลองใหม่');
      }
    } finally {
      setPushSubscribing(false);
    }
  };

  const activeTasks = useMemo(() => {
    const open = allTasks.filter(t => activityIsOpen(t));
    open.sort((a, b) => {
      const tA = a.endDate ? (geo.parseTime(a.endDate) ?? Infinity) : Infinity;
      const tB = b.endDate ? (geo.parseTime(b.endDate) ?? Infinity) : Infinity;
      return tA - tB;
    });
    return open;
  }, [allTasks]);

  const hasTimedTasks = useMemo(
    () =>
      allTasks.some(
        t =>
          t &&
          t.active !== false &&
          Boolean(t.endDate || t.regEnd || (t.regCheckinEnabled && t.regCheckinEnd))
      ),
    [allTasks]
  );

  const openTask = useCallback(
    (task: Activity) => {
      if (task.type === 'link' && task.targetUrl) {
        openExternal(task.targetUrl, task.openNewTab !== false);
        return;
      }
      if (task.type === 'inquiry') {
        navigate('/forms');
        return;
      }
      navigate(`/activities/${encodeURIComponent(task.id)}`);
    },
    [navigate]
  );

  const handleBannerTarget = (target: string) => {
    if (/^https?:\/\//i.test(target)) {
      openExternal(target, true);
      return;
    }
    navigate(sectionToSpaPath(target, allTasks));
  };

  if (!studentId) {
    return (
      <PageContainer skipToContent={false}>
        <div id="login-section" className="section active login-section">
          <h1 className="login-title">เข้าสู่ระบบนักศึกษา</h1>
          <p className="login-subtitle">สาขาวิชาผู้ประกอบการดิจิทัล รุ่น 06</p>
          <div className="login-field-wrap">
            <label htmlFor="studentId" className="login-field-label">
              รหัสนักศึกษา
            </label>
            <input
              type="text"
              id="studentId"
              name="studentIdInput"
              placeholder="เช่น 693210000-6"
              autoComplete="username"
              value={inputId}
              disabled={loggingIn}
              onChange={e => {
                setInputId(e.target.value);
                if (loginError) setLoginError('');
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleLogin();
                }
              }}
            />
          </div>
          <Button
            id="btnLogin"
            variant="primary"
            block
            className="login-submit-btn"
            loading={loggingIn}
            loadingLabel="กำลังตรวจสอบ..."
            trailingIcon={<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => void handleLogin()}
          >
            เข้าสู่ระบบ
          </Button>
          {loginError && (
            <div id="loginError" className="error" role="alert">
              {loginError}
            </div>
          )}
        </div>
      </PageContainer>
    );
  }

  const ann = appConfig.HOME_ANNOUNCEMENT;
  const showAnnouncement = Boolean(ann && ann.enabled && ann.title);
  const bannerTypeClass = ann?.type ? `banner-${ann.type}` : 'banner-info';

  return (
    <PageContainer>
      <TopBar />

      <div id="home-section" className="section active">
        <div
          id="configuration-status"
          className="data-status"
          role="status"
          aria-live="polite"
        >
          {syncStatus === 'error' && syncMessage ? (
            <span>{syncMessage}</span>
          ) : hasTimedTasks && !timeSynced ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span>กำลังเชื่อมต่อเวลาเซิร์ฟเวอร์</span>
              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
                onClick={() => void retrySync()}
              >
                ลองใหม่
              </Button>
            </span>
          ) : null}
        </div>

        <div className="home-header">
          <div className="home-header-info">
            <h1 className="home-header-title">
              ยินดีต้อนรับ, <span id="homeStudentName">{studentName || studentId}</span>
            </h1>
            <p className="home-header-subtitle">สาขาวิชา DE 06</p>
          </div>
        </div>

        {showAnnouncement && ann && (
          <div id="home-announcement-container">
            <div className={`home-banner ${bannerTypeClass}`}>
              <div className="banner-title">
                <Bell size={18} strokeWidth={1.75} aria-hidden="true" />
                <span>{runtime.stripEmojis(ann.title)}</span>
              </div>
              {ann.desc && (
                <div className="banner-desc">{runtime.stripEmojis(ann.desc)}</div>
              )}
              {ann.target && (
                <div className="home-banner-action">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="banner-btn"
                    trailingIcon={<ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />}
                    onClick={() => handleBannerTarget(ann.target || '')}
                  >
                    ดูรายละเอียด
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

        {(deferredPrompt || iosTip || canPush) && (
          <div id="home-pwa-bar">
            <div className="home-pwa-card">
              {iosTip && (
                <p className="home-pwa-tip">
                  กดแชร์แล้วเลือก เพิ่มไปยังหน้าจอโฮม เพื่อรับแจ้งเตือน
                </p>
              )}
              {(deferredPrompt || canPush) && (
                <div className="home-pwa-actions">
                  {deferredPrompt && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="pwa-action-btn"
                      icon={<Download size={14} strokeWidth={1.75} aria-hidden="true" />}
                      onClick={() => void handleInstallApp()}
                    >
                      เพิ่มลงหน้าจอโฮม
                    </Button>
                  )}
                  {canPush && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="pwa-action-btn"
                      loading={pushSubscribing}
                      loadingLabel="กำลังเปิดแจ้งเตือน..."
                      icon={
                        pushEnabled ? (
                          <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <Bell size={14} strokeWidth={1.75} aria-hidden="true" />
                        )
                      }
                      onClick={() => void handleEnablePush()}
                    >
                      {pushEnabled ? 'เปิดแจ้งเตือนแล้ว' : 'เปิดแจ้งเตือน'}
                    </Button>
                  )}
                </div>
              )}
              {pushNotice && (
                <div
                  id="home-pwa-status"
                  className="home-pwa-status"
                  role="status"
                  aria-live="polite"
                >
                  {pushNotice}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="home-section-heading" id="activitiesHeadingWrapper">
          <h2 className="home-section-heading-row">
            <span className="home-section-heading-title">
              <Calendar size={18} strokeWidth={1.75} aria-hidden="true" />
              <span>กิจกรรมที่เปิดอยู่</span>
            </span>
            <span id="active-tasks-count" className="home-section-count">
              {loading && allTasks.length === 0 ? '' : `${activeTasks.length} รายการ`}
            </span>
          </h2>
        </div>

        {loading && allTasks.length === 0 ? (
          <SkeletonList variant="tasks" count={2} label="กำลังโหลดรายการกิจกรรม" />
        ) : activeTasks.length === 0 && !isEligibleSubAdmin ? (
          <div id="active-tasks-container">
            <div className="empty-state-dashed">
              <div className="empty-state-dashed-title">ยังไม่มีกิจกรรมที่เปิดอยู่</div>
            </div>
          </div>
        ) : (
          <div id="active-tasks-container" className="ui-stagger">
            {activeTasks.map(task => (
              <div key={task.id} className="task-card">
                <div>
                  <div className="task-title">
                    <span className="task-card-title-group">
                      <ActivityIcon type={task.type} icon={task.icon} size={18} />
                      <span>{runtime.stripEmojis(task.title)}</span>
                    </span>
                    <span className="task-type-tag">{getActivityTypeLabel(task.type)}</span>
                  </div>
                  {task.desc && (
                    <div className="task-desc">{runtime.stripEmojis(task.desc)}</div>
                  )}
                </div>
                <div>
                  <CountdownTimer endDate={task.endDate} />
                  <Button
                    variant="primary"
                    block
                    className="task-btn"
                    trailingIcon={<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />}
                    onClick={() => openTask(task)}
                  >
                    {getActionLabel(task.type)}
                  </Button>
                </div>
              </div>
            ))}

            {isEligibleSubAdmin && (
              <div className="task-card admin-access-card">
                <div>
                  <div className="task-title">
                    <span className="task-card-title-group">
                      <Shield size={18} strokeWidth={1.75} aria-hidden="true" />
                      <span>จัดการระบบ DE 06</span>
                    </span>
                    <span className="task-type-tag">ผู้ดูแล</span>
                  </div>
                  <div className="task-desc">แดชบอร์ดจัดการกิจกรรมและคำสั่งซื้อ</div>
                  {adminHandoffError && (
                    <p className="error" role="alert">
                      {adminHandoffError}
                    </p>
                  )}
                </div>
                <Button
                  variant="primary"
                  block
                  className="task-btn"
                  loading={adminHandoffLoading}
                  loadingLabel="กำลังตรวจสอบ..."
                  trailingIcon={<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />}
                  onClick={() => void handleOpenAdmin()}
                >
                  เข้าหลังบ้าน
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </PageContainer>
  );
};

export default HomePage;

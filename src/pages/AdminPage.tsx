import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, Check, Save } from 'lucide-react';
import { ActivitiesManager } from '../components/admin/ActivitiesManager';
import { ActivityTypeDialog } from '../components/admin/ActivityTypeDialog';
import { AdminLogin } from '../components/admin/AdminLogin';
import { ADMIN_TABS, AdminTabs, type AdminTabId } from '../components/admin/AdminTabs';
import { AdminTopbar } from '../components/admin/AdminTopbar';
import { AdminsTab } from '../components/admin/AdminsTab';
import { AnnouncementPushTab } from '../components/admin/AnnouncementPushTab';
import {
  ImagePreviewModal,
  type ImagePreviewState
} from '../components/admin/ImagePreviewModal';
import { LogsTab } from '../components/admin/LogsTab';
import { ResponsesTab } from '../components/admin/ResponsesTab';
import { SettingsTab } from '../components/admin/SettingsTab';
import { useAuth } from '../contexts/AuthContext';
import { useConfig } from '../contexts/ConfigContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { copyTextWithFallback, runtime } from '../lib/runtime';
import { shortLink } from '../lib/shortLink';
import {
  loadAdminDashboardInitialData,
  recordAuditLog,
  saveAllAdminChanges
} from '../services/adminService';
import type { Activity, ActivityType } from '../types/activity';
import type { SlipEntry } from '../types/booking';
import type { AppConfig, HomeAnnouncement } from '../types/config';
import '../styles/admin.css';

function resolveTabFromQuery(param: string | null): {
  tab: AdminTabId;
  responseTarget?: string;
} {
  const clean = String(param || '')
    .trim()
    .toLowerCase()
    .replace(/^tab-/, '');
  if (clean === 'bookings') return { tab: 'tab-responses', responseTarget: '__bookings__' };
  if (clean === 'inquiries') return { tab: 'tab-responses', responseTarget: '__inquiries__' };
  const matched = ADMIN_TABS.find(t => t.queryKey === clean);
  return { tab: matched ? matched.id : 'tab-activities' };
}

function getStudentSessionFromStorage(): boolean {
  try {
    const raw =
      runtime.storage.getItem('de06_current_session') ||
      runtime.session.getItem('de06_student');
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { studentId?: string };
    return Boolean(parsed && parsed.studentId);
  } catch {
    return false;
  }
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const AdminPage: React.FC = () => {
  useDocumentTitle('จัดการระบบหลังบ้าน');

  const { adminAuth, loginAdmin, attemptAdminAutoLogin, logoutAdmin } = useAuth();
  const { reloadConfig, setAppConfig } = useConfig();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialQueryResolved = useMemo(
    () => resolveTabFromQuery(searchParams.get('tab')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [activeTab, setActiveTab] = useState<AdminTabId>(initialQueryResolved.tab);
  const [tabDirection, setTabDirection] = useState<'' | 'is-dir-next' | 'is-dir-prev'>('');
  const [selectedResponseId, setSelectedResponseId] = useState<string>(
    initialQueryResolved.responseTarget || ''
  );

  const [loginError, setLoginError] = useState('');
  const [draftConfig, setDraftConfig] = useState<AppConfig>({});
  const [adminPassDraft, setAdminPassDraft] = useState('');
  const [draftActivities, setDraftActivities] = useState<Activity[]>([]);
  const [loadedConfigFingerprint, setLoadedConfigFingerprint] = useState('');
  const [loadedActivityFingerprints, setLoadedActivityFingerprints] = useState<
    Map<string, string>
  >(() => new Map());

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [activitySaveStatusText, setActivitySaveStatusText] = useState('');
  const [editingActivityId, setEditingActivityId] = useState('');
  const [justAddedId, setJustAddedId] = useState('');
  const [chooserOpen, setChooserOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [saveBtnState, setSaveBtnState] = useState<'idle' | 'loading' | 'success' | 'error'>(
    'idle'
  );
  const [toast, setToast] = useState<{
    msg: string;
    type: 'loading' | 'success' | 'error';
    leaving: boolean;
  } | null>(null);

  const [imagePreview, setImagePreview] = useState<ImagePreviewState>({
    open: false,
    title: ''
  });

  const adminAuthRef = useRef(adminAuth);
  adminAuthRef.current = adminAuth;

  const initialGenRef = useRef(0);
  const tabScrollRef = useRef<Record<string, number>>({});
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastLeaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoLoginAttemptedRef = useRef(false);

  // Scope admin.css cleanly to Admin route
  useEffect(() => {
    document.body.classList.add('is-admin');
    return () => {
      document.body.classList.remove('is-admin');
    };
  }, []);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (toastLeaveTimerRef.current) clearTimeout(toastLeaveTimerRef.current);
      if (saveResetTimerRef.current) clearTimeout(saveResetTimerRef.current);
    };
  }, []);

  const showGlobalToast = useCallback(
    (msg: string, type: 'loading' | 'success' | 'error') => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (toastLeaveTimerRef.current) clearTimeout(toastLeaveTimerRef.current);
      toastTimerRef.current = null;
      toastLeaveTimerRef.current = null;

      setToast({ msg, type, leaving: false });
      if (type === 'success') {
        toastTimerRef.current = setTimeout(() => {
          setToast(prev => (prev ? { ...prev, leaving: true } : null));
          toastLeaveTimerRef.current = setTimeout(() => {
            setToast(null);
          }, 145);
        }, 3850);
      }
    },
    []
  );

  const setSaveButtonWithReset = useCallback(
    (state: 'idle' | 'loading' | 'success' | 'error') => {
      if (saveResetTimerRef.current) clearTimeout(saveResetTimerRef.current);
      saveResetTimerRef.current = null;
      setSaveBtnState(state);
      if (state === 'success') {
        saveResetTimerRef.current = setTimeout(() => {
          setSaveBtnState(prev => (prev === 'success' ? 'idle' : prev));
        }, 4000);
      } else if (state === 'error') {
        saveResetTimerRef.current = setTimeout(() => {
          setSaveBtnState(prev => (prev === 'error' ? 'idle' : prev));
        }, 5000);
      }
    },
    []
  );

  const loadInitialDashboard = useCallback(
    async (forceRefresh = false) => {
      if (!adminAuthRef.current.isAuthenticated) return;
      const identity = adminAuthRef.current.adminId;
      const generation = ++initialGenRef.current;
      showGlobalToast('กำลังโหลดข้อมูล...', 'loading');

      try {
        const result = await runtime.request(
          `admin:initial:${identity}`,
          () => loadAdminDashboardInitialData(),
          30000,
          forceRefresh
        );
        if (
          generation !== initialGenRef.current ||
          !adminAuthRef.current.isAuthenticated ||
          identity !== adminAuthRef.current.adminId
        ) {
          return;
        }

        setDraftConfig(result.config);
        setAppConfig(prev => ({ ...prev, ...result.config }));
        setAdminPassDraft(
          adminAuthRef.current.role === 'master'
            ? String(result.config.ADMIN_PASSWORD || '')
            : ''
        );
        setDraftActivities(result.activities);
        setLoadedConfigFingerprint(result.loadedConfigFingerprint);
        setLoadedActivityFingerprints(result.loadedActivityFingerprints);
        setHasUnsavedChanges(false);
        setActivitySaveStatusText('');
        setSaveButtonWithReset('idle');
        showGlobalToast('โหลดข้อมูลสำเร็จ', 'success');
      } catch (err) {
        if (generation !== initialGenRef.current) return;
        showGlobalToast(
          `โหลดข้อมูลล้มเหลว: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`,
          'error'
        );
      }
    },
    [setAppConfig, setSaveButtonWithReset, showGlobalToast]
  );

  // Auto-login on mount if session exists
  useEffect(() => {
    if (autoLoginAttemptedRef.current) return;
    autoLoginAttemptedRef.current = true;
    const sessionAuth = runtime.session.getItem('de06_admin_auth') === 'true';
    const hasSignedOut = Boolean(runtime.session.getItem('de06_admin_signed_out'));
    if (sessionAuth || (!hasSignedOut && getStudentSessionFromStorage())) {
      void attemptAdminAutoLogin().then(res => {
        if (!res.ok) {
          setLoginError(res.error || '');
        }
      });
    }
  }, [attemptAdminAutoLogin]);

  // Load dashboard data whenever authenticated identity becomes ready
  useEffect(() => {
    if (adminAuth.isAuthenticated) {
      void loadInitialDashboard(false);
    }
  }, [adminAuth.isAuthenticated, adminAuth.adminId, loadInitialDashboard]);

  // Enforce role guard when role is subadmin
  useEffect(() => {
    if (
      adminAuth.isAuthenticated &&
      adminAuth.role !== 'master' &&
      (activeTab === 'tab-admins' || activeTab === 'tab-logs')
    ) {
      setActiveTab('tab-activities');
    }
  }, [adminAuth.isAuthenticated, adminAuth.role, activeTab]);

  // Warn before closing with unsaved changes
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (adminAuth.isAuthenticated && hasUnsavedChanges) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [adminAuth.isAuthenticated, hasUnsavedChanges]);

  // Sync URL query param if ?tab= changes externally
  useEffect(() => {
    const resolved = resolveTabFromQuery(searchParams.get('tab'));
    if (resolved.responseTarget) {
      setSelectedResponseId(resolved.responseTarget);
    }
  }, [searchParams]);

  const handleSelectTab = useCallback(
    (nextTab: AdminTabId) => {
      if (
        (nextTab === 'tab-admins' || nextTab === 'tab-logs') &&
        adminAuth.role !== 'master'
      ) {
        showGlobalToast('เฉพาะแอดมินหลักเท่านั้นที่เข้าส่วนนี้ได้', 'error');
        return;
      }
      if (nextTab === activeTab) return;

      tabScrollRef.current[activeTab] = window.scrollY;
      const visibleOrder = ADMIN_TABS.filter(
        t => !t.masterOnly || adminAuth.role === 'master'
      ).map(t => t.id);
      const prevIdx = visibleOrder.indexOf(activeTab);
      const nextIdx = visibleOrder.indexOf(nextTab);
      if (prevIdx !== -1 && nextIdx !== -1 && prevIdx !== nextIdx) {
        setTabDirection(nextIdx > prevIdx ? 'is-dir-next' : 'is-dir-prev');
      } else {
        setTabDirection('');
      }

      setActiveTab(nextTab);
      const tabDef = ADMIN_TABS.find(t => t.id === nextTab);
      if (tabDef) {
        setSearchParams(
          prev => {
            const next = new URLSearchParams(prev);
            next.set('tab', tabDef.queryKey);
            return next;
          },
          { replace: true }
        );
      }

      requestAnimationFrame(() => {
        window.scrollTo({ top: tabScrollRef.current[nextTab] || 0, behavior: 'auto' });
      });
    },
    [activeTab, adminAuth.role, setSearchParams, showGlobalToast]
  );

  const markDirty = useCallback(() => {
    setHasUnsavedChanges(true);
    setActivitySaveStatusText('ยังไม่ได้บันทึกการเปลี่ยนแปลง');
    if (saveBtnState !== 'loading' && saveBtnState !== 'idle') {
      setSaveButtonWithReset('idle');
    }
  }, [saveBtnState, setSaveButtonWithReset]);

  const handleRefreshAll = async () => {
    if (!adminAuth.isAuthenticated) return;
    if (
      hasUnsavedChanges &&
      !window.confirm('มีข้อมูลที่ยังไม่บันทึก ต้องการโหลดใหม่หรือไม่?')
    ) {
      return;
    }
    setRefreshing(true);
    try {
      runtime.invalidate('admin:');
      await loadInitialDashboard(true);
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = () => {
    initialGenRef.current++;
    setHasUnsavedChanges(false);
    setDraftConfig({});
    setDraftActivities([]);
    setAdminPassDraft('');
    setEditingActivityId('');
    setJustAddedId('');
    setSelectedResponseId('');
    setLoginError('');
    setToast(null);
    logoutAdmin();
  };

  const updateActivityAt = (index: number, patch: Partial<Activity>) => {
    markDirty();
    setDraftActivities(prev =>
      prev.map((act, i) => (i === index ? { ...act, ...patch } : act))
    );
  };

  const changeActivityTypeAt = (index: number, newType: ActivityType) => {
    markDirty();
    setDraftActivities(prev =>
      prev.map((act, i) => {
        if (i !== index) return act;
        const next: Activity = { ...act, type: newType };
        if (newType === 'checkin') {
          if (next.checkinLat === undefined) next.checkinLat = '';
          if (next.checkinLng === undefined) next.checkinLng = '';
          if (next.checkinRadius === undefined || next.checkinRadius === '')
            next.checkinRadius = 100;
          if (next.checkinMaxAccuracy === undefined || next.checkinMaxAccuracy === '')
            next.checkinMaxAccuracy = 100;
          if (next.checkinStart === undefined) next.checkinStart = '';
          if (next.checkinLateAfter === undefined) next.checkinLateAfter = '';
          if (next.checkinPlaceName === undefined) next.checkinPlaceName = '';
        }
        if (newType === 'registration') {
          if (next.regPrefix === undefined) next.regPrefix = '';
          if (next.regStartNum === undefined || next.regStartNum === '') next.regStartNum = 1;
          if (next.regEndNum === undefined || next.regEndNum === '') next.regEndNum = 100;
          if (next.regPadDigits === undefined || next.regPadDigits === '')
            next.regPadDigits = 3;
          if (next.regStart === undefined) next.regStart = '';
          if (next.regEnd === undefined) next.regEnd = '';
          if (next.regGroupEnabled === undefined) next.regGroupEnabled = false;
          if (!['random', 'sequential', 'locked'].includes(String(next.regGroupMode)))
            next.regGroupMode = 'random';
          if (!['both', 'icon', 'text', 'hidden'].includes(String(next.regGroupDisplay)))
            next.regGroupDisplay = 'both';
          if (!Array.isArray(next.regGroups)) next.regGroups = [];
          if (next.regCheckinEnabled === undefined) next.regCheckinEnabled = false;
          if (next.regCheckinStart === undefined) next.regCheckinStart = '';
          if (next.regCheckinEnd === undefined) next.regCheckinEnd = '';
          if (next.regCheckinRequireGeo === undefined) next.regCheckinRequireGeo = false;
          if (next.checkinLat === undefined) next.checkinLat = '';
          if (next.checkinLng === undefined) next.checkinLng = '';
          if (next.checkinRadius === undefined || next.checkinRadius === '')
            next.checkinRadius = 100;
          if (next.checkinPlaceName === undefined) next.checkinPlaceName = '';
        }
        next.action =
          newType === 'booking'
            ? "goToSection('booking-section')"
            : `goToSection('dynamic-${next.id}')`;
        return next;
      })
    );
  };

  const collectUsedShortCodes = (list: Activity[]): Set<string> => {
    const used = new Set<string>();
    list.forEach(a => {
      if (!a) return;
      const explicit = shortLink.normalize(a.shortCode);
      if (explicit) used.add(explicit);
      if (a.id) {
        const derived = shortLink.fromId(a.id);
        if (derived) used.add(derived);
      }
    });
    return used;
  };

  const handleAddNewActivity = (actType: ActivityType) => {
    setChooserOpen(false);
    const newId = `act-${actType}-${generateUuid()}`;
    const shortCode = shortLink.generate(collectUsedShortCodes(draftActivities));

    const base: Activity = {
      id: newId,
      shortCode,
      icon: '',
      title: 'กิจกรรมใหม่',
      desc: '',
      imageUrl: '',
      endDate: '',
      active: true,
      type: actType,
      action:
        actType === 'booking'
          ? "goToSection('booking-section')"
          : `goToSection('dynamic-${newId}')`,
      order: draftActivities.length + 1
    };

    if (actType === 'poll') {
      base.title = 'โหวตใหม่';
      base.pollOptions = ['เห็นด้วย', 'ไม่เห็นด้วย'];
      base.pollOptionImages = ['', ''];
      base.allowChangeVote = true;
      base.showResults = true;
    } else if (actType === 'form') {
      base.title = 'แบบฟอร์มใหม่';
      base.formMaxResponsesPerStudent = 1;
      base.formAllowEditResponse = false;
      base.formConfirmationMsg = 'บันทึกคำตอบแล้ว';
      base.formQuestions = [
        {
          id: 'q_1',
          label: 'ข้อเสนอแนะหรือรายละเอียด',
          description: '',
          imageUrl: '',
          type: 'text',
          required: true,
          options: [],
          allowOther: false,
          scaleMin: 1,
          scaleMax: 5,
          scaleMinLabel: '',
          scaleMaxLabel: '',
          branchTargets: {}
        }
      ];
    } else if (actType === 'inquiry') {
      base.title = 'ส่งข้อความสอบถาม';
      base.desc = 'สอบถามข้อสงสัยหรือแจ้งปัญหาการใช้งานระบบ';
      base.inquiryTopics = [
        'เสื้อช็อปและการชำระเงิน',
        'กิจกรรมและโพลล์',
        'ปัญหาการใช้งานระบบ',
        'ข้อเสนอแนะทั่วไป'
      ];
    } else if (actType === 'comment') {
      base.title = 'พูดคุยแลกเปลี่ยน';
    } else if (actType === 'product') {
      Object.assign(base, {
        title: 'สินค้าใหม่',
        price: 0,
        salePrice: '',
        designs: [],
        colors: [],
        sizes: [],
        hasCustomSize: false,
        customSizePrice: 0,
        maxQuantity: 99,
        productDetails: ''
      });
    } else if (actType === 'checkin') {
      Object.assign(base, {
        title: 'เช็คชื่อ',
        checkinLat: '',
        checkinLng: '',
        checkinRadius: 100,
        checkinMaxAccuracy: 100,
        checkinStart: '',
        checkinLateAfter: '',
        checkinPlaceName: ''
      });
    } else if (actType === 'registration') {
      Object.assign(base, {
        title: 'ลงทะเบียนกิจกรรม',
        regPrefix: '',
        regStartNum: 1,
        regEndNum: 100,
        regPadDigits: 3,
        regStart: '',
        regEnd: '',
        regGroupEnabled: false,
        regGroupMode: 'random',
        regGroupDisplay: 'both',
        regGroups: [],
        regCheckinEnabled: false,
        regCheckinStart: '',
        regCheckinEnd: '',
        regCheckinRequireGeo: false,
        checkinLat: '',
        checkinLng: '',
        checkinRadius: 100,
        checkinPlaceName: ''
      });
    } else if (actType === 'booking') {
      base.title = 'จองเสื้อช็อป DE 06';
      base.desc = 'สั่งจองเสื้อช็อป DE 06';
    } else if (actType === 'announcement') {
      base.title = 'ประกาศใหม่';
      base.priority = 'normal';
      base.taskDetails = '';
      base.actionUrl = '';
    } else if (actType === 'link') {
      base.title = 'ลิงก์ภายนอก';
      base.targetUrl = '';
      base.openNewTab = true;
    } else if (actType === 'html') {
      base.title = 'เนื้อหากำหนดเอง';
      base.htmlCode = '';
    }

    setEditingActivityId(newId);
    setJustAddedId(newId);
    markDirty();
    setDraftActivities(prev => {
      const next = [...prev];
      const firstHiddenIdx = next.findIndex(a => a && a.active === false);
      const insertIdx = firstHiddenIdx >= 0 ? firstHiddenIdx : next.length;
      next.splice(insertIdx, 0, base);
      return next.map((a, idx) => ({ ...a, order: idx + 1 }));
    });

    void recordAuditLog({
      action: 'เพิ่มกิจกรรม',
      details: `เพิ่มกิจกรรมใหม่: ${base.title}`,
      adminId: adminAuth.adminId,
      adminName: adminAuth.adminName,
      role: adminAuth.role
    });
  };

  const handleAddArchivedActivity = (kind: 'booking' | 'inquiry') => {
    if (draftActivities.some(a => a && a.type === kind)) return;
    const isBooking = kind === 'booking';
    const id = isBooking ? 'booking-shirt' : 'de06-inquiry';
    const archivedEndDate = '2026-10-31T23:59';
    const item: Activity = isBooking
      ? {
          id,
          shortCode: shortLink.fromId(id),
          icon: '',
          title: 'ขายเสื้อช็อป DE 06',
          desc: 'สั่งจองและชำระเงินเสื้อช็อปสาขาวิชา DE 06',
          imageUrl: '',
          endDate: archivedEndDate,
          active: false,
          type: 'booking',
          action: "goToSection('booking-section')",
          order: draftActivities.length + 1
        }
      : {
          id,
          shortCode: shortLink.fromId(id),
          icon: '',
          title: 'ข้อความสอบถาม',
          desc: 'สอบถามข้อสงสัยหรือแจ้งปัญหาการใช้งานระบบ',
          imageUrl: '',
          endDate: archivedEndDate,
          active: false,
          type: 'inquiry',
          inquiryTopics: [
            'เสื้อช็อปและการชำระเงิน',
            'กิจกรรมและโพลล์',
            'ปัญหาการใช้งานระบบ',
            'ข้อเสนอแนะทั่วไป'
          ],
          action: `goToSection('dynamic-${id}')`,
          order: draftActivities.length + 1
        };

    setEditingActivityId(id);
    setJustAddedId(id);
    markDirty();
    setDraftActivities(prev => [...prev, item].map((a, idx) => ({ ...a, order: idx + 1 })));
    showGlobalToast(`เพิ่ม ${item.title} เป็นกิจกรรมที่หมดเวลาแล้ว กดบันทึกข้อมูลทั้งหมดเพื่อยืนยัน`, 'success');

    void recordAuditLog({
      action: 'เพิ่มกิจกรรม',
      details: `เพิ่มกิจกรรมเดิมที่ปิดรับแล้ว: ${item.title}`,
      adminId: adminAuth.adminId,
      adminName: adminAuth.adminName,
      role: adminAuth.role
    });
  };

  const handleToggleHideActivity = (index: number) => {
    const act = draftActivities[index];
    if (!act) return;
    const makeActive = act.active === false;

    markDirty();
    setDraftActivities(prev => {
      const copy = [...prev];
      const target = copy[index];
      if (!target) return prev;
      const updated = { ...target, active: makeActive };
      copy.splice(index, 1);
      if (!makeActive) {
        copy.push(updated);
      } else {
        const firstHidden = copy.findIndex(a => a && a.active === false);
        if (firstHidden >= 0) copy.splice(firstHidden, 0, updated);
        else copy.push(updated);
      }
      return copy.map((a, idx) => ({ ...a, order: idx + 1 }));
    });

    void recordAuditLog({
      action: 'เปลี่ยนสถานะกิจกรรม',
      details: `${makeActive ? 'แสดงกิจกรรม' : 'ซ่อนกิจกรรม'}: ${act.title || act.id}`,
      adminId: adminAuth.adminId,
      adminName: adminAuth.adminName,
      role: adminAuth.role
    });
    showGlobalToast(makeActive ? 'แสดงกิจกรรมแล้ว' : 'ซ่อนกิจกรรมแล้ว', 'success');
  };

  const handleDuplicateActivity = (index: number) => {
    const source = draftActivities[index];
    if (!source) return;
    const cloned = structuredClone(source);
    const newId = `act-${cloned.type || 'item'}-${generateUuid()}`;
    cloned.id = newId;
    cloned.shortCode = shortLink.generate(collectUsedShortCodes(draftActivities));
    cloned.title = `${cloned.title || 'กิจกรรม'} สำเนา`;
    delete cloned.sheetUrl;
    delete cloned.sheetGid;
    delete cloned.sheetTabName;
    cloned.action =
      cloned.type === 'booking'
        ? "goToSection('booking-section')"
        : `goToSection('dynamic-${newId}')`;

    setEditingActivityId(newId);
    setJustAddedId(newId);
    markDirty();
    setDraftActivities(prev => {
      const next = [...prev];
      next.splice(index + 1, 0, cloned);
      return next.map((a, idx) => ({ ...a, order: idx + 1 }));
    });

    void recordAuditLog({
      action: 'คัดลอกกิจกรรม',
      details: `คัดลอกกิจกรรม: ${cloned.title}`,
      adminId: adminAuth.adminId,
      adminName: adminAuth.adminName,
      role: adminAuth.role
    });
    showGlobalToast('คัดลอกกิจกรรมสำเร็จ', 'success');
  };

  const handleMoveActivity = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= draftActivities.length) return;
    if (
      (draftActivities[index].active !== false) !==
      (draftActivities[targetIdx].active !== false)
    ) {
      return;
    }
    markDirty();
    setDraftActivities(prev => {
      const next = [...prev];
      const tmp = next[index];
      next[index] = next[targetIdx];
      next[targetIdx] = tmp;
      return next.map((a, idx) => ({ ...a, order: idx + 1 }));
    });
  };

  const handleRemoveActivity = (index: number) => {
    const target = draftActivities[index];
    const deletedTitle = target ? target.title : `ลำดับที่ ${index + 1}`;
    if (!window.confirm(`ลบกิจกรรม "${deletedTitle}" หรือไม่?`)) return;

    markDirty();
    setDraftActivities(prev =>
      prev.filter((_, idx) => idx !== index).map((a, idx) => ({ ...a, order: idx + 1 }))
    );

    void recordAuditLog({
      action: 'ลบกิจกรรม',
      details: `ลบกิจกรรม: ${deletedTitle}`,
      adminId: adminAuth.adminId,
      adminName: adminAuth.adminName,
      role: adminAuth.role
    });
  };

  const handleCopyShareLink = async (actId: string) => {
    const act = draftActivities.find(a => a && a.id === actId);
    const origin =
      typeof location !== 'undefined' && location.origin && location.origin !== 'null'
        ? `${location.origin}/`
        : 'https://de06.space/';
    const url = shortLink.buildUrl(act || actId, origin);
    if (!url) return;
    const copied = await copyTextWithFallback(url);
    if (copied) {
      showGlobalToast('คัดลอกลิงก์แล้ว', 'success');
    } else {
      showGlobalToast('คัดลอกลิงก์ไม่สำเร็จ', 'error');
    }
  };

  const handleSaveAllChanges = async () => {
    if (!adminAuth.isAuthenticated) {
      showGlobalToast('กรุณาเข้าสู่ระบบใหม่', 'error');
      handleLogout();
      return;
    }
    if (!navigator.onLine) {
      showGlobalToast('ไม่มีการเชื่อมต่ออินเทอร์เน็ต', 'error');
      return;
    }
    const lockKey = `admin:write:saveAllChanges:${adminAuth.adminId}`;
    if (!runtime.lock(lockKey)) return;

    setSaveButtonWithReset('loading');
    showGlobalToast('กำลังบันทึกข้อมูล...', 'loading');

    try {
      // Additional form validation checks preserved from legacy admin.js
      for (const act of draftActivities) {
        if (act.type === 'form') {
          const qs = Array.isArray(act.formQuestions) ? act.formQuestions : [];
          if (!qs.length) {
            throw new Error(`แบบฟอร์มต้องมีคำถามอย่างน้อย 1 ข้อ สำหรับ ${act.title}`);
          }
          for (const q of qs) {
            if (q && q.type === 'scale') {
              const rawMin =
                q.scaleMin !== undefined && String(q.scaleMin) !== ''
                  ? Number(q.scaleMin)
                  : 1;
              const rawMax =
                q.scaleMax !== undefined && String(q.scaleMax) !== ''
                  ? Number(q.scaleMax)
                  : 5;
              if (
                !Number.isInteger(rawMin) ||
                !Number.isInteger(rawMax) ||
                rawMin >= rawMax ||
                rawMax - rawMin > 10
              ) {
                throw new Error(
                  `ช่วงคะแนนแบบสเกลไม่ถูกต้องสำหรับ ${q.label || act.title}`
                );
              }
            }
          }
          const realQuestions = qs.filter(q => q.type !== 'section');
          if (!realQuestions.length) {
            throw new Error(`แบบฟอร์มต้องมีคำถามอย่างน้อย 1 ข้อ สำหรับ ${act.title}`);
          }
          const trimmedLabels = realQuestions.map(q => String(q.label || '').trim());
          if (trimmedLabels.some(l => !l)) {
            throw new Error(
              `แบบฟอร์มต้องระบุชื่อคำถามและหัวข้อส่วนแบ่งหน้าให้ครบสำหรับ ${act.title}`
            );
          }
          if (new Set(trimmedLabels).size !== realQuestions.length) {
            throw new Error('แบบฟอร์มต้องมีคำถามที่ไม่ว่างและชื่อคำถามไม่ซ้ำกัน');
          }
        }
      }

      const masterSheetRaw = String(draftConfig.MASTER_SHEET_URL || '').trim();
      const pushWorkerRaw = String(draftConfig.PUSH_WORKER_URL || '')
        .trim()
        .replace(/\/+$/, '');
      const ann = draftConfig.HOME_ANNOUNCEMENT || {
        enabled: false,
        title: '',
        desc: '',
        type: 'info',
        target: ''
      };

      const nextConfig: AppConfig = {
        ...draftConfig,
        PROMPTPAY_NUMBER: String(draftConfig.PROMPTPAY_NUMBER || '').trim(),
        ACCOUNT_NAME: String(draftConfig.ACCOUNT_NAME || '').trim(),
        FOLDER_ID: String(draftConfig.FOLDER_ID || '').trim(),
        MASTER_SHEET_URL: masterSheetRaw,
        VAPID_PUBLIC_KEY: String(draftConfig.VAPID_PUBLIC_KEY || '').trim(),
        PUSH_WORKER_URL: pushWorkerRaw,
        ADMIN_PASSWORD:
          adminAuth.role === 'master'
            ? adminPassDraft.trim() || String(draftConfig.ADMIN_PASSWORD || '')
            : String(draftConfig.ADMIN_PASSWORD || ''),
        ADMIN_STUDENTS: draftConfig.ADMIN_STUDENTS || [],
        HOME_ANNOUNCEMENT: {
          enabled: Boolean(ann.enabled),
          icon: String(ann.icon || '').trim(),
          title: String(ann.title || '').trim(),
          desc: String(ann.desc || '').trim(),
          type: ann.type || 'info',
          target: String(ann.target || '')
        }
      };

      const result = await saveAllAdminChanges({
        newConfig: nextConfig,
        activities: draftActivities,
        loadedConfigFingerprint,
        loadedActivityFingerprints,
        adminId: adminAuth.adminId,
        adminRole: adminAuth.role,
        isAuthenticated: () => adminAuthRef.current.isAuthenticated,
        getCurrentAdminId: () => adminAuthRef.current.adminId
      });

      setDraftConfig(nextConfig);
      setAppConfig(prev => ({ ...prev, ...nextConfig }));
      setDraftActivities(result.savedActivities);
      setLoadedConfigFingerprint(result.nextConfigFingerprint);
      setLoadedActivityFingerprints(result.nextActivityFingerprints);
      runtime.invalidate('admin:initial:');
      setHasUnsavedChanges(false);
      setActivitySaveStatusText('บันทึกกิจกรรมแล้ว');
      setSaveButtonWithReset('success');
      showGlobalToast('บันทึกข้อมูลสำเร็จ', 'success');

      await recordAuditLog({
        action: 'บันทึกการตั้งค่าระบบและกิจกรรม',
        details: `บันทึกการตั้งค่าและกิจกรรมทั้งหมด ${result.savedActivities.length} รายการ`,
        adminId: adminAuth.adminId,
        adminName: adminAuth.adminName,
        role: adminAuth.role
      });

      void reloadConfig(true);
    } catch (err) {
      setSaveButtonWithReset('error');
      showGlobalToast(
        `บันทึกไม่สำเร็จ: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`,
        'error'
      );
    } finally {
      runtime.unlock(lockKey);
    }
  };

  const savedIds = useMemo(
    () => new Set(loadedActivityFingerprints.keys()),
    [loadedActivityFingerprints]
  );

  const openImageModal = useCallback((url: string, title: string) => {
    setImagePreview({ open: true, imageUrl: url, title: title || 'ดูรูปภาพ' });
  }, []);

  const openSlipModal = useCallback(
    (title: string, slips: SlipEntry[], fallbackTransferDateTime: string) => {
      setImagePreview({
        open: true,
        title,
        slips,
        fallbackTransferDateTime
      });
    },
    []
  );

  const updateDraftConfig = (patch: Partial<AppConfig>) => {
    markDirty();
    setDraftConfig(prev => ({ ...prev, ...patch }));
  };

  const updateAnnouncement = (patch: Partial<HomeAnnouncement>) => {
    markDirty();
    setDraftConfig(prev => ({
      ...prev,
      HOME_ANNOUNCEMENT: {
        enabled: false,
        title: '',
        desc: '',
        type: 'info',
        target: '',
        ...(prev.HOME_ANNOUNCEMENT || {}),
        ...patch
      }
    }));
  };

  return (
    <>
      <div className="dashboard-container admin-shell">
        <AdminTopbar
          adminAuth={adminAuth}
          refreshing={refreshing}
          onRefresh={() => void handleRefreshAll()}
          onLogout={handleLogout}
        />

        <main>
          {!adminAuth.isAuthenticated ? (
            <AdminLogin onLogin={loginAdmin} initialError={loginError} />
          ) : (
            <div id="adminPanel">
              <AdminTabs
                activeTab={activeTab}
                role={adminAuth.role}
                onSelectTab={handleSelectTab}
              />

              <div
                id="tab-activities"
                role="tabpanel"
                className={`tab-pane${
                  activeTab === 'tab-activities'
                    ? ` active${tabDirection ? ` ${tabDirection}` : ''}`
                    : ''
                }`}
              >
                <ActivitiesManager
                  activities={draftActivities}
                  savedIds={savedIds}
                  editingActivityId={editingActivityId}
                  justAddedId={justAddedId}
                  saveStatusText={activitySaveStatusText}
                  onOpenChooser={() => setChooserOpen(true)}
                  onAddArchivedActivity={handleAddArchivedActivity}
                  onStartEditing={id => setEditingActivityId(id)}
                  onUpdate={updateActivityAt}
                  onChangeType={changeActivityTypeAt}
                  onToggleHide={handleToggleHideActivity}
                  onDuplicate={handleDuplicateActivity}
                  onMove={handleMoveActivity}
                  onRemove={handleRemoveActivity}
                  onCopyShareLink={id => void handleCopyShareLink(id)}
                  onOpenImageModal={openImageModal}
                  onToast={showGlobalToast}
                />
              </div>

              <div
                id="tab-announcement"
                role="tabpanel"
                className={`tab-pane${
                  activeTab === 'tab-announcement'
                    ? ` active${tabDirection ? ` ${tabDirection}` : ''}`
                    : ''
                }`}
              >
                <AnnouncementPushTab
                  active={activeTab === 'tab-announcement'}
                  config={draftConfig}
                  activities={draftActivities}
                  adminAuth={adminAuth}
                  onUpdateAnnouncement={updateAnnouncement}
                  onToast={showGlobalToast}
                />
              </div>

              <div
                id="tab-responses"
                role="tabpanel"
                className={`tab-pane${
                  activeTab === 'tab-responses'
                    ? ` active${tabDirection ? ` ${tabDirection}` : ''}`
                    : ''
                }`}
              >
                <ResponsesTab
                  active={activeTab === 'tab-responses'}
                  config={draftConfig}
                  activities={draftActivities}
                  savedIds={savedIds}
                  adminAuth={adminAuth}
                  selectedId={selectedResponseId}
                  onSelectId={setSelectedResponseId}
                  onUpdateConfigSheetTabs={(nextTabs, persistedConfig) => {
                    runtime.invalidate('admin:initial:');
                    setDraftConfig(prev => ({ ...prev, SHEET_TABS: nextTabs }));
                    if (persistedConfig) {
                      setAppConfig(prev => ({ ...prev, SHEET_TABS: nextTabs }));
                      setLoadedConfigFingerprint(runtime.fingerprint(persistedConfig));
                    }
                  }}
                  onUpdateActivitySheetMeta={(actId, patch, persistedActivityRaw) => {
                    runtime.invalidate('admin:initial:');
                    setDraftActivities(prev =>
                      prev.map(a => (a.id === actId ? { ...a, ...patch } : a))
                    );
                    if (persistedActivityRaw) {
                      setLoadedActivityFingerprints(prev => {
                        const next = new Map(prev);
                        next.set(actId, runtime.fingerprint(persistedActivityRaw));
                        return next;
                      });
                    }
                  }}
                  onOpenImageModal={openImageModal}
                  onOpenSlipModal={openSlipModal}
                  onToast={showGlobalToast}
                />
              </div>

              <div
                id="tab-settings"
                role="tabpanel"
                className={`tab-pane${
                  activeTab === 'tab-settings'
                    ? ` active${tabDirection ? ` ${tabDirection}` : ''}`
                    : ''
                }`}
              >
                <SettingsTab
                  config={draftConfig}
                  role={adminAuth.role}
                  adminPassDraft={adminPassDraft}
                  onChangeAdminPassDraft={val => {
                    markDirty();
                    setAdminPassDraft(val);
                  }}
                  onUpdateConfig={updateDraftConfig}
                />
              </div>

              {adminAuth.role === 'master' && (
                <div
                  id="tab-admins"
                  role="tabpanel"
                  className={`tab-pane${
                    activeTab === 'tab-admins'
                      ? ` active${tabDirection ? ` ${tabDirection}` : ''}`
                      : ''
                  }`}
                >
                  <AdminsTab
                    config={draftConfig}
                    adminAuth={adminAuth}
                    onConfigSaved={savedCfg => {
                      runtime.invalidate('admin:initial:');
                      setDraftConfig(savedCfg);
                      setAppConfig(prev => ({ ...prev, ...savedCfg }));
                      setLoadedConfigFingerprint(runtime.fingerprint(savedCfg));
                    }}
                    onRefresh={() => void loadInitialDashboard(true)}
                    onToast={showGlobalToast}
                  />
                </div>
              )}

              {adminAuth.role === 'master' && (
                <div
                  id="tab-logs"
                  role="tabpanel"
                  className={`tab-pane${
                    activeTab === 'tab-logs'
                      ? ` active${tabDirection ? ` ${tabDirection}` : ''}`
                      : ''
                  }`}
                >
                  <LogsTab active={activeTab === 'tab-logs'} adminAuth={adminAuth} />
                </div>
              )}

              <div className="floating-save-bar">
                <div className="floating-save-row">
                  <span
                    id="floatingSaveLabel"
                    className={hasUnsavedChanges ? 'is-dirty' : undefined}
                  >
                    {hasUnsavedChanges
                      ? 'ยังไม่ได้บันทึกการเปลี่ยนแปลง'
                      : saveBtnState === 'success'
                        ? 'บันทึกข้อมูลล่าสุดแล้ว'
                        : 'บันทึกการเปลี่ยนแปลงทั้งหมด'}
                  </span>

                  <button
                    type="button"
                    id="btnSaveAllChanges"
                    className={`ui-btn ui-btn-success floating-save-btn${
                      saveBtnState === 'loading' ? ' is-loading' : ''
                    }`}
                    data-save-state={saveBtnState !== 'idle' ? saveBtnState : undefined}
                    disabled={saveBtnState === 'loading'}
                    onClick={() => void handleSaveAllChanges()}
                  >
                    {saveBtnState === 'loading' ? (
                      <span className="ui-btn-state-in">
                        <span className="ui-spinner ui-spinner-sm" aria-hidden="true" />
                        <span>กำลังบันทึก...</span>
                      </span>
                    ) : saveBtnState === 'success' ? (
                      <span className="ui-btn-state-in">
                        <Check size={16} strokeWidth={1.75} className="ui-check-draw" aria-hidden="true" />
                        <span>บันทึกเรียบร้อย</span>
                      </span>
                    ) : saveBtnState === 'error' ? (
                      <span className="ui-btn-state-in">
                        <AlertCircle size={16} strokeWidth={1.75} aria-hidden="true" />
                        <span>บันทึกไม่สำเร็จ ลองอีกครั้ง</span>
                      </span>
                    ) : (
                      <>
                        <Save size={16} strokeWidth={1.75} aria-hidden="true" />
                        <span>บันทึกข้อมูลทั้งหมด</span>
                      </>
                    )}
                  </button>
                </div>

                <div
                  id="globalMsg"
                  className="floating-save-msg"
                  role="status"
                  aria-live="polite"
                >
                  {toast && (
                    <div
                      className={`msg-box msg-${toast.type}${toast.leaving ? ' is-leaving' : ''}`}
                    >
                      {toast.msg}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      <ImagePreviewModal
        preview={imagePreview}
        onClose={() => setImagePreview(prev => ({ ...prev, open: false }))}
      />

      <ActivityTypeDialog
        open={chooserOpen}
        onClose={() => setChooserOpen(false)}
        onChoose={handleAddNewActivity}
      />
    </>
  );
};

export default AdminPage;

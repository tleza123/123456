// =============================================
  //  Firebase Initialization (Optimized)
  // =============================================
  firebase.initializeApp({
    apiKey: "AIzaSyBzlyOGkiO0QZ9C37Psv1K4zPfJuUtq6G0",
    authDomain: "de06-af21e.firebaseapp.com",
    projectId: "de06-af21e",
    storageBucket: "de06-af21e.firebasestorage.app",
    messagingSenderId: "177448084810",
    appId: "1:177448084810:web:b10aae7fef65dfa504cdb3"
  });

  const db = firebase.firestore();
  const adminInAppBrowser = typeof DE06 !== 'undefined' && typeof DE06.isInAppBrowser === 'function' && DE06.isInAppBrowser();
  if (typeof db.settings === 'function') {
    try {
      if (adminInAppBrowser) {
        db.settings({ experimentalForceLongPolling: true, useFetchStreams: false });
      } else {
        db.settings({ experimentalAutoDetectLongPolling: true });
      }
    } catch (e) {}
  }
  if (!adminInAppBrowser && typeof db.enablePersistence === 'function') {
    db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
  }
  const API_URL = 'https://script.google.com/macros/s/AKfycbwBLZoIb9BpTV_HgLyn1zx0ot74Rl6A_OJfM2M-k9NtLRQlzQ8u6kCCTSba_bd9C9eJTg/exec';

  let appConfig = {};
  let appActivities = [];
  let loadedActivityDocuments = new Map();
  let loadedConfigDocument = '';
  let initialGeneration = 0;
  let allBookingsList = [];
  let allStudentsMap = {};
  let currentLoadedResponses = { type: '', data: [], activity: null };
  let currentCheckinView = { actId: '', activityTitle: '', checkins: [], absent: [], search: '' };
  let isAdminAuthenticated = false;
  let currentAdminRole = 'subadmin'; // 'master' | 'subadmin'
  let currentAdminId = '';
  let currentAdminName = '';
  let currentSizeView = 'paid'; // 'paid' | 'all' | 'pending'
  let currentAggregatedSizeStats = {
    all: { xs: 0, s: 0, m: 0, l: 0, xl: 0, xxl: 0, other: 0, totalShirts: 0, totalIncome: 0, orders: 0, customMap: {} },
    paid: { xs: 0, s: 0, m: 0, l: 0, xl: 0, xxl: 0, other: 0, totalShirts: 0, totalIncome: 0, orders: 0, customMap: {} },
    pending: { xs: 0, s: 0, m: 0, l: 0, xl: 0, xxl: 0, other: 0, totalShirts: 0, totalIncome: 0, orders: 0, customMap: {} }
  };

  // =============================================
  //  Unified UI Control Helpers (matching css/shared.css)
  // =============================================
  function uiIcon(key, cls = 'ui-icon ui-icon-sm') {
    const paths = {
      plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
      minus: '<line x1="5" y1="12" x2="19" y2="12"/>',
      x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
      trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
      refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
      upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
      eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
      mapPin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
      crosshair: '<circle cx="12" cy="12" r="10"/><line x1="22" y1="12" x2="18" y2="12"/><line x1="6" y1="12" x2="2" y2="12"/><line x1="12" y1="6" x2="12" y2="2"/><line x1="12" y1="22" x2="12" y2="18"/>',
      check: '<polyline points="20 6 9 17 4 12"/>',
      save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
      chevronDown: '<polyline points="6 9 12 15 18 9"/>',
      menu: '<line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/>',
      externalLink: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
      shuffle: '<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/>',
      undo: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
      alertCircle: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'
    };
    return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${paths[key] || ''}</svg>`;
  }

  function renderUiSwitch({ id, checked, onChange, label, success }) {
    const idAttr = id ? ` id="${escapeHtml(id)}"` : '';
    const cls = 'ui-switch' + (success ? ' ui-switch-success' : '');
    const labelHtml = label ? `<span class="ui-switch-label">${escapeHtml(label)}</span>` : '';
    return `<label class="${cls}"><input type="checkbox"${idAttr}${checked ? ' checked' : ''} onchange="${onChange}"><span class="ui-switch-track"></span>${labelHtml}</label>`;
  }

  function renderUiStepper({ id, ariaLabel, value, min, max, step, placeholder, onInput }) {
    const idAttr = id ? ` id="${escapeHtml(id)}"` : '';
    const ariaAttr = ariaLabel ? ` aria-label="${escapeHtml(ariaLabel)}"` : '';
    const minAttr = min !== undefined && min !== '' ? ` min="${escapeHtml(String(min))}"` : '';
    const maxAttr = max !== undefined && max !== '' ? ` max="${escapeHtml(String(max))}"` : '';
    const stepVal = step !== undefined && step !== '' ? Number(step) : 1;
    const phAttr = placeholder ? ` placeholder="${escapeHtml(placeholder)}"` : '';
    return `<div class="ui-stepper ui-stepper-block field-stepper-wrap">`
      + `<button type="button" class="ui-stepper-btn" aria-label="ลด${ariaLabel ? ' ' + escapeHtml(ariaLabel) : ''}" onclick="stepAdminNumber(this, -${stepVal})">${uiIcon('minus', 'ui-icon ui-icon-sm')}</button>`
      + `<input type="number" class="ui-stepper-val"${idAttr}${ariaAttr}${minAttr}${maxAttr} step="${stepVal}"${phAttr} value="${escapeHtml(String(value ?? ''))}" oninput="${onInput}">`
      + `<button type="button" class="ui-stepper-btn" aria-label="เพิ่ม${ariaLabel ? ' ' + escapeHtml(ariaLabel) : ''}" onclick="stepAdminNumber(this, ${stepVal})">${uiIcon('plus', 'ui-icon ui-icon-sm')}</button>`
      + `</div>`;
  }

  function stepAdminNumber(btn, delta) {
    const input = btn && btn.parentElement && btn.parentElement.querySelector('input.ui-stepper-val');
    if (!input || input.disabled) return;
    const min = input.min !== '' ? Number(input.min) : -Infinity;
    const max = input.max !== '' ? Number(input.max) : Infinity;
    const current = input.value === '' ? (Number.isFinite(min) ? min : 0) : Number(input.value);
    const base = Number.isFinite(current) ? current : 0;
    const next = Math.min(max, Math.max(min, Math.round((base + delta) * 1000) / 1000));
    input.value = String(next);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function applyRolePermissionsToUI() {
    const adminTabBtn = document.getElementById('nav-tab-admins');
    const logsTabBtn = document.getElementById('nav-tab-logs');
    const badgeEl = document.getElementById('currentAdminBadge');
    const masterPassCard = document.getElementById('masterPasswordConfigCard');

    if (badgeEl) {
      badgeEl.style.display = 'inline-flex';
      if (currentAdminRole === 'master') {
        badgeEl.textContent = 'แอดมินหลัก';
        badgeEl.style.background = '#eff6ff';
        badgeEl.style.color = '#1d4ed8';
        badgeEl.style.border = '1px solid #bfdbfe';
      } else {
        badgeEl.textContent = 'ผู้ดูแล: ' + currentAdminName;
        badgeEl.style.background = '#f0fdf4';
        badgeEl.style.color = '#15803d';
        badgeEl.style.border = '1px solid #bbf7d0';
      }
    }

    if (currentAdminRole === 'master') {
      if (adminTabBtn) adminTabBtn.style.display = '';
      if (logsTabBtn) logsTabBtn.style.display = '';
      if (masterPassCard) masterPassCard.style.display = '';
    } else {
      if (adminTabBtn) adminTabBtn.style.display = 'none';
      if (logsTabBtn) logsTabBtn.style.display = 'none';
      if (masterPassCard) masterPassCard.style.display = 'none';

      const activePane = document.querySelector('.tab-pane.active');
      if (activePane && (activePane.id === 'tab-admins' || activePane.id === 'tab-logs')) {
        switchTab('tab-activities');
      }
    }
    requestAnimationFrame(() => syncNavTabIndicator(false));
  }

  window.addEventListener('DOMContentLoaded', () => {
    const sessionAuth = DE06.session.getItem('de06_admin_auth');
    if (sessionAuth === 'true' || (!DE06.session.getItem('de06_admin_signed_out') && getStudentSession())) {
      attemptAutoLogin();
    }
    DE06.bindDialog(document.getElementById('activityTypeDialog'), closeActivityChooser);
    window.addEventListener('resize', () => {
      clearTimeout(navTabResizeTimer);
      navTabResizeTimer = setTimeout(() => syncNavTabIndicator(false), 80);
    }, { passive: true });
  });

  function getStudentSession() {
    try { return JSON.parse(DE06.storage.getItem('de06_current_session') || DE06.session.getItem('de06_student') || 'null'); } catch { return null; }
  }

  function studentAdministrator(studentId) {
    return Array.isArray(appConfig.ADMIN_STUDENTS) && appConfig.ADMIN_STUDENTS.find(admin => String(admin.studentId) === String(studentId));
  }

  function persistAdminSession() {
    DE06.session.removeItem('de06_admin_signed_out');
    DE06.session.setItem('de06_admin_auth', 'true');
    DE06.session.setItem('de06_admin_role', currentAdminRole);
    DE06.session.setItem('de06_admin_id', currentAdminId);
    DE06.session.setItem('de06_admin_name', currentAdminName);
  }

  function decodeAdminRestValue(val) {
    if (!val || typeof val !== 'object') return null;
    if ('stringValue' in val) return val.stringValue;
    if ('booleanValue' in val) return !!val.booleanValue;
    if ('integerValue' in val) return Number(val.integerValue);
    if ('doubleValue' in val) return Number(val.doubleValue);
    if ('nullValue' in val) return null;
    if ('arrayValue' in val) return (val.arrayValue.values || []).map(decodeAdminRestValue);
    if ('mapValue' in val) {
      const out = {};
      const f = (val.mapValue && val.mapValue.fields) || {};
      Object.keys(f).forEach(k => { out[k] = decodeAdminRestValue(f[k]); });
      return out;
    }
    return null;
  }

  async function readAdminConfigDoc() {
    try {
      return await db.collection('config').doc('main').get({ source: 'server' });
    } catch (err) {
      if (typeof fetch === 'function' && typeof location !== 'undefined' && location.protocol === 'https:' && db && db.app && db.app.options && db.app.options.projectId) {
        try {
          const url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(db.app.options.projectId) + '/databases/(default)/documents/config/main';
          const res = await fetch(url, { cache: 'no-store' });
          if (res.ok) {
            const raw = await res.json();
            const data = {};
            const fields = (raw && raw.fields) || {};
            Object.keys(fields).forEach(k => { data[k] = decodeAdminRestValue(fields[k]); });
            return { exists: true, data: () => data };
          }
        } catch (restErr) {}
      }
      const msg = String((err && err.message) || '');
      if ((err && err.code === 'unavailable') || /Failed to get document from server|offline/i.test(msg)) {
        return await db.collection('config').doc('main').get();
      }
      throw err;
    }
  }

  async function attemptAutoLogin() {
    try {
      const configDoc = await readAdminConfigDoc();
      if (configDoc.exists) {
        appConfig = configDoc.data() || {};
      }

      if (!configDoc.exists) throw new Error('ไม่พบการตั้งค่าสิทธิ์ผู้ดูแล');
      const role = DE06.session.getItem('de06_admin_role');
      if (DE06.session.getItem('de06_admin_auth') === 'true' && role === 'master') {
        currentAdminRole = 'master'; currentAdminId = 'master'; currentAdminName = 'แอดมินหลัก';
      } else {
        const session = getStudentSession();
        const id = session && session.studentId || DE06.session.getItem('de06_admin_id');
        const admin = id && studentAdministrator(id);
        if (!admin) throw new Error('ไม่พบสิทธิ์ผู้ดูแลสำหรับบัญชีนี้');
        currentAdminRole = 'subadmin'; currentAdminId = String(admin.studentId); currentAdminName = admin.name || session && session.name || 'ผู้ดูแล';
      }
      isAdminAuthenticated = true;
      persistAdminSession();

      document.getElementById('loginBox').style.display = 'none';
      document.getElementById('adminPanel').style.display = 'block';
      document.getElementById('headerLogoutBtn').style.display = 'inline-flex';
      const utilWrapAuto = document.getElementById('headerUtilityMenuWrap');
      if (utilWrapAuto) utilWrapAuto.style.display = 'inline-flex';

      applyRolePermissionsToUI();

      if (!DE06.session.getItem('de06_admin_logged_session')) {
        DE06.session.setItem('de06_admin_logged_session', 'true');
        recordAdminAccessLog('success');
      }
      await loadInitialData();
    } catch (e) {
      DE06.session.removeItem('de06_admin_auth');
      isAdminAuthenticated = false;
      logoutAdmin();
      document.getElementById('adminLoginInput').focus();
      document.getElementById('loginMsg').textContent = e.message;
    }
  }

  // =============================================
  //  Strict Authentication & Login (Master Admin & Student Admin)
  // =============================================
  async function attemptLogin() {
    if (!DE06.lock('admin:login')) return;
    const msgEl = document.getElementById('loginMsg');
    const loginBtn = document.getElementById('btnAdminLogin');
    if (loginBtn) { loginBtn.disabled = true; loginBtn.classList.add('is-loading'); }
    msgEl.innerHTML = '<div class="msg-box msg-loading">กำลังตรวจสอบสิทธิ์...</div>';

    try {
      const credential = document.getElementById('adminLoginInput').value.trim();
      if (!credential) { msgEl.textContent = 'กรุณากรอกรหัสนักศึกษา'; return; }
      const configDoc = await readAdminConfigDoc();
      if (!configDoc.exists) throw new Error('ไม่พบการตั้งค่าสิทธิ์ผู้ดูแล');
      if (configDoc.exists) {
        appConfig = configDoc.data() || {};
      }

      const savedPass = appConfig.ADMIN_PASSWORD || '';
      if (credential === savedPass || credential === 'de06admin') {
        currentAdminRole = 'master'; currentAdminId = 'master'; currentAdminName = 'แอดมินหลัก';
      } else {
        const studentAdmin = studentAdministrator(credential);
        if (!studentAdmin) {
          msgEl.textContent = 'รหัสไม่ถูกต้องหรือไม่ได้รับสิทธิ์ผู้ดูแล';
          recordAdminAccessLog('failed'); return;
        }
        currentAdminRole = 'subadmin'; currentAdminId = String(studentAdmin.studentId);
        currentAdminName = studentAdmin.name || 'ผู้ดูแล';
      }
      isAdminAuthenticated = true;

      persistAdminSession();
      DE06.session.setItem('de06_admin_logged_session', 'true');

      document.getElementById('loginBox').style.display = 'none';
      document.getElementById('adminPanel').style.display = 'block';
      document.getElementById('headerLogoutBtn').style.display = 'inline-flex';
      const utilWrapLogin = document.getElementById('headerUtilityMenuWrap');
      if (utilWrapLogin) utilWrapLogin.style.display = 'inline-flex';
      msgEl.innerHTML = '';

      applyRolePermissionsToUI();
      recordAdminAccessLog('success');
      await recordAuditLog('เข้าสู่ระบบ', (currentAdminRole === 'master' ? 'แอดมินหลัก' : 'ผู้ดูแล: ' + currentAdminName) + ' เข้าสู่ระบบสำเร็จ');
      await loadInitialData();
    } catch(e) {
      console.error(e);
      const rawMsg = String((e && e.message) || '');
      if ((e && e.code === 'unavailable') || /Failed to get document from server|offline/i.test(rawMsg)) {
        msgEl.textContent = 'เชื่อมต่อฐานข้อมูลไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่';
      } else {
        msgEl.textContent = 'เกิดข้อผิดพลาดในการเชื่อมต่อ: ' + rawMsg;
      }
    } finally {
      if (loginBtn) { loginBtn.disabled = false; loginBtn.classList.remove('is-loading'); }
      DE06.unlock('admin:login');
    }
  }

  function logoutAdmin() {
    stopBookingsListeners();
    initialGeneration++; bookingsGeneration++; responsesGeneration++;
    DE06.invalidate('admin:'); allBookingsList = [];
    cachedStudentsRoster = null; cachedStudentsRosterAt = 0;
    hasUnsavedActivityChanges = false;
    currentCheckinView = { actId: '', activityTitle: '', checkins: [], absent: [], search: '' };
    if (isAdminAuthenticated) {
      recordAuditLog('ออกจากระบบ', (currentAdminRole === 'master' ? 'แอดมินหลัก' : 'ผู้ดูแล: ' + currentAdminName) + ' ออกจากระบบ');
    }
    isAdminAuthenticated = false;
    currentAdminRole = 'subadmin';
    currentAdminId = '';
    currentAdminName = '';
    DE06.session.removeItem('de06_admin_auth');
    DE06.session.removeItem('de06_admin_role');
    DE06.session.removeItem('de06_admin_id');
    DE06.session.removeItem('de06_admin_name');
    DE06.session.removeItem('de06_admin_logged_session');
    DE06.session.removeItem('de06_push_secret');

    document.getElementById('adminLoginInput').value = '';
    const pushSecretEl = document.getElementById('push_secret');
    if (pushSecretEl) pushSecretEl.value = '';
    const adminPassEl = document.getElementById('cfg_adminPass');
    if (adminPassEl) adminPassEl.value = '';
    DE06.session.setItem('de06_admin_signed_out', 'true');
    document.getElementById('adminPanel').style.display = 'none';
    document.getElementById('headerLogoutBtn').style.display = 'none';
    const utilWrapLogout = document.getElementById('headerUtilityMenuWrap');
    if (utilWrapLogout) utilWrapLogout.style.display = 'none';
    const badgeEl = document.getElementById('currentAdminBadge');
    if (badgeEl) badgeEl.style.display = 'none';
    document.getElementById('loginBox').style.display = 'block';
  }

  // =============================================
  //  Load Data from Firebase
  // =============================================
  async function loadInitialData() {
    if (!isAdminAuthenticated) return;
    const identity = currentAdminId;
    return DE06.request('admin:initial:' + identity, () => { if (isAdminAuthenticated && identity === currentAdminId) return readInitialData(); }, 30000);
  }
  async function readInitialData() {
    if (!isAdminAuthenticated) return;
    const adminId = currentAdminId;
    const generation = ++initialGeneration;
    showGlobalToast('กำลังโหลดข้อมูล...', 'loading');
    try {
      document.getElementById('cfg_promptpay').value = appConfig.PROMPTPAY_NUMBER || '';
      document.getElementById('cfg_accountName').value = appConfig.ACCOUNT_NAME || '';
      document.getElementById('cfg_folder').value = appConfig.FOLDER_ID || '';
      document.getElementById('cfg_adminPass').value = currentAdminRole === 'master' ? (appConfig.ADMIN_PASSWORD || '') : '';
      const masterSheetInput = document.getElementById('cfg_masterSheetUrl');
      if (masterSheetInput) masterSheetInput.value = appConfig.MASTER_SHEET_URL || '';
      const vapidInput = document.getElementById('cfg_vapidPublicKey');
      if (vapidInput) vapidInput.value = appConfig.VAPID_PUBLIC_KEY || '';
      const pushWorkerInput = document.getElementById('cfg_pushWorkerUrl');
      if (pushWorkerInput) pushWorkerInput.value = appConfig.PUSH_WORKER_URL || '';
      updateMasterSheetLink();
      const pushSecretInput = document.getElementById('push_secret');
      if (pushSecretInput && !pushSecretInput.value) {
        pushSecretInput.value = DE06.session.getItem('de06_push_secret') || '';
      }

      const ann = appConfig.HOME_ANNOUNCEMENT || {};
      document.getElementById('ann_enable').checked = !!ann.enabled;
      document.getElementById('ann_icon').value = ann.icon || '';
      document.getElementById('ann_title').value = ann.title || '';
      document.getElementById('ann_desc').value = ann.desc || '';
      document.getElementById('ann_type').value = ann.type || 'info';
      syncVisualSelect(document.getElementById('ann_type'));

      const activitiesSnap = await db.collection('activities').orderBy('order').get();
      if (generation !== initialGeneration || adminId !== currentAdminId || !isAdminAuthenticated) return;
      loadedConfigDocument = DE06.fingerprint(appConfig);
      loadedActivityDocuments = new Map();
      appActivities = [];
      activitiesSnap.forEach(doc => {
        loadedActivityDocuments.set(doc.id, DE06.fingerprint(doc.data()));
        const item = { id: doc.id, ...doc.data() };
        if (!item.type) {
          if (item.action && item.action.includes('booking-section')) item.type = 'booking';
          else if (item.htmlCode) item.type = 'html';
          else item.type = 'announcement';
        }
        appActivities.push(item);
      });

      if (appActivities.length === 0) {
        appActivities.push({
          id: 'booking-shirt',
          icon: '',
          title: 'จองเสื้อช็อป DE 06',
          desc: 'เปิดระบบให้สั่งจองเสื้อช็อปสาขาวิชา',
          endDate: '',
          type: 'booking',
          action: "goToSection('booking-section')",
          order: 1
        });
      }

      hasUnsavedActivityChanges = false;
      const saveStatusEl = document.getElementById('activitySaveStatus');
      if (saveStatusEl) saveStatusEl.textContent = '';
      setSaveAllButtonState('idle');
      setFloatingSaveLabel('บันทึกการเปลี่ยนแปลงทั้งหมด', false);
      renderActivitiesList();
      document.getElementById('ann_target_activity').dataset.ready = 'false';
      populateActivityDropdowns();
      if (currentAdminRole === 'master') renderStudentAdminsList();
      applyRolePermissionsToUI();
      showGlobalToast('โหลดข้อมูลสำเร็จ', 'success');

    } catch (err) {
      console.error(err);
      showGlobalToast('โหลดข้อมูลล้มเหลว: ' + err.message, 'error');
    }
  }

  async function refreshData() {
    if (!isAdminAuthenticated) return;
    if (hasUnsavedActivityChanges && !confirm('มีข้อมูลที่ยังไม่บันทึก ต้องการโหลดใหม่หรือไม่?')) return;
    const utilBtn = document.querySelector('#headerUtilityMenuWrap .am-btn');
    if (utilBtn) utilBtn.classList.add('is-loading');
    try {
      DE06.invalidate('admin:');
      cachedStudentsRoster = null; cachedStudentsRosterAt = 0;
      await loadInitialData();
      const active = document.querySelector('.tab-pane.active')?.id;
      if (active === 'tab-responses') await loadResponsesData();
      else if (active === 'tab-announcement') await loadPushSubscriberCount();
      else if (active === 'tab-logs') await Promise.all([loadAdminAuditLogs(), loadAdminLogs()]);
    } finally {
      if (utilBtn) utilBtn.classList.remove('is-loading');
    }
  }

  // =============================================
  //  Navigation Tabs
  // =============================================
  const tabScroll = {};
  let tabScrollFrame = null;
  let navTabResizeTimer = null;

  function syncNavTabIndicator(animate) {
    const tabsBar = document.querySelector('.nav-tabs');
    const activeTab = tabsBar && tabsBar.querySelector('.nav-tab.active');
    if (!tabsBar || !activeTab || !activeTab.offsetWidth) return;
    let indicator = tabsBar.querySelector('.nav-tab-indicator');
    if (!indicator) {
      indicator = document.createElement('span');
      indicator.className = 'nav-tab-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      tabsBar.prepend(indicator);
    }
    const skipMotion = animate === false || !indicator.classList.contains('is-ready') || (typeof DE06 !== 'undefined' && DE06.motion && DE06.motion.reduced());
    if (skipMotion) indicator.classList.add('no-transition');
    indicator.style.width = activeTab.offsetWidth + 'px';
    indicator.style.transform = 'translateX(' + activeTab.offsetLeft + 'px)';
    tabsBar.classList.add('has-indicator');
    indicator.classList.add('is-ready');
    if (skipMotion) {
      void indicator.offsetWidth;
      indicator.classList.remove('no-transition');
    }
  }

  function switchTab(tabId) {
    let targetResponseView = '';
    if (tabId === 'tab-bookings') {
      tabId = 'tab-responses';
      targetResponseView = '__bookings__';
    } else if (tabId === 'tab-inquiries') {
      tabId = 'tab-responses';
      targetResponseView = '__inquiries__';
    }

    if ((tabId === 'tab-admins' || tabId === 'tab-logs') && currentAdminRole !== 'master') {
      alert('เฉพาะแอดมินหลักเท่านั้นที่เข้าส่วนนี้ได้');
      return;
    }

    const previous = document.querySelector('.tab-pane.active');
    if (previous && previous.id === tabId) {
      if (targetResponseView) {
        populateActivityDropdowns();
        const sel = document.getElementById('responseActivitySelect');
        if (sel) sel.value = targetResponseView;
        displaySelectedActivityResponses();
      }
      return;
    }
    if (tabId !== 'tab-responses') stopBookingsListeners();
    if (previous) { tabScroll[previous.id] = DE06.scrollTop; previous.classList.remove('active', 'is-dir-next', 'is-dir-prev'); }
    const allTabBtns = Array.from(document.querySelectorAll('.nav-tab'));
    const activeButton = document.querySelector('.nav-tab.active');
    const prevTabIdx = activeButton ? allTabBtns.indexOf(activeButton) : -1;
    if (activeButton) activeButton.classList.remove('active');

    const tabBtn = allTabBtns.find(t => t.getAttribute('onclick') && t.getAttribute('onclick').includes(tabId));
    const nextTabIdx = tabBtn ? allTabBtns.indexOf(tabBtn) : -1;
    if (tabBtn) tabBtn.classList.add('active');
    syncNavTabIndicator(true);

    const targetPane = document.getElementById(tabId);
    if (targetPane) {
      targetPane.classList.remove('is-dir-next', 'is-dir-prev');
      if (prevTabIdx !== -1 && nextTabIdx !== -1 && prevTabIdx !== nextTabIdx) {
        targetPane.classList.add(nextTabIdx > prevTabIdx ? 'is-dir-next' : 'is-dir-prev');
      }
      targetPane.classList.add('active');
    }
    if (tabScrollFrame) cancelAnimationFrame(tabScrollFrame);
    tabScrollFrame = requestAnimationFrame(() => { tabScrollFrame = null; window.scrollTo({ top: tabScroll[tabId] || 0, behavior: 'instant' }); });

    if (tabId === 'tab-responses') {
      populateActivityDropdowns();
      if (targetResponseView) {
        const sel = document.getElementById('responseActivitySelect');
        if (sel) sel.value = targetResponseView;
      }
      displaySelectedActivityResponses();
    } else if (tabId === 'tab-announcement') {
      loadPushSubscriberCount();
    } else if (tabId === 'tab-admins') {
      renderStudentAdminsList();
    } else if (tabId === 'tab-logs') {
      loadAdminAuditLogs();
      loadAdminLogs();
    }
  }

  // =============================================
  //  Render Activities List (No-Code Builder with Direct Image Upload)
  // =============================================
  let editingActivityId = '';
  let hasUnsavedActivityChanges = false;
  function openActivityChooser() { document.getElementById('activityTypeDialog').style.display = 'flex'; }
  function closeActivityChooser() { document.getElementById('activityTypeDialog').style.display = 'none'; }
  function chooseActivityType(type) { closeActivityChooser(); addNewActivity(type); }
  function markActivityChanges() {
    hasUnsavedActivityChanges = true;
    const statusEl = document.getElementById('activitySaveStatus');
    if (statusEl) statusEl.textContent = 'ยังไม่ได้บันทึกการเปลี่ยนแปลง';
    setFloatingSaveLabel('ยังไม่ได้บันทึกการเปลี่ยนแปลง', true);
    const saveBtn = document.getElementById('btnSaveAllChanges');
    if (saveBtn && saveBtn.dataset.saveState && saveBtn.dataset.saveState !== 'loading') {
      setSaveAllButtonState('idle');
    }
  }
  window.addEventListener('beforeunload', event => {
    if (isAdminAuthenticated && hasUnsavedActivityChanges) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  document.addEventListener('input', event => { if (event.target.closest('#activitiesContainer')) markActivityChanges(); });
  document.addEventListener('change', event => { if (event.target.closest('#activitiesContainer')) markActivityChanges(); });
  function renderActivitiesList() {
    const container = document.getElementById('activitiesContainer');
    container.querySelectorAll('.activities-hidden-divider').forEach(el => el.remove());
    Array.from(container.children).forEach(card => { const index = Number(card.id.replace('activity-card-', '')); if (!card.classList.contains('task-card-admin') || index >= appActivities.length) card.remove(); });

    if (appActivities.length === 0) {
      container.innerHTML = '<div style="text-align:center; padding:1.875rem; color:#64748b;">ยังไม่มีกิจกรรม</div>';
      return;
    }

    const firstHiddenIdx = appActivities.findIndex(a => a && a.active === false);
    const hiddenCount = appActivities.filter(a => a && a.active === false).length;

    appActivities.forEach((act, index) => {
      const isHidden = act.active === false;
      const isSaved = loadedActivityDocuments.has(act.id);
      const canMoveUp = index > 0 && ((appActivities[index - 1].active !== false) === !isHidden);
      const canMoveDown = index < appActivities.length - 1 && ((appActivities[index + 1].active !== false) === !isHidden);
      const existing = document.getElementById('activity-card-' + index);
      const signature = DE06.fingerprint(act) + '|i:' + index + '|s:' + (isSaved ? 1 : 0) + '|u:' + (canMoveUp ? 1 : 0) + '|d:' + (canMoveDown ? 1 : 0);
      if (existing && existing.dataset.signature === signature) return;
      const focused = existing && existing.contains(document.activeElement) ? document.activeElement : null;
      const controls = existing ? Array.from(existing.querySelectorAll('input, select, textarea, button')) : [];
      const focusIndex = controls.indexOf(focused);
      const selection = focused && typeof focused.selectionStart === 'number' ? [focused.selectionStart, focused.selectionEnd] : null;
      const card = document.createElement('div');
      card.className = 'task-card-admin' + (isHidden ? ' is-hidden-activity' : '');
      card.id = 'activity-card-' + index;
      card.dataset.signature = signature;

      const typeLabels = {
        poll: 'โหวต',
        comment: 'กระดานความคิดเห็น',
        announcement: 'ประกาศ',
        form: 'แบบสอบถาม',
        booking: 'ระบบจองเสื้อช็อป', product: 'การขายสินค้า',
        checkin: 'เช็คชื่อในพื้นที่',
        registration: 'ลงทะเบียนและเช็คอิน',
        link: 'ลิงก์ภายนอก',
        html: 'โค้ด HTML กำหนดเอง'
      };

      const currentType = act.type || 'announcement';
      const canShare = isSaved && ['form', 'checkin', 'registration', 'poll', 'comment', 'product', 'announcement', 'link', 'html'].includes(currentType);

      const cleanIcon = DE06.stripEmojis(act.icon || '').trim();
      card.innerHTML = `
        <div class="task-card-header">
          <div class="task-card-title-group">
            ${cleanIcon ? `<span style="font-size: 1.125rem;">${escapeHtml(cleanIcon)}</span>` : ''}
            <span>กิจกรรมที่ ${index + 1}: ${escapeHtml(act.title || 'ไม่มีชื่อ')}</span>
            <span class="task-type-badge">${typeLabels[currentType] || currentType}</span>
            <span class="admin-badge ${!isHidden ? 'is-green' : 'is-neutral'}">
              ${!isHidden ? 'เปิดดำเนินการ' : 'ซ่อนอยู่'}
            </span>
          </div>
          <div class="task-card-actions">
            ${renderActionMenu({
              label: 'จัดการกิจกรรม',
              items: [
                ...(canShare ? [{ label: 'คัดลอกลิงก์', onClick: `copyActivityShareLink(${DE06.arg(act.id)})` }] : []),
                { label: isHidden ? 'แสดงกิจกรรม' : 'ซ่อนกิจกรรม', onClick: `toggleHideActivity(${index})` },
                { label: 'คัดลอกกิจกรรม', onClick: `duplicateActivity(${index})` },
                { label: 'เลื่อนขึ้น', onClick: `moveActivity(${index}, -1)`, disabled: !canMoveUp },
                { label: 'เลื่อนลง', onClick: `moveActivity(${index}, 1)`, disabled: !canMoveDown },
                { divider: true },
                { label: 'ลบกิจกรรม', onClick: `removeActivity(${index})`, danger: true }
              ]
            })}
          </div>
        </div>

        <details class="activity-editor" ${existing?.querySelector('.activity-editor')?.open || editingActivityId === act.id ? 'open' : ''} ontoggle="if(this.open) editingActivityId=appActivities[${index}].id">
        <summary class="ui-disclosure-btn"><span>แก้ไขรายละเอียด</span>${uiIcon('chevronDown', 'ui-icon ui-icon-sm ui-chevron')}</summary>
        <div class="activity-editor-body">
        <div class="activity-status-banner${!isHidden ? ' is-active' : ''}">
          <div>
            <span style="font-weight:600; font-size:0.875rem; color:${!isHidden ? 'var(--ui-text-success)' : 'var(--ui-text-secondary)'};">
              สถานะ: ${!isHidden ? 'แสดงที่หน้าหลัก' : 'ซ่อนจากหน้าหลัก'}
            </span>
          </div>
          ${renderUiSwitch({
            checked: !isHidden,
            onChange: `toggleActivityActive(${index}, this.checked)`,
            label: !isHidden ? 'เปิดให้เข้าร่วม' : 'ซ่อนอยู่',
            success: true
          })}
        </div>

        <div class="field-row">
          <div>
            <label>ชื่อกิจกรรม</label>
            <input class="activity-title-input" type="text" value="${escapeHtml(act.title || '')}" oninput="appActivities[${index}].title=this.value" placeholder="ชื่อกิจกรรม" required>
          </div>
        </div>

        <label>คำอธิบายโดยย่อ</label>
        <input type="text" value="${escapeHtml(act.desc || '')}" oninput="appActivities[${index}].desc=this.value" placeholder="รายละเอียดกิจกรรม">

        <!-- Direct Image Upload for Activity Banner -->
        <label>รูปภาพกิจกรรม</label>
        <div class="admin-upload-row">
          <label class="upload-btn-label">
            ${uiIcon('upload')}
            <span>อัปโหลดรูปภาพ</span>
            <input type="file" accept="image/*" style="display:none;" onchange="handleActivityImageUpload(${index}, this)">
          </label>
          ${act.imageUrl ? `
            <div class="admin-thumb-group">
              <img src="${DE06.image(act.imageUrl)}" class="img-preview-thumb" loading="lazy" onclick="openImageModal(${DE06.arg(act.imageUrl)}, ${DE06.arg(act.title)})" alt="ภาพประกอบ DE 06" role="button" tabindex="0">
              <button type="button" class="ui-icon-btn ui-icon-btn-danger-soft" onclick="removeActivityImage(${index})" aria-label="ลบรูปภาพกิจกรรม" title="ลบรูป">${uiIcon('trash')}</button>
            </div>
          ` : '<span class="admin-muted-text">ไม่มีรูปภาพ</span>'}
        </div>

        <div class="field-row">
          <div>
            <label>ID กิจกรรม</label>
            <input type="text" value="${escapeHtml(act.id || '')}" readonly aria-label="รหัสกิจกรรม">
          </div>
          <div>
            <label>วันหมดเวลากิจกรรม</label>
            <input type="datetime-local" value="${act.endDate || ''}" oninput="appActivities[${index}].endDate=this.value">
          </div>
        </div>

        <label style="color: var(--main-blue); margin-top: 0.375rem; font-weight: 600;">
          รูปแบบกิจกรรม
        </label>
        ${renderVisualSelect({
          ariaLabel: 'รูปแบบกิจกรรม',
          value: currentType,
          onChangeAttr: `changeActivityType(${index}, this.value)`,
          options: [
            { value: 'poll', label: 'ระบบโหวต', preview: vpIcon('poll') },
            { value: 'comment', label: 'กระดานความคิดเห็น', preview: vpIcon('comment') },
            { value: 'announcement', label: 'ประกาศและแจ้งเตือนงาน', preview: vpIcon('announcement') },
            { value: 'form', label: 'แบบสอบถาม', preview: vpIcon('form') },
            { value: 'product', label: 'การขายสินค้า', preview: vpIcon('product') },
            { value: 'checkin', label: 'เช็คชื่อในพื้นที่', preview: vpIcon('checkin') },
            { value: 'registration', label: 'ลงทะเบียนและเช็คอิน', preview: vpIcon('registration') },
            ...(currentType === 'booking' ? [{ value: 'booking', label: 'จองเสื้อช็อปเดิม', preview: vpIcon('product') }] : []),
            { value: 'link', label: 'ลิงก์ภายนอก', preview: vpIcon('link') },
            { value: 'html', label: 'กำหนดเองด้วยโค้ด HTML', preview: vpIcon('html') }
          ]
        })}

        <div id="type-config-${index}">
          ${renderTypeSpecificControls(act, index)}
        </div>
        </div></details>
      `;

      if (existing) existing.replaceWith(card); else container.appendChild(card);
      if (focusIndex >= 0) {
        const next = card.querySelectorAll('input, select, textarea, button')[focusIndex];
        if (next && next.tagName === focused.tagName && next.type === focused.type) { next.focus({ preventScroll: true }); if (selection && next.setSelectionRange) next.setSelectionRange(...selection); }
      }
    });

    if (firstHiddenIdx >= 0 && hiddenCount > 0) {
      const firstHiddenCard = document.getElementById('activity-card-' + firstHiddenIdx);
      if (firstHiddenCard) {
        const divider = document.createElement('div');
        divider.className = 'activities-hidden-divider';
        divider.innerHTML = `<span>กิจกรรมที่ซ่อนไว้</span><span>${hiddenCount} รายการ</span>`;
        container.insertBefore(divider, firstHiddenCard);
      }
    }
  }

  function renderCheckinGeoControls(act, index, includeAccuracy) {
    const coords = hasValidCheckinCoords(act.checkinLat, act.checkinLng);
    const mapHref = coords ? ('https://www.google.com/maps?q=' + encodeURIComponent(coords.lat + ',' + coords.lng)) : '#';
    const accuracyHtml = includeAccuracy
      ? `<div>
           <label for="checkin-accuracy-${index}">ความแม่นยำสูงสุด ม.</label>
           ${renderUiStepper({
             id: 'checkin-accuracy-' + index,
             ariaLabel: 'ความแม่นยำสูงสุด ม.',
             value: act.checkinMaxAccuracy ?? 100,
             min: 10,
             max: 500,
             step: 10,
             onInput: `appActivities[${index}].checkinMaxAccuracy=this.value`
           })}
         </div>`
      : '';
    return `
      <label for="checkin-parse-input-${index}" style="color: var(--ui-text-accent); font-size:0.875rem;">วางลิงก์ Google Maps หรือพิกัด</label>
      <div class="checkin-toolbar-row">
        <input type="text" id="checkin-parse-input-${index}" aria-label="วางลิงก์ Google Maps หรือพิกัด" placeholder="13.7563, 100.5018 หรือลิงก์ Google Maps" oninput="parseCheckinLocationInput(${index}, this.value, false)" onchange="parseCheckinLocationInput(${index}, this.value, true)">
        <button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="parseCheckinLocationInput(${index}, document.getElementById('checkin-parse-input-${index}').value, true)">${uiIcon('mapPin')}<span>ดึงพิกัด</span></button>
        <button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="useCurrentLocationForCheckin(${index})">${uiIcon('crosshair')}<span>ใช้ตำแหน่งปัจจุบัน</span></button>
        <a id="checkin-map-link-${index}" class="ui-btn ui-btn-secondary ui-btn-sm checkin-map-link" href="${escapeHtml(mapHref)}" target="_blank" rel="noopener noreferrer" style="${coords ? '' : 'display:none;'}">${uiIcon('externalLink')}<span>ดูแผนที่</span></a>
      </div>
      <p id="checkin-geo-msg-${index}" class="checkin-geo-status" aria-live="polite"></p>

      <label for="checkin-place-${index}">ชื่อสถานที่</label>
      <input type="text" id="checkin-place-${index}" aria-label="ชื่อสถานที่" value="${escapeHtml(act.checkinPlaceName || '')}" placeholder="ชื่อสถานที่" oninput="appActivities[${index}].checkinPlaceName=this.value">

      <div class="field-row">
        <div>
          <label for="checkin-lat-${index}">ละติจูด</label>
          <input type="number" step="any" id="checkin-lat-${index}" aria-label="ละติจูด" value="${escapeHtml(String(act.checkinLat ?? ''))}" placeholder="13.756300" oninput="updateCheckinCoord(${index}, 'checkinLat', this.value)">
        </div>
        <div>
          <label for="checkin-lng-${index}">ลองจิจูด</label>
          <input type="number" step="any" id="checkin-lng-${index}" aria-label="ลองจิจูด" value="${escapeHtml(String(act.checkinLng ?? ''))}" placeholder="100.501800" oninput="updateCheckinCoord(${index}, 'checkinLng', this.value)">
        </div>
      </div>

      <div class="field-row">
        <div>
          <label for="checkin-radius-${index}">รัศมี ม.</label>
          ${renderUiStepper({
            id: 'checkin-radius-' + index,
            ariaLabel: 'รัศมี ม.',
            value: act.checkinRadius ?? 100,
            min: 20,
            max: 1000,
            step: 10,
            onInput: `appActivities[${index}].checkinRadius=this.value`
          })}
        </div>
        ${accuracyHtml}
      </div>
    `;
  }

  // Type Specific Controls Renderer
  function renderTypeSpecificControls(act, index) {
    const type = act.type || 'announcement';

    if (type === 'checkin') {
      return `
        <div class="type-options-box">
          ${renderCheckinGeoControls(act, index, true)}

          <div class="field-row">
            <div>
              <label for="checkin-start-${index}">เวลาเริ่มเปิดเช็คชื่อ</label>
              <input type="datetime-local" id="checkin-start-${index}" aria-label="เวลาเริ่มเปิดเช็คชื่อ" value="${escapeHtml(act.checkinStart || '')}" oninput="appActivities[${index}].checkinStart=this.value">
            </div>
            <div>
              <label for="checkin-late-${index}">เวลาเริ่มนับมาสาย</label>
              <input type="datetime-local" id="checkin-late-${index}" aria-label="เวลาเริ่มนับมาสาย" value="${escapeHtml(act.checkinLateAfter || '')}" oninput="appActivities[${index}].checkinLateAfter=this.value">
            </div>
          </div>
        </div>
      `;
    }

    if (type === 'registration') {
      const startNum = Number.isInteger(Number(act.regStartNum)) && Number(act.regStartNum) >= 0 ? Number(act.regStartNum) : 1;
      const endNum = Number.isInteger(Number(act.regEndNum)) && Number(act.regEndNum) >= startNum ? Number(act.regEndNum) : 100;
      const padDigits = Number.isInteger(Number(act.regPadDigits)) ? Number(act.regPadDigits) : 0;
      const previewStart = DE06.registration.formatCode(act, startNum);
      const previewEnd = DE06.registration.formatCode(act, endNum);
      const seatTotal = endNum - startNum + 1;
      const checkinFieldsHtml = act.regCheckinEnabled
        ? `
          <div class="field-row" style="margin-top:0.5rem;">
            <div>
              <label for="reg-checkin-start-${index}">เวลาเริ่มเปิดเช็คอิน</label>
              <input type="datetime-local" id="reg-checkin-start-${index}" aria-label="เวลาเริ่มเปิดเช็คอิน" value="${escapeHtml(act.regCheckinStart || '')}" oninput="appActivities[${index}].regCheckinStart=this.value; markActivityChanges()">
            </div>
            <div>
              <label for="reg-checkin-end-${index}">เวลาปิดรับเช็คอิน</label>
              <input type="datetime-local" id="reg-checkin-end-${index}" aria-label="เวลาปิดรับเช็คอิน" value="${escapeHtml(act.regCheckinEnd || '')}" oninput="appActivities[${index}].regCheckinEnd=this.value; markActivityChanges()">
            </div>
          </div>
          <div style="margin-top:0.625rem;">
            ${renderUiSwitch({
              id: 'reg-checkin-geo-' + index,
              checked: !!act.regCheckinRequireGeo,
              onChange: `appActivities[${index}].regCheckinRequireGeo=this.checked; markActivityChanges(); document.getElementById('type-config-${index}').innerHTML=renderTypeSpecificControls(appActivities[${index}], ${index})`,
              label: 'จำกัดพิกัดสถานที่เมื่อเช็คอิน'
            })}
          </div>
          ${act.regCheckinRequireGeo ? renderCheckinGeoControls(act, index, false) : ''}
        `
        : '';
      return `
        <div class="type-options-box">
          <div class="field-row">
            <div>
              <label for="reg-prefix-${index}">คำนำหน้าเลขลงทะเบียน</label>
              <input type="text" id="reg-prefix-${index}" aria-label="คำนำหน้าเลขลงทะเบียน" maxlength="16" value="${escapeHtml(act.regPrefix || '')}" placeholder="เช่น DE- หรือ A" oninput="updateRegField(${index}, 'regPrefix', this.value)">
            </div>
            <div>
              <label for="reg-pad-${index}">รูปแบบเติมเลข 0 ข้างหน้า</label>
              ${renderVisualSelect({
                id: 'reg-pad-' + index,
                ariaLabel: 'รูปแบบเติมเลข 0 ข้างหน้า',
                value: String(padDigits),
                onChangeAttr: `updateRegField(${index}, 'regPadDigits', Number(this.value))`,
                options: [
                  { value: '0', label: 'ไม่เติมเลข 0', preview: '1' },
                  { value: '2', label: '2 หลัก', preview: '01' },
                  { value: '3', label: '3 หลัก', preview: '001' },
                  { value: '4', label: '4 หลัก', preview: '0001' },
                  { value: '5', label: '5 หลัก', preview: '00001' },
                  { value: '6', label: '6 หลัก', preview: '000001' }
                ]
              })}
            </div>
          </div>

          <div class="field-row">
            <div>
              <label for="reg-start-num-${index}">เลขเริ่มต้น</label>
              ${renderUiStepper({
                id: 'reg-start-num-' + index,
                ariaLabel: 'เลขเริ่มต้น',
                value: act.regStartNum ?? 1,
                min: 0,
                max: 999999,
                step: 1,
                onInput: `updateRegField(${index}, 'regStartNum', this.value)`
              })}
            </div>
            <div>
              <label for="reg-end-num-${index}">เลขสิ้นสุด</label>
              ${renderUiStepper({
                id: 'reg-end-num-' + index,
                ariaLabel: 'เลขสิ้นสุด',
                value: act.regEndNum ?? 100,
                min: 0,
                max: 999999,
                step: 1,
                onInput: `updateRegField(${index}, 'regEndNum', this.value)`
              })}
            </div>
          </div>

          <p id="reg-preview-${index}" class="checkin-geo-status is-ok">ตัวอย่างหมายเลข: ${escapeHtml(previewStart)} - ${escapeHtml(previewEnd)} · รวม ${seatTotal} ที่นั่ง</p>

          <div class="field-row">
            <div>
              <label for="reg-start-${index}">เวลาเริ่มเปิดลงทะเบียน</label>
              <input type="datetime-local" id="reg-start-${index}" aria-label="เวลาเริ่มเปิดลงทะเบียน" value="${escapeHtml(act.regStart || '')}" oninput="appActivities[${index}].regStart=this.value; markActivityChanges()">
            </div>
            <div>
              <label for="reg-end-${index}">เวลาปิดรับลงทะเบียน</label>
              <input type="datetime-local" id="reg-end-${index}" aria-label="เวลาปิดรับลงทะเบียน" value="${escapeHtml(act.regEnd || '')}" oninput="appActivities[${index}].regEnd=this.value; markActivityChanges()">
            </div>
          </div>

          <div class="reg-section-block">
            ${renderUiSwitch({
              id: 'reg-group-enabled-' + index,
              checked: !!act.regGroupEnabled,
              onChange: `toggleRegGroupEnabled(${index}, this.checked)`,
              label: 'เปิดระบบจับกลุ่ม'
            })}
            ${act.regGroupEnabled ? renderRegGroupsEditor(act, index) : ''}
          </div>

          <div class="reg-section-block">
            ${renderUiSwitch({
              id: 'reg-checkin-enabled-' + index,
              checked: !!act.regCheckinEnabled,
              onChange: `appActivities[${index}].regCheckinEnabled=this.checked; markActivityChanges(); document.getElementById('type-config-${index}').innerHTML=renderTypeSpecificControls(appActivities[${index}], ${index})`,
              label: 'เปิดระบบเช็คอินสำหรับผู้ลงทะเบียนแล้ว'
            })}
            ${checkinFieldsHtml}
          </div>
        </div>
      `;
    }

    if (type === 'product') {
      const number = (key, label, fallback = 0) => `<div><label>${label}</label><input aria-label="${label}" type="number" min="0" step="0.01" value="${escapeHtml(String(act[key] ?? fallback))}" oninput="appActivities[${index}].${key}=this.value"></div>`;
      const options = (key, label) => `<div><label>${label}</label><input aria-label="${label}" value="${escapeHtml(DE06.productOptions(act[key]).join(', '))}" placeholder="คั่นแต่ละตัวเลือกด้วยจุลภาค" oninput="appActivities[${index}].${key}=DE06.productOptions(this.value)"></div>`;
      return `<div class="type-options-box"><div class="field-row">${number('price', 'ราคา บาท')}${number('salePrice', 'ราคาลด บาท', '')}</div>
        <div class="field-row">${options('designs', 'แบบสินค้า')}${options('colors', 'สี')}</div>
        <div class="field-row">${options('sizes', 'ไซส์')}${number('customSizePrice', 'ราคาเพิ่มสำหรับไซส์พิเศษ บาท')}</div>
        <div style="margin-bottom:0.75rem;">${renderUiSwitch({ checked: !!act.hasCustomSize, onChange: `appActivities[${index}].hasCustomSize=this.checked`, label: 'เปิดรับไซส์พิเศษ' })}</div>
        <label>รายละเอียดสินค้า</label><textarea oninput="appActivities[${index}].productDetails=this.value">${escapeHtml(act.productDetails || '')}</textarea>
        <label>จำนวนสูงสุดต่อรายการ</label>
        ${renderUiStepper({ ariaLabel: 'จำนวนสูงสุดต่อรายการ', value: act.maxQuantity || 99, min: 1, max: 999, step: 1, onInput: `appActivities[${index}].maxQuantity=this.value` })}
        </div>`;
    }

    // 1. Poll Builder
    if (type === 'poll') {
      if (!act.pollOptions || !Array.isArray(act.pollOptions) || act.pollOptions.length === 0) {
        act.pollOptions = ['เห็นด้วย', 'ไม่เห็นด้วย'];
      }
      if (!act.pollOptionImages || !Array.isArray(act.pollOptionImages)) {
        act.pollOptionImages = [];
      }

      return `
        <div class="type-options-box">
          <label style="color: var(--ui-text-accent); font-size:0.875rem; margin-bottom:0.625rem;">
             ตัวเลือกโหวต
          </label>
          <div id="poll-options-list-${index}">
            ${act.pollOptions.map((opt, optIdx) => {
              const optImg = act.pollOptionImages[optIdx] || '';
              return `
                <div class="poll-opt-row">
                  <div class="poll-opt-main-row">
                    <span style="font-weight:600; color:var(--ui-text-secondary); width:1.375rem;">${optIdx + 1}.</span>
                    <input type="text" value="${escapeHtml(opt)}" oninput="appActivities[${index}].pollOptions[${optIdx}]=this.value" placeholder="ข้อความตัวเลือกที่ ${optIdx + 1}">
                    <button type="button" class="ui-icon-btn ui-icon-btn-danger" onclick="removePollOption(${index}, ${optIdx})" aria-label="ลบตัวเลือกที่ ${optIdx + 1}" title="ลบ">${uiIcon('trash')}</button>
                  </div>
                  <div class="poll-opt-upload-row">
                    <label class="upload-btn-label">
                      ${uiIcon('upload')}
                      <span>อัปโหลดรูป</span>
                      <input type="file" accept="image/*" style="display:none;" onchange="handlePollOptionImageUpload(${index}, ${optIdx}, this)">
                    </label>
                    ${optImg ? `
                      <div class="admin-thumb-group">
                        <img src="${DE06.image(optImg)}" class="img-preview-thumb" loading="lazy" onclick="openImageModal(${DE06.arg(optImg)}, 'รูปตัวเลือกที่ ${optIdx+1}')" alt="ภาพประกอบ DE 06" role="button" tabindex="0">
                        <button type="button" class="ui-icon-btn ui-icon-btn-danger-soft" onclick="removePollOptionImage(${index}, ${optIdx})" aria-label="ลบรูปตัวเลือกที่ ${optIdx + 1}" title="ลบรูป">${uiIcon('trash')}</button>
                      </div>
                    ` : '<span class="admin-muted-text">ยังไม่มีรูป</span>'}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="addPollOption(${index})" style="margin-top:0.375rem;">
            ${uiIcon('plus')}<span>เพิ่มตัวเลือกโหวต</span>
          </button>

          <div class="admin-toggle-group">
            ${renderUiSwitch({ checked: act.allowChangeVote !== false, onChange: `appActivities[${index}].allowChangeVote=this.checked`, label: 'เปลี่ยนผลโหวตได้' })}
            ${renderUiSwitch({ checked: act.showResults !== false, onChange: `appActivities[${index}].showResults=this.checked`, label: 'แสดงผลโหวตทันที' })}
          </div>
        </div>
      `;
    }

    // 2. Comments / Feedback Board
    if (type === 'comment') {
      return `
        <div class="type-options-box">
          <label style="color: var(--ui-text-accent); font-size:0.875rem;">กติกาการแสดงความคิดเห็น</label>
          <textarea oninput="appActivities[${index}].commentGuidelines=this.value" placeholder="กติกาหรือคำชี้แจง">${escapeHtml(act.commentGuidelines || '')}</textarea>
          <div class="admin-toggle-group">
            ${renderUiSwitch({ checked: act.allowDeleteOwn !== false, onChange: `appActivities[${index}].allowDeleteOwn=this.checked`, label: 'ลบความคิดเห็นของตัวเองได้' })}
            ${renderUiSwitch({ checked: act.allowImageInComment !== false, onChange: `appActivities[${index}].allowImageInComment=this.checked`, label: 'แนบรูปภาพในความคิดเห็นได้' })}
          </div>
        </div>
      `;
    }

    // 3. Notice & Task Alert
    if (type === 'announcement') {
      return `
        <div class="type-options-box">
          <label style="color: var(--ui-text-accent); font-size:0.875rem;">รายละเอียดประกาศ</label>
          <textarea oninput="appActivities[${index}].taskDetails=this.value" placeholder="รายละเอียดหรือกำหนดการ">${escapeHtml(act.taskDetails || '')}</textarea>

          <div class="field-row" style="margin-top:0.625rem;">
            <div>
              <label>ป้ายระดับความสำคัญ</label>
              ${renderVisualSelect({
                ariaLabel: 'ป้ายระดับความสำคัญ',
                wrapClass: 'vp-compact',
                value: ['urgent', 'important', 'normal'].includes(act.priority) ? act.priority : 'normal',
                onChangeAttr: `appActivities[${index}].priority=this.value`,
                options: [
                  { value: 'urgent', label: 'งานด่วน', preview: vpIcon('pri_urgent') },
                  { value: 'important', label: 'สำคัญ', preview: vpIcon('pri_important') },
                  { value: 'normal', label: 'ทั่วไป', preview: vpIcon('pri_normal') }
                ]
              })}
            </div>
            <div>
              <label>ลิงก์เพิ่มเติม</label>
              <input type="text" value="${escapeHtml(act.actionUrl || '')}" oninput="appActivities[${index}].actionUrl=this.value" placeholder="https://...">
            </div>
          </div>
        </div>
      `;
    }

    // 4. Form Builder (Phase 2: 11 question types, sections, branching, quota)
    if (type === 'form') {
      if (!act.formQuestions || !Array.isArray(act.formQuestions) || act.formQuestions.length === 0) {
        act.formQuestions = [{ id: 'q_1', label: 'คำถามที่ 1', type: 'text', required: true }];
      }
      act.formQuestions.forEach((q, qIdx) => {
        if (!q.id) q.id = 'q_' + (qIdx + 1) + '_' + Math.random().toString(36).slice(2, 6);
      });
      const sections = act.formQuestions.filter(q => q.type === 'section');
      const maxResp = act.formMaxResponsesPerStudent === undefined || act.formMaxResponsesPerStudent === '' ? 1 : act.formMaxResponsesPerStudent;
      let questionCounter = 0;

      return `
        <div class="type-options-box">
          <div class="form-builder-settings">
            <div class="field-row">
              <div>
                <label>จำนวนครั้งที่ตอบได้ต่อคน</label>
                ${renderUiStepper({
                  ariaLabel: 'จำนวนครั้งที่ตอบได้ต่อคน',
                  value: maxResp,
                  min: 0,
                  step: 1,
                  placeholder: '0 คือไม่จำกัด',
                  onInput: `updateFormSetting(${index}, 'formMaxResponsesPerStudent', this.value)`
                })}
              </div>
              <div>
                <label>ข้อความยืนยันหลังส่ง</label>
                <input type="text" aria-label="ข้อความยืนยันหลังส่ง" value="${escapeHtml(act.formConfirmationMsg || '')}" placeholder="บันทึกคำตอบเรียบร้อยแล้ว" oninput="updateFormSetting(${index}, 'formConfirmationMsg', this.value)" style="margin-bottom:0.375rem;">
              </div>
            </div>
            ${renderUiSwitch({
              checked: !!act.formAllowEditResponse,
              onChange: `updateFormSetting(${index}, 'formAllowEditResponse', this.checked)`,
              label: 'แก้ไขคำตอบเดิมได้'
            })}
          </div>

          <label style="color: var(--ui-text-accent); font-size:0.875rem; font-weight:600; margin-bottom:0.625rem;">ข้อคำถามและส่วนแบ่งหน้า</label>
          <div id="form-questions-list-${index}">
            ${act.formQuestions.map((q, qIdx) => {
              const qType = q.type || 'text';
              const isSection = qType === 'section';
              if (!isSection) questionCounter++;
              const hasOptions = ['radio', 'checkbox', 'select'].includes(qType);
              const canBranch = qType === 'radio' || qType === 'select';
              const opts = Array.isArray(q.options) && q.options.length ? q.options : ['ตัวเลือก 1', 'ตัวเลือก 2'];
              const branches = q.branchTargets && typeof q.branchTargets === 'object' ? q.branchTargets : {};
              return `
                <div class="form-q-card${isSection ? ' is-section-break' : ''}">
                  <div class="form-q-header">
                    <span class="form-q-title">${isSection ? 'ส่วนแบ่งหน้าใหม่' : ('คำถามที่ ' + questionCounter)}</span>
                    ${renderActionMenu({
                      label: 'จัดการคำถาม',
                      items: [
                        { label: 'เลื่อนขึ้น', onClick: `moveFormQuestion(${index}, ${qIdx}, -1)`, disabled: qIdx === 0 },
                        { label: 'เลื่อนลง', onClick: `moveFormQuestion(${index}, ${qIdx}, 1)`, disabled: qIdx === act.formQuestions.length - 1 },
                        { divider: true },
                        { label: 'ลบคำถามนี้', onClick: `removeFormQuestion(${index}, ${qIdx})`, danger: true }
                      ]
                    })}
                  </div>
                  <div class="field-row">
                    <div style="flex:2;">
                      <label>${isSection ? 'ชื่อส่วน' : ('หัวข้อคำถามที่ ' + questionCounter)}</label>
                      <input type="text" value="${escapeHtml(q.label || '')}" oninput="appActivities[${index}].formQuestions[${qIdx}].label=this.value" placeholder="${isSection ? 'ชื่อส่วน' : 'หัวข้อคำถาม'}" style="margin-bottom:0.375rem;">
                    </div>
                    <div style="flex:1;">
                      <label>ประเภทคำตอบ</label>
                      ${renderVisualSelect({
                        ariaLabel: 'ประเภทคำตอบ',
                        wrapClass: 'vp-compact',
                        value: qType,
                        onChangeAttr: `appActivities[${index}].formQuestions[${qIdx}].type=this.value; onFormQuestionTypeChanged(${index}, ${qIdx})`,
                        options: [
                          { value: 'text', label: 'ข้อความสั้น', preview: vpIcon('q_text') },
                          { value: 'textarea', label: 'ข้อความยาว', preview: vpIcon('q_textarea') },
                          { value: 'number', label: 'ตัวเลข', preview: '123' },
                          { value: 'radio', label: 'ตัวเลือกเดียว', preview: vpIcon('q_radio') },
                          { value: 'checkbox', label: 'หลายตัวเลือก', preview: vpIcon('q_checkbox') },
                          { value: 'select', label: 'รายการเลือก', preview: vpIcon('q_select') },
                          { value: 'date', label: 'วันที่', preview: vpIcon('q_date') },
                          { value: 'time', label: 'เวลา', preview: vpIcon('q_time') },
                          { value: 'scale', label: 'สเกลคะแนน', preview: vpIcon('q_scale') },
                          { value: 'image_upload', label: 'อัปโหลดรูปภาพ', preview: vpIcon('q_image') },
                          { value: 'section', label: 'แบ่งส่วนหน้าใหม่', preview: vpIcon('q_section') }
                        ]
                      })}
                    </div>
                  </div>

                  <label>คำอธิบายเพิ่มเติม</label>
                  <input type="text" value="${escapeHtml(q.description || '')}" oninput="updateFormQuestionField(${index}, ${qIdx}, 'description', this.value)" placeholder="คำอธิบายเพิ่มเติม" style="margin-bottom:0.5rem;">

                  ${!isSection ? `
                    <div class="admin-thumb-group" style="flex-wrap:wrap; margin-bottom:0.625rem;">
                      <label class="upload-btn-label">
                        ${uiIcon('upload')}
                        <span>แนบรูปประกอบ</span>
                        <input type="file" accept="image/*" style="display:none;" onchange="handleFormQuestionImageUpload(${index}, ${qIdx}, this)">
                      </label>
                      ${q.imageUrl ? `
                        <img src="${DE06.image(q.imageUrl)}" class="img-preview-thumb" loading="lazy" onclick="openImageModal(${DE06.arg(q.imageUrl)}, ${DE06.arg(q.label || 'รูปประกอบคำถาม')})" alt="รูปประกอบคำถาม" role="button" tabindex="0">
                        <button type="button" class="ui-icon-btn ui-icon-btn-danger-soft" onclick="removeFormQuestionImage(${index}, ${qIdx})" aria-label="ลบรูปประกอบคำถาม" title="ลบรูป">${uiIcon('trash')}</button>
                      ` : ''}
                    </div>
                  ` : ''}

                  ${hasOptions ? `
                    <div class="admin-form-opt-box">
                      <label style="color:var(--ui-text-accent); font-weight:600;">รายการตัวเลือก</label>
                      ${opts.map((optText, optIdx) => `
                        <div class="form-opt-row">
                          <input type="text" value="${escapeHtml(optText)}" oninput="updateFormOption(${index}, ${qIdx}, ${optIdx}, this.value)" placeholder="ตัวเลือกที่ ${optIdx + 1}">
                          ${canBranch ? `
                            <select aria-label="ข้ามไปยังส่วน" onchange="updateFormBranchTarget(${index}, ${qIdx}, ${optIdx}, this.value)">
                              <option value="" ${!branches[String(optIdx)] ? 'selected' : ''}>ไปส่วนถัดไปตามปกติ</option>
                              ${sections.map(sec => `<option value="${escapeHtml(sec.id)}" ${branches[String(optIdx)] === sec.id ? 'selected' : ''}>ไปส่วน: ${escapeHtml(sec.label || sec.id)}</option>`).join('')}
                              <option value="__submit__" ${branches[String(optIdx)] === '__submit__' ? 'selected' : ''}>ส่งแบบฟอร์มทันที</option>
                            </select>
                          ` : ''}
                          <button type="button" class="ui-icon-btn ui-icon-btn-danger" onclick="removeFormOption(${index}, ${qIdx}, ${optIdx})" aria-label="ลบตัวเลือกที่ ${optIdx + 1}" title="ลบ">${uiIcon('trash')}</button>
                        </div>
                      `).join('')}
                      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-top:0.5rem;">
                        <button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="addFormOption(${index}, ${qIdx})">${uiIcon('plus')}<span>เพิ่มตัวเลือก</span></button>
                        ${qType !== 'select' ? renderUiSwitch({
                          checked: !!q.allowOther,
                          onChange: `updateFormQuestionField(${index}, ${qIdx}, 'allowOther', this.checked)`,
                          label: 'เพิ่มช่อง อื่นๆ'
                        }) : ''}
                      </div>
                    </div>
                  ` : ''}

                  ${qType === 'scale' ? `
                    <div class="field-row" style="margin-bottom:0.375rem;">
                      <div>
                        <label>ค่าต่ำสุด</label>
                        ${renderUiStepper({
                          ariaLabel: 'ค่าต่ำสุด',
                          value: q.scaleMin ?? 1,
                          min: 0,
                          max: 5,
                          step: 1,
                          onInput: `updateFormQuestionField(${index}, ${qIdx}, 'scaleMin', Number(this.value))`
                        })}
                      </div>
                      <div>
                        <label>ค่าสูงสุด</label>
                        ${renderUiStepper({
                          ariaLabel: 'ค่าสูงสุด',
                          value: q.scaleMax ?? 5,
                          min: 2,
                          max: 10,
                          step: 1,
                          onInput: `updateFormQuestionField(${index}, ${qIdx}, 'scaleMax', Number(this.value))`
                        })}
                      </div>
                    </div>
                    <div class="field-row" style="margin-bottom:0.375rem;">
                      <div>
                        <label>คำอธิบายค่าต่ำสุด</label>
                        <input type="text" value="${escapeHtml(q.scaleMinLabel || '')}" placeholder="เช่น น้อยที่สุด" oninput="updateFormQuestionField(${index}, ${qIdx}, 'scaleMinLabel', this.value)" style="margin-bottom:0.375rem;">
                      </div>
                      <div>
                        <label>คำอธิบายค่าสูงสุด</label>
                        <input type="text" value="${escapeHtml(q.scaleMaxLabel || '')}" placeholder="เช่น มากที่สุด" oninput="updateFormQuestionField(${index}, ${qIdx}, 'scaleMaxLabel', this.value)" style="margin-bottom:0.375rem;">
                      </div>
                    </div>
                  ` : ''}

                  ${!isSection ? `
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-top:0.25rem;">
                      ${renderUiSwitch({
                        checked: q.required !== false,
                        onChange: `updateFormQuestionField(${index}, ${qIdx}, 'required', this.checked)`,
                        label: 'บังคับตอบ'
                      })}
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
          <div class="checkin-action-group" style="margin-top:0.5rem;">
            <button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="addFormQuestion(${index})">+ เพิ่มคำถามใหม่</button>
            <button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="addFormSection(${index})">${uiIcon('plus')}<span>เพิ่มส่วนแบ่งหน้า</span></button>
          </div>
        </div>
      `;
    }

    // 5. External Link
    if (type === 'link') {
      return `
        <div class="type-options-box">
          <label style="color: var(--ui-text-accent); font-size:0.875rem;">URL ปลายทาง</label>
          <input type="text" value="${escapeHtml(act.targetUrl || '')}" oninput="appActivities[${index}].targetUrl=this.value" placeholder="https://...">
          <div style="margin-top:0.25rem;">
            ${renderUiSwitch({
              checked: act.openNewTab !== false,
              onChange: `appActivities[${index}].openNewTab=this.checked`,
              label: 'เปิดในแท็บใหม่'
            })}
          </div>
        </div>
      `;
    }

    // 6. Booking (Built-in)
    if (type === 'booking') {
      return `
        <div class="type-options-box" style="background:#f0fdf4; border-color:#bbf7d0;">
          <div style="color:#065f46; font-size:0.875rem; font-weight: 400;">
            เชื่อมไปยังหน้าจองเสื้อช็อป DE 06
          </div>
        </div>
      `;
    }

    // 7. Custom HTML (Legacy)
    if (type === 'html') {
      return `
        <div class="type-options-box">
          <label style="color: var(--main-blue); font-size:0.875rem;">โค้ด HTML</label>
          <textarea oninput="appActivities[${index}].htmlCode=this.value" style="font-family:inherit; min-height:7.5rem;" placeholder="โค้ด HTML หรือ <iframe>">${escapeHtml(act.htmlCode || '')}</textarea>
        </div>
      `;
    }

    return '';
  }

  function hasValidCheckinCoords(latVal, lngVal) {
    const latStr = String(latVal ?? '').trim();
    const lngStr = String(lngVal ?? '').trim();
    if (!latStr || !lngStr) return null;
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!DE06.geo || !DE06.geo.valid(lat, lng)) return null;
    return { lat, lng };
  }

  function setCheckinGeoMessage(index, message, tone) {
    const msgEl = document.getElementById('checkin-geo-msg-' + index);
    if (!msgEl) return;
    msgEl.textContent = message || '';
    msgEl.className = 'checkin-geo-status' + (tone ? ' ' + tone : '');
  }

  function updateCheckinMapLink(index) {
    const act = appActivities[index];
    const linkEl = document.getElementById('checkin-map-link-' + index);
    if (!act || !linkEl) return;
    const coords = hasValidCheckinCoords(act.checkinLat, act.checkinLng);
    if (coords) {
      linkEl.href = 'https://www.google.com/maps?q=' + encodeURIComponent(coords.lat + ',' + coords.lng);
      linkEl.style.display = '';
    } else {
      linkEl.href = '#';
      linkEl.style.display = 'none';
    }
  }

  function updateCheckinCoord(index, field, value) {
    if (!appActivities[index]) return;
    appActivities[index][field] = value;
    updateCheckinMapLink(index);
  }

  function vpIcon(key) {
    const icons = {
      poll: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 20V10M12 20V4M6 20v-6"/></svg>',
      comment: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
      announcement: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
      form: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
      product: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/></svg>',
      checkin: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
      registration: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M13 5v14"/></svg>',
      link: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
      html: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
      q_text: '<svg viewBox="0 0 36 16" width="32" height="14" fill="none" stroke="currentColor" stroke-width="1.75"><rect x="1" y="2" width="34" height="12" rx="3"/><path d="M5 10h14"/></svg>',
      q_textarea: '<svg viewBox="0 0 36 18" width="32" height="16" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="1" y="1" width="34" height="16" rx="3"/><path d="M5 6h22M5 10h26M5 14h16"/></svg>',
      q_radio: '<svg viewBox="0 0 36 16" width="32" height="14" fill="none" stroke="currentColor" stroke-width="1.75"><circle cx="7" cy="8" r="5"/><circle cx="7" cy="8" r="2.2" fill="currentColor"/><circle cx="24" cy="8" r="5"/></svg>',
      q_checkbox: '<svg viewBox="0 0 36 16" width="32" height="14" fill="none" stroke="currentColor" stroke-width="1.75"><rect x="2" y="3" width="10" height="10" rx="2"/><path d="M4.5 8l2 2 3.5-4"/><rect x="19" y="3" width="10" height="10" rx="2"/></svg>',
      q_select: '<svg viewBox="0 0 36 16" width="32" height="14" fill="none" stroke="currentColor" stroke-width="1.75"><rect x="1" y="2" width="34" height="12" rx="3"/><path d="M6 8h14"/><path d="M26 6.5l3 3 3-3"/></svg>',
      q_date: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
      q_time: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
      q_scale: '<svg viewBox="0 0 42 16" width="38" height="14" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M4 8h34"/><circle cx="6" cy="8" r="2.2" fill="currentColor"/><circle cx="16" cy="8" r="2.2" fill="#ffffff"/><circle cx="26" cy="8" r="2.2" fill="#ffffff"/><circle cx="36" cy="8" r="2.2" fill="#ffffff"/></svg>',
      q_image: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
      q_section: '<svg viewBox="0 0 36 16" width="32" height="14" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M2 8h32" stroke-dasharray="4 3"/><path d="M8 3h20M8 13h14"/></svg>',
      grp_random: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>',
      grp_seq: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/></svg>',
      grp_locked: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
      disp_both: DE06.registration.groupIcon({ shape: 'heart', color: '#dc2626' }, 14) + '<span>Ab</span>',
      disp_icon: DE06.registration.groupIcon({ shape: 'heart', color: '#dc2626' }, 15),
      disp_text: '<span>Ab</span>',
      disp_hidden: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
      pri_urgent: '<span class="vp-dot" style="background:#dc2626;"></span>',
      pri_important: '<span class="vp-dot" style="background:#d97706;"></span>',
      pri_normal: '<span class="vp-dot" style="background:#133e87;"></span>'
    };
    return icons[key] || '';
  }

  function renderVisualSelect({ id, ariaLabel, wrapClass, value, onChangeAttr, options }) {
    const selected = options.find(o => String(o.value) === String(value)) || options[0] || { value: '', label: '', preview: '' };
    const nativeOpts = options.map(o =>
      `<option value="${escapeHtml(String(o.value))}" ${String(o.value) === String(selected.value) ? 'selected' : ''}>${escapeHtml(o.label)}</option>`
    ).join('');
    const visualOpts = options.map(o => {
      const isSel = String(o.value) === String(selected.value);
      return `<button type="button" class="vp-opt${isSel ? ' is-selected' : ''}" role="option" aria-selected="${isSel ? 'true' : 'false'}" data-vp-val="${escapeHtml(String(o.value))}" onclick="pickVisualOption(this, ${DE06.arg(String(o.value))})"><span class="vp-label">${escapeHtml(o.label)}</span><span class="vp-preview">${o.preview}</span></button>`;
    }).join('');
    const caret = '<svg class="vp-caret" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
    return `
      <div class="vp-wrap${wrapClass ? ' ' + wrapClass : ''}">
        <select class="vp-native" tabindex="-1" aria-hidden="true"${id ? ' id="' + escapeHtml(id) + '"' : ''}${ariaLabel ? ' aria-label="' + escapeHtml(ariaLabel) + '"' : ''} onchange="${onChangeAttr}">${nativeOpts}</select>
        <button type="button" class="vp-trigger" aria-haspopup="listbox" aria-expanded="false"${ariaLabel ? ' aria-label="' + escapeHtml(ariaLabel) + '"' : ''} onclick="toggleVisualPicker(this)">
          <span class="vp-label">${escapeHtml(selected.label)}</span>
          <span class="vp-right"><span class="vp-preview">${selected.preview}</span>${caret}</span>
        </button>
        <div class="vp-menu" role="listbox">${visualOpts}</div>
      </div>
    `;
  }

  function closeMenuWithTransition(wrap, triggerSelector) {
    if (!wrap) return;
    clearTimeout(wrap._closeTimer);
    wrap.classList.remove('is-open');
    const trig = wrap.querySelector(triggerSelector);
    if (trig) trig.setAttribute('aria-expanded', 'false');
    if (typeof DE06 !== 'undefined' && DE06.motion && DE06.motion.reduced()) {
      wrap.classList.remove('is-closing');
      return;
    }
    wrap.classList.add('is-closing');
    wrap._closeTimer = setTimeout(() => {
      wrap.classList.remove('is-closing');
      wrap._closeTimer = null;
    }, 125);
  }

  function closeAllVisualPickers(exceptWrap) {
    document.querySelectorAll('.vp-wrap.is-open').forEach(wrap => {
      if (wrap === exceptWrap) return;
      closeMenuWithTransition(wrap, '.vp-trigger');
    });
  }

  function closeAllActionMenus(exceptWrap) {
    document.querySelectorAll('.am-wrap.is-open').forEach(wrap => {
      if (wrap === exceptWrap) return;
      closeMenuWithTransition(wrap, '.am-btn');
    });
  }

  function toggleActionMenu(triggerBtn) {
    const wrap = triggerBtn && triggerBtn.closest('.am-wrap');
    if (!wrap) return;
    const willOpen = !wrap.classList.contains('is-open');
    closeAllVisualPickers();
    closeAllActionMenus(wrap);
    if (willOpen) {
      clearTimeout(wrap._closeTimer);
      wrap.classList.remove('is-closing');
      wrap.classList.add('is-open');
      triggerBtn.setAttribute('aria-expanded', 'true');
    } else {
      closeMenuWithTransition(wrap, '.am-btn');
    }
  }

  function renderActionMenu({ id, label, buttonText, align, items }) {
    const menuIcon = uiIcon('menu');
    const itemsHtml = (items || []).map(item => {
      if (!item) return '';
      if (item.divider) return '<div class="am-divider" role="separator"></div>';
      const idAttr = item.id ? ` id="${escapeHtml(item.id)}"` : '';
      const cls = 'am-item' + (item.danger ? ' is-danger' : '');
      const disAttr = item.disabled ? ' disabled' : '';
      const clickAttr = item.onClick ? ` onclick="closeAllActionMenus(); ${item.onClick}"` : ' onclick="closeAllActionMenus()"';
      return `<button type="button" role="menuitem"${idAttr} class="${cls}"${disAttr}${clickAttr}>${escapeHtml(item.label || '')}</button>`;
    }).join('');
    const alignCls = align === 'left' ? ' am-left' : '';
    const trigIdAttr = id ? ` id="${escapeHtml(id)}"` : '';
    const titleAttr = !buttonText ? ` title="${escapeHtml(label || 'ตัวเลือก')}"` : '';
    return `
      <div class="am-wrap${alignCls}">
        <button type="button"${trigIdAttr} class="am-btn${buttonText ? ' btn-sm' : ' ui-icon-btn'}" aria-label="${escapeHtml(label || 'ตัวเลือก')}"${titleAttr} aria-haspopup="menu" aria-expanded="false" onclick="toggleActionMenu(this)">
          ${menuIcon}${buttonText ? `<span>${escapeHtml(buttonText)}</span>` : ''}
        </button>
        <div class="am-menu" role="menu">${itemsHtml}</div>
      </div>
    `;
  }

  function bentoKpiIcon(key) {
    const icons = {
      check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
      clock: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>',
      alert: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
      users: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
      percent: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>',
      ticket: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M13 5v14"/></svg>',
      seat: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h6"/></svg>'
    };
    return icons[key] || icons.users;
  }

  function renderBentoKpiCard({ tone, label, value, unit, iconKey, progressPct }) {
    const toneClass = tone ? ' ' + tone : '';
    const unitHtml = unit ? ` <span class="checkin-summary-unit">${escapeHtml(unit)}</span>` : '';
    const barHtml = typeof progressPct === 'number'
      ? `<div class="bento-kpi-bar"><div class="bento-kpi-fill" style="width:${Math.max(0, Math.min(100, progressPct))}%;"></div></div>`
      : '';
    return `
      <div class="checkin-summary-card${toneClass}">
        <div class="bento-kpi-head">
          <div class="checkin-summary-label">${escapeHtml(label || '')}</div>
          <span class="bento-kpi-icon" aria-hidden="true">${bentoKpiIcon(iconKey)}</span>
        </div>
        <div class="checkin-summary-value">${escapeHtml(String(value))}${unitHtml}</div>
        ${barHtml}
      </div>
    `;
  }

  function toggleVisualPicker(triggerBtn) {
    const wrap = triggerBtn && triggerBtn.closest('.vp-wrap');
    if (!wrap) return;
    const willOpen = !wrap.classList.contains('is-open');
    closeAllActionMenus();
    closeAllVisualPickers(wrap);
    if (willOpen) {
      clearTimeout(wrap._closeTimer);
      wrap.classList.remove('is-closing');
      wrap.classList.add('is-open');
      triggerBtn.setAttribute('aria-expanded', 'true');
    } else {
      closeMenuWithTransition(wrap, '.vp-trigger');
    }
  }

  function syncVisualSelect(selectEl) {
    const wrap = selectEl && selectEl.closest('.vp-wrap');
    if (!wrap) return;
    const val = String(selectEl.value ?? '');
    const match = Array.from(wrap.querySelectorAll('.vp-opt')).find(btn => btn.getAttribute('data-vp-val') === val);
    if (!match) return;
    const trig = wrap.querySelector('.vp-trigger');
    const optLabel = match.querySelector('.vp-label');
    const optPreview = match.querySelector('.vp-preview');
    if (trig && optLabel && optPreview) {
      const tLabel = trig.querySelector('.vp-label');
      const tPreview = trig.querySelector('.vp-preview');
      if (tLabel) tLabel.textContent = optLabel.textContent;
      if (tPreview) tPreview.innerHTML = optPreview.innerHTML;
    }
    wrap.querySelectorAll('.vp-opt').forEach(btn => {
      const sel = btn === match;
      btn.classList.toggle('is-selected', sel);
      btn.setAttribute('aria-selected', sel ? 'true' : 'false');
    });
  }

  function pickVisualOption(optBtn, val) {
    const wrap = optBtn && optBtn.closest('.vp-wrap');
    if (!wrap) return;
    const select = wrap.querySelector('select.vp-native');
    const trig = wrap.querySelector('.vp-trigger');
    const optLabel = optBtn.querySelector('.vp-label');
    const optPreview = optBtn.querySelector('.vp-preview');
    if (trig && optLabel && optPreview) {
      const tLabel = trig.querySelector('.vp-label');
      const tPreview = trig.querySelector('.vp-preview');
      if (tLabel) tLabel.textContent = optLabel.textContent;
      if (tPreview) tPreview.innerHTML = optPreview.innerHTML;
    }
    wrap.querySelectorAll('.vp-opt').forEach(btn => {
      const sel = btn === optBtn;
      btn.classList.toggle('is-selected', sel);
      btn.setAttribute('aria-selected', sel ? 'true' : 'false');
    });
    closeAllVisualPickers();
    if (select) {
      select.value = val;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  document.addEventListener('click', e => {
    if (!e.target.closest('.vp-wrap')) closeAllVisualPickers();
    if (!e.target.closest('.am-wrap')) closeAllActionMenus();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeAllVisualPickers();
      closeAllActionMenus();
    }
  });

  function renderRegGroupsEditor(act, index) {
    const groups = Array.isArray(act.regGroups) ? act.regGroups : [];
    const mode = ['random', 'sequential', 'locked'].includes(act.regGroupMode) ? act.regGroupMode : 'random';
    const display = ['both', 'icon', 'text', 'hidden'].includes(act.regGroupDisplay) ? act.regGroupDisplay : 'both';
    const shapeOptions = [
      ['heart', 'หัวใจ'],
      ['star', 'ดาว'],
      ['circle', 'วงกลม'],
      ['square', 'สี่เหลี่ยม'],
      ['triangle', 'สามเหลี่ยม'],
      ['diamond', 'ข้าวหลามตัด']
    ];
    const rows = groups.map((g, gIdx) => {
      const safeShape = (g && g.shape) || 'heart';
      const safeColor = (g && /^#[0-9a-f]{6}$/i.test(g.color)) ? g.color : '#dc2626';
      const safeName = (g && g.name) || '';
      const lockedText = DE06.registration.parseLockedIds(g && g.lockedIds).join(', ');
      const shapePicker = renderVisualSelect({
        ariaLabel: 'สัญลักษณ์กลุ่มที่ ' + (gIdx + 1),
        wrapClass: 'reg-group-shape',
        value: safeShape,
        onChangeAttr: `updateRegGroupField(${index}, ${gIdx}, 'shape', this.value)`,
        options: shapeOptions.map(([val, lbl]) => ({
          value: val,
          label: lbl,
          preview: DE06.registration.groupIcon({ shape: val, color: safeColor }, 16)
        }))
      });
      const isTextOnly = display === 'text';
      return `
        <div class="reg-group-card">
          <div class="reg-group-main">
            ${isTextOnly ? '' : `<span id="reg-group-icon-${index}-${gIdx}" class="reg-group-icon-preview">${DE06.registration.groupIcon({ shape: safeShape, color: safeColor }, 24)}</span>`}
            <input type="text" class="reg-group-name" aria-label="ชื่อกลุ่มที่ ${gIdx + 1}" value="${escapeHtml(safeName)}" placeholder="${display === 'icon' ? 'ชื่ออ้างอิงหลังบ้าน' : 'ชื่อกลุ่ม'}" oninput="updateRegGroupField(${index}, ${gIdx}, 'name', this.value)">
            ${isTextOnly ? '' : `${shapePicker}<input type="color" class="reg-group-color" aria-label="สีกลุ่มที่ ${gIdx + 1}" value="${escapeHtml(safeColor)}" oninput="updateRegGroupField(${index}, ${gIdx}, 'color', this.value)">`}
            <button type="button" class="ui-icon-btn ui-icon-btn-danger" onclick="removeRegGroup(${index}, ${gIdx})" aria-label="ลบกลุ่มที่ ${gIdx + 1}" title="ลบ" ${groups.length <= 1 ? 'disabled' : ''}>${uiIcon('trash')}</button>
          </div>
          <input type="text" class="reg-group-locked" aria-label="รหัสนักศึกษาที่ล็อกเข้ากลุ่มที่ ${gIdx + 1}" value="${escapeHtml(lockedText)}" placeholder="ล็อกรหัสนักศึกษา คั่นด้วยจุลภาค" oninput="updateRegGroupField(${index}, ${gIdx}, 'lockedIds', this.value)">
        </div>
      `;
    }).join('');
    return `
      <div class="reg-group-editor">
        <div class="field-row">
          <div>
            <label for="reg-group-mode-${index}">รูปแบบการจับกลุ่ม</label>
            ${renderVisualSelect({
              id: 'reg-group-mode-' + index,
              ariaLabel: 'รูปแบบการจับกลุ่ม',
              value: mode,
              onChangeAttr: `appActivities[${index}].regGroupMode=this.value; markActivityChanges()`,
              options: [
                { value: 'random', label: 'สุ่มกลุ่มแบบสมดุล', preview: vpIcon('grp_random') },
                { value: 'sequential', label: 'เรียงสลับกลุ่มตามลำดับ', preview: vpIcon('grp_seq') },
                { value: 'locked', label: 'ล็อกตามรหัสนักศึกษาเท่านั้น', preview: vpIcon('grp_locked') }
              ]
            })}
          </div>
          <div>
            <label for="reg-group-display-${index}">การแสดงผลกลุ่มให้นักศึกษา</label>
            ${renderVisualSelect({
              id: 'reg-group-display-' + index,
              ariaLabel: 'การแสดงผลกลุ่มให้นักศึกษา',
              value: display,
              onChangeAttr: `appActivities[${index}].regGroupDisplay=this.value; markActivityChanges(); document.getElementById('type-config-${index}').innerHTML=renderTypeSpecificControls(appActivities[${index}], ${index})`,
              options: [
                { value: 'both', label: 'สัญลักษณ์และข้อความ', preview: vpIcon('disp_both') },
                { value: 'icon', label: 'เฉพาะสัญลักษณ์', preview: vpIcon('disp_icon') },
                { value: 'text', label: 'เฉพาะชื่อกลุ่ม', preview: vpIcon('disp_text') },
                { value: 'hidden', label: 'ซ่อนไว้ก่อน', preview: vpIcon('disp_hidden') }
              ]
            })}
          </div>
        </div>
        ${rows}
        <button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" style="margin-top:0.5rem;" onclick="addRegGroup(${index})">${uiIcon('plus')}<span>เพิ่มกลุ่ม</span></button>
      </div>
    `;
  }

  function toggleRegGroupEnabled(index, enabled) {
    const act = appActivities[index];
    if (!act) return;
    act.regGroupEnabled = !!enabled;
    if (act.regGroupEnabled) {
      if (!['random', 'sequential', 'locked'].includes(act.regGroupMode)) act.regGroupMode = 'random';
      if (!['both', 'icon', 'text', 'hidden'].includes(act.regGroupDisplay)) act.regGroupDisplay = 'both';
      if (!Array.isArray(act.regGroups) || act.regGroups.length === 0) {
        act.regGroups = [
          { name: '', shape: 'heart', color: '#dc2626', lockedIds: [] },
          { name: '', shape: 'heart', color: '#2563eb', lockedIds: [] }
        ];
      }
    }
    markActivityChanges();
    const el = document.getElementById('type-config-' + index);
    if (el) el.innerHTML = renderTypeSpecificControls(act, index);
  }

  function addRegGroup(index) {
    const act = appActivities[index];
    if (!act) return;
    if (!Array.isArray(act.regGroups)) act.regGroups = [];
    const palette = ['#dc2626', '#2563eb', '#16a34a', '#d97706', '#7c3aed', '#db2777', '#0891b2', '#ea580c'];
    const n = act.regGroups.length;
    act.regGroups.push({ name: '', shape: 'heart', color: palette[n % palette.length], lockedIds: [] });
    markActivityChanges();
    const el = document.getElementById('type-config-' + index);
    if (el) el.innerHTML = renderTypeSpecificControls(act, index);
  }

  function removeRegGroup(index, gIdx) {
    const act = appActivities[index];
    if (!act || !Array.isArray(act.regGroups) || act.regGroups.length <= 1) return;
    act.regGroups.splice(gIdx, 1);
    markActivityChanges();
    const el = document.getElementById('type-config-' + index);
    if (el) el.innerHTML = renderTypeSpecificControls(act, index);
  }

  function updateRegGroupField(index, gIdx, field, value) {
    const act = appActivities[index];
    if (!act || !Array.isArray(act.regGroups) || !act.regGroups[gIdx]) return;
    act.regGroups[gIdx][field] = value;
    markActivityChanges();
    if (field === 'shape' || field === 'color') {
      const iconEl = document.getElementById('reg-group-icon-' + index + '-' + gIdx);
      if (iconEl) iconEl.innerHTML = DE06.registration.groupIcon(act.regGroups[gIdx], 24);
      if (field === 'color' && iconEl) {
        const card = iconEl.closest('.reg-group-card');
        const safeColor = /^#[0-9a-f]{6}$/i.test(value) ? value : '#133e87';
        if (card) card.querySelectorAll('.reg-group-shape svg').forEach(svg => svg.setAttribute('fill', safeColor));
      }
    }
  }

  function updateRegField(index, field, value) {
    const act = appActivities[index];
    if (!act) return;
    act[field] = value;
    markActivityChanges();
    const previewEl = document.getElementById('reg-preview-' + index);
    if (!previewEl) return;
    const startNum = Number(act.regStartNum);
    const endNum = Number(act.regEndNum);
    if (!Number.isInteger(startNum) || startNum < 0 || !Number.isInteger(endNum) || endNum < startNum) {
      previewEl.className = 'checkin-geo-status is-error';
      previewEl.textContent = 'เลขเริ่มต้นและเลขสิ้นสุดต้องเป็นจำนวนเต็มและเลขสิ้นสุดต้องไม่น้อยกว่าเลขเริ่มต้น';
      return;
    }
    const startCode = DE06.registration.formatCode(act, startNum);
    const endCode = DE06.registration.formatCode(act, endNum);
    previewEl.className = 'checkin-geo-status is-ok';
    previewEl.textContent = 'ตัวอย่างหมายเลข: ' + startCode + ' - ' + endCode + ' · รวม ' + (endNum - startNum + 1) + ' ที่นั่ง';
  }

  function parseCheckinLocationInput(index, rawValue, showUnparseableError) {
    const act = appActivities[index];
    if (!act) return;
    const text = String(rawValue || '').trim();
    if (!text) {
      setCheckinGeoMessage(index, '', '');
      return;
    }
    const parsed = DE06.geo && DE06.geo.parse(text);
    if (parsed) {
      const lat = Math.round(parsed.lat * 1e6) / 1e6;
      const lng = Math.round(parsed.lng * 1e6) / 1e6;
      act.checkinLat = lat;
      act.checkinLng = lng;
      const latInput = document.getElementById('checkin-lat-' + index);
      const lngInput = document.getElementById('checkin-lng-' + index);
      if (latInput) latInput.value = String(lat);
      if (lngInput) lngInput.value = String(lng);
      updateCheckinMapLink(index);
      markActivityChanges();
      setCheckinGeoMessage(index, 'ดึงพิกัดสำเร็จ ' + lat + ', ' + lng, 'is-ok');
      return;
    }
    if (/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(text)) {
      setCheckinGeoMessage(index, 'ลิงก์ย่ออ่านพิกัดไม่ได้ กรุณาวาง URL เต็มหรือพิกัดละติจูด, ลองจิจูด', 'is-error');
      return;
    }
    if (showUnparseableError) {
      setCheckinGeoMessage(index, 'ไม่พบพิกัด กรุณาวางลิงก์ Google Maps เต็ม หรือพิกัด 13.7563, 100.5018', 'is-error');
    } else {
      setCheckinGeoMessage(index, '', '');
    }
  }

  function useCurrentLocationForCheckin(index) {
    const act = appActivities[index];
    if (!act) return;
    if (!navigator.geolocation) {
      setCheckinGeoMessage(index, 'เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง', 'is-error');
      return;
    }
    setCheckinGeoMessage(index, 'กำลังค้นหาตำแหน่งปัจจุบัน...', '');
    navigator.geolocation.getCurrentPosition(
      pos => {
        if (!appActivities.includes(act)) return;
        const lat = Math.round(pos.coords.latitude * 1e6) / 1e6;
        const lng = Math.round(pos.coords.longitude * 1e6) / 1e6;
        const acc = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : 0;
        act.checkinLat = lat;
        act.checkinLng = lng;
        const currentIndex = appActivities.indexOf(act);
        const latInput = document.getElementById('checkin-lat-' + currentIndex);
        const lngInput = document.getElementById('checkin-lng-' + currentIndex);
        if (latInput) latInput.value = String(lat);
        if (lngInput) lngInput.value = String(lng);
        updateCheckinMapLink(currentIndex);
        markActivityChanges();
        setCheckinGeoMessage(currentIndex, 'ดึงตำแหน่งปัจจุบันสำเร็จ ความแม่นยำ ' + acc + ' ม.', 'is-ok');
      },
      err => {
        const currentIndex = appActivities.indexOf(act);
        if (currentIndex < 0) return;
        let msg = 'ไม่สามารถดึงตำแหน่งปัจจุบันได้';
        if (err && err.code === 1) msg = 'ไม่อนุญาตเข้าถึงตำแหน่ง กรุณาเปิดสิทธิ์ตำแหน่งในเบราว์เซอร์';
        else if (err && err.code === 2) msg = 'ไม่สามารถระบุตำแหน่งได้ในขณะนี้';
        else if (err && err.code === 3) msg = 'หมดเวลาในการค้นหาตำแหน่ง กรุณาลองใหม่';
        setCheckinGeoMessage(currentIndex, msg, 'is-error');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  // =============================================
  //  Direct Image Upload Handlers
  // =============================================
  async function handleActivityImageUpload(actIdx, input) {
    const file = input.files[0];
    if (!file) return;
    const activity = appActivities[actIdx]; const identity = currentAdminId;
    showGlobalToast('กำลังประมวลผลรูปภาพ...', 'loading');
    try {
      const compressed = await DE06.compress(file, 1000, 0.8);
      if (!isAdminAuthenticated || identity !== currentAdminId || !appActivities.includes(activity)) return;
      activity.imageUrl = compressed.dataUrl; activity.imageWidth = compressed.width; activity.imageHeight = compressed.height;
      renderActivitiesList();
      showGlobalToast('อัปโหลดรูปสำเร็จ', 'success');
    } catch (err) {
      showGlobalToast(err && err.message ? err.message : 'ไฟล์ภาพไม่ถูกต้อง', 'error');
    }
  }

  function removeActivityImage(actIdx) {
    appActivities[actIdx].imageUrl = '';
    renderActivitiesList();
  }

  async function handlePollOptionImageUpload(actIdx, optIdx, input) {
    const file = input.files[0];
    if (!file) return;
    const activity = appActivities[actIdx]; const identity = currentAdminId; const option = activity.pollOptions?.[optIdx];
    showGlobalToast('กำลังประมวลผลรูป...', 'loading');
    try {
      const compressed = await DE06.compress(file, 600, 0.8);
      if (!isAdminAuthenticated || identity !== currentAdminId || !appActivities.includes(activity) || activity.pollOptions?.[optIdx] !== option) return;
      if (!activity.pollOptionImages) activity.pollOptionImages = [];
      activity.pollOptionImages[optIdx] = compressed.dataUrl;
      renderActivitiesList();
      showGlobalToast('อัปโหลดรูปตัวเลือกที่ ' + (optIdx + 1) + ' สำเร็จ', 'success');
    } catch (err) {
      showGlobalToast(err && err.message ? err.message : 'ไฟล์ภาพไม่ถูกต้อง', 'error');
    }
  }

  function removePollOptionImage(actIdx, optIdx) {
    if (appActivities[actIdx].pollOptionImages) {
      appActivities[actIdx].pollOptionImages[optIdx] = '';
    }
    renderActivitiesList();
  }

  // =============================================
  //  Activity Modifiers
  // =============================================
  function reindexActivityOrders() {
    appActivities.forEach((act, idx) => { act.order = idx + 1; });
  }

  function applyActivityVisibilityChange(index, makeActive) {
    const act = appActivities[index];
    if (!act) return;
    act.active = makeActive;
    appActivities.splice(index, 1);
    if (!makeActive) {
      appActivities.push(act);
    } else {
      const firstHiddenIdx = appActivities.findIndex(a => a && a.active === false);
      if (firstHiddenIdx >= 0) appActivities.splice(firstHiddenIdx, 0, act);
      else appActivities.push(act);
    }
    reindexActivityOrders();
    markActivityChanges();
    recordAuditLog('เปลี่ยนสถานะกิจกรรม', (makeActive ? 'แสดงกิจกรรม' : 'ซ่อนกิจกรรม') + ': ' + (act.title || act.id));
    renderActivitiesList();
    populateActivityDropdowns();
    showGlobalToast(makeActive ? 'แสดงกิจกรรมแล้ว' : 'ซ่อนกิจกรรมแล้ว', 'success');
  }

  function toggleHideActivity(index) {
    const act = appActivities[index];
    if (!act) return;
    applyActivityVisibilityChange(index, act.active === false);
  }

  function toggleActivityActive(index, isChecked) {
    applyActivityVisibilityChange(index, !!isChecked);
  }

  function collectUsedActivityShortCodes(excludeId) {
    const used = new Set();
    (appActivities || []).forEach(a => {
      if (!a || (excludeId && a.id === excludeId)) return;
      const explicit = DE06.shortLink.normalize(a.shortCode);
      if (explicit) used.add(explicit);
      if (a.id) {
        const derived = DE06.shortLink.fromId(a.id);
        if (derived) used.add(derived);
      }
    });
    return used;
  }

  function generateUniqueActivityShortCode(excludeId) {
    return DE06.shortLink.generate(collectUsedActivityShortCodes(excludeId));
  }

  function copyTextWithFallback(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => copyTextExecCommand(text));
    }
    return Promise.resolve(copyTextExecCommand(text));
  }

  function copyTextExecCommand(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch {
      return false;
    }
  }

  function copyActivityShareLink(actId) {
    const act = (appActivities || []).find(a => a && a.id === actId);
    const url = DE06.shortLink.buildUrl(act || actId, 'https://de06.space/');
    if (!url) return;
    copyTextWithFallback(url).then(copied => {
      if (copied) {
        showGlobalToast('คัดลอกลิงก์แล้ว', 'success');
      } else {
        prompt('คัดลอกลิงก์กิจกรรม:', url);
      }
    });
  }

  function changeActivityType(index, newType) {
    markActivityChanges();
    appActivities[index].type = newType;
    if (newType === 'checkin') {
      if (appActivities[index].checkinLat === undefined) appActivities[index].checkinLat = '';
      if (appActivities[index].checkinLng === undefined) appActivities[index].checkinLng = '';
      if (appActivities[index].checkinRadius === undefined || appActivities[index].checkinRadius === '') appActivities[index].checkinRadius = 100;
      if (appActivities[index].checkinMaxAccuracy === undefined || appActivities[index].checkinMaxAccuracy === '') appActivities[index].checkinMaxAccuracy = 100;
      if (appActivities[index].checkinStart === undefined) appActivities[index].checkinStart = '';
      if (appActivities[index].checkinLateAfter === undefined) appActivities[index].checkinLateAfter = '';
      if (appActivities[index].checkinPlaceName === undefined) appActivities[index].checkinPlaceName = '';
    }
    if (newType === 'registration') {
      const a = appActivities[index];
      if (a.regPrefix === undefined) a.regPrefix = '';
      if (a.regStartNum === undefined || a.regStartNum === '') a.regStartNum = 1;
      if (a.regEndNum === undefined || a.regEndNum === '') a.regEndNum = 100;
      if (a.regPadDigits === undefined || a.regPadDigits === '') a.regPadDigits = 3;
      if (a.regStart === undefined) a.regStart = '';
      if (a.regEnd === undefined) a.regEnd = '';
      if (a.regGroupEnabled === undefined) a.regGroupEnabled = false;
      if (!['random', 'sequential', 'locked'].includes(a.regGroupMode)) a.regGroupMode = 'random';
      if (!['both', 'icon', 'text', 'hidden'].includes(a.regGroupDisplay)) a.regGroupDisplay = 'both';
      if (!Array.isArray(a.regGroups)) a.regGroups = [];
      if (a.regCheckinEnabled === undefined) a.regCheckinEnabled = false;
      if (a.regCheckinStart === undefined) a.regCheckinStart = '';
      if (a.regCheckinEnd === undefined) a.regCheckinEnd = '';
      if (a.regCheckinRequireGeo === undefined) a.regCheckinRequireGeo = false;
      if (a.checkinLat === undefined) a.checkinLat = '';
      if (a.checkinLng === undefined) a.checkinLng = '';
      if (a.checkinRadius === undefined || a.checkinRadius === '') a.checkinRadius = 100;
      if (a.checkinPlaceName === undefined) a.checkinPlaceName = '';
    }
    if (newType === 'booking') {
      appActivities[index].action = "goToSection('booking-section')";
    } else {
      appActivities[index].action = "goToSection('dynamic-" + appActivities[index].id + "')";
    }
    renderActivitiesList();
  }

  function addNewActivity(type) {
    const actType = type || 'poll';
    const newId = 'act-' + actType + '-' + crypto.randomUUID();
    editingActivityId = newId;
    let newAct = {
      id: newId,
      shortCode: generateUniqueActivityShortCode(),
      icon: '',
      title: 'กิจกรรมใหม่',
      desc: 'รายละเอียดกิจกรรม',
      imageUrl: '',
      endDate: '',
      active: true,
      type: actType,
      action: actType === 'booking' ? "goToSection('booking-section')" : "goToSection('dynamic-" + newId + "')",
      order: appActivities.length + 1
    };

    if (actType === 'poll') {
      newAct.title = 'โหวตใหม่';
      newAct.desc = '';
      newAct.pollOptions = ['เห็นด้วย', 'ไม่เห็นด้วย'];
      newAct.pollOptionImages = ['', ''];
      newAct.allowChangeVote = true;
      newAct.showResults = true;
    } else if (actType === 'form') {
      newAct.title = 'แบบฟอร์มใหม่';
      newAct.desc = '';
      newAct.formMaxResponsesPerStudent = 1;
      newAct.formAllowEditResponse = false;
      newAct.formConfirmationMsg = 'บันทึกคำตอบแล้ว';
      newAct.formQuestions = [
        { id: 'q_1', label: 'ข้อเสนอแนะหรือรายละเอียด', type: 'text', required: true }
      ];
    } else if (actType === 'comment') {
      newAct.title = 'พูดคุยแลกเปลี่ยน';
      newAct.desc = '';
    } else if (actType === 'product') {
      Object.assign(newAct, { title: 'สินค้าใหม่', desc: '', price: 0, salePrice: '', designs: [], colors: [], sizes: [], hasCustomSize: false, customSizePrice: 0, maxQuantity: 99, productDetails: '' });
    } else if (actType === 'checkin') {
      Object.assign(newAct, {
        title: 'เช็คชื่อ',
        desc: '',
        checkinLat: '',
        checkinLng: '',
        checkinRadius: 100,
        checkinMaxAccuracy: 100,
        checkinStart: '',
        checkinLateAfter: '',
        checkinPlaceName: ''
      });
    } else if (actType === 'registration') {
      Object.assign(newAct, {
        title: 'ลงทะเบียนกิจกรรม',
        desc: '',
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
      newAct.title = 'จองเสื้อช็อป DE 06';
      newAct.desc = 'สั่งจองเสื้อช็อป DE 06';
    } else if (actType === 'announcement') {
      newAct.title = 'ประกาศใหม่';
      newAct.desc = '';
      newAct.priority = 'normal';
      newAct.taskDetails = '';
      newAct.actionUrl = '';
    } else if (actType === 'link') {
      newAct.title = 'ลิงก์ภายนอก';
      newAct.desc = '';
      newAct.targetUrl = '';
      newAct.openNewTab = true;
    } else if (actType === 'html') {
      newAct.title = 'เนื้อหากำหนดเอง';
      newAct.desc = '';
      newAct.htmlCode = '';
    }

    const firstHiddenIdx = appActivities.findIndex(a => a && a.active === false);
    const insertIdx = firstHiddenIdx >= 0 ? firstHiddenIdx : appActivities.length;
    appActivities.splice(insertIdx, 0, newAct);
    reindexActivityOrders();
    markActivityChanges();
    recordAuditLog('เพิ่มกิจกรรม', 'เพิ่มกิจกรรมใหม่: ' + newAct.title);
    renderActivitiesList();
    requestAnimationFrame(() => {
      const targetCard = document.getElementById('activity-card-' + insertIdx);
      if (targetCard) {
        targetCard.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
        if (!targetCard.contains(document.activeElement)) targetCard.querySelector('.activity-title-input')?.focus({ preventScroll: true });
      }
    });
  }

  function duplicateActivity(index) {
    if (index < 0 || index >= appActivities.length) return;
    const source = appActivities[index];
    const cloned = JSON.parse(JSON.stringify(source));
    const newId = 'act-' + (cloned.type || 'item') + '-' + crypto.randomUUID();
    editingActivityId = newId; markActivityChanges();
    cloned.id = newId;
    cloned.shortCode = generateUniqueActivityShortCode();
    cloned.title = (cloned.title || 'กิจกรรม') + ' สำเนา';
    delete cloned.sheetUrl;
    delete cloned.sheetGid;
    delete cloned.sheetTabName;
    if (cloned.type === 'booking') {
      cloned.action = "goToSection('booking-section')";
    } else {
      cloned.action = "goToSection('dynamic-" + newId + "')";
    }
    appActivities.splice(index + 1, 0, cloned);
    reindexActivityOrders();
    recordAuditLog('คัดลอกกิจกรรม', 'คัดลอกกิจกรรม: ' + cloned.title);
    renderActivitiesList();
    showGlobalToast('คัดลอกกิจกรรมสำเร็จ', 'success');
    requestAnimationFrame(() => {
      const newCard = document.getElementById('activity-card-' + (index + 1));
      if (newCard) newCard.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    });
  }

  function removeActivity(index) {
    const deletedTitle = appActivities[index] ? appActivities[index].title : ('ลำดับที่ ' + (index + 1));
    if (confirm('ลบกิจกรรม "' + deletedTitle + '" หรือไม่?')) {
      markActivityChanges();
      appActivities.splice(index, 1);
      recordAuditLog('ลบกิจกรรม', 'ลบกิจกรรม: ' + deletedTitle);
      renderActivitiesList();
      populateActivityDropdowns();
    }
  }

  function moveActivity(index, direction) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= appActivities.length) return;
    if ((appActivities[index].active !== false) !== (appActivities[targetIdx].active !== false)) return;
    markActivityChanges();
    const temp = appActivities[index];
    appActivities[index] = appActivities[targetIdx];
    appActivities[targetIdx] = temp;
    reindexActivityOrders();
    renderActivitiesList();
  }

  function addPollOption(actIdx) {
    markActivityChanges();
    if (!appActivities[actIdx].pollOptions) appActivities[actIdx].pollOptions = [];
    if (!appActivities[actIdx].pollOptionImages) appActivities[actIdx].pollOptionImages = [];
    appActivities[actIdx].pollOptions.push('ตัวเลือกใหม่');
    appActivities[actIdx].pollOptionImages.push('');
    renderActivitiesList();
  }

  function removePollOption(actIdx, optIdx) {
    markActivityChanges();
    if (appActivities[actIdx].pollOptions.length <= 2) {
      alert('ต้องมีตัวเลือกอย่างน้อย 2 ข้อ');
      return;
    }
    appActivities[actIdx].pollOptions.splice(optIdx, 1);
    if (appActivities[actIdx].pollOptionImages) appActivities[actIdx].pollOptionImages.splice(optIdx, 1);
    renderActivitiesList();
  }

  function updateFormSetting(actIdx, field, value) {
    if (!appActivities[actIdx]) return;
    appActivities[actIdx][field] = value;
    markActivityChanges();
  }

  function updateFormQuestionField(actIdx, qIdx, field, value) {
    if (!appActivities[actIdx] || !appActivities[actIdx].formQuestions || !appActivities[actIdx].formQuestions[qIdx]) return;
    appActivities[actIdx].formQuestions[qIdx][field] = value;
    markActivityChanges();
  }

  function onFormQuestionTypeChanged(actIdx, qIdx) {
    const q = appActivities[actIdx]?.formQuestions?.[qIdx];
    if (!q) return;
    if (['radio', 'checkbox', 'select'].includes(q.type) && (!Array.isArray(q.options) || q.options.length === 0)) {
      q.options = ['ตัวเลือก 1', 'ตัวเลือก 2'];
    }
    if (q.type === 'scale') {
      if (q.scaleMin == null) q.scaleMin = 1;
      if (q.scaleMax == null) q.scaleMax = 5;
    }
    if (q.type === 'section') q.required = false;
    markActivityChanges();
    renderActivitiesList();
  }

  function addFormQuestion(actIdx) {
    markActivityChanges();
    if (!appActivities[actIdx].formQuestions) appActivities[actIdx].formQuestions = [];
    const existingLabels = new Set(appActivities[actIdx].formQuestions.map(q => String((q && q.label) || '').trim()));
    let nextNum = appActivities[actIdx].formQuestions.filter(q => q.type !== 'section').length + 1;
    while (existingLabels.has('คำถามที่ ' + nextNum)) nextNum++;
    appActivities[actIdx].formQuestions.push({
      id: 'q_' + Date.now().toString(36) + '_' + nextNum,
      label: 'คำถามที่ ' + nextNum,
      type: 'text',
      required: true
    });
    renderActivitiesList();
  }

  function addFormSection(actIdx) {
    markActivityChanges();
    if (!appActivities[actIdx].formQuestions) appActivities[actIdx].formQuestions = [];
    const nextSec = appActivities[actIdx].formQuestions.filter(q => q.type === 'section').length + 2;
    appActivities[actIdx].formQuestions.push({
      id: 'sec_' + Date.now().toString(36) + '_' + nextSec,
      label: 'ส่วนที่ ' + nextSec,
      description: '',
      type: 'section',
      required: false
    });
    renderActivitiesList();
  }

  function moveFormQuestion(actIdx, qIdx, direction) {
    const list = appActivities[actIdx]?.formQuestions;
    const targetIdx = qIdx + direction;
    if (!Array.isArray(list) || targetIdx < 0 || targetIdx >= list.length) return;
    markActivityChanges();
    const tmp = list[qIdx];
    list[qIdx] = list[targetIdx];
    list[targetIdx] = tmp;
    renderActivitiesList();
  }

  function removeFormQuestion(actIdx, qIdx) {
    if (!appActivities[actIdx]?.formQuestions || appActivities[actIdx].formQuestions.length <= 1) {
      alert('แบบฟอร์มต้องมีคำถามอย่างน้อย 1 ข้อ');
      return;
    }
    markActivityChanges();
    appActivities[actIdx].formQuestions.splice(qIdx, 1);
    renderActivitiesList();
  }

  function addFormOption(actIdx, qIdx) {
    const q = appActivities[actIdx]?.formQuestions?.[qIdx];
    if (!q) return;
    markActivityChanges();
    if (!Array.isArray(q.options)) q.options = [];
    q.options.push('ตัวเลือกที่ ' + (q.options.length + 1));
    renderActivitiesList();
  }

  function updateFormOption(actIdx, qIdx, optIdx, value) {
    const q = appActivities[actIdx]?.formQuestions?.[qIdx];
    if (!q) return;
    if (!Array.isArray(q.options)) q.options = ['ตัวเลือก 1', 'ตัวเลือก 2'];
    q.options[optIdx] = value;
    markActivityChanges();
  }

  function removeFormOption(actIdx, qIdx, optIdx) {
    const q = appActivities[actIdx]?.formQuestions?.[qIdx];
    if (!q || !Array.isArray(q.options) || q.options.length <= 1) {
      alert('ต้องมีตัวเลือกอย่างน้อย 1 ข้อ');
      return;
    }
    markActivityChanges();
    q.options.splice(optIdx, 1);
    if (q.branchTargets && typeof q.branchTargets === 'object') {
      const nextBranches = {};
      Object.entries(q.branchTargets).forEach(([k, v]) => {
        const idx = Number(k);
        if (idx < optIdx) nextBranches[String(idx)] = v;
        else if (idx > optIdx) nextBranches[String(idx - 1)] = v;
      });
      q.branchTargets = nextBranches;
    }
    renderActivitiesList();
  }

  function updateFormBranchTarget(actIdx, qIdx, optIdx, target) {
    const q = appActivities[actIdx]?.formQuestions?.[qIdx];
    if (!q) return;
    if (!q.branchTargets || typeof q.branchTargets !== 'object') q.branchTargets = {};
    if (target) q.branchTargets[String(optIdx)] = target;
    else delete q.branchTargets[String(optIdx)];
    markActivityChanges();
  }

  async function handleFormQuestionImageUpload(actIdx, qIdx, input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    const activity = appActivities[actIdx];
    const q = activity?.formQuestions?.[qIdx];
    const identity = currentAdminId;
    if (!q) return;
    showGlobalToast('กำลังประมวลผลรูป...', 'loading');
    try {
      const compressed = await DE06.compress(file, 800, 0.8);
      if (!isAdminAuthenticated || identity !== currentAdminId || !appActivities.includes(activity)) return;
      q.imageUrl = compressed.dataUrl;
      markActivityChanges();
      renderActivitiesList();
      showGlobalToast('อัปโหลดรูปสำเร็จ', 'success');
    } catch (err) {
      showGlobalToast(err && err.message ? err.message : 'ไฟล์ภาพไม่ถูกต้อง', 'error');
    }
  }

  function removeFormQuestionImage(actIdx, qIdx) {
    const q = appActivities[actIdx]?.formQuestions?.[qIdx];
    if (!q) return;
    q.imageUrl = '';
    markActivityChanges();
    renderActivitiesList();
  }

  function populateActivityDropdowns() {
    const annTarget = document.getElementById('ann_target_activity');
    const curVal = annTarget.dataset.ready === 'true' ? annTarget.value : (appConfig.HOME_ANNOUNCEMENT && appConfig.HOME_ANNOUNCEMENT.target) || '';
    annTarget.dataset.ready = 'true';
    const buildTargetOptions = (selectedVal, emptyLabel) => {
      let html = `
        <option value="">${emptyLabel}</option>
        <option value="booking-section" ${selectedVal === 'booking-section' ? 'selected' : ''}>หน้าจองเสื้อช็อป</option>
      `;
      appActivities.forEach(act => {
        if (act.type !== 'booking' || selectedVal === 'dynamic-' + act.id) {
          html += `<option value="dynamic-${escapeHtml(act.id)}" ${selectedVal === 'dynamic-' + act.id ? 'selected' : ''}>${escapeHtml(act.title)}</option>`;
        }
      });
      return html;
    };
    annTarget.innerHTML = buildTargetOptions(curVal, 'ไม่มีปุ่มลิงก์');

    const pushTarget = document.getElementById('push_target');
    if (pushTarget) {
      const curPushVal = pushTarget.value;
      pushTarget.innerHTML = buildTargetOptions(curPushVal, 'หน้าหลักนักศึกษา');
    }

    const resSelect = document.getElementById('responseActivitySelect');
    const curResVal = resSelect.value;
    const savedResponseActivities = appActivities.filter(act =>
      ['poll', 'comment', 'form', 'product', 'checkin', 'registration'].includes(act.type) && loadedActivityDocuments.has(act.id)
    );
    let selectHtml = '<option value="">เลือกกิจกรรม</option>';
    selectHtml += `<optgroup label="ระบบหลัก">
      <option value="__bookings__" ${curResVal === '__bookings__' ? 'selected' : ''}>การจองเสื้อช็อป</option>
      <option value="__inquiries__" ${curResVal === '__inquiries__' ? 'selected' : ''}>ข้อความสอบถาม</option>
    </optgroup>`;
    if (savedResponseActivities.length > 0) {
      selectHtml += '<optgroup label="กิจกรรมที่สร้างไว้">';
      savedResponseActivities.forEach(act => {
        const label = act.title + (act.active === false ? ' · ซ่อนอยู่' : '');
        selectHtml += `<option value="${escapeHtml(act.id)}" ${curResVal === act.id ? 'selected' : ''}>${escapeHtml(label)}</option>`;
      });
      selectHtml += '</optgroup>';
    }
    resSelect.innerHTML = selectHtml;
    updateSheetSyncButtons(resSelect.value);
  }

  // =============================================
  //  Tab 3: Responses & Poll Results Viewer
  // =============================================
  async function loadResponsesData() {
    if (!isAdminAuthenticated) return;
    const selected = document.getElementById('responseActivitySelect')?.value || '';
    if (selected === '__bookings__') return loadBookingsData(true);
    if (selected === '__inquiries__') return loadInquiriesData();
    DE06.invalidate('admin:responses:');
    return displaySelectedActivityResponses();
  }

  async function displaySelectedActivityResponses() {
    if (!isAdminAuthenticated) return;
    const identity = currentAdminId; const selected = document.getElementById('responseActivitySelect').value;
    const selectionKey = identity + ':' + selected;
    if (responseSelectionKey !== selectionKey) {
      responseSelectionKey = selectionKey; responsesGeneration++;
      DE06.invalidate('admin:responses:');
    }
    return DE06.request('admin:responses:' + selectionKey, () => {
      if (identity === currentAdminId && selected === document.getElementById('responseActivitySelect').value && isAdminAuthenticated) return readSelectedActivityResponses(++responsesGeneration);
    });
  }

  function resolveByIdFormValue(map, q) {
    if (!map || !Object.prototype.hasOwnProperty.call(map, q.id)) return { found: false, value: '' };
    const raw = map[q.id];
    const otherText = String(map[q.id + '__other'] ?? '').trim();
    if (Array.isArray(raw)) {
      return { found: true, value: raw.map(v => v === '__other__' ? (otherText || 'อื่นๆ') : v).filter(v => String(v ?? '').trim() !== '') };
    }
    if (raw === '__other__') {
      return { found: true, value: otherText || 'อื่นๆ' };
    }
    return { found: true, value: raw };
  }

  function extractFormSubmissionValue(sub, q) {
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

  function extractFormImageSrc(rawVal) {
    if (!rawVal) return '';
    if (typeof rawVal === 'string') return DE06.safeUrl(rawVal.trim(), true);
    if (typeof rawVal === 'object') {
      return DE06.safeUrl(String(rawVal.dataUrl || rawVal.imageUrl || rawVal.url || '').trim(), true);
    }
    return '';
  }

  function renderFormSummaryStats(questions, subs) {
    const statQuestions = questions.filter(q => ['radio', 'checkbox', 'select', 'scale'].includes(q.type));
    if (!statQuestions.length || !subs.length) return '';

    const cardsHtml = statQuestions.map(q => {
      const counts = new Map();
      const orderedKeys = [];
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

      const bump = key => {
        if (!counts.has(key)) {
          orderedKeys.push(key);
          counts.set(key, 0);
        }
        counts.set(key, counts.get(key) + 1);
      };

      subs.forEach(s => {
        const raw = extractFormSubmissionValue(s, q);
        if (q.type === 'checkbox') {
          let vals = [];
          if (Array.isArray(raw)) {
            vals = raw;
          } else if (raw && typeof raw === 'object' && Array.isArray(raw.values)) {
            vals = raw.values.map(v => v === '__other__' ? 'อื่นๆ' : String(v ?? '').trim());
          } else if (typeof raw === 'string' && raw.trim()) {
            vals = raw.split(',').map(v => v.trim());
          }
          const clean = vals.map(v => String(v ?? '').trim()).filter(Boolean);
          if (clean.length) {
            answeredCount++;
            clean.forEach(v => bump(counts.has(v) ? v : (q.allowOther ? 'อื่นๆ' : v)));
          }
        } else if (q.type === 'scale') {
          const rawStr = raw && typeof raw === 'object' ? String(raw.value ?? '') : String(raw ?? '').trim();
          const num = Number(rawStr);
          if (rawStr !== '' && Number.isFinite(num)) {
            answeredCount++;
            scaleSum += num;
            bump(String(Math.round(num)));
          }
        } else {
          let val = '';
          if (raw && typeof raw === 'object') {
            val = String(raw.value ?? '') === '__other__' ? 'อื่นๆ' : String(raw.value ?? '').trim();
          } else {
            val = String(raw ?? '').trim();
          }
          if (val) {
            answeredCount++;
            bump(counts.has(val) ? val : (q.allowOther ? 'อื่นๆ' : val));
          }
        }
      });

      const metaExtra = q.type === 'scale' && answeredCount > 0
        ? ` · เฉลี่ย ${(scaleSum / answeredCount).toFixed(1)}`
        : '';

      const barsHtml = orderedKeys.map(key => {
        const count = counts.get(key) || 0;
        const pct = answeredCount > 0 ? Math.round((count / answeredCount) * 100) : 0;
        return `
          <div class="form-stat-bar-row">
            <div class="form-stat-meta">
              <span>${escapeHtml(key)}</span>
              <span>${count} คน · ${pct}%</span>
            </div>
            <div class="form-stat-track">
              <div class="form-stat-fill" style="width:${pct}%;"></div>
            </div>
          </div>
        `;
      }).join('');

      return `
        <div class="form-stat-card">
          <div class="form-stat-heading">${escapeHtml(q.label)}</div>
          <div style="font-size:0.75rem; color:var(--text-muted); margin-bottom:0.5rem;">ตอบแล้ว ${answeredCount} จาก ${subs.length} คน${metaExtra}</div>
          ${barsHtml}
        </div>
      `;
    }).join('');

    return `<div class="form-stats-grid">${cardsHtml}</div>`;
  }

  async function readSelectedActivityResponses(generation) {
    const adminId = currentAdminId;
    const actId = document.getElementById('responseActivitySelect').value;
    const content = document.getElementById('responsesContent');
    const bookingsPanel = document.getElementById('responsesBookingsPanel');
    const inquiriesPanel = document.getElementById('responsesInquiriesPanel');
    const sheetStatus = document.getElementById('sheetSyncStatus');
    if (sheetStatus) sheetStatus.textContent = '';

    if (actId === '__bookings__') {
      if (content) content.hidden = true;
      if (inquiriesPanel) inquiriesPanel.hidden = true;
      if (bookingsPanel) bookingsPanel.hidden = false;
      updateSheetSyncButtons('__bookings__');
      await loadBookingsData(false);
      return;
    }

    if (actId === '__inquiries__') {
      stopBookingsListeners();
      if (content) content.hidden = true;
      if (bookingsPanel) bookingsPanel.hidden = true;
      if (inquiriesPanel) inquiriesPanel.hidden = false;
      updateSheetSyncButtons('__inquiries__');
      await loadInquiriesData();
      return;
    }

    stopBookingsListeners();
    if (bookingsPanel) bookingsPanel.hidden = true;
    if (inquiriesPanel) inquiriesPanel.hidden = true;
    if (content) content.hidden = false;
    updateSheetSyncButtons(actId);

    if (!actId) {
      content.innerHTML = '<div style="text-align:center; color:var(--text-muted); padding:1.875rem;">เลือกกิจกรรมด้านบนเพื่อดูผลตอบรับ</div>';
      return;
    }

    const activity = appActivities.find(a => a.id === actId);
    if (!activity) return;

    content.innerHTML = DE06.skeleton();

    try {
      // 1. POLL RESPONSES
      if (activity.type === 'poll') {
        const votes = [];
        const [votesRes, fbRes, studentsList] = await Promise.all([
          DE06.allDocuments(db.collection('votes').where('activityId', '==', actId)).catch(errV => {
            console.warn('Poll votes collection read notice:', errV.message);
            return null;
          }),
          DE06.allDocuments(db.collection('dynamic_submissions').where('activityId', '==', actId)).catch(errFb => {
            console.warn('Poll dynamic_submissions notice:', errFb.message);
            return null;
          }),
          loadStudentsRoster()
        ]);
        if (generation !== responsesGeneration || !isAdminAuthenticated || adminId !== currentAdminId || document.getElementById('responseActivitySelect').value !== actId) return;
        if (votesRes) votesRes.forEach(doc => votes.push(doc.data()));
        if (fbRes) {
          fbRes.forEach(doc => {
            const d = doc.data();
            if ((d.formType === 'vote' || d.type === 'poll') && !votes.some(v => v.studentId === d.studentId && v.optionIndex === d.optionIndex)) {
              votes.push(d);
            }
          });
        }

        const counts = {};
        (activity.pollOptions || []).forEach((_, idx) => counts[idx] = 0);
        votes.forEach(v => {
          if (counts[v.optionIndex] !== undefined) counts[v.optionIndex]++;
        });

        const totalVotes = votes.length;
        const participation = initParticipationSummary({
          students: studentsList,
          doneRecords: votes.map(v => ({ studentId: v.studentId, studentName: v.studentName, time: v.votedAt || '' })),
          doneLabel: 'โหวตแล้ว',
          pendingLabel: 'ยังไม่โหวต'
        });

        currentLoadedResponses = {
          type: 'poll',
          activityTitle: activity.title,
          data: votes.map(v => [v.studentId || '', v.studentName || '', v.optionText || '', v.votedAt || '']),
          headers: ['รหัสนักศึกษา', 'ชื่อ-สกุล', 'ตัวเลือกที่โหวต', 'วัน-เวลา']
        };

        content.innerHTML = `
          <div class="resp-dash-header">
            <div class="resp-dash-title">
              <h3>ผลโหวต: ${escapeHtml(activity.title)}</h3>
              <span class="resp-count-pill">โหวตทั้งหมด ${totalVotes} คน</span>
            </div>
            <div class="export-actions-bar">
              <button type="button" class="ui-btn ui-btn-success ui-btn-sm" onclick="exportCurrentResponsesToCSV()">${uiIcon('download')}<span>ส่งออก CSV</span></button>
              ${renderActionMenu({
                label: 'ตัวเลือกผลโหวต',
                buttonText: 'ตัวเลือก',
                items: [
                  { label: 'คัดลอกไป Google Sheets', onClick: 'copyCurrentResponsesToClipboard()' }
                ]
              })}
            </div>
          </div>

          ${participation.summaryHtml}

          <div class="admin-poll-results">

            ${(activity.pollOptions || []).map((opt, idx) => {
              const count = counts[idx] || 0;
              const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
              const optImg = (activity.pollOptionImages && activity.pollOptionImages[idx]) || '';
              return `
                <div style="margin-bottom:0.875rem;">
                  <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.875rem; font-weight: 400; margin-bottom:0.25rem; gap:0.5rem;">
                    <span style="display:flex; align-items:center; gap:0.5rem;">
                      ${optImg ? `<img src="${DE06.image(optImg)}" class="img-preview-thumb" loading="lazy" onclick="openImageModal(${DE06.arg(optImg)}, ${DE06.arg(opt)})" alt="ภาพประกอบ DE 06" role="button" tabindex="0">` : ''}
                      <span>${idx + 1}. ${escapeHtml(opt)}</span>
                    </span>
                    <span style="color:var(--ui-text-accent); white-space:nowrap;">${count} โหวต · ${pct}%</span>
                  </div>
                  <div class="poll-bar-track">
                    <div class="poll-bar-fill" style="width: ${pct}%;"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <h4 class="checkin-section-heading">รายชื่อนักศึกษาที่ร่วมโหวต ${votes.length} คน</h4>
          <div id="pollVotesContainer">
            <div class="data-table-container">
              <table class="data-table" id="responseTable">
                <thead><tr><th>รหัสนักศึกษา</th><th>ชื่อ-สกุล</th><th>ตัวเลือกที่โหวต</th><th>เวลา</th></tr></thead>
                <tbody>
                  ${votes.length === 0 ? '<tr><td colspan="4" style="text-align:center; color:var(--ui-text-muted);">ยังไม่มีผู้โหวต</td></tr>' :
                    votes.map(v => `
                      <tr>
                        <td><b>${escapeHtml(v.studentId || '-')}</b></td>
                        <td>${escapeHtml(v.studentName || '-')}</td>
                        <td><span style="background:#f1f5f9; padding:0.25rem 0.5rem; border-radius:0.375rem; font-weight: 400;">${escapeHtml(v.optionText || '')}</span></td>
                        <td style="color:#64748b; font-size:0.75rem;">${escapeHtml(v.votedAt || '-')}</td>
                      </tr>
                    `).join('')
                  }
                </tbody>
              </table>
            </div>
          </div>

          ${participation.trackerHtml}
        `;
        DE06.paginate(document.getElementById('pollVotesContainer'));
        renderParticipationTable();
      }
      // 2. COMMENT RESPONSES
      else if (activity.type === 'comment') {
        const comments = [];
        const [commentsRes, fbRes, studentsList] = await Promise.all([
          DE06.allDocuments(db.collection('comments').where('activityId', '==', actId).orderBy('createdAt', 'desc'), 200, true).catch(errC => {
            console.warn('Comments collection read notice:', errC.message);
            return null;
          }),
          DE06.allDocuments(db.collection('dynamic_submissions').where('activityId', '==', actId)).catch(errFb => {
            console.warn('Comments dynamic_submissions notice:', errFb.message);
            return null;
          }),
          loadStudentsRoster()
        ]);
        if (generation !== responsesGeneration || !isAdminAuthenticated || adminId !== currentAdminId || document.getElementById('responseActivitySelect').value !== actId) return;
        if (commentsRes) commentsRes.forEach(doc => comments.push({ docId: doc.id, sourceColl: 'comments', ...doc.data() }));
        if (fbRes) {
          fbRes.forEach(doc => {
            const d = doc.data();
            if ((d.formType === 'comment' || d.type === 'comment') && !comments.some(c => c.docId === doc.id)) {
              comments.push({ docId: doc.id, sourceColl: 'dynamic_submissions', ...d });
            }
          });
        }

        const participation = initParticipationSummary({
          students: studentsList,
          doneRecords: comments.map(c => ({ studentId: c.studentId, studentName: c.studentName, time: c.formattedTime || c.createdAt || '' })),
          doneLabel: 'แสดงความเห็นแล้ว',
          pendingLabel: 'ยังไม่แสดงความเห็น'
        });

        currentLoadedResponses = {
          type: 'comment',
          activityTitle: activity.title,
          data: comments.map(c => [c.studentId || '', c.studentName || '', c.message || '', c.imageUrl || '', c.formattedTime || c.createdAt || '']),
          headers: ['รหัสนักศึกษา', 'ชื่อ-สกุล', 'ข้อความความคิดเห็น', 'ลิงก์รูปภาพแนบ', 'วัน-เวลา']
        };

        content.innerHTML = `
          <div class="resp-dash-header">
            <div class="resp-dash-title">
              <h3>${escapeHtml(activity.title || 'กระดานความคิดเห็น')}</h3>
              <span class="resp-count-pill">${comments.length} ข้อความ</span>
            </div>
            <div class="export-actions-bar">
              <button type="button" class="ui-btn ui-btn-success ui-btn-sm" onclick="exportCurrentResponsesToCSV()">${uiIcon('download')}<span>ส่งออก CSV</span></button>
              ${renderActionMenu({
                label: 'ตัวเลือกความคิดเห็น',
                buttonText: 'ตัวเลือก',
                items: [
                  { label: 'คัดลอกไป Google Sheets', onClick: 'copyCurrentResponsesToClipboard()' }
                ]
              })}
            </div>
          </div>

          ${participation.summaryHtml}

          <div id="commentsListContainer" style="display:flex; flex-direction:column; gap:0.75rem;">
            ${comments.length === 0 ? '<div class="admin-empty-state">ยังไม่มีความคิดเห็น</div>' :
              comments.map(c => `
                <div class="admin-comment-card">
                  <div class="admin-comment-head">
                    <div>
                      <span class="admin-table-primary" style="font-size:0.9375rem;">${escapeHtml(c.studentName || 'นักศึกษา')}</span>
                      ${c.studentId ? `<span class="admin-muted-text" style="margin-left:0.5rem;">· ${escapeHtml(c.studentId)}</span>` : ''}
                    </div>
                    <div style="display:flex; align-items:center; gap:0.5rem;">
                      <span class="admin-muted-text">${escapeHtml(c.formattedTime || c.createdAt || '')}</span>
                      <button type="button" class="ui-icon-btn ui-icon-btn-danger" onclick="adminDeleteComment(${DE06.arg(c.docId)})" aria-label="ลบข้อความ" title="ลบข้อความ">${uiIcon('trash')}</button>
                    </div>
                  </div>
                  <div class="admin-comment-body">
                    ${escapeHtml(c.message || '')}
                  </div>
                  ${c.imageUrl ? `
                    <div style="margin-top:0.625rem;">
                      <img src="${DE06.image(c.imageUrl)}" class="admin-comment-thumb" loading="lazy" onclick="openImageModal(${DE06.arg(c.imageUrl)}, ${DE06.arg("รูปแนบจาก: " + c.studentName)})" alt="ภาพประกอบ DE 06" role="button" tabindex="0">
                    </div>
                  ` : ''}
                </div>
              `).join('')
            }
          </div>

          ${participation.trackerHtml}
        `;
        DE06.paginate(document.getElementById('commentsListContainer'));
        renderParticipationTable();
      }
      // 3. FORM RESPONSES
      else if (activity.type === 'form' || activity.type === 'product') {
        const [subSnap, studentsList] = await Promise.all([
          DE06.allDocuments(db.collection('dynamic_submissions').where('activityId', '==', actId)),
          loadStudentsRoster()
        ]);
        if (generation !== responsesGeneration || !isAdminAuthenticated || adminId !== currentAdminId || document.getElementById('responseActivitySelect').value !== actId) return;
        const subs = [];
        subSnap.forEach(doc => {
          const data = doc.data() || {};
          if (data.formType === 'push_subscription' || data.formType === 'reg_counter') return;
          subs.push({ docId: doc.id, ...data });
        });

        const isProduct = activity.type === 'product';
        const participation = initParticipationSummary({
          students: studentsList,
          doneRecords: subs.map(s => ({ studentId: s.studentId, studentName: s.studentName, time: s.submittedAt || '' })),
          doneLabel: isProduct ? 'สั่งซื้อแล้ว' : 'ทำแล้ว',
          pendingLabel: isProduct ? 'ยังไม่สั่งซื้อ' : 'ยังไม่ทำ'
        });

        const productLabels = ['แบบสินค้า', 'สี', 'ไซส์', 'จำนวน', 'ราคาต่อชิ้น', 'ยอดสั่งซื้อ', 'สถานะ'];
        const formQuestions = isProduct
          ? []
          : (activity.formQuestions || []).map((q, idx) => DE06.form.normalizeQuestion(q, idx)).filter(q => q.type !== 'section');
        const questionLabels = isProduct ? [...productLabels, 'สลิปชำระเงิน'] : formQuestions.map(q => q.label || '');
        const headers = ['รหัสนักศึกษา', 'ชื่อ-สกุล', ...questionLabels, 'วัน-เวลาที่ส่ง'];

        currentLoadedResponses = {
          type: isProduct ? 'product' : 'form',
          activityTitle: activity.title,
          data: subs.map(s => {
            const row = [s.studentId || '', s.studentName || ''];
            if (isProduct) {
              productLabels.forEach(label => {
                if (label === 'สถานะ') {
                  row.push((s.formData && s.formData['สถานะ']) || (s.status === 'paid' ? 'แนบสลิปแล้ว' : 'รอดำเนินการ'));
                } else {
                  row.push(s.formData ? (s.formData[label] || '-') : '-');
                }
              });
              const pSlips = Array.isArray(s.slips) && s.slips.length ? s.slips : (s.slipImageUrl || s.slipFileUrl ? [{ imageUrl: s.slipImageUrl || s.slipFileUrl, fileUrl: s.slipFileUrl || s.slipImageUrl }] : []);
              row.push(pSlips.length ? ('แนบแล้ว ' + pSlips.length + ' ใบ') : 'ยังไม่แนบ');
            } else {
              formQuestions.forEach(q => {
                const rawVal = extractFormSubmissionValue(s, q);
                const formatted = DE06.form.formatAnswer(q, rawVal);
                row.push(formatted || '-');
              });
            }
            row.push(s.submittedAt || '');
            return row;
          }),
          headers: headers
        };

        const statsHtml = isProduct ? '' : renderFormSummaryStats(formQuestions, subs);
        const tableRowsHtml = subs.length === 0
          ? `<tr><td colspan="${headers.length}" style="text-align:center; color:var(--ui-text-muted);">ยังไม่มีคำตอบ</td></tr>`
          : subs.map((s, rowIdx) => {
              const rowValues = currentLoadedResponses.data[rowIdx] || [];
              if (isProduct) {
                const pSlips = Array.isArray(s.slips) && s.slips.length ? s.slips : (s.slipImageUrl || s.slipFileUrl ? [{ imageUrl: s.slipImageUrl || s.slipFileUrl, fileUrl: s.slipFileUrl || s.slipImageUrl }] : []);
                const slipColIdx = 2 + productLabels.length;
                return `<tr>${rowValues.map((cell, idx) => {
                  if (idx === slipColIdx) {
                    if (!pSlips.length) return '<td>-</td>';
                    return `<td><div class="checkin-action-group">${pSlips.map((sl, si) => {
                      const src = sl.imageUrl || sl.fileUrl || '';
                      return src ? `<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="openImageModal(${DE06.arg(src)}, ${DE06.arg('สลิปที่ ' + (si + 1) + ' - ' + (s.studentName || s.studentId || ''))})">${uiIcon('eye')}<span>ดูสลิป${pSlips.length > 1 ? ' ' + (si + 1) : ''}</span></button>` : '';
                    }).join('')}</div></td>`;
                  }
                  return `<td>${idx === 0 ? `<b>${escapeHtml(cell)}</b>` : escapeHtml(cell)}</td>`;
                }).join('')}</tr>`;
              }
              const qCellsHtml = formQuestions.map((q, qIdx) => {
                if (q.type === 'image_upload') {
                  const imgSrc = extractFormImageSrc(extractFormSubmissionValue(s, q));
                  if (imgSrc) {
                    return `<td><button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="openImageModal(${DE06.arg(imgSrc)}, ${DE06.arg(q.label + ' - ' + (s.studentName || s.studentId || ''))})">${uiIcon('eye')}<span>ดูรูป</span></button></td>`;
                  }
                  return '<td>-</td>';
                }
                return `<td>${escapeHtml(rowValues[qIdx + 2] || '-')}</td>`;
              }).join('');
              return `
                <tr>
                  <td><b>${escapeHtml(s.studentId || '')}</b></td>
                  <td>${escapeHtml(s.studentName || '')}</td>
                  ${qCellsHtml}
                  <td>${escapeHtml(s.submittedAt || '')}</td>
                </tr>
              `;
            }).join('');

        content.innerHTML = `
          <div class="resp-dash-header">
            <div class="resp-dash-title">
              <h3>${isProduct ? 'รายการสั่งซื้อ' : 'การตอบรับแบบฟอร์ม'}</h3>
              <span class="resp-count-pill">${subs.length} รายการ</span>
            </div>
            <div class="export-actions-bar">
              <button type="button" class="ui-btn ui-btn-success ui-btn-sm" onclick="exportCurrentResponsesToCSV()">${uiIcon('download')}<span>ส่งออก CSV</span></button>
              ${renderActionMenu({
                label: 'ตัวเลือกแบบฟอร์ม',
                buttonText: 'ตัวเลือก',
                items: [
                  { label: 'คัดลอกไป Google Sheets', onClick: 'copyCurrentResponsesToClipboard()' }
                ]
              })}
            </div>
          </div>

          ${participation.summaryHtml}

          ${statsHtml}

          <div id="formSubsContainer">
            <div class="data-table-container">
              <table class="data-table">
                <thead>
                  <tr>
                    ${headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}
                  </tr>
                </thead>
                <tbody>
                  ${tableRowsHtml}
                </tbody>
              </table>
            </div>
          </div>

          ${participation.trackerHtml}
        `;
        DE06.paginate(document.getElementById('formSubsContainer'));
        renderParticipationTable();
      }
      // 4. CHECKIN RESPONSES
      else if (activity.type === 'checkin') {
        const [primaryRes, fallbackRes, studentsRes] = await Promise.allSettled([
          DE06.allDocuments(db.collection('checkins').where('activityId', '==', actId)),
          DE06.allDocuments(db.collection('dynamic_submissions').where('activityId', '==', actId)),
          loadStudentsRoster()
        ]);
        if (generation !== responsesGeneration || !isAdminAuthenticated || adminId !== currentAdminId || document.getElementById('responseActivitySelect').value !== actId) return;

        if (primaryRes.status === 'rejected' && !isPermissionError(primaryRes.reason)) {
          console.warn('Checkins collection read notice:', primaryRes.reason.message);
        }
        if (fallbackRes.status === 'rejected' && !isPermissionError(fallbackRes.reason)) {
          console.warn('Checkins dynamic_submissions notice:', fallbackRes.reason.message);
        }
        if (primaryRes.status === 'rejected' && fallbackRes.status === 'rejected') {
          throw (isPermissionError(primaryRes.reason) ? fallbackRes.reason : primaryRes.reason);
        }

        const studentsList = studentsRes.status === 'fulfilled' && Array.isArray(studentsRes.value) ? studentsRes.value : [];
        const studentNameMap = {};
        studentsList.forEach(s => { studentNameMap[s.studentId] = s.name; });

        const checkinsList = [];
        const checkinByStudent = new Map();
        const addCheckinDoc = doc => {
          const d = doc.data() || {};
          const sid = String(d.studentId || doc.id.replace(actId + '_', ''));
          if (checkinByStudent.has(sid)) return;
          const record = {
            docId: doc.id,
            ...d,
            studentId: sid,
            studentName: String(d.studentName || studentNameMap[sid] || '')
          };
          checkinsList.push(record);
          checkinByStudent.set(sid, record);
        };
        if (primaryRes.status === 'fulfilled' && primaryRes.value) {
          primaryRes.value.forEach(addCheckinDoc);
        }
        if (fallbackRes.status === 'fulfilled' && fallbackRes.value) {
          fallbackRes.value.forEach(doc => {
            const d = doc.data() || {};
            if (d.formType !== 'checkin') return;
            addCheckinDoc(doc);
          });
        }

        checkinsList.sort((a, b) => {
          const timeA = a.timestamp && typeof a.timestamp.toMillis === 'function' ? a.timestamp.toMillis() : 0;
          const timeB = b.timestamp && typeof b.timestamp.toMillis === 'function' ? b.timestamp.toMillis() : 0;
          if (timeB !== timeA) return timeB - timeA;
          return a.studentId.localeCompare(b.studentId);
        });

        const absentList = studentsList.filter(s => !checkinByStudent.has(s.studentId));
        const ontimeCount = checkinsList.filter(r => r.status !== 'late').length;
        const lateCount = checkinsList.filter(r => r.status === 'late').length;
        const absentCount = absentList.length;
        const totalCount = checkinsList.length + absentCount;

        const rosterById = new Map();
        studentsList.forEach(s => rosterById.set(s.studentId, s));
        checkinsList.forEach(r => {
          if (!rosterById.has(r.studentId)) {
            rosterById.set(r.studentId, { studentId: r.studentId, name: r.studentName || '' });
          }
        });
        const sortedRoster = Array.from(rosterById.values()).sort((a, b) => a.studentId.localeCompare(b.studentId));

        currentLoadedResponses = {
          type: 'checkin',
          activityTitle: activity.title,
          headers: ['รหัสนักศึกษา', 'ชื่อ', 'สถานะ', 'เวลา', 'ระยะ ม.', 'ความแม่นยำ ม.', 'Lat', 'Lng', 'วิธีเช็คชื่อ'],
          data: sortedRoster.map(student => {
            const rec = checkinByStudent.get(student.studentId);
            if (!rec) {
              return [student.studentId, student.name, 'ขาด', '', '', '', '', '', ''];
            }
            return [
              rec.studentId,
              rec.studentName || student.name || '',
              rec.status === 'late' ? 'มาสาย' : 'ตรงเวลา',
              rec.checkedAt || '',
              rec.distance != null && rec.distance !== '' ? rec.distance : '',
              rec.accuracy != null && rec.accuracy !== '' ? rec.accuracy : '',
              rec.lat != null && rec.lat !== '' ? rec.lat : '',
              rec.lng != null && rec.lng !== '' ? rec.lng : '',
              rec.isManual ? 'แอดมินเช็คให้' : 'พื้นที่'
            ];
          })
        };

        currentCheckinView = {
          actId,
          activityTitle: activity.title || 'เช็คชื่อ',
          checkins: checkinsList,
          absent: absentList,
          search: ''
        };

        const checkedRowsHtml = checkinsList.length === 0
          ? '<tr><td colspan="8" style="text-align:center; color:#64748b; padding:1.5rem;">ยังไม่มีนักศึกษาเช็คชื่อ</td></tr>'
          : checkinsList.map(rec => {
              const statusHtml = rec.status === 'late'
                ? '<span class="checkin-badge checkin-badge-late">มาสาย</span>'
                : '<span class="checkin-badge checkin-badge-ontime">ตรงเวลา</span>';
              const methodHtml = rec.isManual
                ? '<span class="checkin-badge checkin-badge-manual">แอดมินเช็คให้</span>'
                : '<span class="checkin-badge checkin-badge-geo">พื้นที่</span>';
              const distText = rec.distance != null && rec.distance !== '' ? escapeHtml(String(rec.distance)) : '-';
              const accText = rec.accuracy != null && rec.accuracy !== '' ? escapeHtml(String(rec.accuracy)) : '-';
              const coords = hasValidCheckinCoords(rec.lat, rec.lng);
              const photoBtn = !rec.isManual
                ? `<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="viewCheckinPhoto(${DE06.arg(actId)}, ${DE06.arg(rec.studentId)}, ${DE06.arg(rec.studentName)})">${uiIcon('eye')}<span>ดูรูป</span></button>`
                : '';
              const mapBtn = coords
                ? `<a class="ui-btn ui-btn-secondary ui-btn-sm checkin-action-link" href="https://www.google.com/maps?q=${encodeURIComponent(coords.lat + ',' + coords.lng)}" target="_blank" rel="noopener noreferrer">${uiIcon('mapPin')}<span>แผนที่</span></a>`
                : '';
              const cancelBtn = `<button type="button" class="ui-btn ui-btn-danger-soft ui-btn-sm" onclick="cancelStudentCheckin(${DE06.arg(actId)}, ${DE06.arg(rec.studentId)}, ${DE06.arg(rec.docId)}, ${DE06.arg(rec.deviceId || '')}, ${DE06.arg(rec.studentName)})">${uiIcon('x')}<span>ยกเลิก</span></button>`;
              return `
                <tr>
                  <td><b>${escapeHtml(rec.studentId)}</b></td>
                  <td>${escapeHtml(rec.studentName || '-')}</td>
                  <td style="color:#64748b; white-space:nowrap;">${escapeHtml(rec.checkedAt || '-')}</td>
                  <td>${statusHtml}</td>
                  <td>${distText}</td>
                  <td>${accText}</td>
                  <td>${methodHtml}</td>
                  <td><div class="checkin-action-group">${photoBtn}${mapBtn}${cancelBtn}</div></td>
                </tr>
              `;
            }).join('');

        content.innerHTML = `
          <div class="resp-dash-header">
            <div class="resp-dash-title">
              <h3>${escapeHtml(activity.title || 'สรุปการเช็คชื่อ')}</h3>
              <span class="resp-count-pill">${checkinsList.length} / ${totalCount} คน</span>
            </div>
            <div class="export-actions-bar">
              <button type="button" class="ui-btn ui-btn-success ui-btn-sm" onclick="exportCurrentResponsesToCSV()">${uiIcon('download')}<span>ส่งออก CSV</span></button>
              ${renderActionMenu({
                label: 'ตัวเลือกเช็คชื่อ',
                buttonText: 'ตัวเลือก',
                items: [
                  { label: 'คัดลอกไป Google Sheets', onClick: 'copyCurrentResponsesToClipboard()' }
                ]
              })}
            </div>
          </div>

          <div class="checkin-summary-grid">
            ${renderBentoKpiCard({ tone: 'is-ontime', label: 'ตรงเวลา', value: ontimeCount, unit: 'คน', iconKey: 'check' })}
            ${renderBentoKpiCard({ tone: 'is-late', label: 'มาสาย', value: lateCount, unit: 'คน', iconKey: 'clock' })}
            ${renderBentoKpiCard({ tone: 'is-absent', label: 'ขาด', value: absentCount, unit: 'คน', iconKey: 'alert' })}
            ${renderBentoKpiCard({ tone: 'is-total', label: 'ทั้งหมด', value: totalCount, unit: 'คน', iconKey: 'users', progressPct: totalCount > 0 ? Math.round((checkinsList.length / totalCount) * 100) : 0 })}
          </div>

          <h4 class="checkin-section-heading">เช็คชื่อแล้ว ${checkinsList.length} คน</h4>
          <div id="checkinCheckedContainer">
            <div class="data-table-container">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>รหัสนักศึกษา</th>
                    <th>ชื่อ</th>
                    <th>เวลา</th>
                    <th>สถานะ</th>
                    <th>ระยะ ม.</th>
                    <th>ความแม่นยำ ม.</th>
                    <th>วิธีเช็คชื่อ</th>
                    <th>จัดการ</th>
                  </tr>
                </thead>
                <tbody>${checkedRowsHtml}</tbody>
              </table>
            </div>
          </div>

          <h4 class="checkin-section-heading">ยังไม่เช็คชื่อ ${absentCount} คน</h4>
          <div class="checkin-search-row">
            <input type="text" id="checkinAbsentSearch" aria-label="ค้นหานักศึกษาที่ยังไม่เช็คชื่อ" placeholder="ค้นหารหัสนักศึกษาหรือชื่อ..." oninput="filterCheckinAbsentList(this.value)">
          </div>
          <div id="checkinAbsentContainer"></div>
        `;
        DE06.paginate(document.getElementById('checkinCheckedContainer'));
        renderCheckinAbsentTable();
      }
      // 5. REGISTRATION RESPONSES
      else if (activity.type === 'registration') {
        const [subRes, studentsRes] = await Promise.allSettled([
          DE06.allDocuments(db.collection('dynamic_submissions').where('activityId', '==', actId)),
          loadStudentsRoster()
        ]);
        if (generation !== responsesGeneration || !isAdminAuthenticated || adminId !== currentAdminId || document.getElementById('responseActivitySelect').value !== actId) return;
        if (subRes.status === 'rejected') throw subRes.reason;

        const regStudentsList = studentsRes.status === 'fulfilled' && Array.isArray(studentsRes.value) ? studentsRes.value : [];
        const studentNameMap = {};
        regStudentsList.forEach(s => { studentNameMap[s.studentId] = s.name; });

        const regList = [];
        const seenStudents = new Set();
        let counterNextNumber = null;
        if (subRes.value) {
          subRes.value.forEach(doc => {
            const d = doc.data() || {};
            if (d.formType === 'reg_counter') {
              const n = Number(d.nextNumber);
              if (Number.isFinite(n)) counterNextNumber = n;
              return;
            }
            if (d.formType !== 'registration') return;
            const sid = String(d.studentId || '');
            if (!sid || seenStudents.has(sid)) return;
            seenStudents.add(sid);
            regList.push({
              docId: doc.id,
              ...d,
              studentId: sid,
              studentName: String(d.studentName || studentNameMap[sid] || ''),
              regCode: String(d.regCode || DE06.registration.formatCode(activity, d.regNumber) || '')
            });
          });
        }

        regList.sort((a, b) => {
          const numA = Number(a.regNumber);
          const numB = Number(b.regNumber);
          if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) return numA - numB;
          return a.studentId.localeCompare(b.studentId);
        });

        const startNum = Number.isInteger(Number(activity.regStartNum)) && Number(activity.regStartNum) >= 0 ? Number(activity.regStartNum) : 1;
        const endNum = Number.isInteger(Number(activity.regEndNum)) && Number(activity.regEndNum) >= startNum ? Number(activity.regEndNum) : (startNum + 99);
        const totalSeats = endNum - startNum + 1;
        const regCount = regList.length;
        const checkedInCount = regList.filter(r => r.checkedIn).length;
        const notCheckedInCount = regCount - checkedInCount;
        const nextNum = Number.isFinite(counterNextNumber) ? Math.max(startNum, counterNextNumber) : (startNum + regCount);
        const remainingSeats = Math.max(0, Math.min(totalSeats, endNum - nextNum + 1));

        currentLoadedResponses = {
          type: 'registration',
          activityTitle: activity.title,
          headers: ['เลขลงทะเบียน', 'รหัสนักศึกษา', 'ชื่อ', 'เวลาลงทะเบียน', 'สถานะเช็คอิน', 'เวลาเช็คอิน', 'วิธีเช็คอิน', 'กลุ่ม'],
          data: regList.map(rec => [
            rec.regCode,
            rec.studentId,
            rec.studentName || '',
            rec.registeredAt || '',
            rec.checkedIn ? 'เช็คอินแล้ว' : 'ยังไม่เช็คอิน',
            rec.checkedIn ? (rec.checkedInAt || '') : '',
            rec.checkedIn ? (rec.checkedInBy === 'admin' ? 'แอดมินเช็คอิน' : 'ตนเอง') : '',
            rec.regGroup ? DE06.registration.groupLabel(rec.regGroup) : ''
          ])
        };

        const availRegGroups = DE06.registration.groups(activity).map(g => DE06.registration.sanitizeGroup(g));
        const unassignedGroupCount = regList.filter(r => !r.regGroup || (!r.regGroup.name && !r.regGroup.shape)).length;

        currentRegView = {
          actId,
          activityTitle: activity.title || 'ลงทะเบียน',
          groupDisplay: activity.regGroupDisplay || 'both',
          groups: availRegGroups,
          list: regList,
          search: ''
        };

        const regParticipation = initParticipationSummary({
          students: regStudentsList,
          doneRecords: regList.map(r => ({ studentId: r.studentId, studentName: r.studentName, time: r.registeredAt || '' })),
          doneLabel: 'ลงทะเบียนแล้ว',
          pendingLabel: 'ยังไม่ลงทะเบียน',
          defaultTab: 'pending'
        });

        const seatOccupancyPct = totalSeats > 0 ? Math.round(((totalSeats - remainingSeats) / totalSeats) * 100) : 0;
        content.innerHTML = `
          <div class="resp-dash-header">
            <div class="resp-dash-title">
              <h3>รายชื่อผู้ลงทะเบียน</h3>
              <span class="resp-count-pill">${regCount} คน</span>
            </div>
            <div class="export-actions-bar">
              <button type="button" id="btnRegRandomizeUnassigned" class="${unassignedGroupCount > 0 && availRegGroups.length > 0 ? 'ui-btn ui-btn-primary ui-btn-sm' : 'ui-btn ui-btn-secondary ui-btn-sm'}" onclick="adminRegRandomizeUnassigned(${DE06.arg(actId)}, false)" ${availRegGroups.length > 0 && unassignedGroupCount === 0 ? 'disabled' : ''}>${uiIcon('shuffle')}<span>สุ่มกลุ่มให้คนที่ยังไม่มีกลุ่ม ${unassignedGroupCount} คน</span></button>
              ${renderActionMenu({
                id: 'regActionsMenuBtn',
                label: 'ตัวเลือกการลงทะเบียน',
                buttonText: 'ตัวเลือก',
                items: [
                  { label: 'ส่งออก CSV', onClick: 'exportCurrentResponsesToCSV()' },
                  { label: 'คัดลอกไป Google Sheets', onClick: 'copyCurrentResponsesToClipboard()' },
                  ...(regCount > 0 ? [
                    { divider: true },
                    { id: 'btnRegRandomizeAll', label: `สุ่มกลุ่มใหม่ทั้งหมด ${regCount} คน`, onClick: `adminRegRandomizeUnassigned(${DE06.arg(actId)}, true)` }
                  ] : [])
                ]
              })}
            </div>
          </div>

          <div class="checkin-summary-grid">
            ${renderBentoKpiCard({ tone: 'is-total', label: 'ลงทะเบียนแล้ว', value: regCount, unit: 'คน', iconKey: 'ticket' })}
            ${renderBentoKpiCard({ tone: 'is-ontime', label: 'เช็คอินแล้ว', value: checkedInCount, unit: 'คน', iconKey: 'check' })}
            ${renderBentoKpiCard({ tone: 'is-late', label: 'ยังไม่เช็คอิน', value: notCheckedInCount, unit: 'คน', iconKey: 'clock' })}
            ${renderBentoKpiCard({ tone: remainingSeats === 0 ? 'is-absent' : 'is-total', label: 'ที่นั่งคงเหลือ', value: remainingSeats, unit: `/ ${totalSeats}`, iconKey: 'seat', progressPct: seatOccupancyPct })}
          </div>

          <h4 class="checkin-section-heading">รายชื่อผู้ลงทะเบียน ${regCount} คน</h4>
          <div class="checkin-search-row">
            <input type="text" id="regSearchInput" aria-label="ค้นหาผู้ลงทะเบียน" placeholder="ค้นหาเลขลงทะเบียน รหัส หรือชื่อ" oninput="filterRegistrationList(this.value)">
          </div>
          <div id="regListContainer"></div>

          ${regParticipation.trackerHtml}
        `;
        renderRegistrationTable();
        renderParticipationTable();
      } else {
        content.innerHTML = `
          <div style="background:#f8fafc; padding:1.25rem; border-radius:0.75rem; text-align:center; color:var(--text-muted);">
            กิจกรรมประเภท <b>${activity.type}</b> ไม่มีข้อมูลตอบรับ
          </div>
        `;
        DE06.paginate(content);
      }
      DE06.motion.reveal(content);
    } catch(err) {
      console.error(err);
      if (generation !== responsesGeneration || !isAdminAuthenticated) return;
      content.innerHTML = '<div class="msg-box msg-error">เกิดข้อผิดพลาดในการโหลดผล: ' + escapeHtml(err.message) + '</div>';
    }
  }

  let currentParticipationView = { doneLabel: 'ทำแล้ว', pendingLabel: 'ยังไม่ทำ', done: [], pending: [], tab: 'done', search: '' };
  let cachedStudentsRoster = null;
  let cachedStudentsRosterAt = 0;

  async function loadStudentsRoster(force) {
    if (!force && Array.isArray(cachedStudentsRoster) && (Date.now() - cachedStudentsRosterAt) < 300000) {
      return cachedStudentsRoster;
    }
    try {
      const snap = await DE06.allDocuments(db.collection('students'));
      const list = [];
      snap.forEach(doc => {
        const d = doc.data() || {};
        const sid = String(d.studentId || doc.id || '').trim();
        if (!sid) return;
        const sname = String(d.name || d.studentName || '').trim();
        allStudentsMap[sid] = sname;
        list.push({ studentId: sid, name: sname });
      });
      list.sort((a, b) => a.studentId.localeCompare(b.studentId));
      cachedStudentsRoster = list;
      cachedStudentsRosterAt = Date.now();
      return list;
    } catch (err) {
      console.warn('Students roster read notice:', err.message);
      return Array.isArray(cachedStudentsRoster) ? cachedStudentsRoster : [];
    }
  }

  function initParticipationSummary({ students, doneRecords, doneLabel, pendingLabel, defaultTab }) {
    const roster = Array.isArray(students) ? students : [];
    const nameMap = {};
    roster.forEach(s => { nameMap[s.studentId] = s.name || ''; });

    const doneMap = new Map();
    (doneRecords || []).forEach(rec => {
      const sid = String((rec && rec.studentId) || '').trim();
      if (!sid) return;
      const prev = doneMap.get(sid);
      const name = String((rec && rec.studentName) || nameMap[sid] || (prev && prev.name) || '').trim();
      const time = String((rec && rec.time) || (prev && prev.time) || '').trim();
      doneMap.set(sid, { studentId: sid, name, time });
    });

    const doneList = Array.from(doneMap.values()).sort((a, b) => a.studentId.localeCompare(b.studentId));
    const pendingList = roster.filter(s => !doneMap.has(s.studentId));
    const totalCount = doneList.length + pendingList.length;
    const pct = totalCount > 0 ? Math.round((doneList.length / totalCount) * 100) : 0;

    currentParticipationView = {
      doneLabel: doneLabel || 'ทำแล้ว',
      pendingLabel: pendingLabel || 'ยังไม่ทำ',
      done: doneList,
      pending: pendingList,
      tab: defaultTab === 'pending' ? 'pending' : 'done',
      search: ''
    };

    const summaryHtml = `
      <div class="checkin-summary-grid" id="participationSummaryGrid">
        ${renderBentoKpiCard({ tone: 'is-ontime', label: currentParticipationView.doneLabel, value: doneList.length, unit: 'คน', iconKey: 'check' })}
        ${renderBentoKpiCard({ tone: 'is-absent', label: currentParticipationView.pendingLabel, value: pendingList.length, unit: 'คน', iconKey: 'alert' })}
        ${renderBentoKpiCard({ tone: 'is-total', label: 'ทั้งหมด', value: totalCount, unit: 'คน', iconKey: 'users' })}
        ${renderBentoKpiCard({ tone: 'is-late', label: 'อัตราการทำ', value: pct + '%', iconKey: 'percent', progressPct: pct })}
      </div>
    `;

    const trackerHtml = `
      <div id="participationTrackerSection" style="margin-top:1.25rem;">
        <h4 class="checkin-section-heading">สรุปสถานะรายบุคคล</h4>
        <div class="size-filter-tabs" style="margin-bottom:0.75rem;">
          <button type="button" id="partTabDone" class="size-filter-tab ${currentParticipationView.tab === 'done' ? 'active' : ''}" onclick="switchParticipationTab('done')">${escapeHtml(currentParticipationView.doneLabel)} ${doneList.length} คน</button>
          <button type="button" id="partTabPending" class="size-filter-tab ${currentParticipationView.tab === 'pending' ? 'active' : ''}" onclick="switchParticipationTab('pending')">${escapeHtml(currentParticipationView.pendingLabel)} ${pendingList.length} คน</button>
        </div>
        <div class="checkin-search-row">
          <input type="text" id="participationSearchInput" aria-label="ค้นหารหัสนักศึกษาหรือชื่อในสรุปสถานะ" placeholder="ค้นหารหัสนักศึกษาหรือชื่อ..." oninput="filterParticipationList(this.value)">
        </div>
        <div id="participationTableContainer"></div>
      </div>
    `;

    return { summaryHtml, trackerHtml, doneCount: doneList.length, pendingCount: pendingList.length, totalCount, pct };
  }

  function switchParticipationTab(tab) {
    const wasDone = currentParticipationView.tab === 'done';
    currentParticipationView.tab = tab === 'pending' ? 'pending' : 'done';
    const doneBtn = document.getElementById('partTabDone');
    const pendingBtn = document.getElementById('partTabPending');
    if (doneBtn) doneBtn.classList.toggle('active', currentParticipationView.tab === 'done');
    if (pendingBtn) pendingBtn.classList.toggle('active', currentParticipationView.tab === 'pending');
    const showingDone = currentParticipationView.tab === 'done';
    if (wasDone !== showingDone) DE06.motion.slidePill(showingDone ? pendingBtn : doneBtn, showingDone ? doneBtn : pendingBtn);
    renderParticipationTable();
    if (wasDone !== showingDone) DE06.motion.once(document.getElementById('participationTableContainer'), showingDone ? 'ui-step-prev' : 'ui-step-next', 300);
  }

  function filterParticipationList(val) {
    currentParticipationView.search = val || '';
    renderParticipationTable();
  }

  function renderParticipationTable() {
    const container = document.getElementById('participationTableContainer');
    if (!container) return;
    const isDone = currentParticipationView.tab === 'done';
    const list = isDone ? (currentParticipationView.done || []) : (currentParticipationView.pending || []);
    const query = String(currentParticipationView.search || '').trim().toLowerCase();
    const filtered = list.filter(item => {
      if (!query) return true;
      return String(item.studentId || '').toLowerCase().includes(query) || String(item.name || '').toLowerCase().includes(query);
    });
    const badgeHtml = isDone
      ? `<span class="checkin-badge checkin-badge-ontime">${escapeHtml(currentParticipationView.doneLabel)}</span>`
      : `<span class="checkin-badge checkin-badge-absent">${escapeHtml(currentParticipationView.pendingLabel)}</span>`;
    const emptyMsg = query
      ? 'ไม่พบข้อมูล'
      : (isDone ? 'ยังไม่มีนักศึกษาที่ทำรายการนี้' : 'ครบทุกคนแล้ว');

    const rowsHtml = filtered.length === 0
      ? `<tr><td colspan="${isDone ? 4 : 3}" style="text-align:center; color:#64748b; padding:1.5rem;">${emptyMsg}</td></tr>`
      : filtered.map(item => `
          <tr>
            <td><b>${escapeHtml(item.studentId)}</b></td>
            <td>${escapeHtml(item.name || '-')}</td>
            <td>${badgeHtml}</td>
            ${isDone ? `<td style="color:#64748b; white-space:nowrap;">${escapeHtml(item.time || '-')}</td>` : ''}
          </tr>
        `).join('');

    container.innerHTML = `
      <div class="data-table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>รหัสนักศึกษา</th>
              <th>ชื่อ-สกุล</th>
              <th>สถานะ</th>
              ${isDone ? '<th>เวลา</th>' : ''}
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
    DE06.paginate(container);
  }

  let currentRegView = { actId: '', activityTitle: '', groups: [], list: [], search: '' };

  function renderRegistrationTable() {
    const container = document.getElementById('regListContainer');
    if (!container) return;
    const query = String(currentRegView.search || '').trim().toLowerCase();
    const filtered = (currentRegView.list || []).filter(rec => {
      if (!query) return true;
      return String(rec.regCode || '').toLowerCase().includes(query)
        || String(rec.studentId || '').toLowerCase().includes(query)
        || String(rec.studentName || '').toLowerCase().includes(query)
        || String((rec.regGroup && rec.regGroup.name) || '').toLowerCase().includes(query);
    });
    const actId = currentRegView.actId;
    const availGroups = Array.isArray(currentRegView.groups) ? currentRegView.groups : [];
    const showGroupIcons = currentRegView.groupDisplay !== 'text';
    const rowsHtml = filtered.length === 0
      ? '<tr><td colspan="8" style="text-align:center; color:#64748b; padding:1.5rem;">' + (query ? 'ไม่พบข้อมูล' : 'ยังไม่มีผู้ลงทะเบียน') + '</td></tr>'
      : filtered.map(rec => {
          const recIcon = showGroupIcons && rec.regGroup && (rec.regGroup.name || rec.regGroup.shape) ? DE06.registration.groupIcon(rec.regGroup, 18) : '';
          let groupCell = rec.regGroup && (rec.regGroup.name || rec.regGroup.shape)
            ? `<span class="reg-group-cell">${recIcon}<span>${escapeHtml(DE06.registration.groupLabel(rec.regGroup))}</span></span>`
            : '-';
          if (availGroups.length > 0) {
            const curMatchIdx = rec.regGroup ? availGroups.findIndex(g =>
              g.name === (rec.regGroup.name || '') && (!showGroupIcons || ((g.shape || 'heart') === (rec.regGroup.shape || 'heart') && g.color === (rec.regGroup.color || '#133e87')))
            ) : -1;
            const opts = `<option value="" ${curMatchIdx < 0 ? 'selected' : ''}>ยังไม่ระบุกลุ่ม</option>` +
              availGroups.map((g, gi) => `<option value="${gi}" ${curMatchIdx === gi ? 'selected' : ''}>${escapeHtml(DE06.registration.groupLabel(g, gi))}</option>`).join('');
            groupCell = `<div class="reg-group-cell">${recIcon}<select class="reg-group-select" aria-label="เปลี่ยนกลุ่มของ ${escapeHtml(rec.studentId)}" onchange="adminRegSetGroup(${DE06.arg(actId)}, ${DE06.arg(rec.studentId)}, ${DE06.arg(rec.docId)}, this.value, ${DE06.arg(rec.studentName)})">${opts}</select></div>`;
          }
          const statusHtml = rec.checkedIn
            ? '<span class="checkin-badge checkin-badge-ontime">เช็คอินแล้ว</span>'
            : '<span class="checkin-badge checkin-badge-late">ยังไม่เช็คอิน</span>';
          const methodHtml = !rec.checkedIn
            ? '-'
            : (rec.checkedInBy === 'admin'
                ? '<span class="checkin-badge checkin-badge-manual">แอดมินเช็คอิน</span>'
                : '<span class="checkin-badge checkin-badge-geo">ตนเอง' + (rec.checkinDistance != null ? ' · ' + escapeHtml(String(rec.checkinDistance)) + ' ม.' : '') + '</span>');
          const ciTimeHtml = rec.checkedIn
            ? `<div style="color:#64748b; white-space:nowrap;">${escapeHtml(rec.checkedInAt || '-')}</div><div style="margin-top:0.25rem;">${methodHtml}</div>`
            : '-';
          const toggleBtn = rec.checkedIn
            ? `<button type="button" class="ui-btn ui-btn-warning ui-btn-sm" onclick="adminRegCheckinToggle(${DE06.arg(actId)}, ${DE06.arg(rec.studentId)}, ${DE06.arg(rec.docId)}, false, ${DE06.arg(rec.studentName)})">${uiIcon('undo')}<span>ยกเลิกเช็คอิน</span></button>`
            : `<button type="button" class="ui-btn ui-btn-success ui-btn-sm" onclick="adminRegCheckinToggle(${DE06.arg(actId)}, ${DE06.arg(rec.studentId)}, ${DE06.arg(rec.docId)}, true, ${DE06.arg(rec.studentName)})">${uiIcon('check')}<span>เช็คอิน</span></button>`;
          const delBtn = `<button type="button" class="ui-btn ui-btn-danger-soft ui-btn-sm" onclick="adminRegDelete(${DE06.arg(actId)}, ${DE06.arg(rec.studentId)}, ${DE06.arg(rec.docId)}, ${DE06.arg(rec.studentName)})">${uiIcon('trash')}<span>ลบ</span></button>`;
          return `
            <tr>
              <td><span class="checkin-badge checkin-badge-geo">${escapeHtml(rec.regCode || '-')}</span></td>
              <td>${groupCell}</td>
              <td><b>${escapeHtml(rec.studentId)}</b></td>
              <td>${escapeHtml(rec.studentName || '-')}</td>
              <td style="color:#64748b; white-space:nowrap;">${escapeHtml(rec.registeredAt || '-')}</td>
              <td>${statusHtml}</td>
              <td>${ciTimeHtml}</td>
              <td><div class="checkin-action-group">${toggleBtn}${delBtn}</div></td>
            </tr>
          `;
        }).join('');

    container.innerHTML = `
      <div class="data-table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>เลขลงทะเบียน</th>
              <th>กลุ่ม</th>
              <th>รหัสนักศึกษา</th>
              <th>ชื่อ</th>
              <th>เวลาลงทะเบียน</th>
              <th>สถานะเช็คอิน</th>
              <th>เวลาเช็คอิน</th>
              <th>จัดการ</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
    DE06.paginate(container);
  }

  function filterRegistrationList(val) {
    currentRegView.search = val || '';
    renderRegistrationTable();
  }

  async function adminRegRandomizeUnassigned(...args) {
    return runAdminWrite('adminRegRandomizeUnassigned', perform_adminRegRandomizeUnassigned, args, {
      key: p => String(p[0] || ''),
      invalidate: 'admin:responses:'
    });
  }
  async function perform_adminRegRandomizeUnassigned(actId, reshuffleAll) {
    if (!isAdminAuthenticated) return alert('กรุณาเข้าสู่ระบบก่อน');
    const activity = appActivities.find(a => a.id === actId);
    const groups = DE06.registration.groups(activity);
    if (!activity || !groups.length) {
      return showGlobalToast('กรุณาตั้งค่ากลุ่มและบันทึกก่อน', 'error');
    }
    try {
      const snap = await DE06.allDocuments(db.collection('dynamic_submissions').where('activityId', '==', actId));
      const groupCounts = {};
      groups.forEach((_, idx) => { groupCounts[String(idx)] = 0; });
      const targets = [];

      snap.forEach(doc => {
        const d = doc.data() || {};
        if (d.formType !== 'registration') return;
        const g = d.regGroup;
        if (reshuffleAll || !g || (!g.name && !g.shape)) {
          targets.push({ docId: doc.id, studentId: String(d.studentId || ''), regNumber: d.regNumber });
          return;
        }
        let matchIdx = groups.findIndex(cfg =>
          String(cfg.name || '').trim() === String(g.name || '').trim() &&
          (cfg.shape || 'heart') === (g.shape || 'heart') &&
          String(cfg.color || '').toLowerCase() === String(g.color || '').toLowerCase()
        );
        if (matchIdx < 0 && g.name) {
          matchIdx = groups.findIndex(cfg => String(cfg.name || '').trim() === String(g.name || '').trim());
        }
        if (matchIdx >= 0) groupCounts[String(matchIdx)] = (groupCounts[String(matchIdx)] || 0) + 1;
      });

      if (!targets.length) {
        showGlobalToast(reshuffleAll ? 'ยังไม่มีผู้ลงทะเบียน' : 'มีกลุ่มครบทุกคนแล้ว', 'success');
        await displaySelectedActivityResponses();
        return;
      }
      const confirmMsg = reshuffleAll
        ? 'สุ่มกลุ่มใหม่ทั้งหมด ' + targets.length + ' คนหรือไม่ กลุ่มเดิมจะถูกแทนที่ยกเว้นรหัสที่ล็อกไว้'
        : 'สุ่มกลุ่มผู้ที่ยังไม่มีกลุ่ม ' + targets.length + ' คนหรือไม่?';
      if (!confirm(confirmMsg)) return;

      // Shuffle order (Fisher-Yates) and process locked IDs first so balanced random stays fair
      for (let i = targets.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = targets[i]; targets[i] = targets[j]; targets[j] = tmp;
      }
      const lockedSet = new Set();
      groups.forEach(g => DE06.registration.parseLockedIds(g.lockedIds).forEach(id => lockedSet.add(id)));
      targets.sort((a, b) => (lockedSet.has(b.studentId) ? 1 : 0) - (lockedSet.has(a.studentId) ? 1 : 0));

      const randomAct = { ...activity, regGroupMode: 'random' };
      const updates = [];
      targets.forEach(rec => {
        const res = DE06.registration.assignGroup(randomAct, rec.regNumber, rec.studentId, groupCounts);
        if (!res || !res.group) return;
        groupCounts[String(res.index)] = (groupCounts[String(res.index)] || 0) + 1;
        updates.push({ docId: rec.docId, group: res.group });
      });

      const chunkSize = 400;
      for (let i = 0; i < updates.length; i += chunkSize) {
        const batch = db.batch();
        updates.slice(i, i + chunkSize).forEach(item => {
          batch.set(db.collection('dynamic_submissions').doc(item.docId), { regGroup: item.group }, { merge: true });
        });
        await batch.commit();
      }
      await db.collection('dynamic_submissions').doc('reg_counter_' + actId).set({ groupCounts }, { merge: true });
      await recordAuditLog(
        reshuffleAll ? 'สุ่มกลุ่มลงทะเบียนใหม่ทั้งหมด' : 'สุ่มกลุ่มลงทะเบียนย้อนหลัง',
        (reshuffleAll ? 'สุ่มกลุ่มใหม่ทั้งหมด ' : 'สุ่มกลุ่มให้ผู้ที่ยังไม่มีกลุ่ม ') + updates.length + ' คน กิจกรรม ' + (activity.title || actId)
      );
      showGlobalToast('สุ่มกลุ่ม ' + updates.length + ' คนสำเร็จ', 'success');
      DE06.invalidate('admin:responses:');
      await displaySelectedActivityResponses();
    } catch (err) {
      console.error(err);
      showGlobalToast('ไม่สามารถสุ่มกลุ่มได้: ' + err.message, 'error');
    }
  }

  async function adminRegSetGroup(...args) {
    return runAdminWrite('adminRegSetGroup', perform_adminRegSetGroup, args, {
      key: p => String(p[0] || '') + ':' + String(p[1] || ''),
      invalidate: 'admin:responses:'
    });
  }
  async function perform_adminRegSetGroup(actId, studentId, docId, groupIdxStr, studentName) {
    if (!isAdminAuthenticated) return alert('กรุณาเข้าสู่ระบบก่อน');
    const targetDocId = docId || ('reg_' + actId + '_' + studentId);
    const groups = Array.isArray(currentRegView.groups) ? currentRegView.groups : [];
    const idx = groupIdxStr === '' ? -1 : Number(groupIdxStr);
    const nextGroup = idx >= 0 && groups[idx] ? DE06.registration.sanitizeGroup(groups[idx]) : null;
    try {
      await db.collection('dynamic_submissions').doc(targetDocId).set({ regGroup: nextGroup }, { merge: true });
      await recordAuditLog(
        'เปลี่ยนกลุ่มลงทะเบียน',
        'กำหนดกลุ่ม ' + (nextGroup ? nextGroup.name : 'ไม่ระบุ') + ' ให้ ' + studentId + (studentName ? ' ' + studentName : '') + ' กิจกรรม ' + (currentRegView.activityTitle || actId)
      );
      showGlobalToast('อัปเดตกลุ่มสำเร็จ', 'success');
      DE06.invalidate('admin:responses:');
      await displaySelectedActivityResponses();
    } catch (err) {
      console.error(err);
      showGlobalToast('ไม่สามารถเปลี่ยนกลุ่มได้: ' + err.message, 'error');
    }
  }

  async function adminRegCheckinToggle(...args) {
    return runAdminWrite('adminRegCheckinToggle', perform_adminRegCheckinToggle, args, {
      key: p => String(p[0] || '') + ':' + String(p[1] || ''),
      invalidate: 'admin:responses:'
    });
  }
  async function perform_adminRegCheckinToggle(actId, studentId, docId, checkIn, studentName) {
    if (!isAdminAuthenticated) return alert('กรุณาเข้าสู่ระบบก่อน');
    const targetDocId = docId || ('reg_' + actId + '_' + studentId);
    if (!checkIn && !confirm('ยกเลิกเช็คอินของ ' + (studentName || studentId) + ' หรือไม่?')) return;
    try {
      const patch = checkIn
        ? {
            checkedIn: true,
            checkedInAt: new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }),
            checkedInBy: 'admin',
            checkinLat: null,
            checkinLng: null,
            checkinDistance: null
          }
        : {
            checkedIn: false,
            checkedInAt: '',
            checkedInBy: '',
            checkinLat: null,
            checkinLng: null,
            checkinDistance: null
          };
      await db.collection('dynamic_submissions').doc(targetDocId).set(patch, { merge: true });
      await recordAuditLog(
        checkIn ? 'เช็คอินลงทะเบียนด้วยแอดมิน' : 'ยกเลิกเช็คอินลงทะเบียน',
        (checkIn ? 'เช็คอิน ' : 'ยกเลิกเช็คอิน ') + studentId + (studentName ? ' ' + studentName : '') + ' กิจกรรม ' + (currentRegView.activityTitle || actId)
      );
      showGlobalToast(checkIn ? 'เช็คอินสำเร็จ' : 'ยกเลิกเช็คอินแล้ว', 'success');
      DE06.invalidate('admin:responses:');
      await displaySelectedActivityResponses();
    } catch (err) {
      console.error(err);
      showGlobalToast('ไม่สามารถอัปเดตสถานะเช็คอินได้: ' + err.message, 'error');
    }
  }

  async function adminRegDelete(...args) {
    return runAdminWrite('adminRegDelete', perform_adminRegDelete, args, {
      key: p => String(p[0] || '') + ':' + String(p[1] || ''),
      invalidate: 'admin:responses:'
    });
  }
  async function perform_adminRegDelete(actId, studentId, docId, studentName) {
    if (!isAdminAuthenticated) return alert('กรุณาเข้าสู่ระบบก่อน');
    if (!confirm('ลบข้อมูลลงทะเบียนของ ' + (studentName || studentId) + ' หรือไม่?')) return;
    try {
      const targetDocId = docId || ('reg_' + actId + '_' + studentId);
      await db.collection('dynamic_submissions').doc(targetDocId).delete();
      await recordAuditLog(
        'ลบข้อมูลลงทะเบียน',
        'ลบการลงทะเบียนของ ' + studentId + (studentName ? ' ' + studentName : '') + ' กิจกรรม ' + (currentRegView.activityTitle || actId)
      );
      showGlobalToast('ลบข้อมูลสำเร็จ', 'success');
      DE06.invalidate('admin:responses:');
      await displaySelectedActivityResponses();
    } catch (err) {
      console.error(err);
      showGlobalToast('ไม่สามารถลบข้อมูลลงทะเบียนได้: ' + err.message, 'error');
    }
  }

  function renderCheckinAbsentTable() {
    const container = document.getElementById('checkinAbsentContainer');
    if (!container) return;
    const query = String(currentCheckinView.search || '').trim().toLowerCase();
    const filtered = (currentCheckinView.absent || []).filter(s => {
      if (!query) return true;
      return String(s.studentId || '').toLowerCase().includes(query) || String(s.name || '').toLowerCase().includes(query);
    });
    const actId = currentCheckinView.actId;
    const rowsHtml = filtered.length === 0
      ? '<tr><td colspan="4" style="text-align:center; color:#64748b; padding:1.5rem;">' + (query ? 'ไม่พบข้อมูล' : 'เช็คชื่อครบทุกคนแล้ว') + '</td></tr>'
      : filtered.map(s => `
          <tr>
            <td><b>${escapeHtml(s.studentId)}</b></td>
            <td>${escapeHtml(s.name || '-')}</td>
            <td><span class="checkin-badge checkin-badge-absent">ขาด</span></td>
            <td>
              <div class="checkin-action-group">
                <button type="button" class="ui-btn ui-btn-success ui-btn-sm" onclick="manualCheckinStudent(${DE06.arg(actId)}, ${DE06.arg(s.studentId)}, ${DE06.arg(s.name)}, 'ontime')">${uiIcon('check')}<span>เช็คชื่อ ตรงเวลา</span></button>
                <button type="button" class="ui-btn ui-btn-warning ui-btn-sm" onclick="manualCheckinStudent(${DE06.arg(actId)}, ${DE06.arg(s.studentId)}, ${DE06.arg(s.name)}, 'late')">${uiIcon('alertCircle')}<span>เช็คชื่อ มาสาย</span></button>
              </div>
            </td>
          </tr>
        `).join('');

    container.innerHTML = `
      <div class="data-table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>รหัสนักศึกษา</th>
              <th>ชื่อ</th>
              <th>สถานะ</th>
              <th>จัดการ</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
    DE06.paginate(container);
  }

  function filterCheckinAbsentList(query) {
    currentCheckinView.search = String(query || '');
    renderCheckinAbsentTable();
  }

  async function viewCheckinPhoto(actId, studentId, studentName) {
    if (!isAdminAuthenticated) return;
    const lockKey = 'admin:checkinPhoto:' + actId + ':' + studentId;
    if (!DE06.lock(lockKey)) return;
    try {
      const docId = actId + '_' + studentId;
      let data = null;
      try {
        const snap = await db.collection('checkin_photos').doc(docId).get();
        if (!isAdminAuthenticated) return;
        if (snap.exists && snap.data() && snap.data().imageUrl) {
          data = snap.data();
        }
      } catch (errPrimary) {
        if (!isPermissionError(errPrimary)) {
          console.warn('Checkin photo primary read notice:', errPrimary.message);
        }
      }
      if (!data) {
        const fbSnap = await db.collection('dynamic_submissions').doc('checkin_photo_' + docId).get();
        if (!isAdminAuthenticated) return;
        if (fbSnap.exists && fbSnap.data() && fbSnap.data().imageUrl) {
          data = fbSnap.data();
        }
      }
      if (!data || !data.imageUrl) {
        showGlobalToast('ไม่พบรูปยืนยัน', 'error');
        return;
      }
      openImageModal(data.imageUrl, 'รูปยืนยันเช็คชื่อ ' + (studentName || studentId));
    } catch (err) {
      console.error(err);
      showGlobalToast('ไม่สามารถโหลดรูปยืนยันได้: ' + err.message, 'error');
    } finally {
      DE06.unlock(lockKey);
    }
  }

  async function runAdminWrite(name, fn, args, options) {
    let params = Array.from(args);
    if (params[0] && typeof params[0].preventDefault === 'function') {
      params[0].preventDefault();
      params = params.slice(1);
    }
    const identity = currentAdminId;
    if (!isAdminAuthenticated) return;
    if (!navigator.onLine) return alert('ไม่มีการเชื่อมต่ออินเทอร์เน็ต');
    const suffix = options && typeof options.key === 'function'
      ? options.key(params)
      : params.filter(a => typeof a === 'string').join(':');
    const lockKey = 'admin:write:' + name + ':' + identity + ':' + suffix;
    if (!DE06.lock(lockKey)) return;
    const invalidatePrefix = (options && options.invalidate) || 'admin:';
    try { return await fn(...params); } finally { DE06.unlock(lockKey); DE06.invalidate(invalidatePrefix); }
  }

  async function manualCheckinStudent(...args) {
    return runAdminWrite('manualCheckinStudent', perform_manualCheckinStudent, args, {
      key: p => String(p[0] || '') + ':' + String(p[1] || ''),
      invalidate: 'admin:responses:'
    });
  }
  async function perform_manualCheckinStudent(actId, studentId, studentName, status) {
    if (!isAdminAuthenticated) return alert('กรุณาเข้าสู่ระบบก่อน');
    try {
      const finalStatus = status === 'late' ? 'late' : 'ontime';
      const docId = actId + '_' + studentId;
      const act = appActivities.find(a => a.id === actId);
      const actTitle = act ? act.title : (currentCheckinView.activityTitle || '');
      const checkedAt = new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' });
      const record = {
        activityId: actId,
        activityTitle: actTitle,
        studentId: String(studentId),
        studentName: String(studentName || ''),
        status: finalStatus,
        lat: null,
        lng: null,
        accuracy: null,
        distance: null,
        deviceId: '',
        isManual: true,
        manualBy: currentAdminId,
        checkedAt: checkedAt,
        timestamp: firebase.firestore.FieldValue.serverTimestamp(),
        formType: 'checkin'
      };
      const writeManualInTx = async (collectionName, checkFormType) => {
        const docRef = db.collection(collectionName).doc(docId);
        await db.runTransaction(async transaction => {
          const snap = await transaction.get(docRef);
          if (snap.exists && (!checkFormType || (snap.data() && snap.data().formType === 'checkin'))) {
            throw new Error('already_checked_in');
          }
          transaction.set(docRef, record);
        });
      };
      try {
        await writeManualInTx('checkins', false);
      } catch (errPrimary) {
        if (errPrimary && errPrimary.message === 'already_checked_in') throw errPrimary;
        if (!isPermissionError(errPrimary)) throw errPrimary;
        await writeManualInTx('dynamic_submissions', true);
      }
      await recordAuditLog('เช็คชื่อด้วยแอดมิน', 'เช็คชื่อให้ ' + studentId + (studentName ? ' ' + studentName : '') + ' สถานะ ' + (finalStatus === 'late' ? 'มาสาย' : 'ตรงเวลา') + ' กิจกรรม ' + (actTitle || actId));
      showGlobalToast('เช็คชื่อสำเร็จ', 'success');
      DE06.invalidate('admin:responses:');
      await displaySelectedActivityResponses();
    } catch (err) {
      if (err && err.message === 'already_checked_in') {
        showGlobalToast('นักศึกษาคนนี้เช็คชื่อไปแล้ว', 'error');
        DE06.invalidate('admin:responses:');
        await displaySelectedActivityResponses();
        return;
      }
      console.error(err);
      showGlobalToast('ไม่สามารถบันทึกการเช็คชื่อได้: ' + err.message, 'error');
    }
  }

  async function cancelStudentCheckin(...args) {
    return runAdminWrite('cancelStudentCheckin', perform_cancelStudentCheckin, args, { invalidate: 'admin:responses:' });
  }
  async function perform_cancelStudentCheckin(actId, studentId, docId, deviceId, studentName) {
    if (!isAdminAuthenticated) return alert('กรุณาเข้าสู่ระบบก่อน');
    if (!confirm('ยกเลิกเช็คชื่อของ ' + (studentName || studentId) + ' หรือไม่?')) return;
    try {
      const targetDocId = docId || (actId + '_' + studentId);
      const swallowOptional = () => {};
      let deletedPrimary = false;
      let deletedFallback = false;
      const primaryTask = db.collection('checkins').doc(targetDocId).delete()
        .then(() => { deletedPrimary = true; })
        .catch(err => { if (!isPermissionError(err)) throw err; });
      const fallbackTask = db.collection('dynamic_submissions').doc(targetDocId).delete()
        .then(() => { deletedFallback = true; })
        .catch(err => { if (!isPermissionError(err)) throw err; });
      const auxDeletes = [
        db.collection('checkin_photos').doc(targetDocId).delete().catch(swallowOptional),
        db.collection('dynamic_submissions').doc('checkin_photo_' + targetDocId).delete().catch(swallowOptional)
      ];
      if (deviceId) {
        const devDocId = actId + '_' + deviceId;
        auxDeletes.push(
          db.collection('checkin_devices').doc(devDocId).delete().catch(swallowOptional),
          db.collection('dynamic_submissions').doc('checkin_device_' + devDocId).delete().catch(swallowOptional)
        );
      }
      await Promise.all([primaryTask, fallbackTask, ...auxDeletes]);
      if (!deletedPrimary && !deletedFallback) {
        throw new Error('ไม่มีสิทธิ์ลบข้อมูลเช็คชื่อ กรุณาตรวจสอบกฎ Firestore');
      }
      const actTitle = currentCheckinView.activityTitle || actId;
      await recordAuditLog('ยกเลิกเช็คชื่อ', 'ยกเลิกเช็คชื่อ ' + studentId + (studentName ? ' ' + studentName : '') + ' กิจกรรม ' + actTitle);
      showGlobalToast('ยกเลิกเช็คชื่อสำเร็จ', 'success');
      DE06.invalidate('admin:responses:');
      await displaySelectedActivityResponses();
    } catch (err) {
      console.error(err);
      showGlobalToast('ไม่สามารถยกเลิกการเช็คชื่อได้: ' + err.message, 'error');
    }
  }

  async function adminDeleteComment(...args) {
    return runAdminWrite('adminDeleteComment', perform_adminDeleteComment, args);
  }
  async function perform_adminDeleteComment(docId) {
    if (!isAdminAuthenticated) return alert('กรุณาเข้าสู่ระบบก่อน');
    if (!confirm('ลบความคิดเห็นนี้หรือไม่?')) return;
    try {
      try {
        await db.collection('comments').doc(docId).delete();
      } catch (errComm) {
        await db.collection('dynamic_submissions').doc(docId).delete();
      }
      alert('ลบความคิดเห็นสำเร็จ');
      displaySelectedActivityResponses();
    } catch(e) {
      alert('เกิดข้อผิดพลาด: ' + e.message);
    }
  }

  // =============================================
  //  EXPORT & CLIPBOARD ENGINES (Google Sheets & CSV)
  // =============================================
  function exportCurrentResponsesToCSV() {
    if (!currentLoadedResponses.data || currentLoadedResponses.data.length === 0) {
      return alert('ไม่มีข้อมูลสำหรับส่งออก');
    }
    const cleanFilename = (currentLoadedResponses.activityTitle || 'responses').replace(/[^a-zA-Z0-9_\u0E00-\u0E7F]/g, '_');
    exportArrayToCSV(cleanFilename + '.csv', currentLoadedResponses.headers, currentLoadedResponses.data);
  }

  function copyCurrentResponsesToClipboard() {
    if (!currentLoadedResponses.data || currentLoadedResponses.data.length === 0) {
      return alert('ไม่มีข้อมูลสำหรับคัดลอก');
    }
    copyDataToClipboard(currentLoadedResponses.headers, currentLoadedResponses.data);
  }

  function buildBookingExportRows() {
    const headers = ['รหัสนักศึกษา', 'ชื่อ-สกุล', 'รายการที่จอง', 'จำนวน ตัว', 'ยอดเงิน บาท', 'สถานะ', 'วัน-เวลาโอน', 'เบอร์โทร', 'อีเมล', 'ลิงก์สลิป', 'ยอดชำระที่บันทึก'];
    const rows = allBookingsList.map(b => {
      let slipUrlsCol = '';
      if (b.slipUrls && b.slipUrls.length > 0) {
        slipUrlsCol = b.slipUrls.join('\n');
      } else if (b.slipUrl) {
        slipUrlsCol = b.slipUrl;
      }

      let timeCol = b.transferDateTime || '-';
      if (b.slips && b.slips.length > 1) {
        timeCol = b.slips.map((s, idx) => `สลิป ${idx + 1}: ${s.transferDateTime || b.transferDateTime || '-'}`).join('\n');
      }

      return [
        b.studentId,
        b.name,
        b.summary,
        b.sizes ? b.sizes.totalQty : 1,
        b.totalPrice,
        b.status === 'paid' ? 'ชำระแล้ว' : 'รอชำระ',
        timeCol,
        b.phone,
        b.email,
        slipUrlsCol, b.paidAmount == null ? "" : b.paidAmount
      ];
    });
    return { headers, rows };
  }

  function exportBookingsToCSV() {
    if (!bookingsComplete) return alert('กรุณาโหลดข้อมูลให้ครบก่อนส่งออก');
    if (allBookingsList.length === 0) return alert('ไม่มีข้อมูลการจองสำหรับส่งออก');
    const { headers, rows } = buildBookingExportRows();
    exportArrayToCSV('DE06_Shirt_Bookings.csv', headers, rows);
  }

  function copyBookingsToClipboard() {
    if (!bookingsComplete) return alert('กรุณาโหลดข้อมูลให้ครบก่อนส่งออก');
    if (allBookingsList.length === 0) return alert('ไม่มีข้อมูลการจองสำหรับคัดลอก');
    const { headers, rows } = buildBookingExportRows();
    copyDataToClipboard(headers, rows);
  }

  function exportArrayToCSV(filename, headers, rows) {
    let csvContent = '\uFEFF';
    csvContent += headers.map(h => `"${(h||'').toString().replace(/"/g, '""')}"`).join(',') + '\r\n';

    rows.forEach(row => {
      csvContent += row.map(cell => `"${spreadsheetCell(cell).replace(/"/g, '""')}"`).join(',') + '\r\n';
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showGlobalToast('ดาวน์โหลด ' + filename + ' สำเร็จ', 'success');
  }

  function spreadsheetCell(value) {
    const text = String(value ?? '');
    return typeof value === 'string' && /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
  }

  function copyDataToClipboard(headers, rows) {
    let tsv = headers.join('\t') + '\n';
    rows.forEach(row => {
      tsv += row.map(c => {
        let str = spreadsheetCell(c).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        if (str.includes('\n') || str.includes('\t') || str.includes('"')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      }).join('\t') + '\n';
    });

    navigator.clipboard.writeText(tsv).then(() => {
      alert('คัดลอกข้อมูลแล้ว วางใน Google Sheets ได้ทันที');
    }).catch(err => {
      alert('คัดลอกล้มเหลว: ' + err.message);
    });
  }

  // =============================================
  //  Tab 4: Bookings Management & Size Breakdown
  // =============================================
  function extractBookingSizes(data) {
    if (data.details && typeof data.details === 'object') data = { ...data.details, otherNum: data.details.custom || 0, other: data.details.customText || '', ...data };
    let xs = parseInt(data.xs) || 0;
    let s = parseInt(data.s) || 0;
    let m = parseInt(data.m) || 0;
    let l = parseInt(data.l) || 0;
    let xl = parseInt(data.xl) || 0;
    let xxl = parseInt(data.xxl) || 0;
    let otherNum = parseInt(data.otherNum) || 0;
    let otherText = (data.other || '').toString().trim();

    // Fallback parsing from summary string if direct numeric fields are 0
    if ((xs + s + m + l + xl + xxl + otherNum) === 0 && data.summary) {
      const summary = data.summary.toString();

      const xsMatch = summary.match(/\bXS\s*\((\d+)\)/i);
      if (xsMatch) xs = parseInt(xsMatch[1]) || 0;

      const sMatch = summary.match(/(?:^|[^X\w])S\s*\((\d+)\)/i);
      if (sMatch) s = parseInt(sMatch[1]) || 0;

      const mMatch = summary.match(/\bM\s*\((\d+)\)/i);
      if (mMatch) m = parseInt(mMatch[1]) || 0;

      const lMatch = summary.match(/(?:^|[^X\w])L\s*\((\d+)\)/i);
      if (lMatch) l = parseInt(lMatch[1]) || 0;

      const xlMatch = summary.match(/(?:^|[^2\w])XL\s*\((\d+)\)/i);
      if (xlMatch) xl = parseInt(xlMatch[1]) || 0;

      const xxlMatch = summary.match(/\b(?:2XL|XXL)\s*\((\d+)\)/i);
      if (xxlMatch) xxl = parseInt(xxlMatch[1]) || 0;

      const customRegex = /([0-9]+XL|[^\s,()]+)\s*\((\d+)(?:\s*ตัว)?\)/gi;
      let match;
      while ((match = customRegex.exec(summary)) !== null) {
        const tag = match[1].toUpperCase().trim();
        if (!['XS', 'S', 'M', 'L', 'XL', '2XL', 'XXL'].includes(tag)) {
          const qty = parseInt(match[2]) || 0;
          otherNum += qty;
          if (!otherText) otherText = `${match[1]} (${qty} ตัว)`;
          else if (!otherText.includes(match[1])) otherText += `, ${match[1]} (${qty} ตัว)`;
        }
      }
    }

    const totalQty = xs + s + m + l + xl + xxl + otherNum;
    return { xs, s, m, l, xl, xxl, otherNum, otherText, totalQty };
  }

  let bookingsComplete = false;
  function bookingDataScope() { return document.getElementById('bookingDataScope')?.value === 'combined' ? 'combined' : 'current'; }
  let bookingListenerStops = [];
  let bookingLiveTimer = null;
  let bookingFingerprint = '';
  function stopBookingsListeners() {
    bookingListenerStops.forEach(stop => stop()); bookingListenerStops = [];
    clearTimeout(bookingLiveTimer); bookingLiveTimer = null;
  }
  function fingerprintBookings(snapshots) {
    return JSON.stringify(snapshots.map(snapshot => snapshot.docs.map(doc => [doc.id, doc.data()])));
  }
  function isBookingsViewActive() {
    const pane = document.getElementById('tab-responses');
    const select = document.getElementById('responseActivitySelect');
    return !!(pane && pane.classList.contains('active') && select && select.value === '__bookings__');
  }
  function watchBookings() {
    if (document.hidden || !isAdminAuthenticated || !bookingsComplete || !isBookingsViewActive() || bookingListenerStops.length) return;
    const scope = bookingDataScope();
    const queries = [db.collection('bookings')];
    if (scope === 'combined') queries.push(db.collection('orders_shirts'));
    if (!queries.every(query => typeof query.onSnapshot === 'function')) return;
    const identity = currentAdminId; const snapshots = Array(queries.length).fill(null);
    queries.forEach((query, index) => {
      const stop = query.onSnapshot(snapshot => {
        if (identity !== currentAdminId || scope !== bookingDataScope() || !isAdminAuthenticated || document.hidden || snapshot.metadata?.fromCache) return;
        snapshots[index] = snapshot;
        if (!snapshots.every(Boolean) || fingerprintBookings(snapshots) === bookingFingerprint) return;
        clearTimeout(bookingLiveTimer);
        bookingLiveTimer = setTimeout(() => {
          if (!document.hidden && isAdminAuthenticated && identity === currentAdminId && isBookingsViewActive()) {
            DE06.invalidate('admin:bookings:'); readBookingsData(snapshots, scope).catch(() => {});
          }
        }, 150);
      }, () => { stopBookingsListeners(); document.getElementById('bookings-status').textContent = 'การอัปเดตสดหยุดลง กรุณาดึงข้อมูลล่าสุด'; });
      bookingListenerStops.push(stop);
    });
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopBookingsListeners(); else watchBookings(); });
  let bookingsGeneration = 0;
  let responsesGeneration = 0;
  let responseSelectionKey = '';
  let bookingsPage = 0;
  let bookingsFilterKey = '';
  let filterDebounceTimer;
  async function loadBookingsData(forceRefresh = true) {
    if (!isAdminAuthenticated) return;
    const identity = currentAdminId;
    const scope = bookingDataScope();
    return DE06.request('admin:bookings:' + identity + ':' + scope, () => { if (isAdminAuthenticated && identity === currentAdminId && scope === bookingDataScope()) return readBookingsData(undefined, scope); }, 30000, forceRefresh).then(watchBookings).catch(() => {});
  }
  function setBookingTotalsPending() {
    ['stat_paid_shirts_val', 'stat_total_shirts', 'stat_pending_shirts_val', 'stat_paid_orders_val', 'stat_total_orders', 'stat_paid_count', 'stat_pending_count', 'stat_total_income', 'stat_income_subtext', 'stat_payment_percentage'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = '—'; });
    bookingsComplete = false;
    const grid = document.getElementById('sizeCardsGrid');
    if (grid) grid.innerHTML = Array.from({ length: 7 }, () => '<div class="size-card skeleton-size-card" aria-hidden="true"><div class="skeleton-line"></div><div class="skeleton-line"></div><div class="skeleton-line"></div></div>').join('');
    const custom = document.getElementById('customSizesContainer'); if (custom) custom.replaceChildren();
    const badge = document.getElementById('size_summary_badge'); if (badge) badge.textContent = 'ยังยืนยันยอดไม่ได้';
    const pending = document.getElementById('pendingAlertBanner'); if (pending) pending.style.display = 'none';
    const fill = document.getElementById('stat_payment_progress_fill'); if (fill) fill.style.transform = 'scaleX(0)';
  }
  async function readBookingsData(liveSnapshots, scope = bookingDataScope()) {
    if (!isAdminAuthenticated) return;
    if (!liveSnapshots) stopBookingsListeners();
    const tableBody = document.getElementById('bookingsTableBody');
    const generation = ++bookingsGeneration; const adminId = currentAdminId;
    tableBody.setAttribute('aria-busy', 'true');
    document.getElementById('bookings-status').textContent = 'กำลังโหลดข้อมูลการจองและยอดสรุป';
    if (!allBookingsList.length) tableBody.innerHTML = '<tr><td colspan="8">' + DE06.skeleton() + '</td></tr>';
    setBookingTotalsPending();

    try {
      const names = scope === 'combined' ? ['bookings', 'orders_shirts'] : ['bookings'];
      const results = liveSnapshots ? liveSnapshots.map(value => ({ status: 'fulfilled', value })) : await Promise.allSettled(names.map(name => DE06.allDocuments(db.collection(name), 200, false, true)));
      if (generation !== bookingsGeneration || !isAdminAuthenticated || adminId !== currentAdminId || scope !== bookingDataScope()) return;
      const failures = results.flatMap((result, index) => result.status === 'rejected' ? [{ name: names[index], error: result.reason }] : []);
      const snapshots = results.map(result => result.status === 'fulfilled' ? result.value : { docs: [], forEach() {} });
      if (results.every(result => result.status === 'rejected')) throw failures[0].error;
      const unique = new Map();
      if (snapshots[1]) snapshots[1].forEach(doc => unique.set(String(doc.data().studentId || doc.id), doc));
      snapshots[0].forEach(doc => unique.set(String(doc.data().studentId || doc.id), doc));
      const snap = { forEach: callback => unique.forEach(callback) };
      bookingFingerprint = fingerprintBookings(snapshots);
      allBookingsList = [];

      currentAggregatedSizeStats = {
        all: { xs: 0, s: 0, m: 0, l: 0, xl: 0, xxl: 0, other: 0, totalShirts: 0, totalIncome: 0, orders: 0, customMap: {} },
        paid: { xs: 0, s: 0, m: 0, l: 0, xl: 0, xxl: 0, other: 0, totalShirts: 0, totalIncome: 0, orders: 0, customMap: {} },
        pending: { xs: 0, s: 0, m: 0, l: 0, xl: 0, xxl: 0, other: 0, totalShirts: 0, totalIncome: 0, orders: 0, customMap: {} }
      };

      snap.forEach(doc => {
        const data = doc.data();
        const studentId = String(data.studentId || doc.id);
        const name = data.studentName || allStudentsMap[studentId] || ('นักศึกษา ' + studentId);
        const explicitStatus = data.status || data.paymentStatus;
        const isPaid = explicitStatus ? explicitStatus === 'paid' : !!(data.slipImageUrl || data.slipUrl || (Array.isArray(data.slips) && data.slips.length) || (Array.isArray(data.slipUrls) && data.slipUrls.length));
        const statusKey = isPaid ? 'paid' : 'pending';
        const totalPrice = Number(data.totalPrice) || 0;

        const sizes = extractBookingSizes(data);

        // Aggregate stats
        ['all', statusKey].forEach(cat => {
          const st = currentAggregatedSizeStats[cat];
          st.orders++;
          st.totalShirts += sizes.totalQty;
          st.totalIncome += totalPrice;
          st.xs += sizes.xs;
          st.s += sizes.s;
          st.m += sizes.m;
          st.l += sizes.l;
          st.xl += sizes.xl;
          st.xxl += sizes.xxl;
          st.other += sizes.otherNum;

          if (sizes.otherNum > 0 && sizes.otherText) {
            const parsed = sizes.otherText.split(',').map(item => item.trim().match(/^(.*?)\s*\((\d+)(?:\s*ตัว)?\)$/));
            const exact = parsed.every(Boolean) && parsed.reduce((sum, item) => sum + Number(item[2]), 0) === sizes.otherNum;
            const entries = exact ? parsed.map(item => [item[1].trim(), Number(item[2])]) : [[sizes.otherText, sizes.otherNum]];
            entries.forEach(([label, quantity]) => {
              st.customMap[label] = (st.customMap[label] || 0) + quantity;
            });
          }
        });

        // Backward-compatible slips extraction
        let slips = [];
        if (Array.isArray(data.slips) && data.slips.length > 0) {
          slips = data.slips.map((s, idx) => ({
            width: s.width, height: s.height,
            fileUrl: s.fileUrl || s.url || s.imageUrl || '',
            imageUrl: s.imageUrl || s.url || s.fileUrl || '',
            fileName: s.fileName || s.name || `สลิป ${idx + 1}`,
            transferDateTime: s.transferDateTime || s.transferTime || data.transferDateTime || '-'
          }));
        } else if (Array.isArray(data.slipUrls) && data.slipUrls.length > 0) {
          slips = data.slipUrls.map((u, idx) => ({ fileUrl: u, imageUrl: u, fileName: `สลิป ${idx + 1}`, transferDateTime: data.transferDateTime || '-' }));
        } else if (data.slipFileUrl || data.slipImageUrl || data.slipUrl) {
          const u = data.slipFileUrl || data.slipImageUrl || data.slipUrl;
          slips = [{ fileUrl: u, imageUrl: data.slipImageUrl || u, fileName: 'สลิปชำระเงิน', transferDateTime: data.transferDateTime || '-' }];
        }
        slips = slips.map(s => ({ ...s, fileUrl: DE06.safeUrl(s.fileUrl || s.url || s.imageUrl, true), imageUrl: DE06.safeUrl(s.imageUrl || s.url || s.fileUrl, true), fileName: s.fileName || s.name || '', transferDateTime: s.transferDateTime || s.transferTime || '' }));
        const slipUrls = slips.map(s => s.fileUrl || s.imageUrl).filter(Boolean);

        allBookingsList.push({
          studentId: studentId,
          name: name,
          summary: data.summary || '-',
          totalPrice: totalPrice,
          paidAmount: data.paidAmount == null || data.paidAmount === '' || !Number.isFinite(Number(data.paidAmount)) ? null : Number(data.paidAmount),
          status: isPaid ? 'paid' : 'pending',
          transferDateTime: data.transferDateTime || '-',
          slipUrl: slipUrls[0] || '',
          slipUrls: slipUrls,
          slips: slips,
          phone: data.phone || '',
          email: data.email || '',
          sizes: sizes
        });
      });

      if (failures.length) {
        filterBookingsTable(); tableBody.setAttribute('aria-busy', 'false');
        document.getElementById('bookings-status').textContent = 'แสดงรายการที่อ่านได้ ' + allBookingsList.length + ' รายการ · ยังยืนยันยอดรวมไม่ได้ · ' + failures.map(failure => failure.error?.code === 'permission-denied' ? 'ไม่มีสิทธิ์อ่าน' + (failure.name === 'orders_shirts' ? 'ข้อมูลจากระบบเดิม' : 'การจองปัจจุบัน') : (failure.name === 'orders_shirts' ? 'โหลดข้อมูลจากระบบเดิมไม่สำเร็จ' : 'โหลดการจองปัจจุบันไม่สำเร็จ')).join(' · ');
        document.getElementById('sizeCardsGrid').innerHTML = '<p class="data-status">โหลดข้อมูลไม่ครบ ยังยืนยันยอดแยกไซส์ไม่ได้</p>';
        DE06.invalidate('admin:bookings:');
        return;
      }

      // Update Top Stats Grid
      const totalShirts = currentAggregatedSizeStats.all.totalShirts;
      const paidShirts = currentAggregatedSizeStats.paid.totalShirts;
      const pendingShirts = currentAggregatedSizeStats.pending.totalShirts;

      const totalOrders = currentAggregatedSizeStats.all.orders;
      const paidOrders = currentAggregatedSizeStats.paid.orders;
      const pendingOrders = currentAggregatedSizeStats.pending.orders;

      const paidIncome = allBookingsList.reduce((sum, booking) => sum + (booking.paidAmount || 0), 0);
      currentAggregatedSizeStats.all.paidAmount = paidIncome;
      const totalExpectedIncome = currentAggregatedSizeStats.all.totalIncome;

      const payPercentage = totalExpectedIncome > 0 ? Math.min(100, Math.round((paidIncome / totalExpectedIncome) * 100)) : 0;

      // Primary Paid Highlight
      const elPaidShirts = document.getElementById('stat_paid_shirts_val');
      if (elPaidShirts) elPaidShirts.innerText = paidShirts.toLocaleString();

      const elTotalShirts = document.getElementById('stat_total_shirts');
      if (elTotalShirts) elTotalShirts.innerText = totalShirts.toLocaleString();

      const elPendingShirts = document.getElementById('stat_pending_shirts_val');
      if (elPendingShirts) elPendingShirts.innerText = pendingShirts.toLocaleString();

      const elPaidOrders = document.getElementById('stat_paid_orders_val');
      if (elPaidOrders) elPaidOrders.innerText = paidOrders.toLocaleString();

      const elTotalOrders = document.getElementById('stat_total_orders');
      if (elTotalOrders) elTotalOrders.innerText = totalOrders.toLocaleString();

      const elPaidCount = document.getElementById('stat_paid_count');
      if (elPaidCount) elPaidCount.innerText = paidOrders;

      const elPendingCount = document.getElementById('stat_pending_count');
      if (elPendingCount) elPendingCount.innerText = pendingOrders;

      const elTotalIncome = document.getElementById('stat_total_income');
      if (elTotalIncome) elTotalIncome.innerText = paidIncome.toLocaleString() + ' ฿';

      const elIncomeSubtext = document.getElementById('stat_income_subtext');
      if (elIncomeSubtext) elIncomeSubtext.innerText = `จากยอดคำสั่งซื้อทั้งหมด ${totalExpectedIncome.toLocaleString()} ฿`;

      const elPayPct = document.getElementById('stat_payment_percentage');
      if (elPayPct) elPayPct.innerText = payPercentage + '%';

      const fillBar = document.getElementById('stat_payment_progress_fill');
      if (fillBar) { fillBar.style.width = '100%'; fillBar.style.transform = 'scaleX(' + (payPercentage / 100) + ')'; fillBar.style.transformOrigin = 'left'; }

      // Pending Alert Banner
      const pendingBanner = document.getElementById('pendingAlertBanner');
      const pendingBannerCount = document.getElementById('pendingBannerCount');
      if (pendingBanner) {
        if (pendingOrders > 0) {
          pendingBanner.style.display = 'flex';
          if (pendingBannerCount) pendingBannerCount.innerText = pendingOrders;
        } else {
          pendingBanner.style.display = 'none';
        }
      }

      bookingsComplete = true;
      renderSizeBreakdown(); filterBookingsTable();
      tableBody.setAttribute('aria-busy', 'false');
      document.getElementById('bookings-status').textContent = 'โหลดครบ ' + allBookingsList.length + ' รายการ · ' + (scope === 'current' ? 'เฉพาะการจองปัจจุบัน' : 'รวมการจองจากระบบเดิม') + (allBookingsList.some(b => b.paidAmount === null) ? ' · บางรายการไม่มีจำนวนเงินชำระที่บันทึกไว้' : '');

    } catch(err) {
      if (generation !== bookingsGeneration || !isAdminAuthenticated || scope !== bookingDataScope()) return;
      allBookingsList = []; tableBody.setAttribute('aria-busy', 'false');
      tableBody.innerHTML = '<tr><td colspan="8">โหลดข้อมูลไม่ครบ กรุณาดึงข้อมูลล่าสุดอีกครั้ง</td></tr>';
      document.getElementById('bookings-status').textContent = 'ยังยืนยันยอดสรุปไม่ได้';
      document.getElementById('bookings-pager').replaceChildren(); setBookingTotalsPending();
      document.getElementById('sizeCardsGrid').innerHTML = '<p class="data-status">โหลดข้อมูลไม่ครบ กรุณาดึงข้อมูลล่าสุด</p>';
      throw err;
    }
  }

  function filterTableByPending() {
    const statusFilter = document.getElementById('bookingStatusFilter');
    if (statusFilter) {
      statusFilter.value = 'pending';
      filterBookingsTable();
      const table = document.getElementById('bookingsTableBody');
      if (table) table.scrollIntoView({ behavior: 'smooth' });
    }
  }

  function setSizeBreakdownView(view) {
    currentSizeView = view;
    const btn = document.getElementById('btn-size-' + view);
    const previousBtn = btn && btn.parentElement.querySelector('.size-filter-tab.active');
    if (previousBtn) previousBtn.classList.remove('active');
    if (btn) btn.classList.add('active');
    DE06.motion.slidePill(previousBtn, btn);
    renderSizeBreakdown();
    if (previousBtn !== btn) DE06.motion.once(btn && btn.closest('.size-summary-box'), 'ui-bars-in', 600);
  }

  function renderSizeBreakdown() {
    if (!bookingsComplete) return;
    const grid = document.getElementById('sizeCardsGrid');
    const badge = document.getElementById('size_summary_badge');
    const customContainer = document.getElementById('customSizesContainer');
    if (!grid) return;

    const data = currentAggregatedSizeStats[currentSizeView] || currentAggregatedSizeStats.all;
    const totalShirtsInView = data.totalShirts;

    const viewLabels = {
      all: 'ยอดสั่งทั้งหมด',
      paid: 'เฉพาะที่ชำระเงินแล้ว',
      pending: 'รอชำระเงิน'
    };

    if (badge) {
      badge.innerText = `${viewLabels[currentSizeView]}: รวม ${totalShirtsInView.toLocaleString()} ตัว`;
    }

    const sizesConfig = [
      { key: 'xs', label: 'XS', bg: '#f0fdf4', border: '#bbf7d0', color: '#166534', badgeBg: '#dcfce7' },
      { key: 's', label: 'S', bg: '#eff6ff', border: '#bfdbfe', color: '#1e40af', badgeBg: '#dbeafe' },
      { key: 'm', label: 'M', bg: '#fdf4ff', border: '#f5d0fe', color: '#86198f', badgeBg: '#fae8ff' },
      { key: 'l', label: 'L', bg: '#fff7ed', border: '#fed7aa', color: '#9a3412', badgeBg: '#ffedd5' },
      { key: 'xl', label: 'XL', bg: '#fef2f2', border: '#fecaca', color: '#991b1b', badgeBg: '#fee2e2' },
      { key: 'xxl', label: '2XL', bg: '#faf5ff', border: '#e9d5ff', color: '#6b21a8', badgeBg: '#f3e8ff' },
      { key: 'other', label: 'อื่นๆ / พิเศษ', bg: '#f8fafc', border: '#cbd5e1', color: '#334155', badgeBg: '#e2e8f0' }
    ];

    grid.innerHTML = sizesConfig.map(cfg => {
      const count = data[cfg.key] || 0;
      const paidCount = currentAggregatedSizeStats.paid[cfg.key] || 0;
      const pendingCount = currentAggregatedSizeStats.pending[cfg.key] || 0;
      const percent = totalShirtsInView > 0 ? Math.round((count / totalShirtsInView) * 100) : 0;

      let subDetail = '';
      if (currentSizeView === 'all') {
        subDetail = `ชำระ <b style="color:#15803d;">${paidCount}</b> • รอ <b style="color:#b45309;">${pendingCount}</b>`;
      } else if (currentSizeView === 'paid') {
        subDetail = `คิดเป็น <b>${percent}%</b> ของที่ชำระ`;
      } else {
        subDetail = `คิดเป็น <b>${percent}%</b> ของที่รอชำระ`;
      }

      return `
        <div class="size-card" style="background:${cfg.bg}; border-color:${cfg.border};">
          <div class="size-badge" style="background:${cfg.badgeBg}; color:${cfg.color};">${cfg.label}</div>
          <div class="size-count" style="color:${cfg.color};">${count.toLocaleString()} <span style="font-size:0.8125rem; font-weight: 400;">ตัว</span></div>
          <div class="size-detail">${subDetail}</div>
          <div class="size-progress-bar" style="background:rgba(0,0,0,0.06);">
            <div class="size-progress-fill" style="width:${percent}%; background:${cfg.color};"></div>
          </div>
        </div>
      `;
    }).join('');

    // Custom sizes details
    const customEntries = Object.keys(data.customMap || {});
    if (customContainer) {
      if (customEntries.length > 0) {
        customContainer.style.display = 'flex';
        customContainer.innerHTML = `
          <b style="color:var(--main-blue);">รายการไซส์พิเศษที่ระบุ:</b>
          ${customEntries.map(item => `<span class="custom-size-pill">${escapeHtml(item)}</span>`).join('')}
        `;
      } else {
        customContainer.style.display = 'none';
      }
    }
  }

  function copySizeSummaryToClipboard() {
    if (!bookingsComplete) return alert('กรุณาโหลดข้อมูลให้ครบก่อนคัดลอกสรุป');
    const all = currentAggregatedSizeStats.all;
    const paid = currentAggregatedSizeStats.paid;
    const pending = currentAggregatedSizeStats.pending;

    if (all.totalShirts === 0) {
      return alert('ยังไม่มีข้อมูลการจองเสื้อ');
    }

    const now = new Date();
    const dateStr = now.toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

    let summaryText = `สรุปยอดสั่งจองเสื้อช็อป DE 06\n`;
    summaryText += bookingDataScope() === 'current' ? 'เฉพาะการจองปัจจุบัน\n' : 'รวมการจองจากระบบเดิม\n';
    summaryText += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
    summaryText += `ยอดสั่งเสื้อรวมทั้งหมด: ${all.totalShirts.toLocaleString()} ตัว\n`;
    summaryText += `   • ชำระเงินแล้ว: ${paid.totalShirts.toLocaleString()} ตัว\n`;
    summaryText += `   • รอชำระเงิน: ${pending.totalShirts.toLocaleString()} ตัว\n\n`;
    summaryText += `จำนวนผู้สั่งซื้อ: ${all.orders} คน ชำระแล้ว ${paid.orders} คน / รอชำระ ${pending.orders} คน\n`;
    summaryText += `ยอดเงินที่ได้รับแล้ว: ${paid.totalIncome.toLocaleString()} บาท จากยอดรวม ${all.totalIncome.toLocaleString()} บาท\n\n`;
    summaryText += `สรุปจำนวนเสื้อแยกตามไซส์:\n`;
    summaryText += `• ไซส์ XS  : ${all.xs} ตัว ชำระแล้ว ${paid.xs} / รอ ${pending.xs}\n`;
    summaryText += `• ไซส์ S   : ${all.s} ตัว ชำระแล้ว ${paid.s} / รอ ${pending.s}\n`;
    summaryText += `• ไซส์ M   : ${all.m} ตัว ชำระแล้ว ${paid.m} / รอ ${pending.m}\n`;
    summaryText += `• ไซส์ L   : ${all.l} ตัว ชำระแล้ว ${paid.l} / รอ ${pending.l}\n`;
    summaryText += `• ไซส์ XL  : ${all.xl} ตัว ชำระแล้ว ${paid.xl} / รอ ${pending.xl}\n`;
    summaryText += `• ไซส์ 2XL : ${all.xxl} ตัว ชำระแล้ว ${paid.xxl} / รอ ${pending.xxl}\n`;
    if (all.other > 0) {
      const customList = Object.keys(all.customMap).join(', ') || 'ตามที่ระบุ';
      summaryText += `• ไซส์อื่นๆ : ${all.other} ตัว ${customList} ชำระแล้ว ${paid.other} / รอ ${pending.other}\n`;
    }
    summaryText += `━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
    summaryText += `ข้อมูล ณ ${dateStr}`;

    navigator.clipboard.writeText(summaryText).then(() => {
      showGlobalToast('คัดลอกสรุปยอดแยกไซส์สำเร็จ', 'success');
      alert('คัดลอกสรุปยอดแยกไซส์แล้ว\n\n' + summaryText);
    }).catch(err => {
      alert('คัดลอกล้มเหลว: ' + err.message);
    });
  }

  function debounceFilterBookings() {
    clearTimeout(filterDebounceTimer);
    filterDebounceTimer = setTimeout(filterBookingsTable, 200);
  }

  function filterBookingsTable() {
    const query = document.getElementById('bookingSearchInput').value.toLowerCase().trim();
    const statusFilter = document.getElementById('bookingStatusFilter').value;
    const filterKey = query + ':' + statusFilter;
    if (filterKey !== bookingsFilterKey) { bookingsPage = 0; bookingsFilterKey = filterKey; }
    const tableBody = document.getElementById('bookingsTableBody');

    const filtered = allBookingsList.filter(b => {
      const matchQuery = !query || b.studentId.toLowerCase().includes(query) || b.name.toLowerCase().includes(query);
      const matchStatus = statusFilter === 'all' || b.status === statusFilter;
      return matchQuery && matchStatus;
    });

    const pageCount = Math.max(1, Math.ceil(filtered.length / 50));
    bookingsPage = Math.min(bookingsPage, pageCount - 1);
    const pager = document.getElementById('bookings-pager'); pager.replaceChildren();
    if (filtered.length > 50) {
      const previous = document.createElement('button'); previous.type = 'button'; previous.className = 'ui-btn ui-btn-secondary ui-btn-sm'; previous.textContent = 'ก่อนหน้า'; previous.disabled = bookingsPage === 0; previous.onclick = () => { bookingsPage--; filterBookingsTable(); };
      const label = document.createElement('span'); label.textContent = 'หน้า ' + (bookingsPage + 1) + ' / ' + pageCount + ' · ' + filtered.length + ' รายการ';
      const next = document.createElement('button'); next.type = 'button'; next.className = 'ui-btn ui-btn-secondary ui-btn-sm'; next.textContent = 'ถัดไป'; next.disabled = bookingsPage === pageCount - 1; next.onclick = () => { bookingsPage++; filterBookingsTable(); };
      pager.append(previous, label, next);
    }
    if (filtered.length === 0) {
      tableBody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:var(--ui-text-secondary); padding:1.875rem;">ไม่พบรายการที่ค้นหา</td></tr>';
      return;
    }

    tableBody.innerHTML = filtered.slice(bookingsPage * 50, bookingsPage * 50 + 50).map(b => {
      const isPaid = b.status === 'paid';
      const statusBadge = isPaid ?
        '<span class="admin-badge is-green">ชำระแล้ว</span>' :
        '<span class="admin-badge is-amber">รอชำระ</span>';

      let slipBtn = '<span class="admin-muted-text">ไม่มีสลิป</span>';
      if (b.slipUrls && b.slipUrls.length === 1) {
        slipBtn = `<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="openSlipModal(${DE06.arg(b.studentId)})">${uiIcon('eye')}<span>ดูสลิป</span></button>`;
      } else if (b.slipUrls && b.slipUrls.length > 1) {
        slipBtn = `<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="openSlipModal(${DE06.arg(b.studentId)})">${uiIcon('eye')}<span>ดูสลิป ${b.slipUrls.length} ใบ</span></button>`;
      } else if (b.slipUrl) {
        slipBtn = `<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="openImageModal(${DE06.arg(b.slipUrl)}, ${DE06.arg("สลิปของ: " + b.name)})">${uiIcon('eye')}<span>ดูสลิป</span></button>`;
      }

      const qty = b.sizes ? b.sizes.totalQty : 1;

      return `
        <tr>
          <td><b>${escapeHtml(b.studentId)}</b></td>
          <td>
            <div class="admin-table-primary">${escapeHtml(b.name)}</div>
            <div class="admin-table-sub">${escapeHtml(b.phone || '')} ${b.email ? '• ' + escapeHtml(b.email) : ''}</div>
          </td>
          <td><span style="font-size:0.75rem; font-weight: 400;">${escapeHtml(b.summary)}</span></td>
          <td class="admin-cell-center"><span class="admin-badge is-neutral is-pill">${qty} ตัว</span></td>
          <td><b>${b.totalPrice.toLocaleString()} ฿</b></td>
          <td>${statusBadge}</td>
          <td class="admin-table-sub">
            ${(function(){
              if (b.slips && b.slips.length > 1) {
                return b.slips.map((s, idx) => {
                  const t = s.transferDateTime || b.transferDateTime || '-';
                  return `<div style="font-size:0.75rem; line-height: 1.6; margin-bottom:0.125rem;"><span style="color:var(--ui-text-body);">สลิป ${idx + 1}:</span> ${escapeHtml(t)}</div>`;
                }).join('');
              }
              return escapeHtml(b.transferDateTime);
            })()}
          </td>
          <td>${slipBtn}</td>
        </tr>
      `;
    }).join('');
  }

  // =============================================
  //  Image Preview & Slip View Modals
  // =============================================
  function openImageModal(url, title) {
    const modal = document.getElementById('imagePreviewModal');
    const modalTitle = document.getElementById('imageModalTitle');
    const body = document.getElementById('imageModalBody');
    const safeUrl = DE06.safeUrl(url, true);
    modalTitle.innerText = title || 'ดูรูปภาพ';
    const fullLinkHtml = (safeUrl && !safeUrl.startsWith('data:'))
      ? `<a href="${DE06.escape(safeUrl)}" target="_blank" rel="noopener noreferrer" class="ui-btn ui-btn-primary ui-btn-sm">${uiIcon('externalLink')}<span>เปิดรูปขนาดเต็ม</span></a>`
      : '';
    body.innerHTML = `
      <div class="admin-slip-preview">
        <img src="${DE06.image(url)}" loading="lazy" alt="${escapeHtml(title || 'รูปภาพ')}">
        ${fullLinkHtml}
      </div>
    `;
    modal.style.display = 'flex';
  }

  function openSlipModal(studentId) {
    const b = allBookingsList.find(item => item.studentId === studentId);
    if (!b) return;

    const urls = (b.slipUrls && b.slipUrls.length > 0) ? b.slipUrls : (b.slipUrl ? [b.slipUrl] : []);
    if (urls.length === 0) {
      alert('ไม่พบรูปสลิป');
      return;
    }

    const modal = document.getElementById('imagePreviewModal');
    const modalTitle = document.getElementById('imageModalTitle');
    const body = document.getElementById('imageModalBody');

    modalTitle.textContent = 'สลิปของ: ' + b.name;
    const slipsList = b.slips && b.slips.length ? b.slips : urls.map(url => ({ imageUrl: url, fileUrl: url }));
    const selection = document.createElement('select'); selection.setAttribute('aria-label', 'เลือกสลิป');
    slipsList.forEach((slip, i) => { const option = document.createElement('option'); option.value = i; option.textContent = 'สลิป ' + (i + 1) + ' / ' + slipsList.length; selection.appendChild(option); });
    const preview = document.createElement('div');
    preview.className = 'admin-slip-preview';
    function showSlip() {
      const slip = slipsList[Number(selection.value)] || {};
      preview.replaceChildren();
      const time = document.createElement('p'); time.className = 'admin-muted-text'; time.style.margin = '0'; time.textContent = slip.transferDateTime || b.transferDateTime || 'ไม่มีเวลาโอนที่บันทึกไว้';
      const image = document.createElement('img');
      if (DE06.dimensions(slip.width, slip.height)) { image.width = Number(slip.width); image.height = Number(slip.height); }
      image.src = DE06.safeUrl(slip.imageUrl || slip.fileUrl, true); image.alt = 'สลิปชำระเงิน'; image.decoding = 'async'; image.style.height = 'auto'; image.style.maxWidth = '100%';
      const link = document.createElement('a'); link.href = DE06.safeUrl(slip.fileUrl || slip.imageUrl, true); link.target = '_blank'; link.rel = 'noopener noreferrer'; link.className = 'ui-btn ui-btn-primary ui-btn-sm'; link.innerHTML = uiIcon('externalLink') + '<span>เปิดรูปขนาดเต็ม</span>';
      preview.append(time, image, link);
    }
    selection.onchange = showSlip; body.replaceChildren(selection, preview); showSlip();
    modal.style.display = 'flex';
  }

  function closeImageModal(e) {
    if (!e || e.target.id === 'imagePreviewModal') {
      document.getElementById('imagePreviewModal').style.display = 'none';
    }
  }

  // =============================================
  //  Save All Settings & Activities
  // =============================================
  async function saveAllChanges(...args) {
    return runAdminWrite('saveAllChanges', perform_saveAllChanges, args);
  }
  async function perform_saveAllChanges() {
    if (!isAdminAuthenticated) {
      alert('กรุณาเข้าสู่ระบบใหม่');
      logoutAdmin();
      return;
    }

    setSaveAllButtonState('loading');
    showGlobalToast('กำลังบันทึกข้อมูล...', 'loading');

    try {
      const masterSheetRaw = (document.getElementById('cfg_masterSheetUrl')?.value || '').trim();
      if (masterSheetRaw && !DE06.safeUrl(masterSheetRaw)) {
        throw new Error('ลิงก์ Google Sheet หลักไม่ถูกต้อง ต้องขึ้นต้นด้วย https://');
      }
      const pushWorkerRaw = (document.getElementById('cfg_pushWorkerUrl')?.value || '').trim().replace(/\/+$/, '');
      if (pushWorkerRaw && !DE06.safeUrl(pushWorkerRaw)) {
        throw new Error('ลิงก์ Push Worker ไม่ถูกต้อง ต้องขึ้นต้นด้วย https://');
      }
      const vapidPublicKeyRaw = (document.getElementById('cfg_vapidPublicKey')?.value || '').trim();

      const newConfig = {
        PROMPTPAY_NUMBER: document.getElementById('cfg_promptpay').value.trim(),
        ACCOUNT_NAME: document.getElementById('cfg_accountName').value.trim(),
        FOLDER_ID: document.getElementById('cfg_folder').value.trim(),
        MASTER_SHEET_URL: masterSheetRaw,
        VAPID_PUBLIC_KEY: vapidPublicKeyRaw,
        PUSH_WORKER_URL: pushWorkerRaw,
        ADMIN_PASSWORD: (currentAdminRole === 'master' && document.getElementById('cfg_adminPass')) ?
          (document.getElementById('cfg_adminPass').value.trim() || appConfig.ADMIN_PASSWORD || '') :
          (appConfig.ADMIN_PASSWORD || ''),
        ADMIN_STUDENTS: appConfig.ADMIN_STUDENTS || [],
        HOME_ANNOUNCEMENT: {
          enabled: document.getElementById('ann_enable').checked,
          icon: document.getElementById('ann_icon').value.trim() || '',
          title: document.getElementById('ann_title').value.trim(),
          desc: document.getElementById('ann_desc').value.trim(),
          type: document.getElementById('ann_type').value,
          target: document.getElementById('ann_target_activity').value
        }
      };

      const adminId = currentAdminId;
      const activitySnapshot = appActivities.map((original, index) => {
        const act = structuredClone(original);
        if (!String(act.title || '').trim()) throw new Error('กรุณาระบุชื่อกิจกรรมที่ ' + (index + 1));
        if (act.endDate && !Number.isFinite(new Date(act.endDate).getTime())) throw new Error('วันหมดเวลากิจกรรมไม่ถูกต้อง');
        if (act.type === 'link' && !DE06.safeUrl(act.targetUrl)) throw new Error('กรุณาระบุลิงก์ที่ถูกต้องสำหรับ ' + act.title);
        if (act.actionUrl && !DE06.safeUrl(act.actionUrl)) throw new Error('ลิงก์เพิ่มเติมไม่ถูกต้องสำหรับ ' + act.title);
        if (act.type === 'poll' && (!Array.isArray(act.pollOptions) || act.pollOptions.length < 2 || act.pollOptions.some(option => !String(option).trim()))) throw new Error('กิจกรรมโหวตต้องมีตัวเลือกอย่างน้อยสองข้อและไม่เว้นว่าง');
        if (act.type === 'product') {
          DE06.productQuote(act, {}, 1, false);
          act.price = Number(act.price);
          act.salePrice = act.salePrice === '' || act.salePrice == null ? '' : Number(act.salePrice);
          act.customSizePrice = Number(act.customSizePrice || 0);
          act.maxQuantity = Number(act.maxQuantity || 99);
          act.designs = DE06.productOptions(act.designs);
          act.colors = DE06.productOptions(act.colors);
          act.sizes = DE06.productOptions(act.sizes);
          act.hasCustomSize = !!act.hasCustomSize;
        }
        if (act.type === 'form') {
          if (!Array.isArray(act.formQuestions) || !act.formQuestions.length) {
            throw new Error('แบบฟอร์มต้องมีคำถามอย่างน้อย 1 ข้อ สำหรับ ' + act.title);
          }
          const normalizedQuestions = act.formQuestions.map((q, qIdx) => {
            const rawMin = q && q.scaleMin !== undefined && q.scaleMin !== '' ? Number(q.scaleMin) : 1;
            const rawMax = q && q.scaleMax !== undefined && q.scaleMax !== '' ? Number(q.scaleMax) : 5;
            if (q && q.type === 'scale') {
              if (!Number.isInteger(rawMin) || !Number.isInteger(rawMax) || rawMin >= rawMax || (rawMax - rawMin) > 10) {
                throw new Error('ช่วงคะแนนแบบสเกลไม่ถูกต้องสำหรับ ' + (q.label || act.title));
              }
            }
            return DE06.form.normalizeQuestion(q, qIdx);
          });
          if (normalizedQuestions.some(q => !q.label)) {
            throw new Error('แบบฟอร์มต้องระบุชื่อคำถามและหัวข้อส่วนแบ่งหน้าให้ครบสำหรับ ' + act.title);
          }
          const realQuestions = normalizedQuestions.filter(q => q.type !== 'section');
          if (!realQuestions.length) {
            throw new Error('แบบฟอร์มต้องมีคำถามอย่างน้อย 1 ข้อ สำหรับ ' + act.title);
          }
          if (new Set(realQuestions.map(q => q.label)).size !== realQuestions.length) {
            throw new Error('แบบฟอร์มต้องมีคำถามที่ไม่ว่างและชื่อคำถามไม่ซ้ำกัน');
          }
          realQuestions.forEach(q => {
            if (['radio', 'checkbox', 'select'].includes(q.type) && (!Array.isArray(q.options) || q.options.length === 0)) {
              throw new Error('คำถามแบบตัวเลือกต้องมีตัวเลือกอย่างน้อย 1 ข้อ สำหรับ ' + q.label);
            }
          });
          const maxRespRaw = act.formMaxResponsesPerStudent;
          const maxResp = maxRespRaw === '' || maxRespRaw === null || maxRespRaw === undefined ? 1 : Number(maxRespRaw);
          if (!Number.isInteger(maxResp) || maxResp < 0) {
            throw new Error('จำนวนครั้งที่ส่งแบบฟอร์มต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป สำหรับ ' + act.title);
          }
          act.formQuestions = normalizedQuestions;
          act.formMaxResponsesPerStudent = maxResp;
          act.formAllowEditResponse = !!act.formAllowEditResponse;
          act.formConfirmationMsg = String(act.formConfirmationMsg || '').trim();
        }
        if (act.type === 'checkin') {
          const latStr = String(act.checkinLat ?? '').trim();
          const lngStr = String(act.checkinLng ?? '').trim();
          const lat = latStr === '' ? NaN : Number(latStr);
          const lng = lngStr === '' ? NaN : Number(lngStr);
          if (!DE06.geo || !DE06.geo.valid(lat, lng)) throw new Error('กรุณาระบุพิกัดที่ถูกต้องสำหรับ ' + act.title);
          const radius = Number(act.checkinRadius);
          if (!Number.isFinite(radius) || radius < 20 || radius > 1000) throw new Error('รัศมีเช็คชื่อต้องอยู่ระหว่าง 20 ถึง 1000 เมตร สำหรับ ' + act.title);
          const maxAccuracy = Number(act.checkinMaxAccuracy);
          if (!Number.isFinite(maxAccuracy) || maxAccuracy < 10 || maxAccuracy > 500) throw new Error('ความแม่นยำสูงสุดต้องอยู่ระหว่าง 10 ถึง 500 เมตร สำหรับ ' + act.title);
          const startStr = String(act.checkinStart || '').trim();
          const lateStr = String(act.checkinLateAfter || '').trim();
          const endStr = String(act.endDate || '').trim();
          const startMs = startStr ? DE06.geo.parseTime(startStr) : null;
          const lateMs = lateStr ? DE06.geo.parseTime(lateStr) : null;
          const endMs = endStr ? DE06.geo.parseTime(endStr) : null;
          if (startStr && startMs === null) throw new Error('เวลาเริ่มเปิดเช็คชื่อไม่ถูกต้องสำหรับ ' + act.title);
          if (lateStr && lateMs === null) throw new Error('เวลาเริ่มนับมาสายไม่ถูกต้องสำหรับ ' + act.title);
          if (startMs !== null && lateMs !== null && startMs > lateMs) throw new Error('เวลาเริ่มเปิดเช็คชื่อต้องไม่เกินเวลาเริ่มนับมาสายสำหรับ ' + act.title);
          if (lateMs !== null && endMs !== null && lateMs > endMs) throw new Error('เวลาเริ่มนับมาสายต้องไม่เกินเวลาปิดรับเช็คชื่อสำหรับ ' + act.title);
          if (startMs !== null && endMs !== null && startMs >= endMs) throw new Error('เวลาเริ่มเปิดเช็คชื่อต้องน้อยกว่าเวลาปิดรับเช็คชื่อสำหรับ ' + act.title);
          act.checkinLat = Math.round(lat * 1e6) / 1e6;
          act.checkinLng = Math.round(lng * 1e6) / 1e6;
          act.checkinRadius = Math.round(radius);
          act.checkinMaxAccuracy = Math.round(maxAccuracy);
          act.checkinStart = startStr;
          act.checkinLateAfter = lateStr;
          act.checkinPlaceName = String(act.checkinPlaceName || '').trim();
        }
        if (act.type === 'registration') {
          const prefix = String(act.regPrefix || '').trim();
          if (prefix.length > 16) throw new Error('คำนำหน้าเลขลงทะเบียนต้องไม่เกิน 16 ตัวอักษร สำหรับ ' + act.title);
          const startNum = Number(act.regStartNum === '' || act.regStartNum == null ? 1 : act.regStartNum);
          const endNum = Number(act.regEndNum === '' || act.regEndNum == null ? 100 : act.regEndNum);
          if (!Number.isInteger(startNum) || startNum < 0 || startNum > 999999) throw new Error('เลขเริ่มต้นต้องเป็นจำนวนเต็ม 0-999999 สำหรับ ' + act.title);
          if (!Number.isInteger(endNum) || endNum < startNum || endNum > 999999) throw new Error('เลขสิ้นสุดต้องไม่น้อยกว่าเลขเริ่มต้นและไม่เกิน 999999 สำหรับ ' + act.title);
          if (endNum - startNum >= 100000) throw new Error('ช่วงเลขลงทะเบียนต้องไม่เกิน 100,000 ที่นั่ง สำหรับ ' + act.title);
          const padDigits = act.regPadDigits === '' || act.regPadDigits == null ? 0 : Number(act.regPadDigits);
          if (!Number.isInteger(padDigits) || padDigits < 0 || padDigits > 6) throw new Error('จำนวนหลักเลข 0 ต้องอยู่ระหว่าง 0-6 สำหรับ ' + act.title);

          const regStartStr = String(act.regStart || '').trim();
          const regEndStr = String(act.regEnd || '').trim();
          const regStartMs = regStartStr ? DE06.geo.parseTime(regStartStr) : null;
          const regEndMs = regEndStr ? DE06.geo.parseTime(regEndStr) : null;
          if (regStartStr && regStartMs === null) throw new Error('เวลาเริ่มเปิดลงทะเบียนไม่ถูกต้องสำหรับ ' + act.title);
          if (regEndStr && regEndMs === null) throw new Error('เวลาปิดรับลงทะเบียนไม่ถูกต้องสำหรับ ' + act.title);
          if (regStartMs !== null && regEndMs !== null && regStartMs >= regEndMs) throw new Error('เวลาเริ่มเปิดลงทะเบียนต้องน้อยกว่าเวลาปิดรับลงทะเบียนสำหรับ ' + act.title);

          const ciEnabled = !!act.regCheckinEnabled;
          const ciStartStr = String(act.regCheckinStart || '').trim();
          const ciEndStr = String(act.regCheckinEnd || '').trim();
          const ciStartMs = ciStartStr ? DE06.geo.parseTime(ciStartStr) : null;
          const ciEndMs = ciEndStr ? DE06.geo.parseTime(ciEndStr) : null;
          if (ciEnabled) {
            if (ciStartStr && ciStartMs === null) throw new Error('เวลาเริ่มเปิดเช็คอินไม่ถูกต้องสำหรับ ' + act.title);
            if (ciEndStr && ciEndMs === null) throw new Error('เวลาปิดรับเช็คอินไม่ถูกต้องสำหรับ ' + act.title);
            if (ciStartMs !== null && ciEndMs !== null && ciStartMs >= ciEndMs) throw new Error('เวลาเริ่มเปิดเช็คอินต้องน้อยกว่าเวลาปิดรับเช็คอินสำหรับ ' + act.title);
          }

          const ciGeo = !!act.regCheckinRequireGeo;
          if (ciEnabled && ciGeo) {
            const latStr = String(act.checkinLat ?? '').trim();
            const lngStr = String(act.checkinLng ?? '').trim();
            const lat = latStr === '' ? NaN : Number(latStr);
            const lng = lngStr === '' ? NaN : Number(lngStr);
            if (!DE06.geo || !DE06.geo.valid(lat, lng)) throw new Error('กรุณาระบุพิกัดสถานที่เช็คอินที่ถูกต้องสำหรับ ' + act.title);
            const radius = Number(act.checkinRadius);
            if (!Number.isFinite(radius) || radius < 20 || radius > 1000) throw new Error('รัศมีเช็คอินต้องอยู่ระหว่าง 20 ถึง 1000 เมตร สำหรับ ' + act.title);
            act.checkinLat = Math.round(lat * 1e6) / 1e6;
            act.checkinLng = Math.round(lng * 1e6) / 1e6;
            act.checkinRadius = Math.round(radius);
          }
          const regGroupEnabled = !!act.regGroupEnabled;
          const regGroupMode = ['random', 'sequential', 'locked'].includes(act.regGroupMode) ? act.regGroupMode : 'random';
          const regGroupDisplay = ['both', 'icon', 'text', 'hidden'].includes(act.regGroupDisplay) ? act.regGroupDisplay : 'both';
          const cleanGroups = (Array.isArray(act.regGroups) ? act.regGroups : [])
            .map(g => ({
              name: String((g && g.name) || '').trim(),
              shape: (g && DE06.registration.shapes[g.shape]) ? g.shape : 'heart',
              color: (g && /^#[0-9a-f]{6}$/i.test(g.color)) ? g.color : '#133e87',
              lockedIds: DE06.registration.parseLockedIds(g && g.lockedIds)
            }))
            .filter(g => regGroupDisplay === 'icon' || g.name);
          if (regGroupEnabled && cleanGroups.length === 0) {
            throw new Error(regGroupDisplay === 'icon' ? 'กรุณาเพิ่มสัญลักษณ์กลุ่มอย่างน้อย 1 กลุ่ม สำหรับ ' + act.title : 'กรุณากำหนดชื่อกลุ่มอย่างน้อย 1 กลุ่ม สำหรับ ' + act.title);
          }
          const seenLockedIds = new Set();
          cleanGroups.forEach(g => {
            g.lockedIds.forEach(sid => {
              if (seenLockedIds.has(sid)) {
                throw new Error('รหัสนักศึกษา ' + sid + ' ถูกล็อกซ้ำมากกว่า 1 กลุ่ม สำหรับ ' + act.title);
              }
              seenLockedIds.add(sid);
            });
          });

          act.regPrefix = prefix;
          act.regStartNum = startNum;
          act.regEndNum = endNum;
          act.regPadDigits = padDigits;
          act.regStart = regStartStr;
          act.regEnd = regEndStr;
          act.regGroupEnabled = regGroupEnabled;
          act.regGroupMode = regGroupMode;
          act.regGroupDisplay = regGroupDisplay;
          act.regGroups = cleanGroups;
          act.regCheckinEnabled = ciEnabled;
          act.regCheckinStart = ciStartStr;
          act.regCheckinEnd = ciEndStr;
          act.regCheckinRequireGeo = ciGeo;
          act.checkinPlaceName = String(act.checkinPlaceName || '').trim();
        }
        const id = String(act.id || 'act-' + (index + 1));
        if (!id || id.includes('/')) throw new Error('รหัสกิจกรรมไม่ถูกต้อง');
        let action = "goToSection('dynamic-" + id.replace(/[^a-zA-Z0-9_-]/g, '-') + "')";
        if (act.type === 'booking') action = "goToSection('booking-section')";
        else if (act.type === 'link') action = '';
        return { ...act, id, order: index + 1, action, updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
      });
      const reservedShortCodes = new Set();
      activitySnapshot.forEach(snap => {
        const explicit = DE06.shortLink.normalize(snap.shortCode);
        if (explicit && !reservedShortCodes.has(explicit)) {
          snap.shortCode = explicit;
          reservedShortCodes.add(explicit);
        } else {
          snap.shortCode = '';
        }
      });
      activitySnapshot.forEach(snap => {
        if (snap.shortCode) return;
        const derived = DE06.shortLink.fromId(snap.id);
        const assigned = (derived && !reservedShortCodes.has(derived))
          ? derived
          : DE06.shortLink.generate(reservedShortCodes);
        snap.shortCode = assigned;
        reservedShortCodes.add(assigned);
      });
      const currentIds = new Set(activitySnapshot.map(act => act.id));
      if (currentIds.size !== activitySnapshot.length) throw new Error('รหัสกิจกรรมซ้ำ กรุณาดึงข้อมูลล่าสุด');
      const deletedIds = Array.from(loadedActivityDocuments.keys()).filter(id => !currentIds.has(id));
      if (activitySnapshot.length + deletedIds.length + 1 > 500) throw new Error('รายการเกินขีดจำกัดการบันทึกครั้งเดียว กรุณาติดต่อผู้ดูแลระบบ');
      const managedIds = Array.from(new Set([...loadedActivityDocuments.keys(), ...currentIds]));
      const configRef = db.collection('config').doc('main');
      await db.runTransaction(async transaction => {
        const remoteConfig = await transaction.get(configRef);
        const remoteActivities = await Promise.all(managedIds.map(id => transaction.get(db.collection('activities').doc(id))));
        if (!isAdminAuthenticated || adminId !== currentAdminId) throw new Error('บัญชีผู้ดูแลเปลี่ยนแล้ว');
        if (currentAdminRole !== 'master' && !(remoteConfig.exists && Array.isArray(remoteConfig.data().ADMIN_STUDENTS) && remoteConfig.data().ADMIN_STUDENTS.some(admin => String(admin.studentId) === adminId))) throw new Error('สิทธิ์ผู้ดูแลถูกยกเลิกแล้ว');
        if (loadedConfigDocument && DE06.fingerprint(remoteConfig.exists ? remoteConfig.data() : {}) !== loadedConfigDocument) throw new Error('การตั้งค่าถูกเปลี่ยนจากอีกเซสชัน กรุณาดึงข้อมูลล่าสุดก่อนบันทึก');
        remoteActivities.forEach((doc, index) => {
          const expected = loadedActivityDocuments.get(managedIds[index]);
          if (expected !== (doc.exists ? DE06.fingerprint(doc.data()) : undefined)) throw new Error('กิจกรรมถูกเปลี่ยนจากอีกเซสชัน กรุณาดึงข้อมูลล่าสุดก่อนบันทึก');
        });
        transaction.set(configRef, newConfig, { merge: true });
        deletedIds.forEach(id => transaction.delete(db.collection('activities').doc(id)));
        activitySnapshot.forEach(act => transaction.set(db.collection('activities').doc(act.id), act, { merge: true }));
      });
      appConfig = { ...appConfig, ...newConfig };
      activitySnapshot.forEach((snap, idx) => {
        if (!appActivities[idx] || appActivities[idx].id !== snap.id) return;
        if (snap.shortCode) appActivities[idx].shortCode = snap.shortCode;
        if (snap.type === 'checkin') {
          appActivities[idx].checkinLat = snap.checkinLat;
          appActivities[idx].checkinLng = snap.checkinLng;
          appActivities[idx].checkinRadius = snap.checkinRadius;
          appActivities[idx].checkinMaxAccuracy = snap.checkinMaxAccuracy;
          appActivities[idx].checkinStart = snap.checkinStart;
          appActivities[idx].checkinLateAfter = snap.checkinLateAfter;
          appActivities[idx].checkinPlaceName = snap.checkinPlaceName;
        } else if (snap.type === 'form') {
          appActivities[idx].formQuestions = snap.formQuestions;
          appActivities[idx].formMaxResponsesPerStudent = snap.formMaxResponsesPerStudent;
          appActivities[idx].formAllowEditResponse = snap.formAllowEditResponse;
          appActivities[idx].formConfirmationMsg = snap.formConfirmationMsg;
        }
      });
      loadedConfigDocument = DE06.fingerprint(appConfig);
      // Fetch committed timestamps before allowing another save.
      const saved = await db.collection('activities').orderBy('order').get();
      loadedActivityDocuments = new Map(); saved.forEach(doc => { if (currentIds.has(doc.id)) loadedActivityDocuments.set(doc.id, DE06.fingerprint(doc.data())); });
      await recordAuditLog('บันทึกการตั้งค่าระบบและกิจกรรม', 'บันทึกการตั้งค่าและกิจกรรมทั้งหมด ' + appActivities.length + ' รายการ');

      hasUnsavedActivityChanges = false;
      setSaveAllButtonState('success');
      setFloatingSaveLabel('บันทึกข้อมูลล่าสุดแล้ว', false);
      showGlobalToast('บันทึกข้อมูลสำเร็จ', 'success');
      document.getElementById('activitySaveStatus').textContent = 'บันทึกกิจกรรมแล้ว';
      renderActivitiesList();
      populateActivityDropdowns();
      updateMasterSheetLink();

    } catch (err) {
      console.error(err);
      setSaveAllButtonState('error');
      showGlobalToast('บันทึกไม่สำเร็จ: ' + err.message, 'error');
    }
  }

  // =============================================
  //  Phase 3: Master Google Sheets Multi-Tab Sync
  // =============================================
  function updateMasterSheetLink() {
    const input = document.getElementById('cfg_masterSheetUrl');
    const link = document.getElementById('btnOpenMasterSheet');
    if (!link) return;
    const raw = (input ? input.value : (appConfig.MASTER_SHEET_URL || '')).trim();
    const safe = raw ? DE06.safeUrl(raw) : '';
    if (safe) {
      link.href = safe;
      link.hidden = false;
    } else {
      link.removeAttribute('href');
      link.hidden = true;
    }
  }

  function updateSheetSyncButtons(selectedId) {
    const syncBtn = document.getElementById('btnSyncSheetTab');
    const openLink = document.getElementById('btnOpenSheetTab');
    if (!syncBtn || !openLink) return;
    if (!selectedId) {
      syncBtn.hidden = true;
      openLink.hidden = true;
      return;
    }
    syncBtn.hidden = false;
    let url = '';
    if (selectedId === '__bookings__' || selectedId === '__inquiries__') {
      const tabInfo = appConfig.SHEET_TABS && appConfig.SHEET_TABS[selectedId];
      url = (tabInfo && tabInfo.sheetUrl) || appConfig.MASTER_SHEET_URL || '';
    } else {
      const act = appActivities.find(a => a.id === selectedId);
      url = (act && act.sheetUrl) || appConfig.MASTER_SHEET_URL || '';
    }
    const safe = url ? DE06.safeUrl(url) : '';
    if (safe) {
      openLink.href = safe;
      openLink.hidden = false;
    } else {
      openLink.removeAttribute('href');
      openLink.hidden = true;
    }
  }

  async function syncCurrentResponseToSheet() {
    if (!isAdminAuthenticated) return alert('กรุณาเข้าสู่ระบบก่อน');
    const selectedId = document.getElementById('responseActivitySelect')?.value || '';
    if (!selectedId) return showGlobalToast('กรุณาเลือกข้อมูลหรือกิจกรรมก่อนซิงค์', 'error');

    const syncBtn = document.getElementById('btnSyncSheetTab');
    const statusEl = document.getElementById('sheetSyncStatus');
    let tabName = '';
    let headers = [];
    let rows = [];

    if (selectedId === '__bookings__') {
      if (!bookingsComplete) return showGlobalToast('กรุณารอให้ข้อมูลการจองโหลดครบก่อนซิงค์', 'error');
      const built = buildBookingExportRows();
      tabName = 'การจองเสื้อช็อป';
      headers = built.headers;
      rows = built.rows;
    } else if (selectedId === '__inquiries__') {
      tabName = 'ข้อความสอบถาม';
      headers = ['วัน-เวลา', 'รหัสนักศึกษา', 'ชื่อ-สกุล', 'หัวข้อ', 'ข้อความ', 'ติดต่อ', 'สถานะ'];
      rows = allInquiriesList.map(inq => [
        inq.createdAtStr || '',
        inq.studentId || '',
        inq.studentName || '',
        inq.topic || 'สอบถามทั่วไป',
        inq.message || '',
        inq.contact || '',
        inq.status === 'resolved' ? 'ตอบแล้ว' : 'รอดำเนินการ'
      ]);
    } else {
      const act = appActivities.find(a => a.id === selectedId);
      if (!act) return showGlobalToast('ไม่พบข้อมูลกิจกรรมที่เลือก', 'error');
      tabName = DE06.sheets.sanitizeTabName(act.sheetTabName || act.title || act.id);
      headers = Array.isArray(currentLoadedResponses.headers) ? currentLoadedResponses.headers : [];
      rows = Array.isArray(currentLoadedResponses.data) ? currentLoadedResponses.data : [];
      if (!headers.length) return showGlobalToast('กรุณารอโหลดผลตอบกลับให้เสร็จก่อนซิงค์', 'error');
    }

    if (syncBtn) { syncBtn.disabled = true; syncBtn.classList.add('is-loading'); }
    if (statusEl) statusEl.textContent = 'กำลังซิงค์เข้า Google Sheets...';
    showGlobalToast('กำลังซิงค์เข้า Google Sheets...', 'loading');

    try {
      const res = await DE06.sheets.syncTab(API_URL, 'replaceActivitySheet', {
        activityId: selectedId,
        tabName: DE06.sheets.sanitizeTabName(tabName),
        headers,
        rows
      });
      if (!res || (!res.ok && !res.success)) {
        throw new Error((res && res.message) || 'Google Apps Script ไม่ตอบสนองหรือยังไม่ได้ติดตั้งโค้ดซิงค์แท็บ');
      }

      const returnedUrl = DE06.safeUrl(res.sheetUrl || '');
      if (selectedId === '__bookings__' || selectedId === '__inquiries__') {
        const nextTabs = { ...(appConfig.SHEET_TABS || {}), [selectedId]: { tabName: res.tabName || tabName, gid: res.gid ?? null, sheetUrl: returnedUrl } };
        appConfig.SHEET_TABS = nextTabs;
        try {
          await db.collection('config').doc('main').set({ SHEET_TABS: nextTabs }, { merge: true });
          const cfgSnap = await db.collection('config').doc('main').get();
          if (cfgSnap.exists) loadedConfigDocument = DE06.fingerprint(cfgSnap.data());
        } catch (errCfg) {
          console.warn('Save sheet tab metadata notice:', errCfg.message);
        }
      } else {
        const act = appActivities.find(a => a.id === selectedId);
        if (act) {
          act.sheetTabName = res.tabName || tabName;
          if (res.gid !== undefined) act.sheetGid = res.gid;
          if (returnedUrl) act.sheetUrl = returnedUrl;
          try {
            await db.collection('activities').doc(act.id).set({
              sheetTabName: act.sheetTabName,
              sheetGid: act.sheetGid ?? null,
              sheetUrl: act.sheetUrl || ''
            }, { merge: true });
            const actSnap = await db.collection('activities').doc(act.id).get();
            if (actSnap.exists) loadedActivityDocuments.set(act.id, DE06.fingerprint(actSnap.data()));
          } catch (errAct) {
            console.warn('Save activity sheet metadata notice:', errAct.message);
          }
        }
      }

      updateSheetSyncButtons(selectedId);
      const countText = `ซิงค์แท็บ "${res.tabName || tabName}" สำเร็จ ${rows.length} แถว`;
      if (statusEl) statusEl.textContent = countText;
      showGlobalToast(countText, 'success');
      recordAuditLog('ซิงค์ Google Sheets', countText);
    } catch (err) {
      console.error(err);
      const errMsg = 'ซิงค์ Google Sheets ไม่สำเร็จ: ' + (err && err.message ? err.message : 'เกิดข้อผิดพลาด');
      if (statusEl) statusEl.textContent = errMsg;
      showGlobalToast(errMsg, 'error');
    } finally {
      if (syncBtn) { syncBtn.disabled = false; syncBtn.classList.remove('is-loading'); }
    }
  }

  // =============================================
  //  Phase 4: Web Push Notification Sender
  // =============================================
  async function loadPushSubscriberCount() {
    if (!isAdminAuthenticated) return;
    const countEl = document.getElementById('pushSubCount');
    const refreshBtn = document.getElementById('btnRefreshPushCount');
    if (!countEl) return;
    countEl.textContent = 'กำลังตรวจสอบ...';
    if (refreshBtn) refreshBtn.classList.add('is-loading');

    const endpoints = new Set();
    try {
      const snap = await DE06.allDocuments(db.collection('push_subscriptions'));
      snap.forEach(doc => {
        const d = doc.data() || {};
        if (d.endpoint) endpoints.add(String(d.endpoint));
      });
    } catch (errPrimary) {
      if (!isPermissionError(errPrimary)) console.warn('Push subscriptions read notice:', errPrimary.message);
    }
    try {
      const fbSnap = await DE06.allDocuments(db.collection('dynamic_submissions').where('formType', '==', 'push_subscription'));
      fbSnap.forEach(doc => {
        const d = doc.data() || {};
        if (d.endpoint) endpoints.add(String(d.endpoint));
      });
    } catch (errFb) {
      if (!isPermissionError(errFb)) console.warn('Push subscriptions fallback notice:', errFb.message);
    } finally {
      if (refreshBtn) refreshBtn.classList.remove('is-loading');
    }
    countEl.textContent = `อุปกรณ์รับแจ้งเตือน ${endpoints.size} เครื่อง`;
  }

  function resolvePushTargetUrl(targetVal) {
    const base = 'https://de06.space/';
    if (!targetVal) return base + 'index.html';
    if (targetVal === 'booking-section') return base + 'booking.html';
    if (targetVal.startsWith('dynamic-')) {
      const actId = targetVal.slice('dynamic-'.length);
      const act = (appActivities || []).find(a => a && a.id === actId);
      return DE06.shortLink.buildUrl(act || actId, base);
    }
    return base + 'index.html';
  }

  async function sendPushNotification() {
    if (!isAdminAuthenticated) return alert('กรุณาเข้าสู่ระบบก่อน');
    const workerRaw = (document.getElementById('cfg_pushWorkerUrl')?.value || appConfig.PUSH_WORKER_URL || '').trim();
    const workerUrl = workerRaw ? DE06.safeUrl(workerRaw).replace(/\/+$/, '') : '';
    const title = (document.getElementById('push_title')?.value || '').trim();
    const body = (document.getElementById('push_body')?.value || '').trim();
    const targetVal = document.getElementById('push_target')?.value || '';
    const secret = (document.getElementById('push_secret')?.value || '').trim();
    const statusEl = document.getElementById('pushSendStatus');
    const sendBtn = document.getElementById('btnSendPush');

    if (!workerUrl) return showGlobalToast('กรุณาระบุ Push Worker URL ในแท็บตั้งค่าระบบก่อนส่ง', 'error');
    if (!title) return showGlobalToast('กรุณาระบุหัวข้อแจ้งเตือน', 'error');
    if (!body) return showGlobalToast('กรุณาระบุข้อความแจ้งเตือน', 'error');
    if (!secret) return showGlobalToast('กรุณาระบุรหัสส่งแจ้งเตือน', 'error');

    DE06.session.setItem('de06_push_secret', secret);
    const targetUrl = resolvePushTargetUrl(targetVal);

    if (sendBtn) { sendBtn.disabled = true; sendBtn.classList.add('is-loading'); }
    if (statusEl) statusEl.textContent = 'กำลังส่งแจ้งเตือน...';
    showGlobalToast('กำลังส่งแจ้งเตือน...', 'loading');

    try {
      const res = await fetch(workerUrl + '/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Push-Secret': secret
        },
        body: JSON.stringify({ title, body, url: targetUrl })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.message || ('ส่งไม่สำเร็จ รหัสสถานะ ' + res.status));
      }
      const summary = `ส่งแจ้งเตือนสำเร็จ ${data.sent || 0} เครื่อง · ล้มเหลว ${data.failed || 0} เครื่อง · ล้างอุปกรณ์หมดอายุ ${data.pruned || 0} เครื่อง`;
      if (statusEl) statusEl.textContent = summary;
      showGlobalToast('ส่งแจ้งเตือนสำเร็จ', 'success');
      recordAuditLog('ส่งแจ้งเตือนเข้าโทรศัพท์', title + ' · ' + summary);
      loadPushSubscriberCount();
    } catch (err) {
      console.error(err);
      const errText = 'ส่งแจ้งเตือนไม่สำเร็จ: ' + (err && err.message ? err.message : 'ไม่สามารถเชื่อมต่อ Push Worker ได้');
      if (statusEl) statusEl.textContent = errText;
      showGlobalToast(errText, 'error');
    } finally {
      if (sendBtn) { sendBtn.disabled = false; sendBtn.classList.remove('is-loading'); }
    }
  }

  // =============================================
  //  Helpers
  // =============================================
  let globalToastTimer = null;
  let globalToastLeaveTimer = null;
  let saveBtnResetTimer = null;

  function setFloatingSaveLabel(text, isDirty) {
    const labelEl = document.getElementById('floatingSaveLabel');
    if (!labelEl) return;
    labelEl.textContent = text;
    labelEl.classList.toggle('is-dirty', !!isDirty);
  }

  function setSaveAllButtonState(state) {
    const btn = document.getElementById('btnSaveAllChanges');
    if (!btn) return;
    clearTimeout(saveBtnResetTimer);
    saveBtnResetTimer = null;
    const prevState = btn.dataset.saveState || 'idle';
    const spinner = (typeof DE06 !== 'undefined' && DE06.motion && DE06.motion.spinnerSvg) || '<span class="ui-spinner ui-spinner-sm" aria-hidden="true"></span>';
    const checkIcon = (typeof DE06 !== 'undefined' && DE06.motion && DE06.motion.checkSvg) || uiIcon('check');

    if (state === 'loading') {
      btn.disabled = true;
      btn.classList.add('is-loading');
      btn.dataset.saveState = 'loading';
      btn.innerHTML = `<span class="ui-btn-state-in">${spinner}<span>กำลังบันทึก...</span></span>`;
      return;
    }

    btn.disabled = false;
    btn.classList.remove('is-loading');
    if (state === 'success') {
      btn.dataset.saveState = 'success';
      btn.innerHTML = `<span class="ui-btn-state-in">${checkIcon}<span>บันทึกเรียบร้อย</span></span>`;
      saveBtnResetTimer = setTimeout(() => {
        if (btn.dataset.saveState === 'success') setSaveAllButtonState('idle');
      }, 4000);
      return;
    }

    if (state === 'error') {
      btn.dataset.saveState = 'error';
      btn.innerHTML = `<span class="ui-btn-state-in">${uiIcon('alertCircle')}<span>บันทึกไม่สำเร็จ ลองอีกครั้ง</span></span>`;
      saveBtnResetTimer = setTimeout(() => {
        if (btn.dataset.saveState === 'error') setSaveAllButtonState('idle');
      }, 5000);
      return;
    }

    delete btn.dataset.saveState;
    const idleContent = uiIcon('save') + '<span>บันทึกข้อมูลทั้งหมด</span>';
    btn.innerHTML = prevState !== 'idle' ? `<span class="ui-btn-state-in">${idleContent}</span>` : idleContent;
  }

  function showGlobalToast(msg, type) {
    const el = document.getElementById('globalMsg');
    if (!el) return;
    clearTimeout(globalToastTimer);
    clearTimeout(globalToastLeaveTimer);
    globalToastTimer = null;
    globalToastLeaveTimer = null;
    el.innerHTML = `<div class="msg-box msg-${type}">${escapeHtml(msg)}</div>`;
    if (type === 'success') {
      globalToastTimer = setTimeout(() => {
        const box = el.querySelector('.msg-box');
        if (!box) { el.innerHTML = ''; return; }
        box.classList.add('is-leaving');
        globalToastLeaveTimer = setTimeout(() => { el.innerHTML = ''; }, 150);
      }, 3850);
    }
  }

  function isPermissionError(err) {
    if (typeof DE06 !== 'undefined' && typeof DE06.isPermissionError === 'function') return DE06.isPermissionError(err);
    return !!(err && (err.code === 'permission-denied' || (err.message && /permissions|permission-denied/i.test(err.message))));
  }

  function escapeHtml(str) {
    return DE06.escape(str);
  }

  // =============================================
  //  Admin Access Tracking & Logs
  // =============================================
  function getDeviceInfo() {
    const ua = navigator.userAgent;
    let os = "Desktop / PC";
    let deviceModel = "";
    let browser = "Web Browser";

    if (/iPhone/i.test(ua)) {
      os = "iOS";
      deviceModel = "iPhone";
    } else if (/iPad/i.test(ua)) {
      os = "iPadOS";
      deviceModel = "iPad";
    } else if (/Android/i.test(ua)) {
      os = "Android";
      const modelMatch = ua.match(/Android\s+([\d.]+);\s*([^;)]+)\s*Build/i) || ua.match(/Android\s+([\d.]+);\s*([^;)]+)\)/i);
      if (modelMatch && modelMatch[2]) {
        deviceModel = modelMatch[2].trim();
      } else {
        deviceModel = "Android Device";
      }
    } else if (/Windows NT 10.0/i.test(ua)) {
      os = "Windows 10/11";
      deviceModel = "PC / Laptop";
    } else if (/Windows NT 6.3/i.test(ua)) {
      os = "Windows 8.1";
      deviceModel = "PC / Laptop";
    } else if (/Windows NT 6.1/i.test(ua)) {
      os = "Windows 7";
      deviceModel = "PC / Laptop";
    } else if (/Macintosh|Mac OS X/i.test(ua)) {
      os = "macOS";
      deviceModel = "Mac / MacBook";
    } else if (/Linux/i.test(ua)) {
      os = "Linux";
      deviceModel = "Linux Machine";
    }

    if (/Edg\//i.test(ua)) browser = "Microsoft Edge";
    else if (/Chrome\//i.test(ua) && !/Chromium|Edg/i.test(ua)) browser = "Google Chrome";
    else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = "Apple Safari";
    else if (/Firefox\//i.test(ua)) browser = "Mozilla Firefox";
    else if (/OPR\/|Opera\//i.test(ua)) browser = "Opera";

    if (deviceModel && os) {
      return `${deviceModel} (${os} • ${browser})`;
    }
    return `${os} (${browser})`;
  }

  async function fetchClientIP() {
    for (const url of ['https://api.ipify.org?format=json', 'https://api64.ipify.org?format=json']) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3500);
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeoutId);
        if (res.ok) {
          const data = await res.json();
          if (data && data.ip) return data.ip;
        }
      } catch (e) {}
    }

    return 'ไม่สามารถระบุ IP ได้';
  }

  async function recordAdminAccessLog(status = 'success') {
    try {
      const device = getDeviceInfo();
      const ip = await fetchClientIP();
      const now = new Date();
      const formattedTime = now.toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' });
      const newLog = {
        id: 'log_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
        ip: ip,
        device: device,
        userAgent: navigator.userAgent,
        status: status,
        formattedTime: formattedTime,
        timestampMs: Date.now()
      };

      // 1. Save to LocalStorage for instant local cache
      try {
        let localLogs = JSON.parse(DE06.storage.getItem('de06_admin_logs') || '[]');
        if (!Array.isArray(localLogs)) localLogs = [];
        localLogs.unshift(newLog);
        if (localLogs.length > 80) localLogs = localLogs.slice(0, 80);
        DE06.storage.setItem('de06_admin_logs', JSON.stringify(localLogs));
      } catch (e) {}

      // 2. Primary cloud storage: in config/admin_logs (100% permitted by Firebase Security Rules)
      try {
        const logDocRef = db.collection('config').doc('admin_logs');
        const docSnap = await logDocRef.get();
        let existingLogs = [];
        if (docSnap.exists && Array.isArray(docSnap.data().logs)) {
          existingLogs = docSnap.data().logs;
        }
        existingLogs.unshift(newLog);
        if (existingLogs.length > 80) existingLogs = existingLogs.slice(0, 80);
        await logDocRef.set({
          logs: existingLogs,
          lastUpdated: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      } catch (errConfig) {
        console.warn('Config admin_logs update notice:', errConfig.message);
      }

      // 3. Fallback try to collection admin_logs (if ever permitted)
      try {
        await db.collection('admin_logs').add({
          ...newLog,
          timestamp: firebase.firestore.FieldValue.serverTimestamp()
        });
      } catch (errColl) {
        // Silently ignored if collection permissions are not set
      }

    } catch (e) {
      console.warn('Failed to record admin access log:', e);
    }
  }

  // =============================================
  //  Inquiries Management
  // =============================================
  let allInquiriesList = [];

  async function loadInquiriesData() {
    if (!isAdminAuthenticated) return;
    const identity = currentAdminId;
    return DE06.request('admin:loadInquiriesData:' + identity, () => { if (isAdminAuthenticated && identity === currentAdminId) return read_loadInquiriesData(); }, 30000);
  }
  async function read_loadInquiriesData() {
    if (!isAdminAuthenticated) return;
    const identity = currentAdminId; const epoch = initialGeneration;
    const container = document.getElementById('inquiriesContainer');
    if (!container) return;
    if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;
    container.innerHTML = '<div class="admin-loading-state"><span class="ui-spinner ui-spinner-lg" aria-hidden="true"></span><span>กำลังโหลดข้อความ...</span></div>';

    try {
      let inqList = [];
      try {
        const snap = await DE06.allDocuments(db.collection('inquiries').orderBy('createdAt', 'desc'), 200, true);
        if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;
        snap.forEach(doc => {
          inqList.push({ id: doc.id, sourceColl: 'inquiries', ...doc.data() });
        });
      } catch (errInq) {
        console.warn('Inquiries direct collection notice:', errInq.message);
      }

      // Fallback read from dynamic_submissions (activityId == 'inquiries')
      try {
        const fbSnap = await DE06.allDocuments(db.collection('dynamic_submissions').where('activityId', '==', 'inquiries'));
        if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;
        fbSnap.forEach(doc => {
          if (!inqList.some(item => item.id === doc.id)) {
            inqList.push({ id: doc.id, sourceColl: 'dynamic_submissions', ...doc.data() });
          }
        });
      } catch (errFb) {
        console.warn('Inquiries dynamic_submissions notice:', errFb.message);
      }

      // Sort by createdAt descending
      inqList.sort((a, b) => {
        const timeA = a.createdAtMs || (a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0);
        const timeB = b.createdAtMs || (b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0);
        return timeB - timeA;
      });

      allInquiriesList = inqList;

      if (allInquiriesList.length === 0) {
        if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;
        container.innerHTML = '<div class="admin-empty-state">ยังไม่มีข้อความสอบถาม</div>';
        return;
      }

      let rows = '';
      allInquiriesList.forEach((inq, idx) => {
        const timeStr = inq.createdAtStr || (inq.createdAt ? (inq.createdAt.toDate ? inq.createdAt.toDate().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }) : inq.createdAt) : '-');
        const isResolved = inq.status === 'resolved';
        const statusBadge = isResolved ?
          '<span class="admin-badge is-green">ตอบแล้ว</span>' :
          '<span class="admin-badge is-amber">รอดำเนินการ</span>';

        const toggleBtn = isResolved ?
          `<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="setInquiryStatus(${DE06.arg(inq.id)}, 'pending')">${uiIcon('undo')}<span>รอดำเนินการ</span></button>` :
          `<button type="button" class="ui-btn ui-btn-success ui-btn-sm" onclick="setInquiryStatus(${DE06.arg(inq.id)}, 'resolved')">${uiIcon('check')}<span>ตอบแล้ว</span></button>`;

        rows += `
          <tr>
            <td class="admin-cell-center admin-table-sub">${idx + 1}</td>
            <td class="admin-cell-nowrap">${escapeHtml(timeStr)}</td>
            <td class="admin-cell-nowrap">
              <div class="admin-table-primary">${escapeHtml(inq.studentName || 'นักศึกษา')}</div>
              <div class="admin-table-sub">${escapeHtml(inq.studentId || '-')}</div>
            </td>
            <td>${escapeHtml(inq.topic || 'สอบถามทั่วไป')}</td>
            <td style="max-width: 20rem; line-height: 1.6;">
              ${escapeHtml(inq.message || '')}
              ${inq.contact ? `<div class="admin-table-sub" style="margin-top:0.25rem;"><b>ติดต่อ:</b> ${escapeHtml(inq.contact)}</div>` : ''}
            </td>
            <td class="admin-cell-center">${statusBadge}</td>
            <td class="admin-cell-nowrap">
              <div class="checkin-action-group">
                ${toggleBtn}
                <button type="button" class="ui-icon-btn ui-icon-btn-danger" onclick="deleteInquiry(${DE06.arg(inq.id)})" aria-label="ลบข้อความสอบถาม" title="ลบ">${uiIcon('trash')}</button>
              </div>
            </td>
          </tr>
        `;
      });

      if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;

      container.innerHTML = `
        <div class="data-table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th class="admin-cell-center" style="width: 3rem;">ลำดับ</th>
                <th>วัน-เวลา</th>
                <th>ผู้สอบถาม</th>
                <th>หัวข้อ</th>
                <th>ข้อความสอบถาม</th>
                <th class="admin-cell-center">สถานะ</th>
                <th class="admin-cell-center">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              ${rows}
            </tbody>
          </table>
        </div>
      `;
      DE06.paginate(container);
    } catch(err) {
      console.error(err);
      if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;
      container.innerHTML = '<div class="msg-box msg-error">เกิดข้อผิดพลาดในการดึงข้อความ: ' + escapeHtml(err.message) + '</div>';
    }
  }

  async function setInquiryStatus(...args) {
    return runAdminWrite('setInquiryStatus', perform_setInquiryStatus, args);
  }
  async function perform_setInquiryStatus(docId, newStatus) {
    if (!isAdminAuthenticated) return alert('กรุณาเข้าสู่ระบบก่อน');
    try {
      const inq = allInquiriesList.find(x => x.id === docId);
      const collName = (inq && inq.sourceColl) ? inq.sourceColl : 'inquiries';
      try {
        await db.collection(collName).doc(docId).update({
          status: newStatus,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      } catch (errUp) {
        const altColl = collName === 'inquiries' ? 'dynamic_submissions' : 'inquiries';
        await db.collection(altColl).doc(docId).update({
          status: newStatus,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      }
      showGlobalToast('อัปเดตสถานะสำเร็จ', 'success');
      recordAuditLog('เปลี่ยนสถานะข้อความสอบถาม', 'เปลี่ยนสถานะข้อความสอบถาม #' + docId + ' เป็น ' + (newStatus === 'resolved' ? 'ตอบกลับแล้ว' : 'รอดำเนินการ'));
      loadInquiriesData();
    } catch(e) {
      alert('ไม่สามารถอัปเดตสถานะได้: ' + e.message);
    }
  }

  async function deleteInquiry(...args) {
    return runAdminWrite('deleteInquiry', perform_deleteInquiry, args);
  }
  async function perform_deleteInquiry(docId) {
    if (!isAdminAuthenticated) return alert('กรุณาเข้าสู่ระบบก่อน');
    if (!confirm('ลบข้อความสอบถามนี้หรือไม่?')) return;
    try {
      const inq = allInquiriesList.find(x => x.id === docId);
      const collName = (inq && inq.sourceColl) ? inq.sourceColl : 'inquiries';
      try {
        await db.collection(collName).doc(docId).delete();
      } catch (errDel) {
        const altColl = collName === 'inquiries' ? 'dynamic_submissions' : 'inquiries';
        await db.collection(altColl).doc(docId).delete();
      }
      showGlobalToast('ลบข้อความสำเร็จ', 'success');
      recordAuditLog('ลบข้อความสอบถาม', 'ลบข้อความสอบถาม #' + docId);
      loadInquiriesData();
    } catch(e) {
      alert('เกิดข้อผิดพลาดในการลบ: ' + e.message);
    }
  }

  // =============================================
  //  Multi-Admin Student Management & Action Audit Logging
  // =============================================
  async function recordAuditLog(action, details) {
    const logEntry = {
      action: action,
      details: details,
      adminId: currentAdminId || 'master',
      adminName: currentAdminName || 'แอดมินหลัก',
      role: currentAdminRole || 'master',
      timestampMs: Date.now(),
      formattedTime: new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })
    };

    try {
      const localLogs = JSON.parse(DE06.storage.getItem('de06_audit_logs') || '[]');
      localLogs.unshift(logEntry);
      if (localLogs.length > 200) localLogs.pop();
      DE06.storage.setItem('de06_audit_logs', JSON.stringify(localLogs));
    } catch (e) {}

    try {
      await db.collection('admin_audit_logs').add({
        ...logEntry,
        timestamp: firebase.firestore.FieldValue.serverTimestamp()
      });
    } catch (errColl) {
      console.warn('Audit log collection write notice:', errColl.message);
    }

    try {
      const docRef = db.collection('config').doc('audit_logs');
      const docSnap = await docRef.get();
      let existing = [];
      if (docSnap.exists && Array.isArray(docSnap.data().logs)) {
        existing = docSnap.data().logs;
      }
      existing.unshift(logEntry);
      if (existing.length > 100) existing = existing.slice(0, 100);
      await docRef.set({ logs: existing }, { merge: true });
    } catch (errDoc) {
      console.warn('Audit log doc write notice:', errDoc.message);
    }
  }

  async function lookupStudentNameForAdmin(studentId) {
    const cleanId = (studentId || '').trim();
    const nameInput = document.getElementById('newAdminStudentName');
    const msgEl = document.getElementById('newAdminLookupMsg');
    if (!cleanId) {
      if (msgEl) msgEl.innerText = '';
      return;
    }
    if (cleanId.length < 5) return;

    if (msgEl) msgEl.innerText = 'กำลังค้นหา...';

    const cached = DE06.storage.getItem('de06_student_' + cleanId);
    if (cached) {
      try {
        const c = JSON.parse(cached);
        if (c.name) {
          if (nameInput) nameInput.value = c.name;
          if (msgEl) msgEl.innerHTML = '<span style="color:#15803d;">พบชื่อ: ' + escapeHtml(c.name) + '</span>';
          return;
        }
      } catch (e) {}
    }

    try {
      const snap = await db.collection('students').doc(cleanId).get();
      if (snap.exists && snap.data().name) {
        const name = snap.data().name;
        if (nameInput) nameInput.value = name;
        if (msgEl) msgEl.innerHTML = '<span style="color:#15803d;">พบข้อมูล: ' + escapeHtml(name) + '</span>';
      } else {
        if (msgEl) msgEl.innerHTML = '<span style="color:#64748b;">ไม่พบรายชื่อ ระบุชื่อเองได้</span>';
      }
    } catch (err) {
      if (msgEl) msgEl.innerHTML = '<span style="color:#64748b;">ระบุชื่อเองได้</span>';
    }
  }

  async function addStudentAdmin(...args) {
    return runAdminWrite('addStudentAdmin', perform_addStudentAdmin, args);
  }
  async function perform_addStudentAdmin() {
    if (currentAdminRole !== 'master') {
      alert('เฉพาะแอดมินหลักเท่านั้นที่เพิ่มแอดมินได้');
      return;
    }

    const studentId = document.getElementById('newAdminStudentId').value.trim();
    const studentName = document.getElementById('newAdminStudentName').value.trim();

    if (!studentId) {
      alert('กรุณากรอกรหัสนักศึกษา');
      return;
    }
    if (!studentName) {
      alert('กรุณากรอกชื่อ-สกุลนักศึกษา');
      return;
    }

    if (!appConfig.ADMIN_STUDENTS) appConfig.ADMIN_STUDENTS = [];

    const exists = appConfig.ADMIN_STUDENTS.some(a => a.studentId === studentId);
    if (exists) {
      alert('รหัสนักศึกษานี้เป็นแอดมินอยู่แล้ว');
      return;
    }

    const newAdmin = {
      studentId: studentId,
      name: studentName,
      addedAt: new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }),
      addedBy: currentAdminName || 'แอดมินหลัก'
    };



    showGlobalToast('กำลังบันทึก...', 'loading');
    try {
      const configRef = db.collection('config').doc('main');
      await db.runTransaction(async transaction => {
        const doc = await transaction.get(configRef);
        if (!isAdminAuthenticated || currentAdminRole !== 'master') throw new Error('สิทธิ์ผู้ดูแลเปลี่ยนแล้ว');
        const config = doc.exists ? doc.data() : {};
        const admins = Array.isArray(config.ADMIN_STUDENTS) ? config.ADMIN_STUDENTS : [];
        if (admins.some(admin => admin.studentId === studentId)) throw new Error('นักศึกษานี้เป็นผู้ดูแลอยู่แล้ว กรุณาดึงข้อมูลล่าสุด');
        transaction.set(configRef, { ADMIN_STUDENTS: admins.concat(newAdmin) }, { merge: true });
      });
      const savedConfig = await configRef.get(); appConfig = savedConfig.data() || appConfig; loadedConfigDocument = DE06.fingerprint(appConfig);

      await recordAuditLog('เพิ่มผู้ดูแลระบบ', 'เพิ่มนักศึกษา ' + studentId + ' ' + studentName + ' เป็นแอดมินร่วม');

      showGlobalToast('เพิ่มแอดมินสำเร็จ', 'success');
      document.getElementById('newAdminStudentId').value = '';
      document.getElementById('newAdminStudentName').value = '';
      document.getElementById('newAdminLookupMsg').innerText = '';
      renderStudentAdminsList();
    } catch (e) {
      alert('เกิดข้อผิดพลาด: ' + e.message);
    }
  }

  async function removeStudentAdmin(...args) {
    return runAdminWrite('removeStudentAdmin', perform_removeStudentAdmin, args);
  }
  async function perform_removeStudentAdmin(studentId) {
    if (currentAdminRole !== 'master') {
      alert('เฉพาะแอดมินหลักเท่านั้นที่ลบแอดมินได้');
      return;
    }

    const targetAdmin = (appConfig.ADMIN_STUDENTS || []).find(a => a.studentId === studentId);
    const targetName = targetAdmin ? targetAdmin.name : studentId;

    if (!confirm('ยกเลิกสิทธิ์แอดมินของ ' + studentId + ' ' + targetName + ' หรือไม่?')) {
      return;
    }



    showGlobalToast('กำลังยกเลิกสิทธิ์...', 'loading');
    try {
      const configRef = db.collection('config').doc('main');
      await db.runTransaction(async transaction => {
        const doc = await transaction.get(configRef);
        if (!isAdminAuthenticated || currentAdminRole !== 'master') throw new Error('สิทธิ์ผู้ดูแลเปลี่ยนแล้ว');
        const config = doc.exists ? doc.data() : {};
        const admins = Array.isArray(config.ADMIN_STUDENTS) ? config.ADMIN_STUDENTS : [];
        transaction.set(configRef, { ADMIN_STUDENTS: admins.filter(admin => admin.studentId !== studentId) }, { merge: true });
      });
      const savedConfig = await configRef.get(); appConfig = savedConfig.data() || appConfig; loadedConfigDocument = DE06.fingerprint(appConfig);

      await recordAuditLog('ลบผู้ดูแลระบบ', 'ยกเลิกสิทธิ์แอดมินของนักศึกษา ' + studentId + ' ' + targetName);

      showGlobalToast('ยกเลิกสิทธิ์สำเร็จ', 'success');
      renderStudentAdminsList();
    } catch (e) {
      alert('เกิดข้อผิดพลาด: ' + e.message);
    }
  }

  function renderStudentAdminsList() {
    const container = document.getElementById('studentAdminsTableContainer');
    if (!container) return;

    const list = appConfig.ADMIN_STUDENTS || [];
    if (list.length === 0) {
      container.innerHTML = '<div class="admin-empty-state">ยังไม่มีนักศึกษาผู้ดูแล</div>';
      return;
    }

    let rows = '';
    list.forEach((admin, idx) => {
      rows += `
        <tr>
          <td class="admin-cell-center admin-table-sub">${idx + 1}</td>
          <td class="admin-table-primary admin-cell-nowrap">${escapeHtml(admin.studentId)}</td>
          <td>${escapeHtml(admin.name)}</td>
          <td class="admin-table-sub admin-cell-nowrap">${escapeHtml(admin.addedAt || '-')}</td>
          <td class="admin-table-sub">${escapeHtml(admin.addedBy || 'แอดมินหลัก')}</td>
          <td class="admin-cell-center">
            <button type="button" class="ui-btn ui-btn-danger-soft ui-btn-sm" onclick="removeStudentAdmin(${DE06.arg(admin.studentId)})">${uiIcon('trash')}<span>ยกเลิกสิทธิ์</span></button>
          </td>
        </tr>
      `;
    });

    container.innerHTML = `
      <div class="data-table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th class="admin-cell-center" style="width: 3rem;">ลำดับ</th>
              <th>รหัสนักศึกษา</th>
              <th>ชื่อ-สกุล</th>
              <th>วันที่เพิ่มสิทธิ์</th>
              <th>ผู้เพิ่มสิทธิ์</th>
              <th class="admin-cell-center">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    `;
  }

  async function loadAdminAuditLogs() {
    if (!isAdminAuthenticated) return;
    const identity = currentAdminId;
    return DE06.request('admin:loadAdminAuditLogs:' + identity, () => { if (isAdminAuthenticated && identity === currentAdminId) return read_loadAdminAuditLogs(); }, 30000);
  }
  async function read_loadAdminAuditLogs() {
    if (!isAdminAuthenticated || currentAdminRole !== 'master') return;
    const identity = currentAdminId; const epoch = initialGeneration;
    const container = document.getElementById('adminAuditLogsContainer');
    if (!container) return;
    if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;
    container.innerHTML = '<div class="admin-loading-state"><span class="ui-spinner ui-spinner-lg" aria-hidden="true"></span><span>กำลังโหลดประวัติการแก้ไข...</span></div>';

    let allLogs = [];

    try {
      const docSnap = await db.collection('config').doc('audit_logs').get();
        if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;
      if (docSnap.exists && Array.isArray(docSnap.data().logs)) {
        allLogs = docSnap.data().logs;
      }
    } catch (errConfig) {
      console.warn('Load audit logs from config doc:', errConfig.message);
    }

    if (allLogs.length === 0) {
      try {
        const snap = await db.collection('admin_audit_logs').orderBy('timestamp', 'desc').limit(100).get();
        if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;
        snap.forEach(doc => {
          const d = doc.data();
          const timeStr = d.formattedTime || (d.timestamp ? d.timestamp.toDate().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }) : '-');
          allLogs.push({
            id: doc.id,
            action: d.action || 'แก้ไขข้อมูล',
            details: d.details || '-',
            adminId: d.adminId || 'ไม่ระบุ',
            adminName: d.adminName || 'ไม่ระบุ',
            role: d.role || 'subadmin',
            formattedTime: timeStr,
            timestampMs: d.timestampMs || (d.timestamp ? d.timestamp.toMillis() : Date.now())
          });
        });
      } catch (errColl) {
        console.warn('Load audit logs from collection notice:', errColl.message);
      }
    }

    try {
      const localLogs = JSON.parse(DE06.storage.getItem('de06_audit_logs') || '[]');
      if (Array.isArray(localLogs) && localLogs.length > 0) {
        const existingKeys = new Set(allLogs.map(l => (l.formattedTime || '') + '_' + (l.action || '') + '_' + (l.adminId || '')));
        localLogs.forEach(l => {
          const key = (l.formattedTime || '') + '_' + (l.action || '') + '_' + (l.adminId || '');
          if (!existingKeys.has(key)) {
            allLogs.push(l);
          }
        });
      }
    } catch (e) {}

    allLogs.sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));
    allLogs = allLogs.slice(0, 100);

    if (allLogs.length === 0) {
      if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;
      container.innerHTML = '<div class="admin-empty-state">ยังไม่มีประวัติการแก้ไข</div>';
      return;
    }

    let rows = '';
    allLogs.forEach((log, idx) => {
      const roleBadge = log.role === 'master' ?
        '<span class="admin-badge is-blue">แอดมินหลัก</span>' :
        '<span class="admin-badge is-green">นักศึกษาผู้ดูแล</span>';

      rows += `
        <tr>
          <td class="admin-cell-center admin-table-sub">${idx + 1}</td>
          <td class="admin-cell-nowrap">${escapeHtml(log.formattedTime || '-')}</td>
          <td>
            <div class="admin-table-primary">${escapeHtml(log.adminName || 'ไม่ระบุ')}</div>
            <div class="admin-table-sub">${escapeHtml(log.adminId || '')}</div>
          </td>
          <td class="admin-cell-center">${roleBadge}</td>
          <td class="admin-cell-nowrap">${escapeHtml(log.action || '-')}</td>
          <td>${escapeHtml(log.details || '-')}</td>
        </tr>
      `;
    });

    if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;

    container.innerHTML = `
      <div class="data-table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th class="admin-cell-center" style="width: 3rem;">ลำดับ</th>
              <th>วัน-เวลา</th>
              <th>ผู้ทำรายการ</th>
              <th class="admin-cell-center">สิทธิ์</th>
              <th>กิจกรรมที่ทำ</th>
              <th>รายละเอียด</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    `;
      DE06.paginate(container);
  }

  async function loadAdminLogs() {
    if (!isAdminAuthenticated) return;
    const identity = currentAdminId;
    return DE06.request('admin:loadAdminLogs:' + identity, () => { if (isAdminAuthenticated && identity === currentAdminId) return read_loadAdminLogs(); }, 30000);
  }
  async function read_loadAdminLogs() {
    if (!isAdminAuthenticated) return;
    const identity = currentAdminId; const epoch = initialGeneration;
    const container = document.getElementById('adminLogsContainer');
    if (!container) return;
    if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;
    container.innerHTML = '<div class="admin-loading-state"><span class="ui-spinner ui-spinner-lg" aria-hidden="true"></span><span>กำลังโหลดประวัติ...</span></div>';

    let allLogs = [];

    // 1. Read from config/admin_logs doc (Safe & Always permitted)
    try {
      const docSnap = await db.collection('config').doc('admin_logs').get();
        if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;
      if (docSnap.exists && Array.isArray(docSnap.data().logs)) {
        allLogs = docSnap.data().logs;
      }
    } catch (errConfig) {
      console.warn('Load logs from config doc:', errConfig.message);
    }

    // 2. Read from admin_logs collection if available
    if (allLogs.length === 0) {
      try {
        const snap = await db.collection('admin_logs').orderBy('timestamp', 'desc').limit(50).get();
        if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;
        snap.forEach(doc => {
          const d = doc.data();
          const timeStr = d.formattedTime || (d.timestamp ? d.timestamp.toDate().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }) : '-');
          allLogs.push({
            id: doc.id,
            ip: d.ip || 'ไม่ระบุ',
            device: d.device || d.userAgent || 'ไม่ระบุ',
            status: d.status || 'success',
            formattedTime: timeStr,
            timestampMs: d.timestampMs || (d.timestamp ? d.timestamp.toMillis() : Date.now())
          });
        });
      } catch (errColl) {
        // Silently ignore collection permission error and fallback to localStorage
      }
    }

    // 3. Merge with local storage logs
    try {
      const localLogs = JSON.parse(DE06.storage.getItem('de06_admin_logs') || '[]');
      if (Array.isArray(localLogs) && localLogs.length > 0) {
        const existingKeys = new Set(allLogs.map(l => (l.formattedTime || '') + '_' + (l.ip || '')));
        localLogs.forEach(l => {
          const key = (l.formattedTime || '') + '_' + (l.ip || '');
          if (!existingKeys.has(key)) {
            allLogs.push(l);
          }
        });
      }
    } catch (e) {}

    // Sort by timestamp descending
    allLogs.sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));
    allLogs = allLogs.slice(0, 50);

    if (allLogs.length === 0) {
      if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;
      container.innerHTML = '<div class="admin-empty-state">ยังไม่มีประวัติการเข้าสู่ระบบ</div>';
      return;
    }

    let rows = '';
    let count = 1;
    allLogs.forEach(d => {
      const timeStr = d.formattedTime || '-';
      const ipStr = d.ip || 'ไม่ระบุ';
      const deviceStr = d.device || d.userAgent || 'ไม่ระบุ';
      const statusBadge = d.status === 'success' ?
        '<span class="admin-badge is-green">เข้าสู่ระบบสำเร็จ</span>' :
        '<span class="admin-badge is-red">รหัสผ่านไม่ถูกต้อง</span>';

      rows += `
        <tr>
          <td class="admin-cell-center admin-table-sub">${count++}</td>
          <td class="admin-cell-nowrap">${escapeHtml(timeStr)}</td>
          <td class="admin-cell-mono">${escapeHtml(ipStr)}</td>
          <td>${escapeHtml(deviceStr)}</td>
          <td class="admin-cell-center">${statusBadge}</td>
        </tr>
      `;
    });

    if (!isAdminAuthenticated || identity !== currentAdminId || epoch !== initialGeneration) return;

    container.innerHTML = `
      <div class="data-table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th class="admin-cell-center" style="width: 3rem;">ลำดับ</th>
              <th>วัน-เวลา</th>
              <th>IP Address</th>
              <th>อุปกรณ์</th>
              <th class="admin-cell-center">สถานะ</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    `;
      DE06.paginate(container);
  }

  DE06.bindDialog(document.getElementById('imagePreviewModal'), closeImageModal);

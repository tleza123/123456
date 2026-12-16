/* Home and student login page logic for index.html. */

var timerRegistry = [];
var countdownHandle = null;
var renderHomeTasksSignature = '';

async function lookupStudentFast(id) {
  if (!id || id.includes('/')) return { found: false };
  if (navigator.onLine === false || typeof fetch !== 'function' || location.protocol !== 'https:') return null;
  var projectId = db && db.app && db.app.options && db.app.options.projectId;
  if (!projectId) return null;
  var controller = typeof AbortController === 'function' ? new AbortController() : null;
  var timer = controller ? setTimeout(function() { controller.abort(); }, 4000) : null;
  try {
    var url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(projectId) + '/databases/(default)/documents/students/' + encodeURIComponent(id) + '?mask.fieldPaths=name';
    var res = await fetch(url, { cache: 'no-store', signal: controller ? controller.signal : undefined });
    if (res.status === 404) return { found: false };
    if (res.status !== 200) return null;
    var json = await res.json();
    var rawName = json && json.fields && json.fields.name && typeof json.fields.name.stringValue === 'string' ? json.fields.name.stringValue : '';
    return rawName.trim() ? { found: true, name: rawName } : null;
  } catch (e) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function checkStudent() {
  var idEl = document.getElementById('studentId');
  var id = idEl ? idEl.value.trim() : '';
  if (!id) return;
  var key = 'student:login:' + id;
  if (!DE06.lock(key)) return;
  var generation = ++studentLoginGeneration;
  try {
    return await performCheckStudent(generation);
  } finally {
    DE06.unlock(key);
    if (generation === studentLoginGeneration) {
      var button = document.getElementById('btnLogin');
      if (button) setButtonLoading(button, false, undefined, '<span>เข้าสู่ระบบ</span>' + Icons.arrowRight);
    }
  }
}

function completeStudentLogin(id, name) {
  currentStudentId = id;
  currentStudentName = name;
  var homeNameEl = document.getElementById('homeStudentName');
  if (homeNameEl) homeNameEl.innerText = name;
  DE06.storage.setItem('de06_student_' + id, JSON.stringify({ studentId: id, name: name }));
  DE06.session.setItem('de06_student', JSON.stringify({ studentId: id, name: name }));
  DE06.storage.setItem('de06_current_session', JSON.stringify({ studentId: id, name: name, activeSection: 'home-section' }));
  var nextUrl = getSafeNextUrl();
  if (nextUrl) {
    DE06.session.removeItem('de06_pending_next');
    location.replace(nextUrl);
    return;
  }
  switchSection('home-section');
}

async function performCheckStudent(generation) {
  var idEl = document.getElementById('studentId');
  var id = idEl ? idEl.value.trim() : '';
  if (!id) return;
  var btn = document.getElementById('btnLogin');
  var errorEl = document.getElementById('loginError');
  if (errorEl) errorEl.innerText = '';

  if (id.includes('/')) {
    if (errorEl) {
      errorEl.innerText = 'ไม่พบรหัสนักศึกษานี้ในระบบ';
      if (typeof DE06 !== 'undefined' && DE06.motion) DE06.motion.pulse(errorEl, 'ui-shake');
    }
    return;
  }

  var cached = DE06.storage.getItem('de06_student_' + id);
  if (cached) {
    try {
      var c = JSON.parse(cached);
      if (c && c.studentId === id && c.name) {
        completeStudentLogin(id, c.name);
        return;
      }
    } catch (e) {}
  }

  if (btn) setButtonLoading(btn, true, 'กำลังตรวจสอบ...');
  try {
    var fast = await lookupStudentFast(id);
    if (generation !== studentLoginGeneration || (idEl && idEl.value.trim() !== id)) return;
    if (fast) {
      if (fast.found) {
        completeStudentLogin(id, fast.name);
      } else if (errorEl) {
        errorEl.innerText = 'ไม่พบรหัสนักศึกษานี้ในระบบ';
        if (typeof DE06 !== 'undefined' && DE06.motion) DE06.motion.pulse(errorEl, 'ui-shake');
      }
      return;
    }

    var snap = await db.collection('students').doc(id).get();
    if (generation !== studentLoginGeneration || (idEl && idEl.value.trim() !== id)) return;
    if (snap.exists) {
      completeStudentLogin(id, snap.data().name);
    } else if (errorEl) {
      errorEl.innerText = 'ไม่พบรหัสนักศึกษานี้ในระบบ';
      if (typeof DE06 !== 'undefined' && DE06.motion) DE06.motion.pulse(errorEl, 'ui-shake');
    }
  } catch (e) {
    if (generation === studentLoginGeneration && errorEl) {
      errorEl.innerText = 'ติดต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่';
    }
  } finally {
    if (generation === studentLoginGeneration && btn) {
      setButtonLoading(btn, false, undefined, '<span>เข้าสู่ระบบ</span>' + Icons.arrowRight);
    }
  }
}

function renderAnnouncementBanner() {
  var bannerContainer = document.getElementById('home-announcement-container');
  if (!bannerContainer) return;
  var ann = appConfig.HOME_ANNOUNCEMENT;
  if (!ann || !ann.enabled || !ann.title) {
    bannerContainer.innerHTML = '';
    return;
  }
  var bannerClass = 'banner-' + (ann.type || 'info');
  var btnHtml = ann.target
    ? '<div class="home-banner-action"><button type="button" class="ui-btn ui-btn-secondary ui-btn-sm banner-btn" onclick="goToSection(' + DE06.arg(ann.target) + ')"><span>ดูรายละเอียด</span>' + Icons.arrowRight + '</button></div>'
    : '';

  bannerContainer.innerHTML =
    '<div class="home-banner ' + escapeHtml(bannerClass) + '">' +
      '<div class="banner-title">' +
        Icons.announcement +
        '<span>' + escapeHtml(stripEmojis(ann.title)) + '</span>' +
      '</div>' +
      (ann.desc ? '<div class="banner-desc">' + escapeHtml(stripEmojis(ann.desc)) + '</div>' : '') +
      btnHtml +
    '</div>';
}

function adminAccessCard() {
  return eligibleAdminStudentId === currentStudentId && currentStudentId
    ? '<div class="task-card admin-access-card"><div><div class="task-title"><span class="task-card-title-group">' + Icons.shield + '<span>จัดการระบบ DE 06</span></span><span class="task-type-tag">ผู้ดูแล</span></div><div class="task-desc">แดชบอร์ดจัดการกิจกรรมและคำสั่งซื้อ</div></div><button type="button" class="ui-btn ui-btn-primary ui-btn-block task-btn" onclick="openAdminFromHome(this)"><span>เข้าหลังบ้าน</span>' + Icons.arrowRight + '</button></div>'
    : '';
}

async function openAdminFromHome(button) {
  var identity = currentStudentId;
  if (!identity || !DE06.lock('admin:handoff')) return;
  if (button) setButtonLoading(button, true, 'กำลังตรวจสอบ...');
  try {
    var admins = null;
    try {
      var doc = await db.collection('config').doc('main').get({ source: 'server' });
      admins = doc.exists ? doc.data().ADMIN_STUDENTS : [];
    } catch (serverErr) {
      if (typeof canFetchFirestoreRest === 'function' && canFetchFirestoreRest() && typeof decodeFirestoreDoc === 'function') {
        try {
          var restUrl = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(db.app.options.projectId) + '/databases/(default)/documents/config/main';
          var res = await fetch(restUrl, { cache: 'no-store' });
          if (res.ok) {
            var restData = decodeFirestoreDoc(await res.json());
            admins = restData && restData.ADMIN_STUDENTS;
          }
        } catch (restErr) {}
      }
      if (admins === null) {
        try {
          var cachedDoc = await db.collection('config').doc('main').get();
          admins = cachedDoc.exists ? cachedDoc.data().ADMIN_STUDENTS : [];
        } catch (cacheErr) {
          if (appConfig && Array.isArray(appConfig.ADMIN_STUDENTS)) {
            admins = appConfig.ADMIN_STUDENTS;
          } else {
            throw serverErr;
          }
        }
      }
    }
    if (identity !== currentStudentId) return;
    if (!Array.isArray(admins) || !admins.some(function(admin) { return String(admin.studentId) === identity; })) {
      eligibleAdminStudentId = '';
      renderHomeTasksSignature = '';
      renderHomeTasks();
      return alert('บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ');
    }
    DE06.session.setItem('de06_student', JSON.stringify({ studentId: identity, name: currentStudentName }));
    ['de06_admin_auth', 'de06_admin_role', 'de06_admin_id', 'de06_admin_name', 'de06_admin_logged_session'].forEach(function(key) {
      DE06.session.removeItem(key);
    });
    DE06.session.removeItem('de06_admin_signed_out');
    location.assign('admin.html');
  } catch (error) {
    alert('ตรวจสอบสิทธิ์ไม่สำเร็จ กรุณาลองใหม่');
  } finally {
    DE06.unlock('admin:handoff');
    if (button) setButtonLoading(button, false, undefined, '<span>เข้าหลังบ้าน</span>' + Icons.arrowRight);
  }
}

function renderHomeTasks() {
  var admins = appConfig.ADMIN_STUDENTS;
  eligibleAdminStudentId = currentStudentId && Array.isArray(admins) && admins.some(function(admin) {
    return String(admin.studentId) === currentStudentId;
  }) ? currentStudentId : '';

  var expiredKey = allTasks.filter(function(t) {
    return !activityIsOpen(t);
  }).map(function(t) { return t.id; }).join(',');
  var signature = JSON.stringify(allTasks) + '|' + currentStudentId + '|' + eligibleAdminStudentId + '|' + DE06.time.isSynced() + '|' + expiredKey;
  if (renderHomeTasksSignature === signature) return;
  renderHomeTasksSignature = signature;

  var container = document.getElementById('active-tasks-container');
  if (!container) return;

  var activeTasks = allTasks.filter(function(t) {
    return activityIsOpen(t);
  });

  var hasTimedTasks = allTasks.some(function(t) { return t && t.active !== false && !!(t.endDate || t.regEnd || (t.regCheckinEnabled && t.regCheckinEnd)); });
  var cfgStatus = document.getElementById('configuration-status');
  if (hasTimedTasks && typeof DE06 !== 'undefined' && DE06.time && !DE06.time.isSynced()) {
    if (cfgStatus) {
      cfgStatus.innerHTML = 'กำลังเชื่อมต่อเวลาเซิร์ฟเวอร์ <button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="DE06.time.sync().then(function(){ renderHomeTasks(); })">ลองใหม่</button>';
    }
  } else if (cfgStatus && cfgStatus.textContent.indexOf('เวลาเซิร์ฟเวอร์') !== -1) {
    cfgStatus.textContent = '';
  }

  activeTasks.sort(function(a, b) {
    var timeA = a.endDate ? parseSafeDate(a.endDate).getTime() : Infinity;
    var timeB = b.endDate ? parseSafeDate(b.endDate).getTime() : Infinity;
    return timeA - timeB;
  });

  var countEl = document.getElementById('active-tasks-count');
  if (countEl) countEl.innerText = activeTasks.length + ' รายการ';

  if (activeTasks.length === 0 && !adminAccessCard()) {
    container.innerHTML =
      '<div class="empty-state-dashed">' +
        '<div class="empty-state-dashed-title">ยังไม่มีกิจกรรมที่เปิดอยู่</div>' +
      '</div>';
    timerRegistry = [];
    return;
  }

  var typeTagNames = {
    poll: 'โหวต',
    comment: 'พูดคุย',
    announcement: 'ประกาศ',
    form: 'แบบฟอร์ม',
    inquiry: 'สอบถาม',
    booking: 'จองเสื้อช็อป',
    shop: 'สินค้า',
    product: 'สินค้า',
    link: 'ลิงก์',
    checkin: 'เช็คชื่อ',
    registration: 'ลงทะเบียน',
    html: 'พิเศษ'
  };

  var hadSkeleton = !!container.querySelector('.task-card-skeleton');
  container.innerHTML = activeTasks.map(function(task) {
    var destination = task.type === 'booking' ? 'booking-section' : task.type === 'inquiry' ? 'forms-section' : task.type === 'shop' ? 'shop-section' : 'dynamic-' + task.id;
    var actionStr = task.type === 'link' && task.targetUrl
      ? 'openExternal(' + JSON.stringify(task.targetUrl) + ', ' + (task.openNewTab !== false) + ')'
      : 'goToSection(' + JSON.stringify(destination) + ')';

    var btnHtml = task.type === 'checkin'
      ? '<span>เช็คชื่อ →</span>'
      : '<span>' + (
          task.type === 'booking' ? 'จองเสื้อช็อป' :
          task.type === 'poll' ? 'ร่วมโหวต' :
          task.type === 'comment' ? 'เปิดพูดคุย' :
          task.type === 'form' ? 'ทำแบบฟอร์ม' :
          task.type === 'inquiry' ? 'ส่งคำถาม' :
          task.type === 'registration' ? 'ลงทะเบียน' :
          'เปิดกิจกรรม'
        ) + '</span>' + Icons.arrowRight;

    var tag = typeTagNames[task.type] || 'กิจกรรม';
    var timerHtml = task.endDate
      ? '<div class="task-timer" id="timer-el-' + escapeHtml(task.id) + '" data-end="' + escapeHtml(task.endDate) + '">กำลังโหลด...</div>'
      : '<div class="task-timer task-timer-open">เปิดให้เข้าร่วม</div>';

    return '<div class="task-card">' +
      '<div>' +
        '<div class="task-title">' +
          '<span class="task-card-title-group">' + getTaskIcon(task.type) + '<span>' + escapeHtml(stripEmojis(task.title)) + '</span></span>' +
          '<span class="task-type-tag">' + tag + '</span>' +
        '</div>' +
        '<div class="task-desc">' + escapeHtml(stripEmojis(task.desc || '')) + '</div>' +
      '</div>' +
      '<div>' +
        timerHtml +
        '<button type="button" class="ui-btn ui-btn-primary ui-btn-block task-btn" onclick="' + escapeHtml(actionStr) + '">' + btnHtml + '</button>' +
      '</div>' +
    '</div>';
  }).join('') + adminAccessCard();
  if (hadSkeleton) container.classList.add('ui-stagger');

  timerRegistry = activeTasks.filter(function(t) { return !!t.endDate; }).map(function(t) {
    return {
      el: document.getElementById('timer-el-' + t.id),
      endTime: parseSafeDate(t.endDate).getTime()
    };
  });

  updateTimersFast();
}

function updateTimersFast() {
  var homeEl = document.getElementById('home-section');
  if (document.hidden || timerRegistry.length === 0 || !homeEl || !homeEl.classList.contains('active')) return;
  var now = DE06.time.now();
  for (var i = 0; i < timerRegistry.length; i++) {
    var item = timerRegistry[i];
    if (!item.el || !item.el.isConnected) continue;
    var diff = item.endTime - now;
    if (diff <= 0) {
      if (item.el.textContent === 'สิ้นสุดกิจกรรมแล้ว') continue;
      item.el.textContent = 'สิ้นสุดกิจกรรมแล้ว';
      item.el.classList.add('task-timer-ended');
    } else {
      var d = (diff / 86400000) | 0;
      var h = ((diff % 86400000) / 3600000) | 0;
      var m = ((diff % 3600000) / 60000) | 0;
      var s = ((diff % 60000) / 1000) | 0;
      var timerText = 'เหลือเวลา: ' + (d > 0 ? d + ' วัน ' : '') + h + ' ชม. ' + m + ' นาที ' + s + ' วิ';
      if (item.el.textContent !== timerText) item.el.textContent = timerText;
    }
  }
}

function syncCountdown() {
  if (countdownHandle) { clearTimeout(countdownHandle); countdownHandle = null; }
  var homeEl = document.getElementById('home-section');
  var now = DE06.time.now();
  if (document.hidden || !homeEl || !homeEl.classList.contains('active') || !timerRegistry.some(function(t) { return t.endTime > now; })) return;
  updateTimersFast();
  countdownHandle = setTimeout(syncCountdown, 1000);
}

window.onDE06ConfigReady = function() {
  renderAnnouncementBanner();
  renderHomeUtilityBar();
  var homeEl = document.getElementById('home-section');
  if (homeEl && homeEl.classList.contains('active')) renderHomeTasks();
  syncCountdown();
};

window.onDE06SectionChange = function(sectionId) {
  if (sectionId === 'home-section') {
    renderHomeUtilityBar();
    renderHomeTasks();
    syncCountdown();
  } else if (countdownHandle) {
    clearTimeout(countdownHandle);
    countdownHandle = null;
  }
};

window.onDE06Logout = function() {
  renderHomeTasksSignature = '';
  timerRegistry = [];
  if (countdownHandle) { clearTimeout(countdownHandle); countdownHandle = null; }
};

// =============================================
//  PWA Install Prompt & Web Push Opt-In
// =============================================
var deferredInstallPrompt = null;
var pushSubscribing = false;

window.addEventListener('beforeinstallprompt', function(e) {
  e.preventDefault();
  deferredInstallPrompt = e;
  renderHomeUtilityBar();
});

window.addEventListener('appinstalled', function() {
  deferredInstallPrompt = null;
  renderHomeUtilityBar();
});

function isIosNonStandalone() {
  var ua = navigator.userAgent || '';
  var isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  return isIos && !standalone;
}

function urlBase64ToUint8Array(base64String) {
  var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  var rawData = atob(base64);
  var output = new Uint8Array(rawData.length);
  for (var i = 0; i < rawData.length; i++) output[i] = rawData.charCodeAt(i);
  return output;
}

async function hashPushEndpoint(endpoint) {
  var text = String(endpoint || '');
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder === 'function') {
    try {
      var buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(buf)).slice(0, 16).map(function(b) { return b.toString(16).padStart(2, '0'); }).join('');
    } catch (e) {}
  }
  var h = 2166136261;
  for (var i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'sub_' + (h >>> 0).toString(16);
}

async function promptInstallApp() {
  if (!deferredInstallPrompt) return;
  try {
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
  } catch (e) {}
  deferredInstallPrompt = null;
  renderHomeUtilityBar();
}

async function enablePushNotifications() {
  var identity = currentStudentId;
  if (!identity || pushSubscribing) return;
  var vapidKey = String((appConfig && appConfig.VAPID_PUBLIC_KEY) || '').trim();
  if (!vapidKey || typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return;

  var notice = '';
  pushSubscribing = true;
  renderHomeUtilityBar();
  try {
    var permission = await Notification.requestPermission();
    if (identity !== currentStudentId) return;
    if (permission !== 'granted') {
      notice = 'ยังไม่ได้เปิดสิทธิ์การแจ้งเตือน';
      return;
    }
    var reg = await navigator.serviceWorker.ready;
    var sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey)
      });
    }
    var subJson = sub && typeof sub.toJSON === 'function' ? sub.toJSON() : null;
    if (!subJson || !subJson.endpoint || !subJson.keys) throw new Error('ตั้งค่าแจ้งเตือนไม่สำเร็จ');
    var hash = await hashPushEndpoint(subJson.endpoint);
    var serverTs = firebase.firestore.FieldValue.serverTimestamp();
    var primaryPayload = {
      endpoint: subJson.endpoint,
      keys: subJson.keys,
      studentId: identity,
      studentName: currentStudentName || '',
      userAgent: String(navigator.userAgent || '').slice(0, 120),
      updatedAt: serverTs,
      active: true
    };
    try {
      await db.collection('push_subscriptions').doc(hash).set(primaryPayload, { merge: true });
    } catch (subErr) {
      if (isPermissionError(subErr)) {
        await db.collection('dynamic_submissions').doc('push_sub_' + hash).set({
          endpoint: subJson.endpoint,
          keys: subJson.keys,
          ownerId: identity,
          formType: 'push_subscription',
          updatedAt: serverTs,
          active: true
        }, { merge: true });
      } else {
        throw subErr;
      }
    }
    if (identity !== currentStudentId) return;
    DE06.storage.setItem('de06_push_enabled', '1');
    notice = 'เปิดแจ้งเตือนแล้ว';
  } catch (err) {
    if (identity !== currentStudentId) return;
    notice = 'เปิดแจ้งเตือนไม่สำเร็จ กรุณาลองใหม่';
  } finally {
    pushSubscribing = false;
    if (identity === currentStudentId) renderHomeUtilityBar(notice);
  }
}

function renderHomeUtilityBar(noticeMsg) {
  var host = document.getElementById('home-pwa-bar');
  if (!host || !currentStudentId) return;
  var canInstall = !!deferredInstallPrompt;
  var iosTip = isIosNonStandalone();
  var vapidKey = String((appConfig && appConfig.VAPID_PUBLIC_KEY) || '').trim();
  var canPush = !!vapidKey && typeof Notification !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;
  var pushGranted = canPush && Notification.permission === 'granted' && DE06.storage.getItem('de06_push_enabled') === '1';

  if (!canInstall && !iosTip && !canPush) {
    host.innerHTML = '';
    return;
  }

  var actions = [];
  if (canInstall) {
    actions.push('<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm pwa-action-btn" onclick="promptInstallApp()">' + Icons.download + '<span>เพิ่มลงหน้าจอโฮม</span></button>');
  }
  if (canPush) {
    actions.push(
      '<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm pwa-action-btn' + (pushSubscribing ? ' is-loading' : '') + '" onclick="enablePushNotifications()"' + (pushSubscribing ? ' disabled aria-busy="true"' : '') + '>' +
        (pushSubscribing ? '<span>กำลังเปิดแจ้งเตือน...</span>' : (pushGranted ? Icons.check + '<span>เปิดแจ้งเตือนแล้ว</span>' : Icons.announcement + '<span>เปิดแจ้งเตือน</span>')) +
      '</button>'
    );
  }

  host.innerHTML =
    '<div class="home-pwa-card">' +
      (iosTip ? '<p class="home-pwa-tip">กดแชร์แล้วเลือก เพิ่มไปยังหน้าจอโฮม เพื่อรับแจ้งเตือน</p>' : '') +
      (actions.length ? '<div class="home-pwa-actions">' + actions.join('') + '</div>' : '') +
      '<div id="home-pwa-status" class="home-pwa-status" role="status" aria-live="polite">' + escapeHtml(noticeMsg || '') + '</div>' +
    '</div>';
}

document.addEventListener('visibilitychange', syncCountdown);

window.addEventListener('DOMContentLoaded', function() {
  var pendingNext = getSafeNextUrl();
  if (pendingNext && !currentStudentId) {
    DE06.session.setItem('de06_pending_next', pendingNext);
  }
  if (restoreStudentSession()) {
    var nextUrl = getSafeNextUrl();
    if (nextUrl) {
      DE06.session.removeItem('de06_pending_next');
      location.replace(nextUrl);
      return;
    }
    switchSection('home-section');
    renderHomeUtilityBar();
  }
  loadConfigFromFirestore();
  syncCountdown();
});

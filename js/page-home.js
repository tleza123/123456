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
      if (button) { button.disabled = false; button.innerText = 'เข้าสู่ระบบ →'; }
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
    if (errorEl) errorEl.innerText = 'ไม่พบรหัสนักศึกษานี้ในระบบ';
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

  if (btn) { btn.disabled = true; btn.innerText = 'กำลังตรวจสอบ...'; }
  try {
    var fast = await lookupStudentFast(id);
    if (generation !== studentLoginGeneration || (idEl && idEl.value.trim() !== id)) return;
    if (fast) {
      if (fast.found) {
        completeStudentLogin(id, fast.name);
      } else if (errorEl) {
        errorEl.innerText = 'ไม่พบรหัสนักศึกษานี้ในระบบ';
      }
      return;
    }

    var snap = await db.collection('students').doc(id).get();
    if (generation !== studentLoginGeneration || (idEl && idEl.value.trim() !== id)) return;
    if (snap.exists) {
      completeStudentLogin(id, snap.data().name);
    } else if (errorEl) {
      errorEl.innerText = 'ไม่พบรหัสนักศึกษานี้ในระบบ';
    }
  } catch (e) {
    if (generation === studentLoginGeneration && errorEl) {
      errorEl.innerText = 'ติดต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่';
    }
  } finally {
    if (generation === studentLoginGeneration && btn) {
      btn.disabled = false;
      btn.innerText = 'เข้าสู่ระบบ →';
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
    ? '<div style="margin-top:0.5rem;"><button class="banner-btn" onclick="goToSection(' + DE06.arg(ann.target) + ')">เข้าดูรายละเอียด →</button></div>'
    : '';

  bannerContainer.innerHTML =
    '<div class="home-banner ' + escapeHtml(bannerClass) + '">' +
      '<div class="banner-title">' +
        '<span style="display:flex; align-items:center;">' + Icons.announcement + '</span>' +
        '<span>' + escapeHtml(stripEmojis(ann.title)) + '</span>' +
      '</div>' +
      (ann.desc ? '<div class="banner-desc">' + escapeHtml(stripEmojis(ann.desc)) + '</div>' : '') +
      btnHtml +
    '</div>';
}

function adminAccessCard() {
  return eligibleAdminStudentId === currentStudentId && currentStudentId
    ? '<div class="task-card admin-access-card"><div><div class="task-title">จัดการระบบ DE 06</div><div class="task-desc">ผู้ดูแลระบบ</div></div><button class="task-btn" onclick="openAdminFromHome(this)">เข้าหลังบ้าน</button></div>'
    : '';
}

async function openAdminFromHome(button) {
  var identity = currentStudentId;
  if (!identity || !DE06.lock('admin:handoff')) return;
  if (button) button.disabled = true;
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
    if (button) button.disabled = false;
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

  activeTasks.sort(function(a, b) {
    var timeA = a.endDate ? parseSafeDate(a.endDate).getTime() : Infinity;
    var timeB = b.endDate ? parseSafeDate(b.endDate).getTime() : Infinity;
    return timeA - timeB;
  });

  var countEl = document.getElementById('active-tasks-count');
  if (countEl) countEl.innerText = activeTasks.length + ' รายการ';

  if (activeTasks.length === 0 && !adminAccessCard()) {
    container.innerHTML =
      '<div style="grid-column: 1/-1; text-align:center; padding:2.5rem 1.25rem; color:#526173; background:#ffffff; border-radius:0.75rem; border:1px dashed #cbd5e1;">' +
        '<div style="font-weight:600; font-size:1rem; color:var(--main-blue); margin-bottom:0.375rem;">ขณะนี้ยังไม่มีกิจกรรมที่เปิดดำเนินการ</div>' +
        '<div style="font-size:0.875rem; color:var(--text-muted);">เมื่อมีกิจกรรมใหม่หรือเปิดระบบ จะแสดงขึ้นที่นี่โดยอัตโนมัติ</div>' +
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

  container.innerHTML = activeTasks.map(function(task) {
    var destination = task.type === 'booking' ? 'booking-section' : task.type === 'inquiry' ? 'forms-section' : task.type === 'shop' ? 'shop-section' : 'dynamic-' + task.id;
    var actionStr = task.type === 'link' && task.targetUrl
      ? 'openExternal(' + JSON.stringify(task.targetUrl) + ', ' + (task.openNewTab !== false) + ')'
      : 'goToSection(' + JSON.stringify(destination) + ')';

    var btnText = task.type === 'booking' ? 'สั่งจองเสื้อช็อป →' :
                  task.type === 'poll' ? 'ร่วมลงคะแนนโหวต →' :
                  task.type === 'comment' ? 'เปิดกระดานพูดคุย →' :
                  task.type === 'form' ? 'เปิดแบบฟอร์ม →' :
                  task.type === 'inquiry' ? 'ส่งข้อความสอบถาม →' :
                  task.type === 'checkin' ? 'เช็คชื่อ →' :
                  task.type === 'registration' ? 'ลงทะเบียน / เช็คอิน →' :
                  'เข้าสู่กิจกรรม →';

    var tag = typeTagNames[task.type] || 'กิจกรรม';
    var timerHtml = task.endDate
      ? '<div class="task-timer" id="timer-el-' + escapeHtml(task.id) + '" data-end="' + escapeHtml(task.endDate) + '">กำลังคำนวณ...</div>'
      : '<div class="task-timer" style="color:#065f46; background:#ecfdf5; border-color:#a7f3d0;">เปิดให้เข้าร่วม</div>';

    return '<div class="task-card">' +
      '<div>' +
        '<div class="task-title">' +
          '<span style="display:flex; align-items:center; gap:0.375rem;">' + getTaskIcon(task.type) + ' ' + escapeHtml(stripEmojis(task.title)) + '</span>' +
          '<span class="task-type-tag">' + tag + '</span>' +
        '</div>' +
        '<div class="task-desc">' + escapeHtml(stripEmojis(task.desc || '')) + '</div>' +
      '</div>' +
      '<div>' +
        timerHtml +
        '<button class="task-btn" onclick="' + escapeHtml(actionStr) + '">' + btnText + '</button>' +
      '</div>' +
    '</div>';
  }).join('') + adminAccessCard();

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
      item.el.style.background = '#fef2f2';
      item.el.style.color = '#991b1b';
      item.el.style.borderColor = '#fecaca';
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
      notice = 'ยังไม่ได้อนุญาตการแจ้งเตือนในเบราว์เซอร์';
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
    if (!subJson || !subJson.endpoint || !subJson.keys) throw new Error('ไม่สามารถสร้างข้อมูลรับแจ้งเตือนได้');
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
    notice = 'เปิดรับแจ้งเตือนเรียบร้อยแล้ว';
  } catch (err) {
    if (identity !== currentStudentId) return;
    notice = 'ไม่สามารถเปิดรับแจ้งเตือนได้ กรุณาลองใหม่';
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
    actions.push('<button type="button" class="btn-secondary pwa-action-btn" onclick="promptInstallApp()">เพิ่มลงหน้าจอโฮม</button>');
  }
  if (canPush) {
    actions.push(
      '<button type="button" class="btn-secondary pwa-action-btn" onclick="enablePushNotifications()"' + (pushSubscribing ? ' disabled' : '') + '>' +
        (pushSubscribing ? 'กำลังเปิดแจ้งเตือน...' : pushGranted ? 'เปิดรับแจ้งเตือนแล้ว' : 'เปิดรับแจ้งเตือน') +
      '</button>'
    );
  }

  host.innerHTML =
    '<div class="home-pwa-card">' +
      (iosTip ? '<p class="home-pwa-tip">กดแชร์แล้วเลือก เพิ่มไปยังหน้าจอโฮม เพื่อเปิดใช้งานแบบแอปและรับแจ้งเตือน</p>' : '') +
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

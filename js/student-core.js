/* Shared foundation for all DE 06 student pages: Firebase, session, cache, routing, icons, and lightbox. */

var Icons = {
  search: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>',
  history: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15.5 14"></polyline></svg>',
  calendar: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>',
  check: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
  clock: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
  refresh: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>',
  message: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>',
  poll: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>',
  camera: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>',
  send: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>',
  user: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>',
  shirt: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>',
  link: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>',
  announcement: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>',
  file: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>',
  tag: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>',
  info: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
  globe: '<svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>',
  shirtLarge: '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>',
  mapPin: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>',
  ticket: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V9z"></path><line x1="9" y1="7" x2="9" y2="17"></line></svg>',
  x: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
  arrowLeft: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>',
  arrowRight: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>',
  plus: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>',
  minus: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line></svg>',
  trash: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>',
  copy: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
  share: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>',
  logout: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>',
  upload: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>',
  edit: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>',
  chevronDown: '<svg class="ui-icon ui-icon-sm ui-chevron" viewBox="0 0 24 24" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>',
  download: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>',
  shield: '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>'
};

function setButtonLoading(btn, loading, loadingLabel, idleHtml) {
  if (!btn) return;
  clearTimeout(btn._feedbackTimer);
  btn.classList.remove('is-feedback-success', 'is-feedback-error');
  var wasLoading = btn.classList.contains('is-loading');
  if (loading) {
    btn.classList.add('is-loading');
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    if (loadingLabel !== undefined) {
      var spinner = (typeof DE06 !== 'undefined' && DE06.motion && DE06.motion.spinnerSvg) || '<span class="ui-spinner ui-spinner-sm" aria-hidden="true"></span>';
      btn.innerHTML = '<span class="ui-btn-state-in">' + spinner + '<span>' + escapeHtml(loadingLabel) + '</span></span>';
    }
  } else {
    btn.classList.remove('is-loading');
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
    if (idleHtml !== undefined) {
      btn.innerHTML = wasLoading ? ('<span class="ui-btn-state-in">' + idleHtml + '</span>') : idleHtml;
    }
  }
}

function setButtonFeedback(btn, state, label, restoreHtml, delayMs) {
  if (!btn) return;
  clearTimeout(btn._feedbackTimer);
  btn.classList.remove('is-loading', 'is-feedback-success', 'is-feedback-error');
  btn.removeAttribute('aria-busy');
  var iconHtml = state === 'success'
    ? ((typeof DE06 !== 'undefined' && DE06.motion && DE06.motion.checkSvg) || Icons.check)
    : Icons.info;
  if (state === 'success') btn.classList.add('is-feedback-success');
  else if (state === 'error') btn.classList.add('is-feedback-error');
  btn.innerHTML = '<span class="ui-btn-state-in">' + iconHtml + '<span>' + escapeHtml(label || '') + '</span></span>';
  if (restoreHtml !== undefined) {
    btn._feedbackTimer = setTimeout(function() {
      if (!btn || !btn.isConnected) return;
      btn.classList.remove('is-feedback-success', 'is-feedback-error');
      btn.innerHTML = '<span class="ui-btn-state-in">' + restoreHtml + '</span>';
    }, delayMs || 2000);
  }
}

function stripEmojis(str) {
  return DE06.stripEmojis(str).trim();
}

function escapeHtml(str) {
  return DE06.escape(str);
}

function isPermissionError(err) {
  return DE06.isPermissionError(err);
}

function getTaskIcon(taskType) {
  switch (taskType) {
    case 'poll': return Icons.poll;
    case 'comment': return Icons.message;
    case 'announcement': return Icons.announcement;
    case 'form': return Icons.file;
    case 'booking':
    case 'product':
    case 'shop': return Icons.shirt;
    case 'link': return Icons.link;
    case 'checkin': return Icons.mapPin;
    case 'registration': return Icons.ticket;
    default: return Icons.tag;
  }
}

if (typeof firebase !== 'undefined' && (!firebase.apps || !firebase.apps.length)) {
  firebase.initializeApp({
    apiKey: "AIzaSyBzlyOGkiO0QZ9C37Psv1K4zPfJuUtq6G0",
    authDomain: "de06-af21e.firebaseapp.com",
    projectId: "de06-af21e",
    storageBucket: "de06-af21e.firebasestorage.app",
    messagingSenderId: "177448084810",
    appId: "1:177448084810:web:b10aae7fef65dfa504cdb3"
  });
}

var inAppBrowser = typeof DE06 !== 'undefined' && typeof DE06.isInAppBrowser === 'function' && DE06.isInAppBrowser();
var db = typeof firebase !== 'undefined' ? firebase.firestore() : null;
if (db && typeof db.settings === 'function') {
  try {
    if (inAppBrowser) {
      db.settings({ experimentalForceLongPolling: true, useFetchStreams: false });
    } else {
      db.settings({ experimentalAutoDetectLongPolling: true });
    }
  } catch (e) {}
}
if (db && !inAppBrowser && typeof db.enablePersistence === 'function') {
  db.enablePersistence({ synchronizeTabs: true }).catch(function(err) {
    console.warn('Firestore persistence:', err.code);
  });
}

var API_URL = 'https://script.google.com/macros/s/AKfycbwBLZoIb9BpTV_HgLyn1zx0ot74Rl6A_OJfM2M-k9NtLRQlzQ8u6kCCTSba_bd9C9eJTg/exec';
var PRICE_PER_SHIRT = 379;
var EXTRA_PRICE = 30;

var currentStudentId = '';
var currentStudentName = '';
var appConfig = {};
var allTasks = [];
var eligibleAdminStudentId = '';
var studentLoginGeneration = 0;
var configGeneration = 0;
var sectionScroll = {};
var sectionScrollFrame = null;

function parseSafeDate(dateStr) {
  if (!dateStr) return new Date('2099-12-31T23:59:59+07:00');
  var ms = DE06.geo.parseTime(String(dateStr));
  return ms !== null ? new Date(ms) : new Date('2099-12-31T23:59:59+07:00');
}

function activityIsOpen(task) {
  if (!task || task.active === false) return false;
  if (task.type === 'registration') {
    var endCandidates = [task.endDate, task.regEnd, task.regCheckinEnabled ? task.regCheckinEnd : '']
      .map(function(s) { return String(s || '').trim(); })
      .filter(Boolean);
    if (!endCandidates.length) return true;
    if (!DE06.time.isSynced()) return false;
    var now = DE06.time.now();
    if (task.endDate) {
      var topEnd = DE06.geo.parseTime(task.endDate);
      if (topEnd !== null && topEnd <= now) return false;
    }
    var regEndMs = DE06.geo.parseTime(task.regEnd);
    var ciEndMs = task.regCheckinEnabled ? DE06.geo.parseTime(task.regCheckinEnd) : null;
    return (regEndMs === null || regEndMs > now) || (!!task.regCheckinEnabled && (ciEndMs === null || ciEndMs > now));
  }
  if (!task.endDate) return true;
  if (!DE06.time.isSynced()) return false;
  var endMs = DE06.geo.parseTime(task.endDate);
  return endMs === null || endMs > DE06.time.now();
}

function openExternal(value, newTab) {
  var url = DE06.safeUrl(value);
  if (!url) return;
  try {
    if (typeof location !== 'undefined' && new URL(url, location.href).origin === location.origin) {
      if (typeof DE06 !== 'undefined' && DE06.navProgress) DE06.navProgress.start();
      location.assign(url);
      return;
    }
  } catch (e) {}
  var opened = window.open(url, newTab === false ? '_self' : '_blank', 'noopener');
  if (opened === null) location.assign(url);
}

function openLightbox(src) {
  src = DE06.safeUrl(src, true);
  if (!src) return;
  var overlay = document.getElementById('lightboxOverlay');
  var img = document.getElementById('lightboxImage');
  if (!overlay || !img) return;
  img.src = src;
  overlay.style.display = 'flex';
}

function closeLightbox() {
  var overlay = document.getElementById('lightboxOverlay');
  if (overlay) overlay.style.display = 'none';
}

(function bindLightboxDialog() {
  var overlay = document.getElementById('lightboxOverlay');
  if (overlay) DE06.bindDialog(overlay, closeLightbox);
})();

function getSafeNextUrl() {
  try {
    var params = new URLSearchParams(location.search);
    var raw = params.get('next');
    if (raw) {
      var cleaned = String(raw).trim().replace(/^\.?\//, '');
      if (/^(?:booking|shop|forms|history|activity)\.html(?:[?#][^\r\n]*)?$/i.test(cleaned)) {
        return cleaned;
      }
    }
    var shortAct = params.get('a');
    if (shortAct) {
      var cleanCode = (typeof DE06 !== 'undefined' && DE06.shortLink && typeof DE06.shortLink.normalize === 'function')
        ? DE06.shortLink.normalize(shortAct)
        : String(shortAct).trim().toLowerCase();
      if (cleanCode && /^[a-z0-9][a-z0-9_-]{1,31}$/.test(cleanCode)) {
        return 'activity.html?a=' + encodeURIComponent(cleanCode);
      }
    }
    var deepAct = params.get('activity') || params.get('form');
    if (deepAct) {
      var cleanId = String(deepAct).trim();
      if (cleanId && !/[\/\\\r\n]/.test(cleanId)) {
        return 'activity.html?id=' + encodeURIComponent(cleanId);
      }
    }
    var storedNext = DE06.session.getItem('de06_pending_next');
    if (storedNext) {
      var cleanStored = String(storedNext).trim().replace(/^\.?\//, '');
      if (/^(?:booking|shop|forms|history|activity)\.html(?:[?#][^\r\n]*)?$/i.test(cleanStored)) {
        return cleanStored;
      }
    }
  } catch (e) {}
  return '';
}

function restoreStudentSession() {
  try {
    var raw = DE06.storage.getItem('de06_current_session') || DE06.session.getItem('de06_student');
    if (!raw) return false;
    var s = JSON.parse(raw);
    if (!s || !s.studentId || !s.name) return false;
    currentStudentId = String(s.studentId);
    currentStudentName = String(s.name);
    var homeNameEl = document.getElementById('homeStudentName');
    if (homeNameEl) homeNameEl.innerText = currentStudentName;
    var bookNameEl = document.getElementById('studentName');
    if (bookNameEl) bookNameEl.innerText = currentStudentName;
    var inputEl = document.getElementById('studentId');
    if (inputEl) inputEl.value = currentStudentId;
    DE06.session.setItem('de06_student', JSON.stringify({ studentId: currentStudentId, name: currentStudentName }));
    DE06.storage.setItem('de06_current_session', JSON.stringify({
      studentId: currentStudentId,
      name: currentStudentName,
      activeSection: s.activeSection || 'home-section'
    }));
    return true;
  } catch (e) {
    console.warn('Session restore notice:', e);
    return false;
  }
}

function requireStudentSession() {
  if (currentStudentId || restoreStudentSession()) return true;
  var file = (location.pathname.split('/').pop() || 'index.html');
  var next = file + (location.search || '') + (location.hash || '');
  location.replace('index.html?next=' + encodeURIComponent(next));
  return false;
}

function sectionToPageUrl(sectionId) {
  var id = String(sectionId || 'home-section');
  if (id === 'home-section' || id === 'login-section') return 'index.html';
  if (id === 'booking-section') return 'booking.html';
  if (id === 'upload-section') return 'booking.html?mode=reupload';
  if (id === 'done-section') return 'booking.html#done';
  if (id === 'shop-section') return 'shop.html';
  if (id === 'forms-section') return 'forms.html';
  if (id === 'check-booking-section') return 'history.html';
  if (id.startsWith('dynamic-')) return 'activity.html?id=' + encodeURIComponent(id.slice('dynamic-'.length));
  return 'index.html';
}

function switchSection(sectionId, skipSessionPersist) {
  var id = String(sectionId || 'home-section');
  if (id.startsWith('dynamic-')) {
    var task = allTasks.find(function(t) { return 'dynamic-' + t.id === id; });
    if (task && task.type === 'booking') id = 'booking-section';
  }
  var target = document.getElementById(id);
  if (!target) {
    if (typeof DE06 !== 'undefined' && DE06.navProgress) DE06.navProgress.start();
    location.assign(sectionToPageUrl(id));
    return;
  }
  var previous = document.querySelector('.section.active');
  if (previous && previous.id === id) {
    if (typeof window.onDE06SectionChange === 'function') window.onDE06SectionChange(id);
    return;
  }
  var dirClass = '';
  if (previous) {
    var sections = Array.from(document.querySelectorAll('.section'));
    var prevIdx = sections.indexOf(previous);
    var nextIdx = sections.indexOf(target);
    if (prevIdx !== -1 && nextIdx !== -1 && prevIdx !== nextIdx) {
      dirClass = nextIdx > prevIdx ? 'is-dir-next' : 'is-dir-prev';
    }
    sectionScroll[previous.id] = DE06.scrollTop;
    previous.classList.remove('active', 'is-dir-next', 'is-dir-prev');
  }
  target.classList.remove('is-dir-next', 'is-dir-prev');
  if (dirClass) target.classList.add(dirClass);
  target.classList.add('active');
  if (sectionScrollFrame) cancelAnimationFrame(sectionScrollFrame);
  sectionScrollFrame = requestAnimationFrame(function() {
    sectionScrollFrame = null;
    window.scrollTo({ top: sectionScroll[id] || 0, behavior: 'instant' });
  });
  if (currentStudentId && id !== 'login-section' && !skipSessionPersist) {
    try {
      DE06.storage.setItem('de06_current_session', JSON.stringify({
        studentId: currentStudentId,
        name: currentStudentName,
        activeSection: id
      }));
    } catch (e) {}
  }
  if (typeof window.onDE06SectionChange === 'function') window.onDE06SectionChange(id);
}

function goToSection(sectionId) {
  switchSection(sectionId);
}

function viewMyBooking() {
  if (!currentStudentId) return;
  switchSection('check-booking-section');
}

function logout() {
  studentLoginGeneration++;
  eligibleAdminStudentId = '';
  if (DE06.session.getItem('de06_admin_role') === 'subadmin') {
    ['de06_admin_auth', 'de06_admin_role', 'de06_admin_id', 'de06_admin_name', 'de06_admin_logged_session'].forEach(function(key) {
      DE06.session.removeItem(key);
    });
  }
  if (typeof window.onDE06Logout === 'function') {
    try { window.onDE06Logout(); } catch (e) {}
  }
  sectionScroll = {};
  DE06.invalidate('student:');
  currentStudentId = '';
  currentStudentName = '';
  DE06.session.removeItem('de06_student');
  DE06.session.removeItem('de06_pending_next');
  DE06.storage.removeItem('de06_current_session');

  if (document.getElementById('login-section')) {
    var inputEl = document.getElementById('studentId');
    if (inputEl) inputEl.value = '';
    var btnLogin = document.getElementById('btnLogin');
    if (btnLogin) setButtonLoading(btnLogin, false, undefined, '<span>เข้าสู่ระบบ</span>' + Icons.arrowRight);
    switchSection('login-section', true);
  } else {
    location.assign('index.html');
  }
}

function applyConfigToUI() {
  var ppNum = (appConfig.PROMPTPAY_NUMBER || '').toString().replace(/[^0-9]/g, '');
  if (ppNum.length === 9) ppNum = '0' + ppNum;
  appConfig.PROMPTPAY_NUMBER = ppNum;
  var ppEl = document.getElementById('show-pp-number');
  var accEl = document.getElementById('show-acc-name');
  var bankEl = document.getElementById('show-bank-name');
  if (ppEl) ppEl.innerText = ppNum || '0643040487';
  if (accEl) accEl.innerText = appConfig.ACCOUNT_NAME || 'นายพิชยะ ประจิตต์';
  if (bankEl) bankEl.innerText = appConfig.BANK_NAME || 'ธนาคารกสิกรไทย';
}

function notifyConfigReady() {
  applyConfigToUI();
  if (typeof window.onDE06ConfigReady === 'function') window.onDE06ConfigReady();
}

function decodeFirestoreValue(val) {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return val.stringValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    var arr = val.arrayValue && Array.isArray(val.arrayValue.values) ? val.arrayValue.values : [];
    return arr.map(decodeFirestoreValue);
  }
  if ('mapValue' in val) {
    var out = {};
    var fields = (val.mapValue && val.mapValue.fields) || {};
    Object.keys(fields).forEach(function(k) { out[k] = decodeFirestoreValue(fields[k]); });
    return out;
  }
  return null;
}

function decodeFirestoreDoc(doc) {
  var out = {};
  var fields = (doc && doc.fields) || {};
  Object.keys(fields).forEach(function(k) { out[k] = decodeFirestoreValue(fields[k]); });
  return out;
}

function normalizeTaskData(data, docId) {
  data.id = docId;
  if (!data.type) data.type = data.action && data.action.includes('booking-section') ? 'booking' : data.htmlCode ? 'html' : 'announcement';
  return data;
}

function canFetchFirestoreRest() {
  return navigator.onLine !== false &&
    typeof fetch === 'function' &&
    typeof location !== 'undefined' &&
    location.protocol === 'https:' &&
    !!(db && db.app && db.app.options && db.app.options.projectId);
}

async function fetchConfigAndActivitiesRest() {
  if (!canFetchFirestoreRest()) return null;
  var projectId = db.app.options.projectId;
  var base = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(projectId) + '/databases/(default)/documents';
  var controller = typeof AbortController === 'function' ? new AbortController() : null;
  var timer = controller ? setTimeout(function() { controller.abort(); }, 5000) : null;
  var sig = controller ? controller.signal : undefined;
  try {
    var cfgPromise = fetch(base + '/config/main', { cache: 'no-store', signal: sig }).then(async function(res) {
      if (res.status === 404) return {};
      if (!res.ok) throw new Error('rest_config_' + res.status);
      return decodeFirestoreDoc(await res.json());
    });
    var actsPromise = (async function() {
      var list = [];
      var pageToken = '';
      for (var p = 0; p < 5; p++) {
        var url = base + '/activities?pageSize=100' + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
        var res = await fetch(url, { cache: 'no-store', signal: sig });
        if (res.status === 404) break;
        if (!res.ok) throw new Error('rest_activities_' + res.status);
        var json = await res.json();
        var docs = Array.isArray(json && json.documents) ? json.documents : [];
        docs.forEach(function(doc) {
          var docId = String(doc.name || '').split('/').pop();
          if (docId) list.push(normalizeTaskData(decodeFirestoreDoc(doc), docId));
        });
        if (!json || !json.nextPageToken) break;
        pageToken = json.nextPageToken;
      }
      list.sort(function(a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0); });
      return list;
    })();
    var resPair = await Promise.all([cfgPromise, actsPromise]);
    return { config: resPair[0], tasks: resPair[1] };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchConfigAndActivitiesSdk() {
  var timer = null;
  var timeoutPromise = new Promise(function(_, reject) {
    timer = setTimeout(function() { reject(new Error('firestore_timeout')); }, 6000);
  });
  try {
    var results = await Promise.race([
      Promise.all([
        db.collection('config').doc('main').get(),
        db.collection('activities').orderBy('order').get()
      ]),
      timeoutPromise
    ]);
    var config = results[0].exists ? results[0].data() : {};
    var tasks = [];
    results[1].forEach(function(doc) {
      tasks.push(normalizeTaskData(doc.data(), doc.id));
    });
    return { config: config, tasks: tasks };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function loadConfigFromFirestore() {
  return DE06.request('configuration', async function() {
    var generation = ++configGeneration;
    var cachedCfg = DE06.read('de06_cached_config', function(v) { return v && typeof v === 'object' && !Array.isArray(v); });
    if (cachedCfg) {
      cachedCfg = {
        PROMPTPAY_NUMBER: cachedCfg.PROMPTPAY_NUMBER || '',
        ACCOUNT_NAME: cachedCfg.ACCOUNT_NAME || '',
        HOME_ANNOUNCEMENT: cachedCfg.HOME_ANNOUNCEMENT || {},
        MASTER_SHEET_URL: cachedCfg.MASTER_SHEET_URL || '',
        VAPID_PUBLIC_KEY: cachedCfg.VAPID_PUBLIC_KEY || ''
      };
      DE06.write('de06_cached_config', cachedCfg);
    }
    var cachedActs = DE06.read('de06_cached_acts', function(v) {
      return Array.isArray(v) && v.every(function(t) { return t && typeof t.id === 'string' && typeof t.title === 'string'; });
    });
    var loadingScreen = document.getElementById('loading-screen');
    if (loadingScreen) loadingScreen.style.display = 'none';
    var status = document.getElementById('configuration-status');

    if (cachedCfg && cachedActs) {
      appConfig = cachedCfg;
      allTasks = cachedActs;
      notifyConfigReady();
    }
    if (status) status.textContent = cachedActs ? 'กำลังอัปเดตข้อมูล...' : 'กำลังโหลด...';
    var home = document.getElementById('active-tasks-container');
    if (!cachedActs && home && !allTasks.length) home.innerHTML = DE06.skeleton();

    try {
      var loaded = null;
      if (inAppBrowser && canFetchFirestoreRest()) {
        try { loaded = await fetchConfigAndActivitiesRest(); } catch (restErr) { loaded = null; }
      }
      if (!loaded) {
        try {
          loaded = await fetchConfigAndActivitiesSdk();
        } catch (sdkErr) {
          if (canFetchFirestoreRest()) loaded = await fetchConfigAndActivitiesRest();
          else throw sdkErr;
        }
      }
      if (generation !== configGeneration) return;
      var config = loaded.config;
      var tasks = loaded.tasks;
      var changed = JSON.stringify(appConfig) !== JSON.stringify(config) || JSON.stringify(allTasks) !== JSON.stringify(tasks);
      appConfig = config;
      allTasks = tasks;
      // Public UI cache must never contain administrator credentials or identities.
      var publicConfig = {
        PROMPTPAY_NUMBER: config.PROMPTPAY_NUMBER || '',
        ACCOUNT_NAME: config.ACCOUNT_NAME || '',
        HOME_ANNOUNCEMENT: config.HOME_ANNOUNCEMENT || {},
        MASTER_SHEET_URL: config.MASTER_SHEET_URL || '',
        VAPID_PUBLIC_KEY: config.VAPID_PUBLIC_KEY || ''
      };
      DE06.write('de06_cached_config', publicConfig);
      DE06.write('de06_cached_acts', tasks);
      lastConfigLoadedAt = Date.now();
      if (changed || !cachedActs) notifyConfigReady();
      if (status) status.textContent = '';
    } catch (error) {
      if (status) {
        status.textContent = cachedActs ? 'แสดงข้อมูลที่บันทึกไว้ อัปเดตไม่สำเร็จ ' : 'โหลดข้อมูลไม่สำเร็จ ';
        var retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'ui-btn ui-btn-secondary ui-btn-sm';
        retry.innerHTML = Icons.refresh + '<span>ลองใหม่</span>';
        retry.onclick = loadConfigFromFirestore;
        status.appendChild(retry);
      }
      if (!cachedActs && home) home.innerHTML = '';
    }
  });
}

var lastConfigLoadedAt = 0;

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', function() {
    if (!document.hidden && db && (Date.now() - lastConfigLoadedAt >= 60000)) loadConfigFromFirestore();
  });
}

if (typeof DE06 !== 'undefined' && DE06.time && typeof DE06.time.ready === 'function') {
  DE06.time.ready().then(function() {
    if (allTasks.length || Object.keys(appConfig).length) notifyConfigReady();
  });
}

if (!inAppBrowser && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof location !== 'undefined' && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(function() {});
}

// =============================================
//  Dedicated Activity Page Controller (activity.html)
//  Supports: poll, comment, announcement, form, product, checkin, link, html
// =============================================

var activeActivityId = '';
var activeActivityRef = '';
var activeActivityShortParam = '';
var renderedActivitySignature = '';
var configFreshLoaded = false;
var serverTimeReadyDone = false;

var activityListenerStop = null;
var activityListenerKey = '';

var studentCurrentVoteMap = {};
var selectedVoteOption = {};
var pollDataCache = {};

var commentDataCache = {};
var commentImageBlobMap = {};

var checkinState = {};
var checkinRequestGen = 0;
var CHECKIN_LOCATION_TTL_MS = 120000;

var regState = {};
var regRequestGen = 0;

// =============================================
//  Global Server Time & Fail-Closed Helpers
// =============================================
function serverNowMs() {
  return (typeof DE06 !== 'undefined' && DE06.time && typeof DE06.time.now === 'function')
    ? DE06.time.now()
    : Date.now();
}

function isServerTimeSynced() {
  return !!(typeof DE06 !== 'undefined' && DE06.time && typeof DE06.time.isSynced === 'function' && DE06.time.isSynced());
}

function isTimeGatedActivity(task) {
  if (!task) return false;
  return task.type === 'checkin' || task.type === 'registration' || !!(
    String(task.checkinStart || '').trim() ||
    String(task.checkinLateAfter || '').trim() ||
    String(task.endDate || '').trim() ||
    String(task.regStart || '').trim() ||
    String(task.regEnd || '').trim() ||
    String(task.regCheckinStart || '').trim() ||
    String(task.regCheckinEnd || '').trim()
  );
}

function isActivityOpenNow(task) {
  if (!task || task.active === false) return false;
  if (isTimeGatedActivity(task) && !isServerTimeSynced()) return false;
  if (typeof activityIsOpen === 'function') return activityIsOpen(task);
  return true;
}

async function ensureServerTimeForTask(task) {
  if (!isTimeGatedActivity(task)) return true;
  if (typeof DE06 !== 'undefined' && DE06.time && typeof DE06.time.sync === 'function') {
    await DE06.time.sync();
  }
  return isServerTimeSynced();
}

function formatBangkokNow(ms) {
  return new Date(Number.isFinite(ms) ? ms : serverNowMs()).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' });
}

function serverTimeErrorHtml(retryFnCall) {
  return '<div class="checkin-status error" role="alert">' +
    '<strong>ตรวจสอบเวลาไม่สำเร็จ</strong>' +
    '<p>ไม่สามารถยืนยันเวลากลางจากเซิร์ฟเวอร์ได้ กรุณาลองใหม่</p>' +
    '<button type="button" class="ui-btn ui-btn-secondary ui-btn-block checkin-retry-btn" onclick="' + retryFnCall + '">' + Icons.refresh + '<span>ลองใหม่</span></button>' +
  '</div>';
}

function invalidateUsageHistoryFlag() {
  if (typeof usageHistory !== 'undefined' && usageHistory) usageHistory.loadedAt = 0;
}

// =============================================
//  Live Listener Lifecycle (Poll & Comment)
// =============================================
function stopActivityListener() {
  if (activityListenerStop) {
    try { activityListenerStop(); } catch (e) {}
  }
  activityListenerStop = null;
  activityListenerKey = '';
}

function watchActivity(task) {
  if (document.hidden || !currentStudentId || !task) return;
  if (task.type !== 'poll' && task.type !== 'comment') return;
  var section = document.getElementById('dynamic-' + task.id);
  if (!section || !section.classList.contains('active')) return;
  var identity = currentStudentId;
  var key = identity + ':' + task.id;
  if (activityListenerKey === key) return;
  var query = db.collection(task.type === 'poll' ? 'votes' : 'comments').where('activityId', '==', task.id);
  if (task.type === 'comment') query = query.orderBy('createdAt', 'desc').limit(30);
  if (typeof query.onSnapshot !== 'function') return;
  stopActivityListener();
  activityListenerKey = key;
  activityListenerStop = query.onSnapshot(function(snapshot) {
    if (identity !== currentStudentId || key !== activityListenerKey || document.hidden) return;
    var rows = [];
    snapshot.forEach(function(doc) {
      rows.push(task.type === 'poll' ? doc.data() : Object.assign({ id: doc.id }, doc.data()));
    });
    if (task.type === 'poll') {
      pollDataCache['poll_' + task.id] = { time: serverNowMs(), data: rows };
      renderPollStats(task, rows, task.pollOptions || ['เห็นด้วย', 'ไม่เห็นด้วย']);
    } else {
      commentDataCache['comments_' + task.id] = { time: serverNowMs(), data: rows };
      renderCommentList(task, rows);
    }
  }, function() {
    stopActivityListener();
  });
}

function resolveCurrentActivityTask() {
  var ref = activeActivityId || activeActivityRef;
  if (!ref) return null;
  if (typeof DE06 !== 'undefined' && DE06.shortLink && typeof DE06.shortLink.resolve === 'function') {
    return DE06.shortLink.resolve(allTasks, ref) ||
      (activeActivityRef && activeActivityRef !== ref ? DE06.shortLink.resolve(allTasks, activeActivityRef) : null);
  }
  return (allTasks || []).find(function(t) { return t.id === ref; }) || null;
}

document.addEventListener('visibilitychange', function() {
  if (document.hidden) {
    stopActivityListener();
    return;
  }
  if (!currentStudentId || (!activeActivityId && !activeActivityRef)) return;
  var task = resolveCurrentActivityTask();
  if (task && (task.type === 'poll' || task.type === 'comment')) {
    watchActivity(task);
  }
});

window.addEventListener('pagehide', function() {
  stopActivityListener();
});

window.onDE06Logout = function() {
  stopActivityListener();
  studentCurrentVoteMap = {};
  selectedVoteOption = {};
  commentImageBlobMap = {};
  checkinState = {};
  checkinRequestGen++;
  regState = {};
  regRequestGen++;
  formEngineState = {};
  formInitGen++;
};

// =============================================
//  Boot & Activity Page Rendering
// =============================================
window.addEventListener('DOMContentLoaded', function() {
  if (typeof requireStudentSession === 'function' && !requireStudentSession()) return;

  var params = new URLSearchParams(location.search);
  var rawShort = String(params.get('a') || '').trim();
  activeActivityShortParam = (typeof DE06 !== 'undefined' && DE06.shortLink && typeof DE06.shortLink.normalize === 'function')
    ? DE06.shortLink.normalize(rawShort)
    : rawShort.toLowerCase();
  var rawId = String(params.get('id') || params.get('activity') || params.get('form') || '').trim();
  activeActivityId = rawId;
  activeActivityRef = rawId || activeActivityShortParam;
  if (!activeActivityRef) {
    location.replace('index.html');
    return;
  }

  window.onDE06ConfigReady = handleActivityConfigReady;

  var timePromise = (typeof DE06 !== 'undefined' && DE06.time && typeof DE06.time.ready === 'function')
    ? DE06.time.ready().catch(function() { return false; })
    : Promise.resolve(false);

  timePromise.then(function() {
    serverTimeReadyDone = true;
    handleActivityConfigReady();
  });

  if (typeof loadConfigFromFirestore === 'function') {
    Promise.resolve(loadConfigFromFirestore()).finally(function() {
      configFreshLoaded = true;
      handleActivityConfigReady();
    });
  } else {
    configFreshLoaded = true;
    handleActivityConfigReady();
  }
});

function handleActivityConfigReady() {
  if (!currentStudentId || !activeActivityRef) return;
  var host = document.getElementById('activity-host');
  if (!host) return;

  var task = resolveCurrentActivityTask();
  if (!task) {
    if (!configFreshLoaded) return;
    stopActivityListener();
    host.setAttribute('aria-busy', 'false');
    host.innerHTML = '<div class="section active activity-center-wrap">' +
      '<div class="checkin-status error" role="alert">' +
        '<strong>ไม่พบกิจกรรม</strong>' +
        '<p>กิจกรรมนี้อาจถูกลบหรือปิดใช้งานแล้ว</p>' +
      '</div>' +
    '</div>';
    return;
  }
  activeActivityId = task.id;

  if (task.type === 'booking') {
    location.replace('booking.html');
    return;
  }

  // Wait for initial server time sync on any time-gated activity before rendering
  if (isTimeGatedActivity(task) && !serverTimeReadyDone) return;

  renderActivityPage(task);
}

async function retryServerTimeSync() {
  var host = document.getElementById('activity-host');
  var btn = host ? host.querySelector('.checkin-retry-btn') : null;
  if (btn) setButtonLoading(btn, true, 'กำลังตรวจสอบ...');
  try {
    var synced = (typeof DE06 !== 'undefined' && DE06.time && typeof DE06.time.sync === 'function')
      ? await DE06.time.sync()
      : false;
    serverTimeReadyDone = true;
    if (synced) {
      renderedActivitySignature = '';
      handleActivityConfigReady();
      return;
    }
  } catch (e) {}
  if (btn) setButtonLoading(btn, false, undefined, Icons.refresh + '<span>ลองใหม่</span>');
}

function renderActivityPage(task) {
  var host = document.getElementById('activity-host');
  if (!host || !task) return;

  var signature = JSON.stringify(task) + '|synced:' + (isServerTimeSynced() ? '1' : '0');
  var existing = document.getElementById('dynamic-' + task.id);
  if (existing && renderedActivitySignature === signature) return;

  // Preserve active form/input edits once mounted with synced time (pre-submit still fails closed)
  if (existing && existing.dataset.mounted === 'true' && (existing.dataset.synced === '1' || existing.dataset.synced === (isServerTimeSynced() ? '1' : '0'))) {
    return;
  }

  stopActivityListener();
  renderedActivitySignature = signature;
  host.setAttribute('aria-busy', 'false');

  var section = document.createElement('div');
  section.id = 'dynamic-' + task.id;
  section.className = 'section dynamic-section active';
  section.dataset.signature = signature;
  section.dataset.mounted = 'true';
  section.dataset.synced = isServerTimeSynced() ? '1' : '0';

  var coverImgHtml = task.imageUrl
    ? '<img src="' + DE06.image(task.imageUrl) + '"' + DE06.dimensions(task.imageWidth, task.imageHeight) + ' class="activity-cover-img" loading="lazy" decoding="async" onclick="openLightbox(' + DE06.arg(task.imageUrl) + ')" alt="ภาพกิจกรรม" role="button" tabindex="0">'
    : '';

  // Fail-closed for non-checkin/non-registration time-gated activities when server time is unavailable
  if (task.type !== 'checkin' && task.type !== 'registration' && isTimeGatedActivity(task) && !isServerTimeSynced()) {
    section.innerHTML = '<div class="activity-center-wrap">' +
      coverImgHtml +
      '<h2 class="checkin-title">' + escapeHtml(stripEmojis(task.title)) + '</h2>' +
      serverTimeErrorHtml('retryServerTimeSync()') +
    '</div>';
    host.replaceChildren(section);
    return;
  }

  // Closed check for non-checkin/non-registration activities
  if (task.type !== 'checkin' && task.type !== 'registration' && !isActivityOpenNow(task)) {
    section.innerHTML = '<div class="activity-center-wrap">' +
      coverImgHtml +
      '<h2 class="checkin-title">' + escapeHtml(stripEmojis(task.title)) + '</h2>' +
      '<div class="checkin-status error" role="alert">' +
        '<strong>กิจกรรมนี้ปิดรับแล้ว</strong>' +
      '</div>' +
    '</div>';
    host.replaceChildren(section);
    return;
  }

  var bodyHtml = '';

  if (task.type === 'product') {
    bodyHtml = renderProductOrder(task, coverImgHtml);
  } else if (task.type === 'checkin') {
    bodyHtml = renderCheckinSectionBody(task, coverImgHtml);
  } else if (task.type === 'registration') {
    bodyHtml = renderRegistrationSectionBody(task, coverImgHtml);
  } else if (task.type === 'poll') {
    bodyHtml = renderPollSectionBody(task, coverImgHtml);
  } else if (task.type === 'comment') {
    bodyHtml = renderCommentSectionBody(task, coverImgHtml);
  } else if (task.type === 'announcement') {
    bodyHtml = renderAnnouncementSectionBody(task, coverImgHtml);
  } else if (task.type === 'form') {
    bodyHtml = renderFormSectionBody(task, coverImgHtml);
  } else if (task.type === 'link') {
    bodyHtml = renderLinkSectionBody(task, coverImgHtml);
  } else if (task.type === 'html' || (task.type !== 'registration' && task.htmlCode && task.htmlCode.trim() !== '')) {
    bodyHtml = '<div class="activity-center-wide">' +
      coverImgHtml +
      '<h2 class="checkin-title activity-center-text">' + escapeHtml(stripEmojis(task.title)) + '</h2>' +
      (task.desc ? '<p class="checkin-desc activity-center-text">' + escapeHtml(stripEmojis(task.desc)) + '</p>' : '') +
      (task.htmlCode && task.htmlCode.trim() !== ''
        ? '<div id="form-' + escapeHtml(task.id) + '" class="activity-html-frame"></div>'
        : '<div class="empty-state-box">ยังไม่มีเนื้อหา</div>') +
    '</div>';
  } else {
    bodyHtml = renderAnnouncementSectionBody(task, coverImgHtml);
  }

  section.innerHTML = bodyHtml;
  host.replaceChildren(section);

  if ((task.type === 'html' || (task.type !== 'product' && task.type !== 'checkin' && task.type !== 'registration' && task.type !== 'poll' && task.type !== 'comment' && task.type !== 'announcement' && task.type !== 'form' && task.type !== 'link')) && task.htmlCode && task.htmlCode.trim() !== '') {
    var formBox = document.getElementById('form-' + task.id);
    if (formBox) {
      var iframe = document.createElement('iframe');
      iframe.style.display = 'block';
      iframe.style.width = '100%';
      iframe.style.height = '37.5rem';
      iframe.style.maxHeight = '75dvh';
      iframe.style.border = 'none';
      iframe.setAttribute('sandbox', 'allow-forms allow-scripts allow-popups');
      iframe.srcdoc = task.htmlCode;
      formBox.appendChild(iframe);
    }
  }

  if (task.type === 'poll') {
    initPollSection(task, false);
  } else if (task.type === 'comment') {
    initCommentSection(task, false);
  } else if (task.type === 'checkin') {
    initCheckinSection(task);
  } else if (task.type === 'registration') {
    initRegistrationSection(task);
  } else if (task.type === 'form') {
    initFormSection(task);
  } else if (task.type === 'product') {
    updateProductTotal(task.id);
    loadPendingProductOrder(task.id);
  }
}

// =============================================
//  Section Body Builders
// =============================================
function renderPollSectionBody(task, coverImgHtml) {
  var id = escapeHtml(task.id);
  return '<div class="responsive-two-col">' +
    '<div>' +
      coverImgHtml +
      '<h2 class="checkin-title">' + escapeHtml(stripEmojis(task.title)) + '</h2>' +
      (task.desc ? '<p class="checkin-desc">' + escapeHtml(stripEmojis(task.desc)) + '</p>' : '') +
    '</div>' +
    '<div>' +
      '<div class="poll-box" style="margin-top:0;">' +
        '<div class="activity-panel-head">' +
          '<span class="activity-panel-title">' + Icons.poll + '<span>ตัวเลือกโหวต</span></span>' +
          '<div class="activity-panel-meta">' +
            '<span id="poll-total-' + id + '" class="activity-panel-count">กำลังโหลด...</span>' +
            '<button type="button" id="btn-poll-refresh-' + id + '" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="refreshPoll(' + DE06.arg(task.id) + ')">' + Icons.refresh + '<span>อัปเดต</span></button>' +
          '</div>' +
        '</div>' +
        '<div id="poll-options-container-' + id + '"></div>' +
        '<div id="poll-action-box-' + id + '" style="margin-top:1rem;">' +
          '<button type="button" id="btn-vote-' + id + '" class="ui-btn ui-btn-success ui-btn-block" onclick="submitSelectedVote(' + DE06.arg(task.id) + ')">' +
            Icons.check + '<span>ยืนยันโหวต</span>' +
          '</button>' +
        '</div>' +
        '<div id="poll-msg-' + id + '" class="activity-inline-msg" role="status" aria-live="polite"></div>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function renderCommentSectionBody(task, coverImgHtml) {
  var id = escapeHtml(task.id);
  return '<div class="responsive-two-col">' +
    '<div>' +
      coverImgHtml +
      '<h2 class="checkin-title">' + escapeHtml(stripEmojis(task.title)) + '</h2>' +
      (task.desc ? '<p class="checkin-desc">' + escapeHtml(stripEmojis(task.desc)) + '</p>' : '') +
      (task.commentGuidelines
        ? '<div class="checkin-meta-card" style="padding:0.75rem 1rem; font-size:0.875rem; color:var(--text-body); line-height:1.65;">' +
            '<span class="activity-panel-title" style="font-size:0.875rem;">' + Icons.info + '<span>ข้อตกลง</span></span> ' + escapeHtml(stripEmojis(task.commentGuidelines)) +
          '</div>'
        : '') +
      '<div class="comment-form-card">' +
        '<label for="comment-input-' + id + '" class="activity-panel-title" style="font-size:0.875rem; margin-bottom:0.5rem;">' +
          Icons.message + '<span>แสดงความคิดเห็น</span>' +
        '</label>' +
        '<textarea id="comment-input-' + id + '" placeholder="พิมพ์ความคิดเห็น..." style="min-height:5.625rem; margin-bottom:0.75rem;"></textarea>' +
        '<div class="comment-attach-bar"' + (task.allowImageInComment === false ? ' hidden' : '') + '>' +
          '<label class="checkin-upload-label" for="comment-file-' + id + '" tabindex="0" role="button" style="margin:0; width:auto;">' +
            Icons.camera + '<span>แนบรูปภาพ</span>' +
          '</label>' +
          '<input type="file" id="comment-file-' + id + '" accept="image/*" style="display:none;" onchange="handleCommentImageSelect(' + DE06.arg(task.id) + ', this)">' +
          '<span id="comment-img-label-' + id + '" class="comment-img-note"></span>' +
        '</div>' +
        '<div id="comment-img-preview-box-' + id + '" class="img-attach-preview-box">' +
          '<img id="comment-img-preview-' + id + '" class="img-attach-preview-thumb" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="ตัวอย่างรูปแนบ">' +
          '<span class="comment-attach-label">รูปภาพที่แนบ</span>' +
          '<button type="button" class="ui-close-btn" aria-label="ลบรูปที่แนบ" title="ลบรูป" onclick="clearCommentImage(' + DE06.arg(task.id) + ')">' + Icons.x + '</button>' +
        '</div>' +
        '<button type="button" id="btn-post-comment-' + id + '" class="ui-btn ui-btn-success ui-btn-block" onclick="postComment(' + DE06.arg(task.id) + ')">' +
          Icons.send + '<span>ส่งความคิดเห็น</span>' +
        '</button>' +
        '<div id="comment-msg-' + id + '" class="activity-inline-msg" role="status" aria-live="polite"></div>' +
      '</div>' +
    '</div>' +
    '<div>' +
      '<div class="activity-panel-head">' +
        '<h3 class="activity-panel-title">ข้อความทั้งหมด</h3>' +
        '<div class="activity-panel-meta">' +
          '<span id="comment-count-' + id + '" class="activity-panel-count">0 ความคิดเห็น</span>' +
          '<button type="button" id="btn-comment-refresh-' + id + '" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="refreshComments(' + DE06.arg(task.id) + ')">' + Icons.refresh + '<span>รีเฟรช</span></button>' +
        '</div>' +
      '</div>' +
      '<div id="comment-list-' + id + '" class="comment-list-scroll"></div>' +
    '</div>' +
  '</div>';
}

function renderAnnouncementSectionBody(task, coverImgHtml) {
  var priorityTag = task.priority === 'urgent'
    ? '<span class="badge-urgent"><span class="badge-dot red"></span>งานด่วน</span>'
    : task.priority === 'important'
      ? '<span class="badge-important"><span class="badge-dot yellow"></span>สำคัญ</span>'
      : '<span class="badge-info"><span class="badge-dot blue"></span>ประกาศ</span>';

  return '<div class="responsive-two-col">' +
    '<div>' +
      coverImgHtml +
      '<div class="activity-announce-top">' +
        '<span class="activity-panel-title">' + Icons.announcement + '</span>' +
        priorityTag +
      '</div>' +
      '<h2 class="checkin-title">' + escapeHtml(stripEmojis(task.title)) + '</h2>' +
      (task.desc ? '<p class="checkin-desc">' + escapeHtml(stripEmojis(task.desc)) + '</p>' : '') +
    '</div>' +
    '<div>' +
      '<div class="activity-detail-card">' +
        '<div class="activity-detail-head">' + Icons.file + '<span>รายละเอียด</span></div>' +
        '<div class="activity-detail-body">' +
          escapeHtml(stripEmojis(task.taskDetails || task.desc || 'ไม่มีรายละเอียด')) +
        '</div>' +
      '</div>' +
      (task.actionUrl
        ? '<button type="button" class="ui-btn ui-btn-success ui-btn-block btn-success" onclick="openExternal(' + DE06.arg(task.actionUrl) + ', ' + (task.openNewTab !== false) + ')">' +
            Icons.link + '<span>เปิดลิงก์</span>' +
          '</button>'
        : '') +
    '</div>' +
  '</div>';
}

function renderFormSectionBody(task, coverImgHtml) {
  var id = escapeHtml(task.id);
  var st = resetFormEngineState(task);
  var formInnerHtml = buildFormSectionInnerHtml(task, st);

  return '<div class="responsive-two-col">' +
    '<div>' +
      coverImgHtml +
      '<h2 class="checkin-title">' + escapeHtml(stripEmojis(task.title)) + '</h2>' +
      (task.desc ? '<p class="checkin-desc">' + escapeHtml(stripEmojis(task.desc)) + '</p>' : '') +
    '</div>' +
    '<div>' +
      '<div id="form-quota-box-' + id + '" class="gform-quota-box" hidden aria-live="polite" style="margin-bottom:1rem;"></div>' +
      '<form id="custom-form-' + id + '" class="gform-card" novalidate onsubmit="handleDynamicFormSubmit(event, ' + DE06.arg(task.id) + ')">' +
        '<div id="form-body-' + id + '">' + formInnerHtml + '</div>' +
        '<div id="form-msg-' + id + '" class="gform-msg" role="status" aria-live="polite"></div>' +
      '</form>' +
    '</div>' +
  '</div>';
}

function renderLinkSectionBody(task, coverImgHtml) {
  return '<div class="activity-center-wrap activity-center-text">' +
    coverImgHtml +
    '<h2 class="checkin-title activity-center-text">' + escapeHtml(stripEmojis(task.title)) + '</h2>' +
    (task.desc ? '<p class="checkin-desc activity-center-text">' + escapeHtml(stripEmojis(task.desc)) + '</p>' : '') +
    '<div class="activity-link-card">' +
      '<div class="activity-link-icon">' + Icons.globe + '</div>' +
      '<button type="button" class="ui-btn ui-btn-success" onclick="openExternal(' + DE06.arg(task.targetUrl) + ', ' + (task.openNewTab !== false) + ')">' +
        Icons.link + '<span>เปิดลิงก์</span>' +
      '</button>' +
    '</div>' +
  '</div>';
}

// =============================================
//  POLL / VOTING ENGINE
// =============================================
async function refreshPoll(actId) {
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  if (!task) return;
  var btn = document.getElementById('btn-poll-refresh-' + actId);
  setButtonLoading(btn, true);
  try {
    await initPollSection(task, true);
  } finally {
    setButtonLoading(btn, false);
  }
}

async function refreshComments(actId) {
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  if (!task) return;
  var btn = document.getElementById('btn-comment-refresh-' + actId);
  setButtonLoading(btn, true);
  try {
    await initCommentSection(task, true);
  } finally {
    setButtonLoading(btn, false);
  }
}

async function initPollSection(task, forceRefresh) {
  var identity = currentStudentId;
  return DE06.request('student:poll:' + identity + ':' + task.id, function() {
    if (identity === currentStudentId) return readPollSection(task, forceRefresh);
  }).then(function() {
    if (identity === currentStudentId) watchActivity(task);
  });
}

async function readPollSection(task, forceRefresh) {
  var studentId = currentStudentId;
  var optContainer = document.getElementById('poll-options-container-' + task.id);
  if (!optContainer) return;

  var options = task.pollOptions || ['เห็นด้วย', 'ไม่เห็นด้วย'];
  var optionImages = task.pollOptionImages || [];

  if (!optContainer.children.length || forceRefresh) {
    optContainer.innerHTML = options.map(function(opt, idx) {
      var optImg = optionImages[idx] || '';
      return '<div id="poll-opt-' + escapeHtml(task.id) + '-' + idx + '" class="poll-option-card" role="button" tabindex="0" onclick="selectPollOption(' + DE06.arg(task.id) + ', ' + idx + ')">' +
        '<div id="poll-bar-' + escapeHtml(task.id) + '-' + idx + '"' + (task.showResults === false ? ' hidden' : '') + ' class="poll-bar-bg" style="width:100%; transform:scaleX(0);"></div>' +
        '<div class="poll-option-content">' +
          '<span class="poll-opt-label">' +
            (optImg ? '<img src="' + DE06.image(optImg) + '" class="poll-opt-thumb" loading="lazy" onclick="event.stopPropagation(); openLightbox(' + DE06.arg(optImg) + ')" alt="ภาพประกอบ DE 06" role="button" tabindex="0">' : '') +
            '<span class="poll-opt-num">' + (idx + 1) + '.</span>' +
            '<span>' + escapeHtml(stripEmojis(opt)) + '</span>' +
          '</span>' +
          '<span id="poll-stat-' + escapeHtml(task.id) + '-' + idx + '"' + (task.showResults === false ? ' hidden' : '') + ' class="poll-status-tag">0 โหวต</span>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  var cacheKey = 'poll_' + task.id;
  var now = serverNowMs();
  if (!forceRefresh && pollDataCache[cacheKey] && (now - pollDataCache[cacheKey].time < 30000)) {
    renderPollStats(task, pollDataCache[cacheKey].data, options);
    return;
  }

  var totalEl = document.getElementById('poll-total-' + task.id);
  if (totalEl) totalEl.innerText = 'กำลังโหลด...';

  try {
    var votes = [];
    try {
      var snapshot = await db.collection('votes').where('activityId', '==', task.id).get();
      snapshot.forEach(function(doc) { votes.push(doc.data()); });
    } catch (voteErr) {
      if (isPermissionError(voteErr)) {
        var fallbackSnap = await db.collection('dynamic_submissions').where('activityId', '==', task.id).where('formType', '==', 'vote').get();
        fallbackSnap.forEach(function(doc) { votes.push(doc.data()); });
      } else {
        throw voteErr;
      }
    }
    if (currentStudentId !== studentId) return;
    pollDataCache[cacheKey] = { time: serverNowMs(), data: votes };
    renderPollStats(task, votes, options);
  } catch (err) {
    console.warn('Poll load error:', err);
    if (totalEl) totalEl.innerText = 'โหลดคะแนนไม่สำเร็จ';
  }
}

function renderPollStats(task, votes, options) {
  var myVote = null;
  var counts = {};
  options.forEach(function(_, i) { counts[i] = 0; });

  votes.forEach(function(data) {
    if (data.studentId === currentStudentId) myVote = data;
    if (counts[data.optionIndex] !== undefined) counts[data.optionIndex]++;
  });

  var total = votes.length;
  var totalEl = document.getElementById('poll-total-' + task.id);
  if (totalEl) totalEl.innerText = task.showResults === false ? 'ไม่เปิดแสดงผลคะแนน' : 'โหวตแล้ว ' + total + ' คน';

  options.forEach(function(_, i) {
    var count = counts[i] || 0;
    var pct = total > 0 ? Math.round((count / total) * 100) : 0;
    var barEl = document.getElementById('poll-bar-' + task.id + '-' + i);
    var statEl = document.getElementById('poll-stat-' + task.id + '-' + i);
    if (barEl) { barEl.hidden = task.showResults === false; barEl.style.transform = 'scaleX(' + (pct / 100) + ')'; }
    if (statEl) { statEl.hidden = task.showResults === false; statEl.innerText = count + ' โหวต · ' + pct + '%'; }
  });

  var msgEl = document.getElementById('poll-msg-' + task.id);
  var btnVote = document.getElementById('btn-vote-' + task.id);

  if (myVote) {
    studentCurrentVoteMap[task.id] = myVote.optionIndex;
    highlightSelectedPollCard(task.id, myVote.optionIndex);
    if (msgEl) {
      msgEl.innerHTML = '<span class="activity-inline-ok">' + Icons.check + ' คุณโหวตแล้ว ข้อ ' + (myVote.optionIndex + 1) + ': ' + escapeHtml(stripEmojis(myVote.optionText)) + '</span>';
    }
    if (btnVote) {
      btnVote.innerHTML = task.allowChangeVote !== false
        ? Icons.refresh + '<span>เปลี่ยนโหวต</span>'
        : Icons.check + '<span>โหวตแล้ว</span>';
      btnVote.disabled = task.allowChangeVote === false;
    }
  }
}

function selectPollOption(actId, optIdx) {
  var configuredTask = (allTasks || []).find(function(t) { return t.id === actId; });
  if (!isActivityOpenNow(configuredTask) || (configuredTask.allowChangeVote === false && studentCurrentVoteMap[actId] !== undefined)) return;
  selectedVoteOption[actId] = optIdx;
  highlightSelectedPollCard(actId, optIdx);
}

function highlightSelectedPollCard(actId, optIdx) {
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  if (!task) return;
  (task.pollOptions || []).forEach(function(_, i) {
    var card = document.getElementById('poll-opt-' + actId + '-' + i);
    if (card) card.classList.toggle('selected', i === optIdx);
  });
}

async function submitSelectedVote() {
  var args = Array.prototype.slice.call(arguments);
  if (args[0] && typeof args[0].preventDefault === 'function') {
    args[0].preventDefault();
    args = args.slice(1);
  }
  var identity = currentStudentId;
  if (!identity) return;
  if (!navigator.onLine) return alert('ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่');
  var key = 'student:write:submitSelectedVote:' + identity + ':' + args.filter(function(a) { return typeof a === 'string'; }).join(':');
  if (!DE06.lock(key)) return;
  try {
    return await perform_submitSelectedVote.apply(null, args);
  } finally {
    DE06.unlock(key);
    DE06.invalidate('student:');
    invalidateUsageHistoryFlag();
  }
}

async function perform_submitSelectedVote(actId) {
  var identity = currentStudentId;
  if (!identity) return alert('กรุณาเข้าสู่ระบบก่อนโหวต');
  var optIdx = selectedVoteOption[actId];
  if (optIdx === undefined) {
    if (studentCurrentVoteMap[actId] !== undefined) optIdx = studentCurrentVoteMap[actId];
    else return alert('กรุณาเลือกตัวเลือกก่อนโหวต');
  }

  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  if (!task) return;
  if (task.allowChangeVote === false && studentCurrentVoteMap[actId] !== undefined) return alert('ไม่อนุญาตให้เปลี่ยนผลโหวต');
  if (!Number.isInteger(optIdx) || !task.pollOptions || optIdx < 0 || optIdx >= task.pollOptions.length) return;
  var optText = task.pollOptions[optIdx] || '';

  var btn = document.getElementById('btn-vote-' + actId);
  var msgEl = document.getElementById('poll-msg-' + actId);
  if (btn) setButtonLoading(btn, true, 'กำลังบันทึก...');

  try {
    var timeOk = await ensureServerTimeForTask(task);
    if (identity !== currentStudentId) return;
    if (!timeOk) {
      if (msgEl) msgEl.innerHTML = '<span style="color:#991b1b;">ตรวจสอบเวลาจากเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่</span>';
      return;
    }
    if (!isActivityOpenNow(task)) {
      alert('กิจกรรมนี้ปิดรับแล้ว');
      return;
    }

    var voteDocId = actId + '_' + identity;
    var voteData = {
      activityId: actId,
      studentId: identity,
      studentName: currentStudentName,
      activityTitle: task.title || '',
      optionIndex: optIdx,
      optionText: optText,
      votedAt: formatBangkokNow(serverNowMs()),
      timestamp: firebase.firestore.FieldValue.serverTimestamp(),
      formType: 'vote'
    };

    try {
      await db.runTransaction(async function(transaction) {
        var ref = db.collection('votes').doc(voteDocId);
        var oldVote = await transaction.get(ref);
        if (identity !== currentStudentId || !isActivityOpenNow(task)) throw new Error('กิจกรรมหรือบัญชีเปลี่ยนแล้ว');
        if (oldVote.exists && task.allowChangeVote === false) throw new Error('กิจกรรมนี้ไม่อนุญาตให้เปลี่ยนผลโหวต');
        transaction.set(ref, voteData);
      });
    } catch (voteErr) {
      if (isPermissionError(voteErr)) {
        await db.collection('dynamic_submissions').doc(voteDocId).set(voteData);
      } else {
        throw voteErr;
      }
    }

    if (identity !== currentStudentId) return;
    studentCurrentVoteMap[actId] = optIdx;
    var cacheKey = 'poll_' + actId;
    if (pollDataCache[cacheKey]) {
      var existingIdx = pollDataCache[cacheKey].data.findIndex(function(v) { return v.studentId === identity; });
      if (existingIdx >= 0) pollDataCache[cacheKey].data[existingIdx] = voteData;
      else pollDataCache[cacheKey].data.push(voteData);
      renderPollStats(task, pollDataCache[cacheKey].data, task.pollOptions || ['เห็นด้วย', 'ไม่เห็นด้วย']);
    }

    alert('บันทึกผลโหวตแล้ว');
  } catch (err) {
    alert('เกิดข้อผิดพลาด: ' + err.message);
  } finally {
    if (btn) {
      var lockedVote = task.allowChangeVote === false && studentCurrentVoteMap[actId] !== undefined;
      var voteIdleHtml = studentCurrentVoteMap[actId] !== undefined
        ? (lockedVote ? Icons.check + '<span>โหวตแล้ว</span>' : Icons.refresh + '<span>เปลี่ยนโหวต</span>')
        : Icons.check + '<span>ยืนยันโหวต</span>';
      setButtonLoading(btn, false, undefined, voteIdleHtml);
      btn.disabled = lockedVote;
    }
  }
}

// =============================================
//  COMMENT BOARD ENGINE
// =============================================
async function initCommentSection(task, forceRefresh) {
  var identity = currentStudentId;
  return DE06.request('student:comments:' + identity + ':' + task.id, function() {
    if (identity === currentStudentId) return readCommentSection(task, forceRefresh);
  }).then(function() {
    if (identity === currentStudentId) watchActivity(task);
  });
}

async function readCommentSection(task, forceRefresh) {
  var studentId = currentStudentId;
  var listEl = document.getElementById('comment-list-' + task.id);
  if (!listEl) return;

  var cacheKey = 'comments_' + task.id;
  var now = serverNowMs();
  if (!forceRefresh && commentDataCache[cacheKey] && (now - commentDataCache[cacheKey].time < 30000)) {
    renderCommentList(task, commentDataCache[cacheKey].data);
    return;
  }

  var countEl = document.getElementById('comment-count-' + task.id);
  if (countEl) countEl.innerText = 'กำลังโหลด...';

  try {
    var comments = [];
    try {
      var snapshot = await db.collection('comments')
        .where('activityId', '==', task.id)
        .orderBy('createdAt', 'desc')
        .limit(30)
        .get();
      snapshot.forEach(function(doc) {
        comments.push(Object.assign({ id: doc.id }, doc.data()));
      });
    } catch (comErr) {
      if (isPermissionError(comErr)) {
        var fallbackSnap = await db.collection('dynamic_submissions')
          .where('activityId', '==', task.id)
          .where('formType', '==', 'comment')
          .get();
        fallbackSnap.forEach(function(doc) {
          comments.push(Object.assign({ id: doc.id }, doc.data()));
        });
      } else {
        throw comErr;
      }
    }

    if (currentStudentId !== studentId) return;
    commentDataCache[cacheKey] = { time: serverNowMs(), data: comments };
    renderCommentList(task, comments);
  } catch (err) {
    console.warn('Comment load error:', err);
    listEl.innerHTML = '<div style="text-align:center; padding:1.25rem; color:#dc2626;">โหลดความคิดเห็นไม่สำเร็จ กรุณาลองใหม่</div>';
  }
}

function renderCommentList(task, comments) {
  var listEl = document.getElementById('comment-list-' + task.id);
  if (!listEl) return;

  var countEl = document.getElementById('comment-count-' + task.id);
  if (countEl) countEl.innerText = comments.length + ' ความคิดเห็น';

  var seenIds = listEl._seenIds;
  listEl._seenIds = new Set(comments.map(function(c) { return c.id; }));

  if (comments.length === 0) {
    listEl.innerHTML = '<div class="empty-state-dashed">ยังไม่มีความคิดเห็น</div>';
    return;
  }

  listEl.innerHTML = comments.map(function(c) {
    var isMyComment = c.studentId === currentStudentId;
    var delBtn = (isMyComment && task.allowDeleteOwn !== false)
      ? '<button type="button" class="ui-icon-btn ui-icon-btn-danger" aria-label="ลบความคิดเห็น" title="ลบ" onclick="deleteMyComment(' + DE06.arg(c.id) + ', ' + DE06.arg(task.id) + ')">' + Icons.trash + '</button>'
      : '';
    var imgHtml = c.imageUrl
      ? '<img src="' + DE06.image(c.imageUrl) + '" class="comment-img-attachment" loading="lazy" onclick="openLightbox(' + DE06.arg(c.imageUrl) + ')" alt="ภาพประกอบ DE 06" role="button" tabindex="0">'
      : '';

    return '<div class="comment-card' + (seenIds && !seenIds.has(c.id) ? ' ui-row-new' : '') + '" data-comment-id="' + escapeHtml(c.id) + '">' +
      '<div class="comment-header">' +
        '<div class="comment-user">' +
          '<span class="comment-avatar">' + Icons.user + '</span>' +
          '<span>' + escapeHtml(stripEmojis(c.studentName || 'นักศึกษา')) + '</span>' +
          (isMyComment ? '<span class="comment-self-tag">คุณ</span>' : '') +
        '</div>' +
        '<div class="comment-header-actions">' +
          '<span class="comment-time">' + escapeHtml(c.formattedTime || '') + '</span>' +
          delBtn +
        '</div>' +
      '</div>' +
      '<div class="comment-body">' + escapeHtml(c.message || '') + '</div>' +
      imgHtml +
    '</div>';
  }).join('');
}

async function handleCommentImageSelect(actId, input) {
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  if (!isActivityOpenNow(task) || task.allowImageInComment === false) {
    if (input) input.value = '';
    return;
  }
  var identity = currentStudentId;
  var file = input && input.files && input.files[0];
  if (!file) return;

  try {
    var compressed = await DE06.compress(file, 800, 0.7);
    if (identity !== currentStudentId || !isActivityOpenNow(task) || task.allowImageInComment === false) return;
    commentImageBlobMap[actId] = compressed.dataUrl;
    var previewBox = document.getElementById('comment-img-preview-box-' + actId);
    var previewImg = document.getElementById('comment-img-preview-' + actId);
    if (previewImg) previewImg.src = compressed.dataUrl;
    if (previewBox) previewBox.style.display = 'flex';
  } catch (err) {
    alert(err && err.message ? err.message : 'กรุณาเลือกภาพขนาดไม่เกิน 12 MB');
    if (input) input.value = '';
  }
}

function clearCommentImage(actId) {
  commentImageBlobMap[actId] = null;
  var fileInput = document.getElementById('comment-file-' + actId);
  if (fileInput) fileInput.value = '';
  var previewBox = document.getElementById('comment-img-preview-box-' + actId);
  if (previewBox) previewBox.style.display = 'none';
}

async function postComment() {
  var args = Array.prototype.slice.call(arguments);
  if (args[0] && typeof args[0].preventDefault === 'function') {
    args[0].preventDefault();
    args = args.slice(1);
  }
  var identity = currentStudentId;
  if (!identity) return;
  if (!navigator.onLine) return alert('ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่');
  var key = 'student:write:postComment:' + identity + ':' + args.filter(function(a) { return typeof a === 'string'; }).join(':');
  if (!DE06.lock(key)) return;
  try {
    return await perform_postComment.apply(null, args);
  } finally {
    DE06.unlock(key);
    DE06.invalidate('student:');
    invalidateUsageHistoryFlag();
  }
}

async function perform_postComment(actId) {
  var identity = currentStudentId;
  if (!identity) return alert('กรุณาเข้าสู่ระบบก่อนแสดงความคิดเห็น');
  var input = document.getElementById('comment-input-' + actId);
  var text = input ? input.value.trim() : '';
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  if (!task) return;
  var attachedImg = task.allowImageInComment === false ? '' : (commentImageBlobMap[actId] || '');
  if (!text && !attachedImg) return alert('กรุณาพิมพ์ข้อความหรือแนบรูป');

  var btn = document.getElementById('btn-post-comment-' + actId);
  var msgEl = document.getElementById('comment-msg-' + actId);
  if (btn) setButtonLoading(btn, true, 'กำลังส่ง...');
  if (msgEl) msgEl.innerHTML = '<span class="activity-inline-warn">กำลังส่ง...</span>';

  try {
    var timeOk = await ensureServerTimeForTask(task);
    if (identity !== currentStudentId) return;
    if (!timeOk) {
      if (msgEl) { msgEl.innerText = 'ตรวจสอบเวลาจากเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่'; msgEl.style.color = '#991b1b'; }
      return;
    }
    if (!isActivityOpenNow(task)) {
      alert('กิจกรรมนี้ปิดรับแล้ว');
      return;
    }

    var commentData = {
      activityId: actId,
      studentId: identity,
      studentName: currentStudentName,
      activityTitle: task.title || '',
      message: text,
      imageUrl: attachedImg,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      formattedTime: formatBangkokNow(serverNowMs()),
      formType: 'comment'
    };

    var newDocRef;
    try {
      newDocRef = await db.collection('comments').add(commentData);
    } catch (comErr) {
      if (isPermissionError(comErr)) {
        newDocRef = await db.collection('dynamic_submissions').add(commentData);
      } else {
        throw comErr;
      }
    }
    commentData.id = newDocRef.id;

    if (identity !== currentStudentId) return;
    var cacheKey = 'comments_' + actId;
    if (commentDataCache[cacheKey]) {
      commentDataCache[cacheKey].data = [commentData].concat(commentDataCache[cacheKey].data.filter(function(c) { return c.id !== commentData.id; }));
      renderCommentList(task, commentDataCache[cacheKey].data);
    }

    if (input) input.value = '';
    clearCommentImage(actId);
    if (msgEl) {
      msgEl.innerHTML = '<span class="activity-inline-ok">' + Icons.check + ' ส่งความคิดเห็นแล้ว</span>';
      setTimeout(function() { if (msgEl) msgEl.innerText = ''; }, 3000);
    }
  } catch (err) {
    if (msgEl) msgEl.innerHTML = '<span class="activity-inline-err">เกิดข้อผิดพลาด: ' + escapeHtml(err.message) + '</span>';
  } finally {
    if (btn) setButtonLoading(btn, false, undefined, Icons.send + '<span>ส่งความคิดเห็น</span>');
  }
}

async function deleteMyComment(docId, actId) {
  var identity = currentStudentId;
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  if (!identity || !task || task.allowDeleteOwn === false) return;
  if (!confirm('ลบความคิดเห็นนี้?')) return;
  try {
    try {
      var ref = db.collection('comments').doc(docId);
      var doc = await ref.get();
      if (!doc.exists || doc.data().studentId !== identity || doc.data().activityId !== actId || identity !== currentStudentId) return;
      await ref.delete();
    } catch (delErr) {
      if (!isPermissionError(delErr)) throw delErr;
      var legacyRef = db.collection('dynamic_submissions').doc(docId);
      var legacyDoc = await legacyRef.get();
      if (!legacyDoc.exists || legacyDoc.data().studentId !== identity || legacyDoc.data().activityId !== actId || identity !== currentStudentId) return;
      await legacyRef.delete();
    }
    if (identity !== currentStudentId) return;
    var cacheKey = 'comments_' + actId;
    if (commentDataCache[cacheKey]) {
      commentDataCache[cacheKey].data = commentDataCache[cacheKey].data.filter(function(c) { return c.id !== docId; });
      var leaving = Array.from(document.querySelectorAll('#comment-list-' + CSS.escape(actId) + ' .comment-card')).find(function(card) { return card.dataset.commentId === docId; });
      DE06.motion.leave(leaving, function() {
        if (identity === currentStudentId && commentDataCache[cacheKey]) renderCommentList(task, commentDataCache[cacheKey].data);
      });
    }
  } catch (err) {
    alert('เกิดข้อผิดพลาด: ' + err.message);
  }
}

// =============================================
//  DYNAMIC FORM ENGINE (11 Question Types, Sections, Branching, Quota & Edit)
// =============================================
var formEngineState = {};
var formInitGen = 0;

function syncRowToMasterSheet(task, rowKey, headers, rowValues) {
  try {
    var sheetUrl = String((appConfig && appConfig.MASTER_SHEET_URL) || '').trim();
    if (!sheetUrl || typeof DE06 === 'undefined' || !DE06.sheets || typeof DE06.sheets.syncTab !== 'function') return;
    DE06.sheets.syncTab(API_URL, 'appendActivityRow', {
      activityId: task.id,
      tabName: DE06.sheets.sanitizeTabName(task.title || task.id),
      headers: headers,
      rowKey: rowKey,
      rowValues: rowValues
    }).catch(function() {});
  } catch (e) {}
}

function getFormMaxResponses(task) {
  if (!task || task.formMaxResponsesPerStudent === undefined || task.formMaxResponsesPerStudent === null || task.formMaxResponsesPerStudent === '') {
    return 0;
  }
  var parsed = parseInt(task.formMaxResponsesPerStudent, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function resetFormEngineState(task) {
  var sections = (typeof DE06 !== 'undefined' && DE06.form && typeof DE06.form.splitSections === 'function')
    ? DE06.form.splitSections(task.formQuestions || [])
    : [{ id: 'sec_0', title: '', description: '', questions: (task.formQuestions || []).map(function(q, i) { return Object.assign({ id: 'q_' + (i + 1) }, q); }) }];
  var st = {
    studentId: currentStudentId,
    sections: sections,
    currentSectionIdx: 0,
    historyStack: [],
    answers: {},
    priorDocs: [],
    editingDocId: '',
    photoGen: {}
  };
  formEngineState[task.id] = st;
  return st;
}

function getAllFormQuestionsFlat(st) {
  var out = [];
  (st.sections || []).forEach(function(sec) {
    (sec.questions || []).forEach(function(q) { out.push(q); });
  });
  return out;
}

function renderFormQuestionHtml(actId, q, displayNum, st) {
  var qid = escapeHtml(q.id);
  var fieldName = 'fq_' + qid;
  var val = st.answers[q.id];
  var otherVal = String(st.answers[q.id + '__other'] || '');
  var reqAttr = q.required ? ' required' : '';
  var descHtml = q.description ? '<p class="gform-q-desc">' + escapeHtml(stripEmojis(q.description)) + '</p>' : '';
  var imgHtml = q.imageUrl
    ? '<img src="' + DE06.image(q.imageUrl) + '" class="gform-q-image" loading="lazy" decoding="async" onclick="openLightbox(' + DE06.arg(q.imageUrl) + ')" alt="ภาพประกอบคำถาม" role="button" tabindex="0">'
    : '';
  var controlHtml = '';

  if (q.type === 'textarea') {
    controlHtml = '<textarea name="' + fieldName + '" data-qid="' + qid + '" placeholder="พิมพ์คำตอบ"' + reqAttr + ' style="min-height:5.625rem;" oninput="setFormAnswer(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', this.value)">' + escapeHtml(val || '') + '</textarea>';
  } else if (q.type === 'number') {
    controlHtml = '<input type="number" step="any" name="' + fieldName + '" data-qid="' + qid + '" placeholder="ตัวเลข" value="' + escapeHtml(val == null ? '' : String(val)) + '"' + reqAttr + ' oninput="setFormAnswer(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', this.value)">';
  } else if (q.type === 'date') {
    controlHtml = '<input type="date" name="' + fieldName + '" data-qid="' + qid + '" value="' + escapeHtml(val || '') + '"' + reqAttr + ' onchange="setFormAnswer(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', this.value)">';
  } else if (q.type === 'time') {
    controlHtml = '<input type="time" name="' + fieldName + '" data-qid="' + qid + '" value="' + escapeHtml(val || '') + '"' + reqAttr + ' onchange="setFormAnswer(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', this.value)">';
  } else if (q.type === 'select') {
    var opts = (q.options || []).map(function(opt) {
      var sel = String(val || '') === opt ? ' selected' : '';
      return '<option value="' + escapeHtml(opt) + '"' + sel + '>' + escapeHtml(stripEmojis(opt)) + '</option>';
    }).join('');
    controlHtml = '<select name="' + fieldName + '" data-qid="' + qid + '"' + reqAttr + ' onchange="setFormAnswer(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', this.value)"><option value="">เลือกคำตอบ</option>' + opts + '</select>';
  } else if (q.type === 'radio') {
    var radioItems = (q.options || []).map(function(opt, optIdx) {
      var checked = String(val || '') === opt ? ' checked' : '';
      return '<label class="gform-choice">' +
        '<input type="radio" name="' + fieldName + '" value="' + escapeHtml(opt) + '"' + checked + (q.required && optIdx === 0 ? ' required' : '') + ' onchange="setFormAnswer(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', this.value)">' +
        '<span>' + escapeHtml(stripEmojis(opt)) + '</span>' +
      '</label>';
    }).join('');
    if (q.allowOther) {
      var otherChecked = String(val || '') === '__other__' ? ' checked' : '';
      radioItems += '<div class="gform-other-wrap">' +
        '<label class="gform-choice">' +
          '<input type="radio" name="' + fieldName + '" value="__other__"' + otherChecked + ' onchange="setFormAnswer(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', \'__other__\')">' +
          '<span>อื่นๆ</span>' +
        '</label>' +
        '<input type="text" class="gform-other-input" name="' + fieldName + '__other" placeholder="ระบุเพิ่มเติม" value="' + escapeHtml(otherVal) + '" oninput="setFormOtherAnswer(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', this.value, \'radio\')">' +
      '</div>';
    }
    controlHtml = '<div class="gform-choices" role="radiogroup">' + radioItems + '</div>';
  } else if (q.type === 'checkbox') {
    var selectedArr = Array.isArray(val) ? val : [];
    var cbItems = (q.options || []).map(function(opt) {
      var checked = selectedArr.indexOf(opt) !== -1 ? ' checked' : '';
      return '<label class="gform-choice">' +
        '<input type="checkbox" name="' + fieldName + '" value="' + escapeHtml(opt) + '"' + checked + ' onchange="toggleFormCheckbox(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', this.value, this.checked)">' +
        '<span>' + escapeHtml(stripEmojis(opt)) + '</span>' +
      '</label>';
    }).join('');
    if (q.allowOther) {
      var otherCbChecked = selectedArr.indexOf('__other__') !== -1 ? ' checked' : '';
      cbItems += '<div class="gform-other-wrap">' +
        '<label class="gform-choice">' +
          '<input type="checkbox" name="' + fieldName + '" value="__other__"' + otherCbChecked + ' onchange="toggleFormCheckbox(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', \'__other__\', this.checked)">' +
          '<span>อื่นๆ</span>' +
        '</label>' +
        '<input type="text" class="gform-other-input" name="' + fieldName + '__other" placeholder="ระบุเพิ่มเติม" value="' + escapeHtml(otherVal) + '" oninput="setFormOtherAnswer(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', this.value, \'checkbox\')">' +
      '</div>';
    }
    controlHtml = '<div class="gform-choices">' + cbItems + '</div>';
  } else if (q.type === 'scale') {
    var sMin = Number.isInteger(q.scaleMin) ? q.scaleMin : 1;
    var sMax = Number.isInteger(q.scaleMax) ? q.scaleMax : 5;
    var scaleBtns = [];
    for (var n = sMin; n <= sMax; n++) {
      var isSel = String(val) === String(n);
      scaleBtns.push(
        '<label class="gform-scale-opt' + (isSel ? ' is-selected' : '') + '">' +
          '<input type="radio" name="' + fieldName + '" value="' + n + '"' + (isSel ? ' checked' : '') + (q.required && n === sMin ? ' required' : '') + ' onchange="selectFormScale(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', ' + DE06.arg(String(n)) + ', this)">' +
          '<span>' + n + '</span>' +
        '</label>'
      );
    }
    var labelsRow = (q.scaleMinLabel || q.scaleMaxLabel)
      ? '<div class="gform-scale-labels"><span>' + escapeHtml(stripEmojis(q.scaleMinLabel || '')) + '</span><span>' + escapeHtml(stripEmojis(q.scaleMaxLabel || '')) + '</span></div>'
      : '';
    controlHtml = '<div class="gform-scale-wrap">' +
      '<div class="gform-scale-row" role="radiogroup">' + scaleBtns.join('') + '</div>' +
      labelsRow +
    '</div>';
  } else if (q.type === 'image_upload') {
    var hasImg = typeof val === 'string' && val.length > 0;
    controlHtml = '<div class="gform-upload-wrap">' +
      '<label class="checkin-upload-label" for="form-file-' + escapeHtml(actId) + '-' + qid + '" tabindex="0" role="button">' +
        Icons.camera + ' <span>เลือกรูปภาพ</span>' +
      '</label>' +
      '<input type="file" id="form-file-' + escapeHtml(actId) + '-' + qid + '" class="checkin-file-input" accept="image/*" onchange="handleFormImageSelect(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', this)">' +
      '<div id="form-img-msg-' + escapeHtml(actId) + '-' + qid + '" class="checkin-feedback" aria-live="polite">' + (hasImg ? '<div class="checkin-status ok">' + Icons.check + ' แนบรูปแล้ว</div>' : '') + '</div>' +
      '<div id="form-img-preview-box-' + escapeHtml(actId) + '-' + qid + '" class="checkin-photo-preview" style="display:' + (hasImg ? 'block' : 'none') + ';">' +
        '<img id="form-img-preview-' + escapeHtml(actId) + '-' + qid + '" src="' + (hasImg ? DE06.image(val) : 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7') + '" alt="ตัวอย่างภาพที่แนบ" role="button" tabindex="0" onclick="openFormImageLightbox(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ')">' +
        '<button type="button" class="ui-btn ui-btn-danger-soft ui-btn-sm checkin-clear-photo-btn" onclick="clearFormImage(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ')">' + Icons.trash + '<span>ลบรูป</span></button>' +
      '</div>' +
    '</div>';
  } else {
    controlHtml = '<input type="text" name="' + fieldName + '" data-qid="' + qid + '" placeholder="พิมพ์คำตอบ" value="' + escapeHtml(val == null ? '' : String(val)) + '"' + reqAttr + ' oninput="setFormAnswer(' + DE06.arg(actId) + ', ' + DE06.arg(q.id) + ', this.value)">';
  }

  return '<div class="form-group-dynamic gform-question" data-qid="' + qid + '">' +
    '<label class="gform-q-label">' + displayNum + '. ' + escapeHtml(stripEmojis(q.label || '')) + (q.required ? ' <span class="required-mark">*</span>' : '') + '</label>' +
    descHtml +
    imgHtml +
    controlHtml +
  '</div>';
}

function buildFormSectionInnerHtml(task, st) {
  var id = escapeHtml(task.id);
  var sections = st.sections || [];
  var idx = st.currentSectionIdx || 0;
  var sec = sections[idx] || { title: '', description: '', questions: [] };
  var totalSections = sections.length;

  var headerHtml = '';
  if (totalSections > 1) {
    headerHtml += '<div class="gform-stepper">ส่วนที่ ' + (idx + 1) + ' จาก ' + totalSections + '</div>';
  }
  if (sec.title) {
    headerHtml += '<h3 class="gform-section-title">' + escapeHtml(stripEmojis(sec.title)) + '</h3>';
  }
  if (sec.description) {
    headerHtml += '<p class="gform-section-desc">' + escapeHtml(stripEmojis(sec.description)) + '</p>';
  }
  if (st.editingDocId) {
    headerHtml += '<div class="checkin-status warn" style="margin-bottom:1rem;">กำลังแก้ไขคำตอบเดิม</div>';
  }

  var qOffset = 0;
  for (var s = 0; s < idx; s++) qOffset += (sections[s].questions || []).length;
  var questionsHtml = (sec.questions || []).map(function(q, qIdx) {
    return renderFormQuestionHtml(task.id, q, qOffset + qIdx + 1, st);
  }).join('');

  var isLast = idx >= totalSections - 1;
  var actionsHtml = '<div class="gform-actions">';
  if (st.historyStack.length > 0) {
    actionsHtml += '<button type="button" class="ui-btn ui-btn-secondary gform-prev-btn" onclick="prevFormSection(' + DE06.arg(task.id) + ')">' + Icons.arrowLeft + '<span>ย้อนกลับ</span></button>';
  }
  if (!isLast) {
    actionsHtml += '<button type="button" id="btn-next-form-' + id + '" class="ui-btn ui-btn-primary gform-next-btn" onclick="nextFormSection(' + DE06.arg(task.id) + ')"><span>ถัดไป</span>' + Icons.arrowRight + '</button>';
  } else {
    var submitLabel = st.editingDocId ? 'บันทึกการแก้ไข' : 'ส่งแบบฟอร์ม';
    actionsHtml += '<button id="btn-submit-form-' + id + '" type="submit" class="ui-btn ui-btn-success gform-submit-btn">' +
      Icons.send + '<span>' + submitLabel + '</span>' +
    '</button>';
  }
  actionsHtml += '</div>';

  return headerHtml + questionsHtml + actionsHtml;
}

function rerenderFormBody(actId, dir) {
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  var st = formEngineState[actId];
  var body = document.getElementById('form-body-' + actId);
  var msgEl = document.getElementById('form-msg-' + actId);
  if (!task || !st || !body) return;
  body.innerHTML = buildFormSectionInnerHtml(task, st);
  if (msgEl) msgEl.innerHTML = '';
  if (dir && typeof DE06 !== 'undefined' && DE06.motion) {
    body.classList.remove('ui-step-next', 'ui-step-prev');
    DE06.motion.pulse(body, dir === 'prev' ? 'ui-step-prev' : 'ui-step-next');
  }
}

function setFormAnswer(actId, qId, value) {
  var st = formEngineState[actId];
  if (!st) return;
  st.answers[qId] = value;
}

function setFormOtherAnswer(actId, qId, text, mode) {
  var st = formEngineState[actId];
  if (!st) return;
  st.answers[qId + '__other'] = text;
  if (text && String(text).trim()) {
    if (mode === 'radio') {
      st.answers[qId] = '__other__';
      var form = document.getElementById('custom-form-' + actId);
      var radio = form && form.querySelector('input[type="radio"][name="fq_' + qId + '"][value="__other__"]');
      if (radio) radio.checked = true;
    } else if (mode === 'checkbox') {
      var arr = Array.isArray(st.answers[qId]) ? st.answers[qId].slice() : [];
      if (arr.indexOf('__other__') === -1) arr.push('__other__');
      st.answers[qId] = arr;
      var form2 = document.getElementById('custom-form-' + actId);
      var cb = form2 && form2.querySelector('input[type="checkbox"][name="fq_' + qId + '"][value="__other__"]');
      if (cb) cb.checked = true;
    }
  }
}

function toggleFormCheckbox(actId, qId, value, checked) {
  var st = formEngineState[actId];
  if (!st) return;
  var arr = Array.isArray(st.answers[qId]) ? st.answers[qId].slice() : [];
  var idx = arr.indexOf(value);
  if (checked && idx === -1) arr.push(value);
  else if (!checked && idx !== -1) arr.splice(idx, 1);
  st.answers[qId] = arr;
}

function selectFormScale(actId, qId, value, inputEl) {
  setFormAnswer(actId, qId, value);
  var row = inputEl && inputEl.closest ? inputEl.closest('.gform-scale-row') : null;
  if (row) {
    row.querySelectorAll('.gform-scale-opt').forEach(function(lbl) { lbl.classList.remove('is-selected'); });
    if (inputEl.parentElement) inputEl.parentElement.classList.add('is-selected');
  }
}

async function handleFormImageSelect(actId, qId, input) {
  var identity = currentStudentId;
  var st = formEngineState[actId];
  if (!identity || !st || !input) return;
  var file = input.files && input.files[0];
  if (!file) return;

  var gen = (st.photoGen[qId] = (st.photoGen[qId] || 0) + 1);
  var msgEl = document.getElementById('form-img-msg-' + actId + '-' + qId);
  var previewBox = document.getElementById('form-img-preview-box-' + actId + '-' + qId);
  var previewImg = document.getElementById('form-img-preview-' + actId + '-' + qId);

  var fileType = String(file.type || '').toLowerCase();
  var fileName = String(file.name || '');
  var allowedMime = /^image\/(jpeg|jpg|png|webp|heic|heif)$/.test(fileType);
  var allowedEmptyMimeExt = fileType === '' && /\.(jpe?g|png|webp|heic|heif)$/i.test(fileName);
  if (!allowedMime && !allowedEmptyMimeExt) {
    st.answers[qId] = '';
    input.value = '';
    if (previewBox) previewBox.style.display = 'none';
    if (msgEl) msgEl.innerHTML = '<div class="checkin-status error">รองรับเฉพาะไฟล์ JPEG, PNG, WebP หรือ HEIC</div>';
    return;
  }
  if (file.size > 12 * 1024 * 1024) {
    st.answers[qId] = '';
    input.value = '';
    if (previewBox) previewBox.style.display = 'none';
    if (msgEl) msgEl.innerHTML = '<div class="checkin-status error">ขนาดไฟล์ต้องไม่เกิน 12 MB</div>';
    return;
  }

  if (msgEl) msgEl.innerHTML = '<div class="checkin-status warn">กำลังเตรียมรูป...</div>';
  try {
    var compressed = await DE06.compress(file, 800, 0.7);
    if (identity !== currentStudentId || st !== formEngineState[actId] || gen !== st.photoGen[qId]) return;
    st.answers[qId] = compressed.dataUrl;
    previewImg = document.getElementById('form-img-preview-' + actId + '-' + qId);
    previewBox = document.getElementById('form-img-preview-box-' + actId + '-' + qId);
    msgEl = document.getElementById('form-img-msg-' + actId + '-' + qId);
    if (previewImg) {
      previewImg.src = compressed.dataUrl;
      previewImg.width = compressed.width;
      previewImg.height = compressed.height;
    }
    if (previewBox) previewBox.style.display = 'block';
    if (msgEl) msgEl.innerHTML = '<div class="checkin-status ok">' + Icons.check + ' แนบรูปแล้ว</div>';
  } catch (err) {
    if (identity !== currentStudentId || st !== formEngineState[actId] || gen !== st.photoGen[qId]) return;
    st.answers[qId] = '';
    input.value = '';
    if (previewBox) previewBox.style.display = 'none';
    if (msgEl) msgEl.innerHTML = '<div class="checkin-status error">ไม่สามารถอ่านไฟล์ภาพนี้ได้ หากเป็น HEIC กรุณาแปลงเป็น JPG แล้วลองใหม่</div>';
  }
}

function clearFormImage(actId, qId) {
  var st = formEngineState[actId];
  if (st) {
    st.photoGen[qId] = (st.photoGen[qId] || 0) + 1;
    st.answers[qId] = '';
  }
  var fileInput = document.getElementById('form-file-' + actId + '-' + qId);
  if (fileInput) fileInput.value = '';
  var previewImg = document.getElementById('form-img-preview-' + actId + '-' + qId);
  if (previewImg) previewImg.removeAttribute('src');
  var previewBox = document.getElementById('form-img-preview-box-' + actId + '-' + qId);
  if (previewBox) previewBox.style.display = 'none';
  var msgEl = document.getElementById('form-img-msg-' + actId + '-' + qId);
  if (msgEl) msgEl.innerHTML = '';
}

function openFormImageLightbox(actId, qId) {
  var st = formEngineState[actId];
  if (st && st.answers[qId]) openLightbox(st.answers[qId]);
}

function syncCurrentSectionInputsToState(actId) {
  var st = formEngineState[actId];
  var form = document.getElementById('custom-form-' + actId);
  if (!st || !form) return;
  var sec = st.sections[st.currentSectionIdx] || { questions: [] };
  (sec.questions || []).forEach(function(q) {
    if (q.type === 'image_upload') return;
    var name = 'fq_' + q.id;
    if (q.type === 'checkbox') {
      var checked = Array.from(form.querySelectorAll('input[type="checkbox"][name="' + name + '"]:checked')).map(function(el) { return el.value; });
      st.answers[q.id] = checked;
    } else if (q.type === 'radio' || q.type === 'scale') {
      var sel = form.querySelector('input[type="radio"][name="' + name + '"]:checked');
      st.answers[q.id] = sel ? sel.value : '';
    } else {
      var el = form.elements[name];
      if (el) st.answers[q.id] = el.value;
    }
    if (q.allowOther) {
      var otherEl = form.elements[name + '__other'];
      if (otherEl) st.answers[q.id + '__other'] = otherEl.value;
    }
  });
}

function nextFormSection(actId) {
  var st = formEngineState[actId];
  var msgEl = document.getElementById('form-msg-' + actId);
  if (!st) return;
  syncCurrentSectionInputsToState(actId);
  var sec = st.sections[st.currentSectionIdx] || { questions: [] };
  var check = DE06.form.validateSection(sec.questions, st.answers);
  if (!check.ok) {
    if (msgEl) msgEl.innerHTML = '<div class="checkin-status error">' + escapeHtml(check.message) + '</div>';
    return;
  }
  var nextIdx = DE06.form.nextSectionIndex(st.sections, st.currentSectionIdx, st.answers);
  if (nextIdx === -1) {
    handleDynamicFormSubmit(null, actId);
    return;
  }
  st.historyStack.push(st.currentSectionIdx);
  st.currentSectionIdx = nextIdx;
  rerenderFormBody(actId, 'next');
}

function prevFormSection(actId) {
  var st = formEngineState[actId];
  if (!st || !st.historyStack.length) return;
  syncCurrentSectionInputsToState(actId);
  st.currentSectionIdx = st.historyStack.pop();
  rerenderFormBody(actId, 'prev');
}

async function initFormSection(task) {
  if (!task || !currentStudentId) return;
  var identity = currentStudentId;
  var gen = ++formInitGen;
  var maxResponses = getFormMaxResponses(task);
  if (maxResponses === 0 && task.formAllowEditResponse !== true) return;

  try {
    var snap = await db.collection('dynamic_submissions')
      .where('activityId', '==', task.id)
      .where('studentId', '==', identity)
      .get();
    if (identity !== currentStudentId || gen !== formInitGen) return;
    var st = formEngineState[task.id];
    if (!st) return;
    var docs = [];
    snap.forEach(function(doc) {
      var d = doc.data() || {};
      if (d.formType && d.formType !== 'form') return;
      docs.push({ id: doc.id, data: d });
    });
    docs.sort(function(a, b) {
      var ta = a.data.timestamp && typeof a.data.timestamp.toMillis === 'function' ? a.data.timestamp.toMillis() : 0;
      var tb = b.data.timestamp && typeof b.data.timestamp.toMillis === 'function' ? b.data.timestamp.toMillis() : 0;
      return tb - ta;
    });
    st.priorDocs = docs;
    if (maxResponses > 0 && docs.length >= maxResponses) {
      renderFormQuotaReached(task, st);
    } else if (maxResponses === 0 && task.formAllowEditResponse === true && docs.length > 0) {
      var quotaBox = document.getElementById('form-quota-box-' + task.id);
      if (quotaBox) {
        var latestTime = docs[0] && docs[0].data && docs[0].data.submittedAt ? 'เมื่อ ' + escapeHtml(docs[0].data.submittedAt) : '';
        quotaBox.hidden = false;
        quotaBox.innerHTML =
          '<div class="checkin-status ok"><strong>ส่งคำตอบแล้ว ' + docs.length + ' ครั้ง</strong>' + (latestTime ? '<p class="gform-quota-meta">ส่งล่าสุด ' + latestTime + '</p>' : '') + '</div>' +
          '<button type="button" class="ui-btn ui-btn-secondary ui-btn-block gform-edit-btn" onclick="startEditFormResponse(' + DE06.arg(task.id) + ')">' + Icons.edit + '<span>แก้ไขคำตอบ</span></button>';
      }
    }
  } catch (err) {
    console.warn('Form prior check error:', err);
  }
}

function renderFormQuotaReached(task, st) {
  var form = document.getElementById('custom-form-' + task.id);
  var quotaBox = document.getElementById('form-quota-box-' + task.id);
  if (!quotaBox) return;
  if (form) form.hidden = true;
  quotaBox.hidden = false;

  var confirmMsg = String(task.formConfirmationMsg || '').trim() || 'บันทึกคำตอบแล้ว';
  var latest = st.priorDocs[0] && st.priorDocs[0].data ? st.priorDocs[0].data : null;
  var timeLine = latest && latest.submittedAt ? '<p class="gform-quota-meta">ส่งล่าสุดเมื่อ ' + escapeHtml(latest.submittedAt) + '</p>' : '';
  var editBtn = task.formAllowEditResponse === true && st.priorDocs.length > 0
    ? '<button type="button" class="ui-btn ui-btn-secondary ui-btn-block gform-edit-btn" onclick="startEditFormResponse(' + DE06.arg(task.id) + ')">' + Icons.edit + '<span>แก้ไขคำตอบ</span></button>'
    : '';

  quotaBox.innerHTML =
    '<div class="checkin-status ok">' +
      '<strong>' + Icons.check + ' ' + escapeHtml(stripEmojis(confirmMsg)) + '</strong>' +
      '<p>ส่งแบบฟอร์มครบจำนวนครั้งที่กำหนดแล้ว</p>' +
      timeLine +
    '</div>' +
    editBtn;
}

function startEditFormResponse(actId) {
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  var st = formEngineState[actId];
  if (!task || !st || !st.priorDocs.length) return;
  var latest = st.priorDocs[0];
  st.editingDocId = latest.id;
  st.currentSectionIdx = 0;
  st.historyStack = [];
  st.answers = {};

  if (latest.data && latest.data.formAnswersById && typeof latest.data.formAnswersById === 'object') {
    Object.keys(latest.data.formAnswersById).forEach(function(k) {
      var v = latest.data.formAnswersById[k];
      st.answers[k] = Array.isArray(v) ? v.slice() : v;
    });
  } else if (latest.data && latest.data.formData && typeof latest.data.formData === 'object') {
    getAllFormQuestionsFlat(st).forEach(function(q, idx) {
      var key = q.label || ('คำถามที่ ' + (idx + 1));
      if (latest.data.formData[key] !== undefined && latest.data.formData[key] !== '-') {
        st.answers[q.id] = latest.data.formData[key];
      }
    });
  }

  var form = document.getElementById('custom-form-' + actId);
  var quotaBox = document.getElementById('form-quota-box-' + actId);
  if (quotaBox) quotaBox.hidden = true;
  if (form) {
    delete form.dataset.complete;
    form.hidden = false;
  }
  rerenderFormBody(actId);
}

async function handleDynamicFormSubmit(e, actId) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  var identity = currentStudentId;
  var form = document.getElementById('custom-form-' + actId);
  if (!identity || (form && form.dataset.complete)) return;
  if (!navigator.onLine) return alert('ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่');
  var key = 'student:write:handleDynamicFormSubmit:' + identity + ':' + String(actId || '');
  if (!DE06.lock(key)) return;
  try {
    return await perform_handleDynamicFormSubmit(e, actId);
  } finally {
    DE06.unlock(key);
    DE06.invalidate('student:');
    invalidateUsageHistoryFlag();
  }
}

async function perform_handleDynamicFormSubmit(e, actId) {
  var identity = currentStudentId;
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  if (!identity) return alert('กรุณาเข้าสู่ระบบก่อนส่งแบบฟอร์ม');

  var form = document.getElementById('custom-form-' + actId);
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  if (!form || !task) return;

  var st = formEngineState[actId] || resetFormEngineState(task);
  syncCurrentSectionInputsToState(actId);

  var currentSec = st.sections[st.currentSectionIdx] || { questions: [] };
  var msgEl = document.getElementById('form-msg-' + actId);
  var check = DE06.form.validateSection(currentSec.questions, st.answers);
  if (!check.ok) {
    if (msgEl) msgEl.innerHTML = '<div class="checkin-status error">' + escapeHtml(check.message) + '</div>';
    return;
  }

  var btn = document.getElementById('btn-submit-form-' + actId) || document.getElementById('btn-next-form-' + actId);
  var originalBtnHtml = btn ? btn.innerHTML : '';
  if (btn) setButtonLoading(btn, true, 'กำลังบันทึก...');
  if (msgEl) msgEl.innerHTML = '<span class="activity-inline-warn">กำลังบันทึก...</span>';

  try {
    var timeOk = await ensureServerTimeForTask(task);
    if (identity !== currentStudentId) return;
    if (!timeOk) {
      if (msgEl) msgEl.innerHTML = '<span class="activity-inline-err">ตรวจสอบเวลาจากเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่</span>';
      if (btn) setButtonLoading(btn, false, undefined, originalBtnHtml);
      return;
    }
    if (!isActivityOpenNow(task)) {
      if (msgEl) msgEl.innerHTML = '<span class="activity-inline-err">กิจกรรมนี้ปิดรับแล้ว</span>';
      if (btn) setButtonLoading(btn, false, undefined, originalBtnHtml);
      alert('กิจกรรมนี้ปิดรับแล้ว');
      return;
    }

    var maxResponses = getFormMaxResponses(task);
    if (maxResponses > 0 && !st.editingDocId) {
      var liveSnap = await db.collection('dynamic_submissions')
        .where('activityId', '==', actId)
        .where('studentId', '==', identity)
        .get();
      if (identity !== currentStudentId) return;
      var liveDocs = [];
      liveSnap.forEach(function(doc) {
        var d = doc.data() || {};
        if (d.formType && d.formType !== 'form') return;
        liveDocs.push({ id: doc.id, data: d });
      });
      liveDocs.sort(function(a, b) {
        var ta = a.data.timestamp && typeof a.data.timestamp.toMillis === 'function' ? a.data.timestamp.toMillis() : 0;
        var tb = b.data.timestamp && typeof b.data.timestamp.toMillis === 'function' ? b.data.timestamp.toMillis() : 0;
        return tb - ta;
      });
      st.priorDocs = liveDocs;
      if (liveDocs.length >= maxResponses) {
        renderFormQuotaReached(task, st);
        return;
      }
    }

    var allFlatQuestions = getAllFormQuestionsFlat(st);
    var answersByLabel = {};
    var sheetHeaders = ['รหัสนักศึกษา', 'ชื่อนักศึกษา', 'เวลาส่ง'];
    var submittedAt = formatBangkokNow(serverNowMs());
    var sheetValues = [identity, currentStudentName || '', submittedAt];

    allFlatQuestions.forEach(function(q, idx) {
      var labelKey = q.label || ('คำถามที่ ' + (idx + 1));
      var raw = st.answers[q.id];
      var otherText = String(st.answers[q.id + '__other'] || '').trim();
      var savedVal;
      if (q.type === 'checkbox') {
        var arr = Array.isArray(raw) ? raw.map(function(item) { return item === '__other__' ? otherText : item; }).filter(Boolean) : [];
        savedVal = arr.length ? arr : '-';
      } else if (q.type === 'radio') {
        savedVal = raw === '__other__' ? (otherText || '-') : (raw || '-');
      } else if (q.type === 'image_upload') {
        savedVal = typeof raw === 'string' && raw ? raw : '-';
      } else {
        savedVal = raw !== undefined && raw !== null && String(raw).trim() !== '' ? String(raw) : '-';
      }
      answersByLabel[labelKey] = savedVal;
      sheetHeaders.push(labelKey);
      sheetValues.push(savedVal === '-' ? '' : DE06.form.formatAnswer(q, savedVal));
    });

    var payload = {
      activityId: actId,
      studentId: identity,
      studentName: currentStudentName,
      activityTitle: task.title || '',
      formType: 'form',
      formData: answersByLabel,
      formAnswersById: Object.assign({}, st.answers),
      submittedAt: submittedAt,
      timestamp: firebase.firestore.FieldValue.serverTimestamp()
    };

    var payloadBytes = typeof Blob === 'function' ? new Blob([JSON.stringify(payload)]).size : JSON.stringify(payload).length;
    if (payloadBytes > 750 * 1024) {
      throw new Error('ขนาดข้อมูลรวมใหญ่เกินกำหนด กรุณาลดขนาดหรือจำนวนรูปภาพ');
    }

    var docId = '';
    if (st.editingDocId) {
      docId = st.editingDocId;
      await db.collection('dynamic_submissions').doc(docId).set(payload, { merge: true });
    } else if (maxResponses === 1) {
      docId = actId + '_' + identity;
      await db.runTransaction(async function(tx) {
        var ref = db.collection('dynamic_submissions').doc(docId);
        var existingSnap = await tx.get(ref);
        if (identity !== currentStudentId) throw new Error('identity');
        if (existingSnap.exists) throw new Error('quota_exceeded');
        tx.set(ref, payload);
      });
    } else {
      var newRef = await db.collection('dynamic_submissions').add(payload);
      docId = newRef && newRef.id ? newRef.id : (actId + '_' + identity + '_' + Date.now());
    }

    if (identity !== currentStudentId) return;

    var formRowKey = maxResponses === 1 ? identity : '';
    syncRowToMasterSheet(task, formRowKey, sheetHeaders, sheetValues);

    if (st.editingDocId) {
      if (st.priorDocs[0] && st.priorDocs[0].id === docId) {
        st.priorDocs[0].data = payload;
      }
      st.editingDocId = '';
    } else {
      st.priorDocs.unshift({ id: docId, data: payload });
    }

    if (maxResponses > 0 && st.priorDocs.length >= maxResponses) {
      renderFormQuotaReached(task, st);
      return;
    }

    var confirmMsg = String(task.formConfirmationMsg || '').trim() || 'บันทึกคำตอบแล้ว';
    form.dataset.complete = 'true';
    if (btn) {
      btn.classList.remove('is-loading');
      btn.removeAttribute('aria-busy');
      btn.innerHTML = Icons.check + '<span>บันทึกแล้ว</span>';
    }
    if (msgEl) msgEl.innerHTML = '<span class="activity-inline-ok">' + Icons.check + ' ' + escapeHtml(stripEmojis(confirmMsg)) + '</span>';
    st.answers = {};
    st.currentSectionIdx = 0;
    st.historyStack = [];
    form.reset();
    Array.from(form.querySelectorAll('.checkin-photo-preview')).forEach(function(box) {
      box.style.display = 'none';
      var img = box.querySelector('img');
      if (img) img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    });
  } catch (err) {
    if (identity !== currentStudentId) return;
    if (err && err.message === 'identity') return;
    if (err && err.message === 'quota_exceeded') {
      await initFormSection(task);
      renderFormQuotaReached(task, formEngineState[actId] || st);
      return;
    }
    if (msgEl) msgEl.innerHTML = '<span class="activity-inline-err">เกิดข้อผิดพลาด: ' + escapeHtml(err.message) + '</span>';
    if (btn) setButtonLoading(btn, false, undefined, originalBtnHtml || (Icons.send + '<span>ส่งแบบฟอร์ม</span>'));
  }
}

document.addEventListener('input', function(event) {
  var form = event.target && event.target.closest ? event.target.closest('form[id^="custom-form-"]') : null;
  if (!form || !form.dataset.complete) return;
  delete form.dataset.complete;
  var button = form.querySelector('button[type="submit"]');
  if (button) setButtonLoading(button, false, undefined, Icons.send + '<span>ส่งแบบฟอร์ม</span>');
  var message = form.querySelector('[id^="form-msg-"]');
  if (message) message.textContent = '';
});

// =============================================
//  PRODUCT ORDER ENGINE
// =============================================
function stepProductQty(id, delta) {
  var form = document.getElementById('product-order-' + id);
  if (!form || !form.elements || !form.elements.quantity) return;
  var input = form.elements.quantity;
  var minVal = parseInt(input.min, 10) || 1;
  var maxVal = parseInt(input.max, 10) || 99;
  var cur = parseInt(input.value, 10);
  if (!Number.isFinite(cur)) cur = minVal;
  input.value = Math.max(minVal, Math.min(maxVal, cur + Number(delta || 0)));
  updateProductTotal(id);
}

function renderProductOrder(task, cover) {
  var fields = [['designs', 'แบบสินค้า'], ['colors', 'สี'], ['sizes', 'ไซส์']].map(function(pair) {
    var key = pair[0], label = pair[1];
    var options = DE06.productOptions(task[key]);
    if (key === 'sizes' && task.hasCustomSize) options.push('ไซส์พิเศษ');
    return options.length
      ? '<label>' + label + '<select name="' + key + '" required onchange="updateProductTotal(' + DE06.arg(task.id) + ')"><option value="">เลือก' + label + '</option>' + options.map(function(x) { return '<option value="' + escapeHtml(x) + '">' + escapeHtml(x) + '</option>'; }).join('') + '</select></label>'
      : '';
  }).join('');

  var safeId = escapeHtml(task.id);
  var hasSale = task.salePrice !== '' && task.salePrice != null && Number(task.salePrice) < Number(task.price);
  var displayPrice = hasSale ? Number(task.salePrice) : Number(task.price);
  var priceHtml = '<p class="product-price-line">ราคา ' + escapeHtml(displayPrice.toLocaleString('th-TH')) + ' บาท' +
    (hasSale ? '<del class="product-price-old">' + escapeHtml(Number(task.price).toLocaleString('th-TH')) + ' บาท</del>' : '') + '</p>';
  return '<div id="product-pending-banner-' + safeId + '"></div>' +
    '<div id="product-step1-' + safeId + '" class="responsive-two-col">' +
    '<div>' +
      cover +
      '<h2 class="checkin-title">' + escapeHtml(stripEmojis(task.title)) + '</h2>' +
      (task.desc ? '<p class="checkin-desc">' + escapeHtml(stripEmojis(task.desc)) + '</p>' : '') +
      priceHtml +
      (task.productDetails ? '<p class="product-details-text">' + escapeHtml(stripEmojis(task.productDetails)) + '</p>' : '') +
    '</div>' +
    '<form id="product-order-' + safeId + '" class="product-order-card" onsubmit="event.preventDefault(); submitProductOrder(' + DE06.arg(task.id) + ')">' +
      fields +
      '<label hidden>รายละเอียดไซส์พิเศษ<input name="customSize" maxlength="200"></label>' +
      '<div class="product-qty-field">' +
        '<label for="product-qty-' + safeId + '">จำนวน</label>' +
        '<div class="ui-stepper ui-stepper-block">' +
          '<button type="button" class="ui-stepper-btn" aria-label="ลดจำนวนสินค้า" title="ลดจำนวน" onclick="stepProductQty(' + DE06.arg(task.id) + ', -1)">' + Icons.minus + '</button>' +
          '<input id="product-qty-' + safeId + '" class="ui-stepper-val" name="quantity" type="number" min="1" max="' + (Number(task.maxQuantity) || 99) + '" step="1" value="1" required oninput="updateProductTotal(' + DE06.arg(task.id) + ')">' +
          '<button type="button" class="ui-stepper-btn" aria-label="เพิ่มจำนวนสินค้า" title="เพิ่มจำนวน" onclick="stepProductQty(' + DE06.arg(task.id) + ', 1)">' + Icons.plus + '</button>' +
        '</div>' +
      '</div>' +
      '<p id="product-total-' + safeId + '" aria-live="polite" class="product-total-line">เลือกสินค้าเพื่อดูยอดสั่งซื้อ</p>' +
      '<button type="submit" class="ui-btn ui-btn-success ui-btn-block">' + Icons.check + '<span>สั่งซื้อและชำระเงิน</span></button>' +
      '<p id="product-message-' + safeId + '" role="status" class="activity-inline-msg"></p>' +
    '</form>' +
  '</div>' +
  '<div id="product-payment-' + safeId + '" hidden></div>';
}

function updateProductTotal(id) {
  var form = document.getElementById('product-order-' + id);
  var task = (allTasks || []).find(function(t) { return t.id === id; });
  if (!form || !task) return;
  var data = Object.fromEntries(new FormData(form));
  var output = document.getElementById('product-total-' + id);
  var custom = form.elements.customSize;
  if (custom && custom.parentElement) {
    custom.parentElement.hidden = data.sizes !== 'ไซส์พิเศษ';
    custom.required = data.sizes === 'ไซส์พิเศษ';
  }
  try {
    var quote = DE06.productQuote(task, data, Number(data.quantity));
    var totalText = 'ยอดสั่งซื้อ ' + quote.totalPrice.toLocaleString('th-TH') + ' บาท';
    if (output && output.textContent !== totalText) {
      output.textContent = totalText;
      if (DE06.motion) DE06.motion.pulse(output, 'ui-text-swap');
    }
  } catch (error) {
    if (output) output.textContent = error.message;
  }
}

async function submitProductOrder(id) {
  var identity = currentStudentId;
  var name = currentStudentName;
  var form = document.getElementById('product-order-' + id);
  var task = (allTasks || []).find(function(t) { return t.id === id; });
  if (!identity || !form || !task) return;
  updateProductTotal(id);
  if (!form.reportValidity()) return;

  var message = document.getElementById('product-message-' + id);
  var button = form.querySelector('button[type="submit"]');
  if (!navigator.onLine) {
    if (message) message.textContent = 'ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่';
    return;
  }
  var key = 'student:write:product:' + identity + ':' + id;
  if (form.dataset.complete || !DE06.lock(key)) return;
  if (button) setButtonLoading(button, true, 'กำลังบันทึก...');

  try {
    var timeOk = await ensureServerTimeForTask(task);
    if (identity !== currentStudentId) return;
    if (!timeOk) {
      if (message) message.textContent = 'ตรวจสอบเวลาจากเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่';
      if (button) setButtonLoading(button, false, undefined, Icons.check + '<span>สั่งซื้อและชำระเงิน</span>');
      return;
    }
    if (!isActivityOpenNow(task)) {
      if (message) message.textContent = 'สินค้านี้ปิดรับแล้ว';
      if (button) setButtonLoading(button, false, undefined, Icons.check + '<span>สั่งซื้อและชำระเงิน</span>');
      return;
    }

    var selection = Object.fromEntries(new FormData(form));
    var quote = DE06.productQuote(task, selection, Number(selection.quantity));
    var formData = {
      'แบบสินค้า': selection.designs || '-',
      'สี': selection.colors || '-',
      'ไซส์': selection.sizes === 'ไซส์พิเศษ' ? 'ไซส์พิเศษ: ' + String(selection.customSize || '').trim() : (selection.sizes || '-'),
      'จำนวน': quote.quantity,
      'ราคาต่อชิ้น': quote.unitPrice,
      'ยอดสั่งซื้อ': quote.totalPrice,
      'สถานะ': 'รอดำเนินการ'
    };

    var orderRef = await db.collection('dynamic_submissions').add({
      activityId: id,
      activityTitle: task.title,
      studentId: identity,
      studentName: name,
      formType: 'product_order',
      formData: formData,
      productSnapshot: Object.assign({ title: task.title, selection: selection }, quote),
      status: 'pending',
      submittedAt: formatBangkokNow(serverNowMs()),
      timestamp: firebase.firestore.FieldValue.serverTimestamp()
    });
    DE06.invalidate('student:');
    invalidateUsageHistoryFlag();
    if (identity !== currentStudentId) return;
    form.dataset.complete = 'true';
    if (message) message.textContent = 'บันทึกการสั่งซื้อแล้ว รอดำเนินการ';
    if (button) {
      button.classList.remove('is-loading');
      button.removeAttribute('aria-busy');
      button.innerHTML = Icons.check + '<span>บันทึกแล้ว</span>';
    }
    openProductPaymentStep(id, orderRef && orderRef.id ? orderRef.id : '', quote.totalPrice, formData);
  } catch (error) {
    if (identity === currentStudentId) {
      if (message) message.textContent = error.message;
      if (button) setButtonLoading(button, false, undefined, Icons.check + '<span>สั่งซื้อและชำระเงิน</span>');
    }
  } finally {
    DE06.unlock(key);
  }
}

var productPaymentState = {};

function getProductNowParts() {
  var d = new Date(serverNowMs() + 7 * 3600000);
  var yyyy = d.getUTCFullYear();
  var mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  var dd = String(d.getUTCDate()).padStart(2, '0');
  var hh = String(d.getUTCHours()).padStart(2, '0');
  var min = String(d.getUTCMinutes()).padStart(2, '0');
  return { date: yyyy + '-' + mm + '-' + dd, hour: hh, minute: min };
}

async function loadPendingProductOrder(actId) {
  var identity = currentStudentId;
  if (!identity || !actId) return;
  try {
    var snap = await db.collection('dynamic_submissions').where('studentId', '==', identity).get();
    if (identity !== currentStudentId) return;
    var pending = null;
    snap.forEach(function(doc) {
      var d = doc.data() || {};
      if (d.activityId === actId && d.formType === 'product_order' && d.status !== 'paid') {
        pending = { docId: doc.id, data: d };
      }
    });
    var banner = document.getElementById('product-pending-banner-' + actId);
    if (!banner || !pending) return;
    var total = (pending.data.productSnapshot && pending.data.productSnapshot.totalPrice) || (pending.data.formData && pending.data.formData['ยอดสั่งซื้อ']) || 0;
    productPaymentState[actId + ':pending'] = pending;
    banner.innerHTML =
      '<div class="checkin-status warn product-pending-row">' +
        '<div><strong>รายการสั่งซื้อรอแนบสลิป</strong><p>ยอดชำระ ' + escapeHtml(Number(total).toLocaleString('th-TH')) + ' บาท</p></div>' +
        '<button type="button" class="ui-btn ui-btn-success ui-btn-sm" onclick="resumePendingProductPayment(' + DE06.arg(actId) + ')"><span>ชำระเงิน</span>' + Icons.arrowRight + '</button>' +
      '</div>';
  } catch (e) {}
}

function resumePendingProductPayment(actId) {
  var pending = productPaymentState[actId + ':pending'];
  if (!pending) return;
  var total = (pending.data.productSnapshot && pending.data.productSnapshot.totalPrice) || (pending.data.formData && pending.data.formData['ยอดสั่งซื้อ']) || 0;
  openProductPaymentStep(actId, pending.docId, total, pending.data.formData || {});
}

function openProductPaymentStep(actId, orderDocId, totalPrice, formData) {
  var host = document.getElementById('product-payment-' + actId);
  if (!host) return;
  var step1 = document.getElementById('product-step1-' + actId);
  var banner = document.getElementById('product-pending-banner-' + actId);
  if (step1) step1.hidden = true;
  if (banner) banner.innerHTML = '';

  productPaymentState[actId] = {
    orderDocId: orderDocId,
    totalPrice: Number(totalPrice) || 0,
    formData: Object.assign({}, formData || {}),
    slips: []
  };

  var ppNum = (appConfig && appConfig.PROMPTPAY_NUMBER) ? String(appConfig.PROMPTPAY_NUMBER).replace(/[^0-9]/g, '') : '';
  if (ppNum.length === 9) ppNum = '0' + ppNum;
  if (!ppNum) ppNum = '0643040487';
  var accName = (appConfig && appConfig.ACCOUNT_NAME) || 'นายพิชยะ ประจิตต์';
  var safeId = escapeHtml(actId);
  var summaryParts = ['แบบสินค้า', 'สี', 'ไซส์', 'จำนวน'].map(function(k) {
    var v = formData && formData[k];
    return v && v !== '-' ? (k + ': ' + v) : '';
  }).filter(Boolean).join(' · ');

  host.hidden = false;
  host.innerHTML =
    '<div class="page-header">' +
      '<h2>ชำระเงินผ่านบัญชีธนาคาร</h2>' +
    '</div>' +
    '<div class="checkin-status ok" style="margin-bottom:1rem;">' +
      '<strong>ยอดที่ต้องชำระ ' + escapeHtml((Number(totalPrice) || 0).toLocaleString('th-TH')) + ' บาท</strong>' +
      (summaryParts ? '<p style="margin:0.25rem 0 0;">' + escapeHtml(summaryParts) + '</p>' : '') +
    '</div>' +
    '<div class="payment-grid">' +
      '<div class="payment-qr-col">' +
        '<div class="payment-qr-card">' +
          '<img src="IMG_3131.jpeg" width="885" height="1200" srcset="media/product-2-320.webp 320w, media/product-2-640.webp 640w" sizes="(max-width: 639px) 90vw, (max-width: 1023px) 45vw, 32rem" class="shirt-preview payment-qr-img" loading="lazy" decoding="async" onclick="openLightbox(\'IMG_3131.jpeg\')" alt="คิวอาร์โค้ดชำระเงิน DE 06" role="button" tabindex="0">' +
          '<div class="payment-meta-row"><span>ชื่อบัญชี</span><span class="payment-meta-val">' + escapeHtml(accName) + '</span></div>' +
          '<div class="payment-meta-row"><span>เลขบัญชี / พร้อมเพย์</span><span id="product-pp-' + safeId + '" class="payment-meta-val">' + escapeHtml(ppNum) + '</span></div>' +
          '<div class="payment-meta-row"><span>ธนาคาร</span><span class="payment-meta-val">ธนาคารกสิกรไทย</span></div>' +
          '<button type="button" class="ui-btn ui-btn-secondary ui-btn-block payment-copy-btn" onclick="copyProductPromptPay(this, ' + DE06.arg(ppNum) + ')">' + Icons.copy + '<span>คัดลอกพร้อมเพย์</span></button>' +
        '</div>' +
      '</div>' +
      '<div class="payment-form-col">' +
        '<div class="slip-upload-card">' +
          '<div class="slip-upload-head">' +
            '<label for="product-slip-input-' + safeId + '" class="slip-upload-title">แนบสลิปชำระเงิน</label>' +
            '<span class="slip-upload-tag">แนบได้หลายใบ</span>' +
          '</div>' +
          '<input type="file" id="product-slip-input-' + safeId + '" accept="image/*" multiple style="display:none;" onchange="handleProductSlipFiles(' + DE06.arg(actId) + ', this)">' +
          '<div class="slip-dropzone" role="button" tabindex="0" onclick="document.getElementById(\'product-slip-input-' + safeId + '\').click()" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();document.getElementById(\'product-slip-input-' + safeId + '\').click();}">' +
            '<div class="slip-dropzone-title">' + Icons.upload + '<span>เลือกรูปสลิป</span></div>' +
            '<div class="slip-dropzone-sub">JPG, PNG, WEBP</div>' +
          '</div>' +
          '<div id="product-slip-list-' + safeId + '" class="slip-preview-list"></div>' +
          '<label for="product-phone-' + safeId + '" style="margin-top:0.75rem; display:block;">เบอร์โทรศัพท์</label>' +
          '<input type="tel" id="product-phone-' + safeId + '" placeholder="0812345678" autocomplete="tel">' +
          '<p id="product-pay-msg-' + safeId + '" role="status" aria-live="polite" class="activity-inline-msg"></p>' +
          '<button type="button" id="btn-product-pay-' + safeId + '" class="ui-btn ui-btn-success ui-btn-block" onclick="submitProductPaymentSlips(' + DE06.arg(actId) + ')" disabled>แนบสลิปก่อนยืนยัน</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  host.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function copyProductPromptPay(btn, ppNum) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(ppNum);
    } else {
      var ta = document.createElement('textarea');
      ta.value = ppNum;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    if (btn) {
      btn.innerHTML = Icons.check + '<span>คัดลอกแล้ว</span>';
      clearTimeout(btn._copyTimer);
      btn._copyTimer = setTimeout(function() { btn.innerHTML = Icons.copy + '<span>คัดลอกพร้อมเพย์</span>'; }, 2200);
    }
  } catch (e) {
    if (typeof prompt === 'function') prompt('คัดลอกพร้อมเพย์', ppNum);
  }
}

async function handleProductSlipFiles(actId, input) {
  var st = productPaymentState[actId];
  if (!st || !input || !input.files || !input.files.length) return;
  var files = Array.prototype.slice.call(input.files);
  input.value = '';
  var nowParts = getProductNowParts();

  for (var i = 0; i < files.length; i++) {
    var file = files[i];
    if (!file || !file.type || !file.type.startsWith('image/')) continue;
    var slipId = 'pslip-' + Date.now() + '-' + i;
    var item = {
      id: slipId,
      fileName: file.name || 'slip.jpg',
      status: 'uploading',
      imageUrl: '',
      fileUrl: '',
      date: nowParts.date,
      hour: nowParts.hour,
      minute: nowParts.minute,
      error: ''
    };
    st.slips.push(item);
    renderProductSlipList(actId);
    try {
      var compressed = await DE06.compress(file, 1000, 0.78);
      var uploadedUrl = '';
      var uploadedFileUrl = '';
      if (typeof callAPI === 'function') {
        try {
          var res = await callAPI('preUploadImage', {
            studentId: currentStudentId,
            base64Data: compressed.dataUrl.split(',')[1],
            fileName: item.fileName.replace(/\.[^.]+$/, '') + '.jpg',
            mimeType: compressed.mimeType
          });
          uploadedUrl = DE06.safeUrl((res && (res.imageUrl || res.fileUrl)) || '', true);
          uploadedFileUrl = DE06.safeUrl((res && (res.fileUrl || res.imageUrl)) || '', true);
        } catch (apiErr) {}
      }
      item.imageUrl = uploadedUrl || compressed.dataUrl;
      item.fileUrl = uploadedFileUrl || item.imageUrl;
      item.status = 'done';
    } catch (err) {
      item.status = 'error';
      item.error = err && err.message ? err.message : 'ไม่สามารถอ่านรูปภาพได้';
    }
    renderProductSlipList(actId);
  }
}

function updateProductSlipMeta(actId, slipId, field, value) {
  var st = productPaymentState[actId];
  if (!st) return;
  var item = st.slips.find(function(s) { return s.id === slipId; });
  if (item) item[field] = value;
}

function removeProductSlip(actId, slipId) {
  var st = productPaymentState[actId];
  if (!st) return;
  st.slips = st.slips.filter(function(s) { return s.id !== slipId; });
  renderProductSlipList(actId);
}

function renderProductSlipList(actId) {
  var st = productPaymentState[actId];
  var listEl = document.getElementById('product-slip-list-' + actId);
  var btn = document.getElementById('btn-product-pay-' + actId);
  var msgEl = document.getElementById('product-pay-msg-' + actId);
  if (!st || !listEl) return;

  var hourOpts = function(sel) {
    var out = '';
    for (var h = 0; h < 24; h++) {
      var v = String(h).padStart(2, '0');
      out += '<option value="' + v + '"' + (sel === v ? ' selected' : '') + '>' + v + ' น.</option>';
    }
    return out;
  };
  var minOpts = function(sel) {
    var out = '';
    for (var m = 0; m < 60; m++) {
      var v = String(m).padStart(2, '0');
      out += '<option value="' + v + '"' + (sel === v ? ' selected' : '') + '>' + v + ' นาที</option>';
    }
    return out;
  };

  listEl.innerHTML = st.slips.map(function(s, idx) {
    var statusBadge = s.status === 'uploading'
      ? '<span class="slip-badge-uploading"><span class="ui-spinner ui-spinner-sm" aria-hidden="true"></span> กำลังอัปโหลด...</span>'
      : (s.status === 'error'
          ? '<span class="slip-badge-error">' + escapeHtml(s.error || 'อัปโหลดไม่สำเร็จ') + '</span>'
          : '<span class="slip-badge-done">' + Icons.check + ' พร้อมส่งแล้ว</span>');
    return '<div class="slip-item-card">' +
      '<div class="slip-item-head">' +
        '<div class="slip-item-meta">' +
          '<span class="slip-item-index">สลิปที่ ' + (idx + 1) + '</span>' +
          statusBadge +
        '</div>' +
        '<button type="button" class="ui-close-btn slip-remove-btn" aria-label="ลบสลิปที่ ' + (idx + 1) + '" title="ลบสลิป" onclick="removeProductSlip(' + DE06.arg(actId) + ', ' + DE06.arg(s.id) + ')">' + Icons.x + '</button>' +
      '</div>' +
      (s.imageUrl ? '<img src="' + escapeHtml(s.imageUrl) + '" alt="ตัวอย่างสลิปที่ ' + (idx + 1) + '" class="slip-product-preview" onclick="openLightbox(' + DE06.arg(s.imageUrl) + ')" role="button" tabindex="0">' : '') +
      '<div class="slip-datetime-inputs">' +
        '<input type="date" aria-label="วันที่โอนสลิปที่ ' + (idx + 1) + '" value="' + escapeHtml(s.date) + '" onchange="updateProductSlipMeta(' + DE06.arg(actId) + ', ' + DE06.arg(s.id) + ', \'date\', this.value)">' +
        '<select aria-label="ชั่วโมงที่โอนสลิปที่ ' + (idx + 1) + '" onchange="updateProductSlipMeta(' + DE06.arg(actId) + ', ' + DE06.arg(s.id) + ', \'hour\', this.value)">' + hourOpts(s.hour) + '</select>' +
        '<span class="slip-time-sep">:</span>' +
        '<select aria-label="นาทีที่โอนสลิปที่ ' + (idx + 1) + '" onchange="updateProductSlipMeta(' + DE06.arg(actId) + ', ' + DE06.arg(s.id) + ', \'minute\', this.value)">' + minOpts(s.minute) + '</select>' +
      '</div>' +
    '</div>';
  }).join('');

  var uploading = st.slips.some(function(s) { return s.status === 'uploading'; });
  var hasErr = st.slips.some(function(s) { return s.status === 'error'; });
  var doneCount = st.slips.filter(function(s) { return s.status === 'done'; }).length;
  if (btn) {
    if (!st.slips.length) {
      btn.classList.remove('is-loading');
      btn.removeAttribute('aria-busy');
      btn.disabled = true;
      btn.textContent = 'แนบสลิปก่อนยืนยัน';
    } else if (uploading) {
      setButtonLoading(btn, true, 'กำลังอัปโหลดสลิป...');
    } else if (hasErr) {
      btn.classList.remove('is-loading');
      btn.removeAttribute('aria-busy');
      btn.disabled = true;
      btn.textContent = 'สลิปไม่สำเร็จ กรุณาแก้ไข';
    } else {
      setButtonLoading(btn, false, undefined, Icons.check + '<span>ยืนยันชำระเงิน · ' + doneCount + ' ใบ</span>');
    }
  }
  if (msgEl) msgEl.textContent = '';
}

async function submitProductPaymentSlips(actId) {
  var identity = currentStudentId;
  var st = productPaymentState[actId];
  if (!identity || !st || !st.orderDocId) return;
  var doneSlips = st.slips.filter(function(s) { return s.status === 'done' && s.imageUrl; });
  var msgEl = document.getElementById('product-pay-msg-' + actId);
  var btn = document.getElementById('btn-product-pay-' + actId);
  if (!doneSlips.length) {
    if (msgEl) msgEl.textContent = 'กรุณาแนบสลิปอย่างน้อย 1 ใบ';
    return;
  }
  if (!navigator.onLine) {
    if (msgEl) msgEl.textContent = 'ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่';
    return;
  }
  var lockKey = 'student:write:productpay:' + identity + ':' + st.orderDocId;
  if (!DE06.lock(lockKey)) return;
  if (btn) setButtonLoading(btn, true, 'กำลังบันทึกสลิป...');

  try {
    var phoneInput = document.getElementById('product-phone-' + actId);
    var phone = phoneInput ? phoneInput.value.trim() : '';
    var slipsData = doneSlips.map(function(s) {
      return {
        imageUrl: s.imageUrl,
        fileUrl: s.fileUrl || s.imageUrl,
        transferDateTime: (s.date || '') + ' ' + (s.hour || '00') + ':' + (s.minute || '00')
      };
    });
    var primary = slipsData[0];
    var nextFormData = Object.assign({}, st.formData || {}, { 'สถานะ': 'แนบสลิปแล้ว' });
    await db.collection('dynamic_submissions').doc(st.orderDocId).set({
      slips: slipsData,
      slipImageUrl: primary.imageUrl,
      slipFileUrl: primary.fileUrl,
      slipUrls: slipsData.map(function(s) { return s.fileUrl || s.imageUrl; }).filter(Boolean),
      slipCount: slipsData.length,
      transferDateTime: slipsData.map(function(s, i) { return 'สลิป ' + (i + 1) + ': ' + s.transferDateTime; }).join('\n'),
      contactPhone: phone,
      status: 'paid',
      formData: nextFormData,
      paidAt: formatBangkokNow(serverNowMs()),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    DE06.invalidate('student:');
    invalidateUsageHistoryFlag();
    if (identity !== currentStudentId) return;
    var host = document.getElementById('product-payment-' + actId);
    if (host) {
      host.innerHTML =
        '<div class="product-done-card">' +
          '<h2>บันทึกการชำระเงินแล้ว</h2>' +
          '<p>ได้รับข้อมูลคำสั่งซื้อและสลิป ' + slipsData.length + ' ใบแล้ว</p>' +
          '<button type="button" class="ui-btn ui-btn-success ui-btn-block" onclick="switchSection(\'home-section\')">กลับหน้าหลัก</button>' +
        '</div>';
    }
  } catch (err) {
    if (msgEl) msgEl.textContent = 'ไม่สามารถบันทึกสลิปได้: ' + (err && err.message ? err.message : 'กรุณาลองใหม่');
    if (btn) setButtonLoading(btn, false, undefined, Icons.refresh + '<span>ลองส่งสลิปอีกครั้ง</span>');
  } finally {
    DE06.unlock(lockKey);
  }
}

// =============================================
//  GEOFENCED CHECK-IN ENGINE (Global Server Time)
// =============================================
function getCheckinDeviceId() {
  var key = 'de06_device_id';
  var id = DE06.storage.getItem(key);
  if (id && typeof id === 'string' && id.trim()) return id.trim();
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    id = crypto.randomUUID();
  } else {
    id = 'dev-' + serverNowMs().toString(36) + '-' + Math.random().toString(36).slice(2, 10) + '-' + Math.random().toString(36).slice(2, 10);
  }
  DE06.storage.setItem(key, id);
  return id;
}

function formatCheckinScheduleTime(str) {
  if (!str) return '';
  var ms = (typeof DE06 !== 'undefined' && DE06.geo && typeof DE06.geo.parseTime === 'function')
    ? DE06.geo.parseTime(str)
    : parseSafeDate(str).getTime();
  if (!Number.isFinite(ms)) return '';
  return new Date(ms).toLocaleString('th-TH', {
    timeZone: 'Asia/Bangkok',
    dateStyle: 'medium',
    timeStyle: 'short'
  }) + ' น.';
}

function checkinSkeletonHtml() {
  return '<div class="checkin-skeleton" aria-hidden="true">' +
    '<div class="ui-skeleton ui-skeleton-title" style="width:55%;"></div>' +
    '<div class="ui-skeleton" style="width:100%; height:4.5rem; margin-top:0.75rem;"></div>' +
    '<div class="ui-skeleton" style="width:100%; height:4.5rem; margin-top:0.75rem;"></div>' +
    '<div class="ui-skeleton" style="width:100%; height:3rem; margin-top:0.75rem;"></div>' +
  '</div>';
}

function renderCheckinSectionBody(task, coverImgHtml) {
  var radius = Number(task.checkinRadius) || 100;
  var openText = formatCheckinScheduleTime(task.checkinStart);
  var lateText = formatCheckinScheduleTime(task.checkinLateAfter);
  var closeText = formatCheckinScheduleTime(task.endDate);

  var metaRows = [];
  if (task.checkinPlaceName) {
    metaRows.push('<div class="checkin-meta-row"><span class="checkin-meta-label">' + Icons.mapPin + ' สถานที่</span><span class="checkin-meta-value">' + escapeHtml(stripEmojis(task.checkinPlaceName)) + '</span></div>');
  }
  metaRows.push('<div class="checkin-meta-row"><span class="checkin-meta-label">' + Icons.info + ' รัศมีพื้นที่</span><span class="checkin-meta-value">' + escapeHtml(String(radius)) + ' เมตร</span></div>');
  if (openText) {
    metaRows.push('<div class="checkin-meta-row"><span class="checkin-meta-label">' + Icons.clock + ' เปิดรับเช็คชื่อ</span><span class="checkin-meta-value">' + escapeHtml(openText) + '</span></div>');
  }
  if (lateText) {
    metaRows.push('<div class="checkin-meta-row"><span class="checkin-meta-label">' + Icons.clock + ' เริ่มนับมาสาย</span><span class="checkin-meta-value">' + escapeHtml(lateText) + '</span></div>');
  }
  if (closeText) {
    metaRows.push('<div class="checkin-meta-row"><span class="checkin-meta-label">' + Icons.calendar + ' ปิดรับเช็คชื่อ</span><span class="checkin-meta-value">' + escapeHtml(closeText) + '</span></div>');
  }

  return '<div class="responsive-two-col">' +
    '<div>' +
      coverImgHtml +
      '<h2 class="checkin-title">' + escapeHtml(stripEmojis(task.title)) + '</h2>' +
      (task.desc ? '<p class="checkin-desc">' + escapeHtml(stripEmojis(task.desc)) + '</p>' : '') +
      '<div class="checkin-meta-card">' + metaRows.join('') + '</div>' +
    '</div>' +
    '<div>' +
      '<div id="checkin-box-' + escapeHtml(task.id) + '" class="checkin-box" aria-live="polite" aria-busy="true">' +
        checkinSkeletonHtml() +
      '</div>' +
    '</div>' +
  '</div>';
}

function hasValidCheckinCoords(task) {
  if (!task) return false;
  var latStr = String(task.checkinLat == null ? '' : task.checkinLat).trim();
  var lngStr = String(task.checkinLng == null ? '' : task.checkinLng).trim();
  if (!latStr || !lngStr) return false;
  return DE06.geo.valid(Number(latStr), Number(lngStr));
}

async function isCheckinDeviceLocked(actId, identity) {
  var usedBy = DE06.storage.getItem('de06_checkin_' + actId);
  if (!usedBy || usedBy === identity) return false;
  var deviceId = getCheckinDeviceId();
  var devDocId = actId + '_' + deviceId;
  try {
    var devSnap;
    try {
      devSnap = await db.collection('checkin_devices').doc(devDocId).get();
    } catch (devErr) {
      if (isPermissionError(devErr)) {
        devSnap = await db.collection('dynamic_submissions').doc('checkin_device_' + devDocId).get();
      } else {
        throw devErr;
      }
    }
    if (!devSnap || !devSnap.exists) {
      DE06.storage.removeItem('de06_checkin_' + actId);
      return false;
    }
    var data = devSnap.data() || {};
    var lockOwner = data.studentId || data.ownerId || '';
    if (lockOwner === identity) {
      DE06.storage.removeItem('de06_checkin_' + actId);
      return false;
    }
    return true;
  } catch (e) {
    return true;
  }
}

function getOrCreateCheckinState(actId, identity) {
  var st = checkinState[actId];
  if (!st || st.studentId !== identity) {
    st = { studentId: identity, location: null, photo: null, locating: false, submitting: false, photoGen: 0 };
    checkinState[actId] = st;
  }
  return st;
}

async function initCheckinSection(task) {
  if (!task || !currentStudentId) return;
  var identity = currentStudentId;
  var gen = ++checkinRequestGen;
  var box = document.getElementById('checkin-box-' + task.id);
  if (!box) return;

  box.setAttribute('aria-busy', 'true');
  box.innerHTML = checkinSkeletonHtml();

  return DE06.request('student:checkin:' + identity + ':' + task.id, async function() {
    try {
      if (typeof DE06 !== 'undefined' && DE06.time && typeof DE06.time.ready === 'function') {
        await DE06.time.ready();
      }
      if (identity !== currentStudentId || gen !== checkinRequestGen) return;

      box = document.getElementById('checkin-box-' + task.id);
      if (!box) return;

      // Fail-closed: never open check-in without verified global server time
      if (isTimeGatedActivity(task) && !isServerTimeSynced()) {
        box.setAttribute('aria-busy', 'false');
        box.innerHTML = serverTimeErrorHtml('retryInitCheckin(' + DE06.arg(task.id) + ')');
        return;
      }

      var recId = task.id + '_' + identity;
      var snap;
      var usedFallback = false;
      try {
        snap = await db.collection('checkins').doc(recId).get();
      } catch (readErr) {
        if (isPermissionError(readErr)) {
          usedFallback = true;
          snap = await db.collection('dynamic_submissions').doc(recId).get();
        } else {
          throw readErr;
        }
      }
      if (identity !== currentStudentId || gen !== checkinRequestGen) return;

      box = document.getElementById('checkin-box-' + task.id);
      if (!box) return;
      box.setAttribute('aria-busy', 'false');

      var recData = snap && snap.exists ? (snap.data() || {}) : null;
      if (recData && (!usedFallback || recData.formType === 'checkin')) {
        renderCheckinConfirmed(box, task, recData);
        return;
      }

      var deviceLocked = await isCheckinDeviceLocked(task.id, identity);
      if (identity !== currentStudentId || gen !== checkinRequestGen) return;
      box = document.getElementById('checkin-box-' + task.id);
      if (!box) return;
      if (deviceLocked) {
        renderCheckinDeviceLocked(box);
        return;
      }

      var win = DE06.geo.window(task, serverNowMs());
      if (win === 'before' || win === 'closed') {
        renderCheckinWindowNotice(box, task, win);
        return;
      }

      if (!hasValidCheckinCoords(task)) {
        box.innerHTML = '<div class="checkin-status error"><strong>ยังไม่ได้ตั้งค่าพิกัดจุดเช็คชื่อ</strong><p>กรุณาติดต่อผู้ดูแลระบบ</p></div>';
        return;
      }

      renderCheckinFlow(box, task);
    } catch (err) {
      if (identity !== currentStudentId || gen !== checkinRequestGen) return;
      box = document.getElementById('checkin-box-' + task.id);
      if (!box) return;
      box.setAttribute('aria-busy', 'false');
      var errDetail = isPermissionError(err)
        ? 'ไม่มีสิทธิ์เข้าถึงข้อมูลเช็คชื่อ กรุณาติดต่อผู้ดูแลระบบ'
        : 'ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่';
      box.innerHTML = '<div class="checkin-status error">' +
        '<strong>โหลดสถานะเช็คชื่อไม่สำเร็จ</strong>' +
        '<p>' + escapeHtml(errDetail) + '</p>' +
        '<button type="button" class="ui-btn ui-btn-secondary ui-btn-block checkin-retry-btn" onclick="retryInitCheckin(' + DE06.arg(task.id) + ')">' + Icons.refresh + '<span>ลองใหม่</span></button>' +
      '</div>';
    }
  });
}

async function retryInitCheckin(actId) {
  if (typeof DE06 !== 'undefined' && DE06.time && typeof DE06.time.sync === 'function') {
    await DE06.time.sync().catch(function() { return false; });
  }
  DE06.invalidate('student:checkin:');
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  if (task) initCheckinSection(task);
}

function renderCheckinConfirmed(box, task, rec) {
  var isLate = rec.status === 'late';
  var statusLabel = isLate ? 'มาสาย' : 'ตรงเวลา';
  var badgeClass = isLate ? 'checkin-badge-late' : 'checkin-badge-ontime';
  var timeStr = rec.checkedAt || '-';

  var methodRow = '';
  if (rec.isManual) {
    methodRow = '<div class="checkin-confirmed-item"><span class="checkin-meta-label">วิธีเช็คชื่อ</span><span class="checkin-meta-value">แอดมินเช็คให้</span></div>';
  } else if (rec.distance !== null && rec.distance !== undefined && Number.isFinite(Number(rec.distance))) {
    methodRow = '<div class="checkin-confirmed-item"><span class="checkin-meta-label">ระยะห่างจากจุดเช็คชื่อ</span><span class="checkin-meta-value">' + escapeHtml(String(Number(rec.distance))) + ' เมตร</span></div>';
  }

  box.innerHTML = '<div class="checkin-confirmed-card">' +
    '<div class="checkin-status ok">' +
      '<div class="checkin-confirmed-head">' +
        '<span class="checkin-confirmed-title">' + Icons.check + ' เช็คชื่อเรียบร้อยแล้ว</span>' +
        '<span class="' + badgeClass + '">' + statusLabel + '</span>' +
      '</div>' +
    '</div>' +
    '<div class="checkin-confirmed-grid">' +
      '<div class="checkin-confirmed-item"><span class="checkin-meta-label">ผู้เช็คชื่อ</span><span class="checkin-meta-value">' + escapeHtml(stripEmojis(rec.studentName || currentStudentName || '-')) + '</span></div>' +
      '<div class="checkin-confirmed-item"><span class="checkin-meta-label">รหัสนักศึกษา</span><span class="checkin-meta-value">' + escapeHtml(rec.studentId || currentStudentId || '-') + '</span></div>' +
      '<div class="checkin-confirmed-item"><span class="checkin-meta-label">เวลาเช็คชื่อ</span><span class="checkin-meta-value">' + escapeHtml(timeStr) + '</span></div>' +
      '<div class="checkin-confirmed-item"><span class="checkin-meta-label">สถานะ</span><span class="checkin-meta-value">' + statusLabel + '</span></div>' +
      methodRow +
    '</div>' +
  '</div>';
}

function renderCheckinDeviceLocked(box) {
  box.innerHTML = '<div class="checkin-status error">' +
    '<strong>อุปกรณ์นี้ถูกใช้เช็คชื่อรอบนี้แล้ว</strong>' +
    '<p>กรุณาใช้เครื่องของตนเองในการเช็คชื่อ</p>' +
  '</div>';
}

function renderCheckinWindowNotice(box, task, win) {
  if (win === 'before') {
    var openStr = formatCheckinScheduleTime(task.checkinStart);
    box.innerHTML = '<div class="checkin-status warn">' +
      '<strong>ยังไม่ถึงเวลาเปิดรับเช็คชื่อ</strong>' +
      '<p>' + (openStr ? 'เปิดรับเช็คชื่อเวลา ' + escapeHtml(openStr) : 'กรุณารอจนถึงเวลาเปิดรับเช็คชื่อ') + '</p>' +
      '<button type="button" class="ui-btn ui-btn-secondary ui-btn-block checkin-retry-btn" onclick="retryInitCheckin(' + DE06.arg(task.id) + ')">' + Icons.refresh + '<span>ตรวจสอบเวลาอีกครั้ง</span></button>' +
    '</div>';
  } else {
    box.innerHTML = '<div class="checkin-status error">' +
      '<strong>ปิดรับเช็คชื่อแล้ว</strong>' +
    '</div>';
  }
}

function renderCheckinMeterHtml(distance, radius) {
  var distOk = distance <= radius;
  return '<div class="checkin-meter">' +
    '<div class="checkin-meter-item">' +
      '<span class="checkin-meter-label">ระยะห่างจากจุดเช็คชื่อ</span>' +
      '<span class="checkin-meter-val ' + (distOk ? 'is-ok' : 'is-bad') + '">' + escapeHtml(String(distance)) + ' ม. / ' + escapeHtml(String(radius)) + ' ม.</span>' +
    '</div>' +
  '</div>';
}

function renderCheckinFlow(box, task) {
  var id = escapeHtml(task.id);
  var st = getOrCreateCheckinState(task.id, currentStudentId);
  var hasFreshLoc = !!(st.location && (serverNowMs() - st.location.fetchedAt <= CHECKIN_LOCATION_TTL_MS));
  if (!hasFreshLoc) st.location = null;

  var radius = Number(task.checkinRadius) || 100;

  var initialLocHtml = hasFreshLoc
    ? renderCheckinMeterHtml(st.location.distance, radius) +
      '<div class="checkin-status ok">' + Icons.check + ' อยู่ในพื้นที่เช็คชื่อแล้ว</div>'
    : '';

  var hasPhoto = !!(st.photo && st.photo.dataUrl);
  var photoDims = hasPhoto ? DE06.dimensions(st.photo.width, st.photo.height) : '';

  box.innerHTML = '' +
    '<div id="checkin-step-1-' + id + '" class="checkin-step' + (hasFreshLoc ? ' is-complete' : '') + '">' +
      '<div class="checkin-step-header"><span id="checkin-step-num-1-' + id + '" class="checkin-step-num">' + (hasFreshLoc ? Icons.check : '1') + '</span><span class="checkin-step-title">ตรวจสอบตำแหน่ง</span></div>' +
      '<button type="button" id="checkin-loc-btn-' + id + '" class="ui-btn ui-btn-primary ui-btn-block checkin-action-btn" onclick="locateForCheckin(' + DE06.arg(task.id) + ')">' +
        Icons.mapPin + '<span>' + (hasFreshLoc ? 'ตรวจสอบตำแหน่งอีกครั้ง' : 'ตรวจสอบตำแหน่ง') + '</span>' +
      '</button>' +
      '<div id="checkin-loc-status-' + id + '" class="checkin-feedback" aria-live="polite">' + initialLocHtml + '</div>' +
    '</div>' +

    '<div id="checkin-step-2-' + id + '" class="checkin-step' + (hasPhoto ? ' is-complete' : '') + '">' +
      '<div class="checkin-step-header"><span id="checkin-step-num-2-' + id + '" class="checkin-step-num">' + (hasPhoto ? Icons.check : '2') + '</span><span class="checkin-step-title">แนบรูปยืนยันตัวตน</span></div>' +
      '<label class="checkin-upload-label" for="checkin-file-' + id + '" tabindex="0" role="button">' +
        Icons.camera + '<span>เลือกรูปภาพ</span>' +
      '</label>' +
      '<input type="file" id="checkin-file-' + id + '" class="checkin-file-input" accept="image/*" onchange="handleCheckinPhotoSelect(' + DE06.arg(task.id) + ', this)">' +
      '<div id="checkin-photo-msg-' + id + '" class="checkin-feedback" aria-live="polite">' + (hasPhoto ? '<div class="checkin-status ok">' + Icons.check + ' แนบรูปแล้ว</div>' : '') + '</div>' +
      '<div id="checkin-photo-preview-box-' + id + '" class="checkin-photo-preview" style="display:' + (hasPhoto ? 'block' : 'none') + ';">' +
        '<img id="checkin-photo-preview-' + id + '" src="' + (hasPhoto ? DE06.image(st.photo.dataUrl) : '') + '"' + photoDims + ' alt="ตัวอย่างภาพยืนยันตัวตน" role="button" tabindex="0" onclick="openCheckinPhotoLightbox(' + DE06.arg(task.id) + ')">' +
        '<button type="button" class="ui-btn ui-btn-danger-soft ui-btn-sm checkin-clear-photo-btn" onclick="clearCheckinPhoto(' + DE06.arg(task.id) + ')">' + Icons.trash + '<span>ลบรูป</span></button>' +
      '</div>' +
    '</div>' +

    '<div id="checkin-step-3-' + id + '" class="checkin-step">' +
      '<div class="checkin-step-header"><span class="checkin-step-num">3</span><span class="checkin-step-title">ยืนยันเช็คชื่อ</span></div>' +
      '<button type="button" id="btn-checkin-submit-' + id + '" class="ui-btn ui-btn-success ui-btn-block checkin-submit-btn" onclick="submitCheckin(' + DE06.arg(task.id) + ')" disabled>' +
        Icons.check + '<span>ยืนยันเช็คชื่อ</span>' +
      '</button>' +
      '<div id="checkin-submit-msg-' + id + '" class="checkin-feedback" aria-live="polite"></div>' +
    '</div>';

  updateCheckinSubmitState(task.id);
}

function updateCheckinSubmitState(actId) {
  var btn = document.getElementById('btn-checkin-submit-' + actId);
  var st = checkinState[actId];
  var locValid = !!(st && st.studentId === currentStudentId && st.location && (serverNowMs() - st.location.fetchedAt <= CHECKIN_LOCATION_TTL_MS));
  var photoValid = !!(st && st.studentId === currentStudentId && st.photo && st.photo.dataUrl);

  var step1 = document.getElementById('checkin-step-1-' + actId);
  var step1Num = document.getElementById('checkin-step-num-1-' + actId);
  if (step1) step1.classList.toggle('is-complete', locValid);
  if (step1Num) step1Num.innerHTML = locValid ? Icons.check : '1';

  var step2 = document.getElementById('checkin-step-2-' + actId);
  var step2Num = document.getElementById('checkin-step-num-2-' + actId);
  if (step2) step2.classList.toggle('is-complete', photoValid);
  if (step2Num) step2Num.innerHTML = photoValid ? Icons.check : '2';

  if (btn) btn.disabled = !(locValid && photoValid && !st.locating && !st.submitting);
}

function probeCurrentPosition(actId, task, st, opts) {
  var identity = currentStudentId;
  var statusEl = document.getElementById(opts.statusId);
  var btn = document.getElementById(opts.btnId);
  var submitMsg = document.getElementById(opts.msgId);
  if (submitMsg) submitMsg.innerHTML = '';

  if (!hasValidCheckinCoords(task)) {
    st.location = null;
    if (statusEl) statusEl.innerHTML = '<div class="checkin-status error">ยังไม่ได้ตั้งค่าพิกัดจุดเช็คชื่อ กรุณาติดต่อผู้ดูแลระบบ</div>';
    if (opts.onUpdate) opts.onUpdate();
    return;
  }

  if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
    st.location = null;
    if (statusEl) statusEl.innerHTML = '<div class="checkin-status error">เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง</div>';
    if (opts.onUpdate) opts.onUpdate();
    return;
  }

  st.locating = true;
  if (btn) setButtonLoading(btn, true, 'กำลังตรวจสอบตำแหน่ง...');
  if (statusEl) statusEl.innerHTML = '<div class="checkin-status warn">กำลังค้นหาตำแหน่ง...</div>';
  if (opts.onUpdate) opts.onUpdate();

  var radius = Number(task.checkinRadius) || 100;
  var targetLat = Number(String(task.checkinLat).trim());
  var targetLng = Number(String(task.checkinLng).trim());

  function finishBtn() {
    st.locating = false;
    var b = document.getElementById(opts.btnId);
    if (b) setButtonLoading(b, false, undefined, Icons.mapPin + '<span>ตรวจสอบตำแหน่งอีกครั้ง</span>');
  }

  navigator.geolocation.getCurrentPosition(
    function(pos) {
      if (identity !== currentStudentId) return;
      finishBtn();
      var el = document.getElementById(opts.statusId);
      var coords = pos && pos.coords ? pos.coords : {};
      var lat = Number(coords.latitude);
      var lng = Number(coords.longitude);
      var rawAcc = Number(coords.accuracy);

      if (!DE06.geo.valid(lat, lng)) {
        st.location = null;
        if (el) el.innerHTML = '<div class="checkin-status error">พิกัดที่ได้รับไม่ถูกต้อง กรุณาลองตรวจสอบตำแหน่งอีกครั้ง</div>';
        if (opts.onUpdate) opts.onUpdate();
        return;
      }

      var rawDist = DE06.geo.distance(lat, lng, targetLat, targetLng);
      if (!Number.isFinite(rawDist)) {
        st.location = null;
        if (el) el.innerHTML = '<div class="checkin-status error">ไม่สามารถคำนวณระยะห่างได้ กรุณาติดต่อผู้ดูแลระบบ</div>';
        if (opts.onUpdate) opts.onUpdate();
        return;
      }

      var distance = Math.round(rawDist * 10) / 10;
      var accuracy = Number.isFinite(rawAcc) ? Math.round(rawAcc * 10) / 10 : null;
      var meterHtml = renderCheckinMeterHtml(distance, radius);

      if (rawDist > radius) {
        st.location = null;
        var outsideBy = Math.max(0.1, Math.round((rawDist - radius) * 10) / 10);
        if (el) {
          el.innerHTML = meterHtml + '<div class="checkin-status error">อยู่นอกพื้นที่เช็คชื่อ ห่างจากขอบเขต ' + escapeHtml(String(outsideBy)) + ' เมตร</div>';
        }
      } else {
        st.location = { lat: lat, lng: lng, accuracy: accuracy, distance: distance, fetchedAt: serverNowMs() };
        if (el) {
          el.innerHTML = meterHtml + '<div class="checkin-status ok">' + Icons.check + ' อยู่ในพื้นที่เช็คชื่อแล้ว</div>';
        }
      }
      if (opts.onUpdate) opts.onUpdate();
    },
    function(err) {
      if (identity !== currentStudentId) return;
      finishBtn();
      st.location = null;
      var el = document.getElementById(opts.statusId);
      var msg = 'ตรวจสอบตำแหน่งไม่สำเร็จ ลองใหม่อีกครั้ง';
      if (err && err.code === 1) msg = 'ไม่ได้รับสิทธิ์เข้าถึงตำแหน่ง กรุณาเปิดสิทธิ์ตำแหน่งแล้วลองใหม่';
      else if (err && err.code === 2) msg = 'หาตำแหน่งไม่ได้ กรุณาเปิดบริการตำแหน่งแล้วลองใหม่';
      else if (err && err.code === 3) msg = 'หมดเวลาค้นหาตำแหน่ง ลองตรวจสอบตำแหน่งอีกครั้ง';
      if (el) el.innerHTML = '<div class="checkin-status error">' + escapeHtml(msg) + '</div>';
      if (opts.onUpdate) opts.onUpdate();
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
  );
}

function locateForCheckin(actId) {
  var identity = currentStudentId;
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  if (!identity || !task) return;

  var box = document.getElementById('checkin-box-' + actId);
  if (isTimeGatedActivity(task) && !isServerTimeSynced()) {
    if (box) box.innerHTML = serverTimeErrorHtml('retryInitCheckin(' + DE06.arg(task.id) + ')');
    return;
  }

  var win = DE06.geo.window(task, serverNowMs());
  if (win !== 'open') {
    if (box) renderCheckinWindowNotice(box, task, win);
    return;
  }

  var st = getOrCreateCheckinState(actId, identity);
  if (st.locating || st.submitting) return;
  probeCurrentPosition(actId, task, st, {
    statusId: 'checkin-loc-status-' + actId,
    btnId: 'checkin-loc-btn-' + actId,
    msgId: 'checkin-submit-msg-' + actId,
    onUpdate: function() { updateCheckinSubmitState(actId); }
  });
}

async function handleCheckinPhotoSelect(actId, input) {
  var identity = currentStudentId;
  if (!identity || !input) return;
  var file = input.files && input.files[0];
  if (!file) return;

  var st = getOrCreateCheckinState(actId, identity);
  var photoGen = (st.photoGen = (st.photoGen || 0) + 1);
  var msgEl = document.getElementById('checkin-photo-msg-' + actId);
  var previewBox = document.getElementById('checkin-photo-preview-box-' + actId);
  var previewImg = document.getElementById('checkin-photo-preview-' + actId);

  var fileType = String(file.type || '').toLowerCase();
  var fileName = String(file.name || '');
  var allowedMime = /^image\/(jpeg|jpg|png|webp|heic|heif)$/.test(fileType);
  var allowedEmptyMimeExt = fileType === '' && /\.(jpe?g|png|webp|heic|heif)$/i.test(fileName);
  if (!allowedMime && !allowedEmptyMimeExt) {
    st.photo = null;
    input.value = '';
    if (previewBox) previewBox.style.display = 'none';
    if (msgEl) msgEl.innerHTML = '<div class="checkin-status error">รองรับเฉพาะไฟล์ JPEG, PNG, WebP หรือ HEIC</div>';
    updateCheckinSubmitState(actId);
    return;
  }

  if (file.size > 12 * 1024 * 1024) {
    st.photo = null;
    input.value = '';
    if (previewBox) previewBox.style.display = 'none';
    if (msgEl) msgEl.innerHTML = '<div class="checkin-status error">ขนาดไฟล์ต้องไม่เกิน 12 MB</div>';
    updateCheckinSubmitState(actId);
    return;
  }

  if (msgEl) msgEl.innerHTML = '<div class="checkin-status warn">กำลังเตรียมรูป...</div>';

  try {
    var compressed = await DE06.compress(file, 800, 0.7);
    if (identity !== currentStudentId || st !== checkinState[actId] || photoGen !== st.photoGen) return;
    st.photo = {
      dataUrl: compressed.dataUrl,
      width: compressed.width,
      height: compressed.height
    };
    previewImg = document.getElementById('checkin-photo-preview-' + actId);
    previewBox = document.getElementById('checkin-photo-preview-box-' + actId);
    msgEl = document.getElementById('checkin-photo-msg-' + actId);
    if (previewImg) {
      previewImg.src = compressed.dataUrl;
      previewImg.width = compressed.width;
      previewImg.height = compressed.height;
    }
    if (previewBox) previewBox.style.display = 'block';
    if (msgEl) msgEl.innerHTML = '<div class="checkin-status ok">' + Icons.check + ' แนบรูปแล้ว</div>';
    updateCheckinSubmitState(actId);
  } catch (err) {
    if (identity !== currentStudentId || st !== checkinState[actId] || photoGen !== st.photoGen) return;
    st.photo = null;
    input.value = '';
    previewBox = document.getElementById('checkin-photo-preview-box-' + actId);
    msgEl = document.getElementById('checkin-photo-msg-' + actId);
    if (previewBox) previewBox.style.display = 'none';
    if (msgEl) msgEl.innerHTML = '<div class="checkin-status error">ไม่สามารถอ่านไฟล์ภาพนี้ได้ หากเป็น HEIC กรุณาแปลงเป็น JPG แล้วลองใหม่</div>';
    updateCheckinSubmitState(actId);
  }
}

function clearCheckinPhoto(actId) {
  var st = checkinState[actId];
  if (st) {
    st.photoGen = (st.photoGen || 0) + 1;
    st.photo = null;
  }
  var fileInput = document.getElementById('checkin-file-' + actId);
  if (fileInput) fileInput.value = '';
  var previewImg = document.getElementById('checkin-photo-preview-' + actId);
  if (previewImg) previewImg.removeAttribute('src');
  var previewBox = document.getElementById('checkin-photo-preview-box-' + actId);
  if (previewBox) previewBox.style.display = 'none';
  var msgEl = document.getElementById('checkin-photo-msg-' + actId);
  if (msgEl) msgEl.innerHTML = '';
  updateCheckinSubmitState(actId);
}

function openCheckinPhotoLightbox(actId) {
  var st = checkinState[actId];
  if (st && st.photo && st.photo.dataUrl) {
    openLightbox(st.photo.dataUrl);
  }
}

async function submitCheckin(actId) {
  var identity = currentStudentId;
  var studentName = currentStudentName;
  if (!identity) return;

  var submitMsg = document.getElementById('checkin-submit-msg-' + actId);
  if (!navigator.onLine) {
    if (submitMsg) submitMsg.innerHTML = '<div class="checkin-status error">ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่</div>';
    return;
  }

  var lockKey = 'student:write:checkin:' + identity + ':' + actId;
  if (!DE06.lock(lockKey)) return;

  var st = getOrCreateCheckinState(actId, identity);
  var btn = document.getElementById('btn-checkin-submit-' + actId);

  try {
    var task = (allTasks || []).find(function(t) { return t.id === actId; });
    var box = document.getElementById('checkin-box-' + actId);
    if (!task) return;

    // Fresh server time sync right before submit (fail-closed)
    var timeOk = await ensureServerTimeForTask(task);
    if (identity !== currentStudentId) return;
    box = document.getElementById('checkin-box-' + actId);
    submitMsg = document.getElementById('checkin-submit-msg-' + actId);
    if (!timeOk) {
      if (submitMsg) submitMsg.innerHTML = '<div class="checkin-status error">ตรวจสอบเวลาจากเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่</div>';
      return;
    }

    var nowMs = serverNowMs();
    var win = DE06.geo.window(task, nowMs);
    if (win !== 'open') {
      if (box) renderCheckinWindowNotice(box, task, win);
      return;
    }

    var deviceLocked = await isCheckinDeviceLocked(actId, identity);
    if (identity !== currentStudentId) return;
    box = document.getElementById('checkin-box-' + actId);
    if (deviceLocked) {
      if (box) renderCheckinDeviceLocked(box);
      return;
    }

    if (!st.location || (nowMs - st.location.fetchedAt > CHECKIN_LOCATION_TTL_MS)) {
      st.location = null;
      var locStatusEl = document.getElementById('checkin-loc-status-' + actId);
      var expiredHtml = '<div class="checkin-status warn">ตำแหน่งหมดอายุ กรุณาตรวจสอบตำแหน่งใหม่</div>';
      if (locStatusEl) locStatusEl.innerHTML = expiredHtml;
      if (submitMsg) submitMsg.innerHTML = expiredHtml;
      updateCheckinSubmitState(actId);
      return;
    }

    if (!st.photo || !st.photo.dataUrl) {
      if (submitMsg) submitMsg.innerHTML = '<div class="checkin-status warn">กรุณาแนบรูปก่อนยืนยันเช็คชื่อ</div>';
      updateCheckinSubmitState(actId);
      return;
    }

    st.submitting = true;
    if (btn) setButtonLoading(btn, true, 'กำลังบันทึก...');
    if (submitMsg) submitMsg.innerHTML = '';

    var status = DE06.geo.status(task, nowMs);
    var deviceId = getCheckinDeviceId();
    var checkedAt = formatBangkokNow(nowMs);
    var serverTs = firebase.firestore.FieldValue.serverTimestamp();
    var recDocId = actId + '_' + identity;
    var devDocId = actId + '_' + deviceId;

    var record = {
      activityId: actId,
      activityTitle: task.title || '',
      studentId: identity,
      studentName: studentName || '',
      status: status,
      lat: st.location.lat,
      lng: st.location.lng,
      accuracy: Number.isFinite(st.location.accuracy) ? Math.round(st.location.accuracy * 10) / 10 : null,
      distance: Math.round(st.location.distance * 10) / 10,
      deviceId: deviceId,
      isManual: false,
      manualBy: '',
      checkedAt: checkedAt,
      timestamp: serverTs,
      formType: 'checkin'
    };

    var photo = {
      activityId: actId,
      studentId: identity,
      imageUrl: st.photo.dataUrl,
      imageWidth: st.photo.width,
      imageHeight: st.photo.height
    };

    var deviceDoc = {
      activityId: actId,
      studentId: identity,
      deviceId: deviceId,
      timestamp: serverTs
    };

    try {
      await db.runTransaction(async function(tx) {
        var recRef = db.collection('checkins').doc(recDocId);
        var devRef = db.collection('checkin_devices').doc(devDocId);
        var snaps = await Promise.all([tx.get(recRef), tx.get(devRef)]);
        if (identity !== currentStudentId) throw new Error('identity');
        if (snaps[0].exists) throw new Error('already');
        if (snaps[1].exists && snaps[1].data().studentId !== identity) throw new Error('device');
        tx.set(recRef, record);
        tx.set(db.collection('checkin_photos').doc(recDocId), photo);
        tx.set(devRef, deviceDoc);
      });
    } catch (txErr) {
      if (isPermissionError(txErr)) {
        var fallbackPhoto = {
          activityId: actId,
          ownerId: identity,
          imageUrl: st.photo.dataUrl,
          imageWidth: st.photo.width,
          imageHeight: st.photo.height,
          formType: 'checkin_photo'
        };
        var fallbackDeviceDoc = {
          activityId: actId,
          ownerId: identity,
          deviceId: deviceId,
          timestamp: serverTs,
          formType: 'checkin_device'
        };
        await db.runTransaction(async function(tx) {
          var recRef = db.collection('dynamic_submissions').doc(recDocId);
          var devRef = db.collection('dynamic_submissions').doc('checkin_device_' + devDocId);
          var snaps = await Promise.all([tx.get(recRef), tx.get(devRef)]);
          if (identity !== currentStudentId) throw new Error('identity');
          if (snaps[0].exists) throw new Error('already');
          if (snaps[1].exists && snaps[1].data().ownerId !== identity) throw new Error('device');
          tx.set(recRef, record);
          tx.set(db.collection('dynamic_submissions').doc('checkin_photo_' + recDocId), fallbackPhoto);
          tx.set(devRef, fallbackDeviceDoc);
        });
      } else {
        throw txErr;
      }
    }

    if (identity !== currentStudentId) return;

    syncRowToMasterSheet(
      task,
      identity,
      ['รหัสนักศึกษา', 'ชื่อ', 'สถานะ', 'เวลา', 'ระยะ ม.', 'ความแม่นยำ ม.', 'Lat', 'Lng', 'วิธีเช็คชื่อ'],
      [identity, studentName || '', status === 'late' ? 'มาสาย' : 'ตรงเวลา', checkedAt, record.distance, record.accuracy != null ? String(record.accuracy) : '', record.lat, record.lng, 'พื้นที่']
    );

    DE06.storage.setItem('de06_checkin_' + actId, identity);
    delete checkinState[actId];
    box = document.getElementById('checkin-box-' + actId);
    if (box) renderCheckinConfirmed(box, task, record);
  } catch (err) {
    if (identity !== currentStudentId) return;
    st.submitting = false;
    var currentBox = document.getElementById('checkin-box-' + actId);
    if (err && err.message === 'already') {
      var retryTask = (allTasks || []).find(function(t) { return t.id === actId; });
      if (retryTask) initCheckinSection(retryTask);
      return;
    }
    if (err && err.message === 'device') {
      if (currentBox) renderCheckinDeviceLocked(currentBox);
      return;
    }
    if (err && err.message === 'identity') return;

    var errMsgEl = document.getElementById('checkin-submit-msg-' + actId);
    var submitErrText = isPermissionError(err)
      ? 'ไม่มีสิทธิ์บันทึกเช็คชื่อ กรุณาติดต่อผู้ดูแลระบบ'
      : 'เช็คชื่อไม่สำเร็จ กรุณาลองใหม่';
    if (errMsgEl) errMsgEl.innerHTML = '<div class="checkin-status error">' + escapeHtml(submitErrText) + '</div>';
    btn = document.getElementById('btn-checkin-submit-' + actId);
    if (btn) setButtonLoading(btn, false, undefined, Icons.check + '<span>ยืนยันเช็คชื่อ</span>');
    updateCheckinSubmitState(actId);
  } finally {
    DE06.unlock(lockKey);
  }
}

document.addEventListener('keydown', function(event) {
  if ((event.key === 'Enter' || event.key === ' ') && event.target && event.target.classList && event.target.classList.contains('checkin-upload-label')) {
    event.preventDefault();
    event.target.click();
  }
});

// =============================================
//  Registration + Check-in Section
// =============================================
function getRegBounds(task) {
  var startNum = Number(task && task.regStartNum);
  var endNum = Number(task && task.regEndNum);
  if (!Number.isInteger(startNum) || startNum < 0) startNum = 1;
  if (!Number.isInteger(endNum) || endNum < startNum) endNum = startNum + 99;
  return { startNum: startNum, endNum: endNum, total: endNum - startNum + 1 };
}

function getOrCreateRegState(actId, identity) {
  var st = regState[actId];
  if (!st || st.studentId !== identity) {
    st = { studentId: identity, location: null, locating: false, submitting: false };
    regState[actId] = st;
  }
  return st;
}

function renderRegistrationSectionBody(task, coverImgHtml) {
  var bounds = getRegBounds(task);
  var startCode = DE06.registration.formatCode(task, bounds.startNum);
  var endCode = DE06.registration.formatCode(task, bounds.endNum);
  var regOpenText = formatCheckinScheduleTime(task.regStart);
  var regCloseText = formatCheckinScheduleTime(task.regEnd || task.endDate);
  var ciOpenText = formatCheckinScheduleTime(task.regCheckinStart);
  var ciCloseText = formatCheckinScheduleTime(task.regCheckinEnd);

  var metaRows = [
    '<div class="checkin-meta-row"><span class="checkin-meta-label">' + Icons.ticket + ' ช่วงเลขลงทะเบียน</span><span class="checkin-meta-value">' + escapeHtml(startCode + ' - ' + endCode) + '</span></div>'
  ];
  if (regOpenText) metaRows.push('<div class="checkin-meta-row"><span class="checkin-meta-label">' + Icons.clock + ' เปิดลงทะเบียน</span><span class="checkin-meta-value">' + escapeHtml(regOpenText) + '</span></div>');
  if (regCloseText) metaRows.push('<div class="checkin-meta-row"><span class="checkin-meta-label">' + Icons.calendar + ' ปิดลงทะเบียน</span><span class="checkin-meta-value">' + escapeHtml(regCloseText) + '</span></div>');
  if (task.regCheckinEnabled) {
    if (ciOpenText) metaRows.push('<div class="checkin-meta-row"><span class="checkin-meta-label">' + Icons.clock + ' เริ่มเช็คอิน</span><span class="checkin-meta-value">' + escapeHtml(ciOpenText) + '</span></div>');
    if (ciCloseText) metaRows.push('<div class="checkin-meta-row"><span class="checkin-meta-label">' + Icons.calendar + ' ปิดเช็คอิน</span><span class="checkin-meta-value">' + escapeHtml(ciCloseText) + '</span></div>');
    if (task.regCheckinRequireGeo && task.checkinPlaceName) {
      metaRows.push('<div class="checkin-meta-row"><span class="checkin-meta-label">' + Icons.mapPin + ' สถานที่เช็คอิน</span><span class="checkin-meta-value">' + escapeHtml(stripEmojis(task.checkinPlaceName)) + '</span></div>');
    }
  }

  return '<div class="responsive-two-col">' +
    '<div>' +
      coverImgHtml +
      '<h2 class="checkin-title">' + escapeHtml(stripEmojis(task.title)) + '</h2>' +
      (task.desc ? '<p class="checkin-desc">' + escapeHtml(stripEmojis(task.desc)) + '</p>' : '') +
      '<div class="checkin-meta-card">' + metaRows.join('') + '</div>' +
    '</div>' +
    '<div>' +
      '<div id="reg-box-' + escapeHtml(task.id) + '" class="checkin-box" aria-live="polite" aria-busy="true">' +
        checkinSkeletonHtml() +
      '</div>' +
    '</div>' +
  '</div>';
}

function retryInitRegistration(actId) {
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  if (task) initRegistrationSection(task);
}

function regLocalCacheKey(actId, identity) {
  return 'de06_reg_pass_' + String(actId || '') + '_' + String(identity || '');
}

function saveRegLocalCache(actId, identity, record) {
  try {
    if (!actId || !identity || !record) return;
    localStorage.setItem(regLocalCacheKey(actId, identity), JSON.stringify(record));
  } catch (e) {}
}

function loadRegLocalCache(actId, identity) {
  try {
    if (!actId || !identity) return null;
    var raw = localStorage.getItem(regLocalCacheKey(actId, identity));
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function clearRegLocalCache(actId, identity) {
  try {
    if (!actId || !identity) return;
    localStorage.removeItem(regLocalCacheKey(actId, identity));
  } catch (e) {}
}

async function readRegDocFresh(docId) {
  try {
    return await db.collection('dynamic_submissions').doc(docId).get({ source: 'server' });
  } catch (serverErr) {
    if (typeof canFetchFirestoreRest === 'function' && canFetchFirestoreRest() && typeof decodeFirestoreDoc === 'function') {
      try {
        var url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(db.app.options.projectId) + '/databases/(default)/documents/dynamic_submissions/' + encodeURIComponent(docId);
        var res = await fetch(url, { cache: 'no-store' });
        if (res.status === 404) return { exists: false, data: function() { return undefined; } };
        if (res.ok) {
          var decoded = decodeFirestoreDoc(await res.json());
          return { exists: true, data: function() { return decoded; } };
        }
      } catch (restErr) {}
    }
    return await db.collection('dynamic_submissions').doc(docId).get();
  }
}

async function initRegistrationSection(task) {
  if (!task || !currentStudentId) return;
  var identity = currentStudentId;
  var gen = ++regRequestGen;
  var box = document.getElementById('reg-box-' + task.id);
  if (!box) return;

  box.setAttribute('aria-busy', 'true');
  box.innerHTML = checkinSkeletonHtml();

  return DE06.request('student:reg:' + identity + ':' + task.id, async function() {
    try {
      if (typeof DE06 !== 'undefined' && DE06.time && typeof DE06.time.ready === 'function') {
        await DE06.time.ready();
      }
      if (identity !== currentStudentId || gen !== regRequestGen) return;

      box = document.getElementById('reg-box-' + task.id);
      if (!box) return;

      if (!isServerTimeSynced()) {
        box.setAttribute('aria-busy', 'false');
        box.innerHTML = serverTimeErrorHtml('retryInitRegistration(' + DE06.arg(task.id) + ')');
        return;
      }

      var regId = 'reg_' + task.id + '_' + identity;
      var cntId = 'reg_counter_' + task.id;
      var snaps = await Promise.all([
        readRegDocFresh(regId),
        readRegDocFresh(cntId)
      ]);
      if (identity !== currentStudentId || gen !== regRequestGen) return;

      box = document.getElementById('reg-box-' + task.id);
      if (!box) return;
      box.setAttribute('aria-busy', 'false');

      if (snaps[0] && snaps[0].exists) {
        var regRec = snaps[0].data() || {};
        saveRegLocalCache(task.id, identity, regRec);
        renderRegistrationPass(box, task, regRec);
        return;
      }
      var fromCache = !!(snaps[0] && snaps[0].metadata && snaps[0].metadata.fromCache);
      if (fromCache) {
        var cachedPass = loadRegLocalCache(task.id, identity);
        if (cachedPass) {
          renderRegistrationPass(box, task, cachedPass);
          return;
        }
      } else {
        clearRegLocalCache(task.id, identity);
      }

      var bounds = getRegBounds(task);
      var cntData = snaps[1] && snaps[1].exists ? (snaps[1].data() || {}) : {};
      var nextNum = Number.isFinite(Number(cntData.nextNumber)) ? Math.max(bounds.startNum, Number(cntData.nextNumber)) : bounds.startNum;
      var remaining = Math.max(0, bounds.endNum - nextNum + 1);
      var win = DE06.registration.regWindow(task, serverNowMs());

      var seatRow = '<div class="reg-seat-row"><span>สิทธิ์คงเหลือ</span><span class="reg-seat-val">' +
        (remaining > 0 ? ('เหลือ ' + remaining.toLocaleString('th-TH') + ' จาก ' + bounds.total.toLocaleString('th-TH') + ' ที่นั่ง') : 'ที่นั่งเต็มแล้ว') +
      '</span></div>';

      if (win === 'before') {
        var openStr = formatCheckinScheduleTime(task.regStart);
        box.innerHTML = seatRow + '<div class="checkin-status warn">' +
          '<strong>ยังไม่ถึงเวลาเปิดรับลงทะเบียน</strong>' +
          '<p>' + (openStr ? 'เปิดลงทะเบียนเวลา ' + escapeHtml(openStr) : 'กรุณารอจนถึงเวลาเปิดลงทะเบียน') + '</p>' +
          '<button type="button" class="ui-btn ui-btn-secondary ui-btn-block checkin-retry-btn" onclick="retryInitRegistration(' + DE06.arg(task.id) + ')">' + Icons.refresh + '<span>ตรวจสอบเวลาอีกครั้ง</span></button>' +
        '</div>';
        return;
      }

      if (win === 'closed') {
        box.innerHTML = seatRow + '<div class="checkin-status error"><strong>ปิดรับลงทะเบียนแล้ว</strong></div>';
        return;
      }

      if (remaining <= 0) {
        box.innerHTML = seatRow + '<div class="checkin-status error"><strong>ที่นั่งเต็มแล้ว</strong></div>';
        return;
      }

      var id = escapeHtml(task.id);
      box.innerHTML = seatRow +
        '<button type="button" id="btn-reg-submit-' + id + '" class="ui-btn ui-btn-success ui-btn-block" onclick="submitRegistration(' + DE06.arg(task.id) + ')">' +
          Icons.ticket + '<span>ลงทะเบียนรับหมายเลข</span>' +
        '</button>' +
        '<div id="reg-msg-' + id + '" class="checkin-feedback" aria-live="polite"></div>';
    } catch (err) {
      if (identity !== currentStudentId || gen !== regRequestGen) return;
      box = document.getElementById('reg-box-' + task.id);
      if (!box) return;
      box.setAttribute('aria-busy', 'false');
      box.innerHTML = '<div class="checkin-status error">' +
        '<strong>โหลดข้อมูลลงทะเบียนไม่สำเร็จ</strong>' +
        '<p>ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่</p>' +
        '<button type="button" class="ui-btn ui-btn-secondary ui-btn-block checkin-retry-btn" onclick="retryInitRegistration(' + DE06.arg(task.id) + ')">' + Icons.refresh + '<span>ลองใหม่</span></button>' +
      '</div>';
    }
  });
}

function renderRegistrationPass(box, task, rec) {
  var id = escapeHtml(task.id);
  var codeText = rec.regCode || DE06.registration.formatCode(task, rec.regNumber) || String(rec.regNumber || '-');
  var groupBadgeHtml = '';
  if (rec.regGroup && (rec.regGroup.name || rec.regGroup.shape) && task.regGroupDisplay !== 'hidden') {
    var grpDisp = ['both', 'icon', 'text'].includes(task.regGroupDisplay) ? task.regGroupDisplay : 'both';
    var grpNameText = stripEmojis(rec.regGroup.name || '').trim();
    var showIcon = grpDisp !== 'text';
    var showText = grpDisp !== 'icon' && !!grpNameText;
    if (showIcon || showText) {
      var ariaAttr = showIcon && !showText ? ' aria-label="' + escapeHtml(DE06.registration.groupLabel(rec.regGroup)) + '"' : '';
      var styleAttr = showIcon ? ' style="border-color:' + escapeHtml(rec.regGroup.color || '#133e87') + ';"' : '';
      groupBadgeHtml = '<div class="reg-group-badge"' + styleAttr + ariaAttr + '>' +
        (showIcon ? DE06.registration.groupIcon(rec.regGroup, showText ? 28 : 36) : '') +
        (showText ? '<span>' + escapeHtml(grpNameText) + '</span>' : '') +
      '</div>';
    }
  }
  var passHtml =
    '<div class="reg-pass-card">' +
      '<div class="reg-pass-label">หมายเลขลงทะเบียนของคุณ</div>' +
      '<div class="reg-code-display">' + escapeHtml(codeText) + '</div>' +
      groupBadgeHtml +
      '<div class="checkin-confirmed-grid">' +
        '<div class="checkin-confirmed-item"><span class="checkin-meta-label">ผู้ลงทะเบียน</span><span class="checkin-meta-value">' + escapeHtml(stripEmojis(rec.studentName || currentStudentName || '-')) + '</span></div>' +
        '<div class="checkin-confirmed-item"><span class="checkin-meta-label">รหัสนักศึกษา</span><span class="checkin-meta-value">' + escapeHtml(rec.studentId || currentStudentId || '-') + '</span></div>' +
        '<div class="checkin-confirmed-item"><span class="checkin-meta-label">เวลาลงทะเบียน</span><span class="checkin-meta-value">' + escapeHtml(rec.registeredAt || '-') + '</span></div>' +
      '</div>' +
    '</div>';

  var checkinHtml = '';
  if (task.regCheckinEnabled) {
    if (rec.checkedIn) {
      checkinHtml = '<div class="reg-checkin-box">' +
        '<div class="checkin-status ok">' +
          '<div class="checkin-confirmed-head">' +
            '<span class="checkin-confirmed-title">' + Icons.check + ' เช็คอินเข้าร่วมงานแล้ว</span>' +
            '<span class="checkin-badge-ontime">' + (rec.checkedInBy && rec.checkedInBy !== 'self' ? 'แอดมินเช็คอินให้' : 'เช็คอินแล้ว') + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="checkin-confirmed-grid" style="margin-top:0.5rem;">' +
          '<div class="checkin-confirmed-item"><span class="checkin-meta-label">เวลาเช็คอิน</span><span class="checkin-meta-value">' + escapeHtml(rec.checkedInAt || '-') + '</span></div>' +
        '</div>' +
      '</div>';
    } else {
      var ciWin = DE06.registration.checkinWindow(task, serverNowMs());
      if (ciWin === 'before') {
        var ciOpenStr = formatCheckinScheduleTime(task.regCheckinStart);
        checkinHtml = '<div class="reg-checkin-box"><div class="checkin-status warn">' +
          '<strong>ยังไม่ถึงเวลาเปิดเช็คอิน</strong>' +
          '<p>' + (ciOpenStr ? 'เปิดเช็คอินเวลา ' + escapeHtml(ciOpenStr) : 'กรุณารอจนถึงเวลาเปิดเช็คอิน') + '</p>' +
          '<button type="button" class="ui-btn ui-btn-secondary ui-btn-block checkin-retry-btn" onclick="retryInitRegistration(' + DE06.arg(task.id) + ')">' + Icons.refresh + '<span>ตรวจสอบเวลาอีกครั้ง</span></button>' +
        '</div></div>';
      } else if (ciWin === 'closed') {
        checkinHtml = '<div class="reg-checkin-box"><div class="checkin-status error">' +
          '<strong>หมดเวลาเช็คอินแล้ว</strong>' +
        '</div></div>';
      } else if (ciWin === 'open') {
        var st = getOrCreateRegState(task.id, currentStudentId);
        var hasFreshLoc = !!(st.location && (serverNowMs() - st.location.fetchedAt <= CHECKIN_LOCATION_TTL_MS));
        if (!hasFreshLoc) st.location = null;
        var radius = Number(task.checkinRadius) || 100;
        var geoPart = '';
        if (task.regCheckinRequireGeo) {
          var locHtml = hasFreshLoc
            ? renderCheckinMeterHtml(st.location.distance, radius) + '<div class="checkin-status ok">' + Icons.check + ' อยู่ในพื้นที่เช็คชื่อแล้ว</div>'
            : '';
          geoPart =
            '<button type="button" id="reg-loc-btn-' + id + '" class="ui-btn ui-btn-primary ui-btn-block checkin-action-btn" style="margin-bottom:0.5rem;" onclick="locateForRegistrationCheckin(' + DE06.arg(task.id) + ')">' +
              Icons.mapPin + '<span>' + (hasFreshLoc ? 'ตรวจสอบตำแหน่งอีกครั้ง' : 'ตรวจสอบตำแหน่ง') + '</span>' +
            '</button>' +
            '<div id="reg-loc-status-' + id + '" class="checkin-feedback" aria-live="polite">' + locHtml + '</div>';
        }
        var disableSubmit = task.regCheckinRequireGeo && !hasFreshLoc;
        checkinHtml = '<div class="reg-checkin-box">' +
          geoPart +
          '<button type="button" id="btn-reg-checkin-' + id + '" class="ui-btn ui-btn-success ui-btn-block" style="margin-top:0.25rem;" onclick="submitRegistrationCheckin(' + DE06.arg(task.id) + ')"' + (disableSubmit ? ' disabled' : '') + '>' +
            Icons.check + '<span>เช็คอินเข้าร่วมงาน</span>' +
          '</button>' +
          '<div id="reg-checkin-msg-' + id + '" class="checkin-feedback" aria-live="polite"></div>' +
        '</div>';
      }
    }
  }

  box.innerHTML = passHtml + checkinHtml;
}

function updateRegCheckinSubmitState(actId) {
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  var btn = document.getElementById('btn-reg-checkin-' + actId);
  var st = regState[actId];
  if (!btn || !task) return;
  var locValid = !task.regCheckinRequireGeo || !!(st && st.studentId === currentStudentId && st.location && (serverNowMs() - st.location.fetchedAt <= CHECKIN_LOCATION_TTL_MS));
  btn.disabled = !(locValid && (!st || (!st.locating && !st.submitting)));
}

function locateForRegistrationCheckin(actId) {
  var identity = currentStudentId;
  var task = (allTasks || []).find(function(t) { return t.id === actId; });
  if (!identity || !task) return;
  if (!isServerTimeSynced()) {
    var box = document.getElementById('reg-box-' + actId);
    if (box) box.innerHTML = serverTimeErrorHtml('retryInitRegistration(' + DE06.arg(task.id) + ')');
    return;
  }
  var st = getOrCreateRegState(actId, identity);
  if (st.locating || st.submitting) return;
  probeCurrentPosition(actId, task, st, {
    statusId: 'reg-loc-status-' + actId,
    btnId: 'reg-loc-btn-' + actId,
    msgId: 'reg-checkin-msg-' + actId,
    onUpdate: function() { updateRegCheckinSubmitState(actId); }
  });
}

async function submitRegistration(actId) {
  var identity = currentStudentId;
  var studentName = currentStudentName;
  if (!identity) return;

  var msgEl = document.getElementById('reg-msg-' + actId);
  if (!navigator.onLine) {
    if (msgEl) msgEl.innerHTML = '<div class="checkin-status error">ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่</div>';
    return;
  }

  var lockKey = 'student:write:reg:' + identity + ':' + actId;
  if (!DE06.lock(lockKey)) return;
  var btn = document.getElementById('btn-reg-submit-' + actId);

  try {
    var task = (allTasks || []).find(function(t) { return t.id === actId; });
    if (!task) return;
    if (btn) setButtonLoading(btn, true, 'กำลังลงทะเบียน...');
    if (msgEl) msgEl.innerHTML = '';

    var timeOk = await ensureServerTimeForTask(task);
    if (identity !== currentStudentId) return;
    var box = document.getElementById('reg-box-' + actId);
    if (!timeOk) {
      if (box) box.innerHTML = serverTimeErrorHtml('retryInitRegistration(' + DE06.arg(task.id) + ')');
      return;
    }
    if (DE06.registration.regWindow(task, serverNowMs()) !== 'open') {
      initRegistrationSection(task);
      return;
    }

    var bounds = getRegBounds(task);
    var nowMs = serverNowMs();
    var registeredAt = formatBangkokNow(nowMs);
    var serverTs = firebase.firestore.FieldValue.serverTimestamp();
    var regDocId = 'reg_' + actId + '_' + identity;
    var cntDocId = 'reg_counter_' + actId;
    var createdRecord = null;

    await db.runTransaction(async function(tx) {
      var regRef = db.collection('dynamic_submissions').doc(regDocId);
      var cntRef = db.collection('dynamic_submissions').doc(cntDocId);
      var snaps = await Promise.all([tx.get(regRef), tx.get(cntRef)]);
      if (identity !== currentStudentId) throw new Error('identity');
      if (snaps[0].exists) throw new Error('already_registered');
      var cntData = snaps[1].exists ? (snaps[1].data() || {}) : {};
      var assignedNum = Math.max(bounds.startNum, Number.isFinite(Number(cntData.nextNumber)) ? Number(cntData.nextNumber) : bounds.startNum);
      if (assignedNum > bounds.endNum) throw new Error('full');
      var regCode = DE06.registration.formatCode(task, assignedNum);
      var nextCount = (Number.isFinite(Number(cntData.count)) ? Number(cntData.count) : 0) + 1;
      var assignedGroupRes = DE06.registration.assignGroup(task, assignedNum, identity, cntData.groupCounts);
      var assignedGroup = assignedGroupRes ? assignedGroupRes.group : null;
      var nextGroupCounts = Object.assign({}, cntData.groupCounts || {});
      if (assignedGroupRes) {
        var gk = String(assignedGroupRes.index);
        nextGroupCounts[gk] = (Number.isFinite(Number(nextGroupCounts[gk])) ? Number(nextGroupCounts[gk]) : 0) + 1;
      }

      createdRecord = {
        activityId: actId,
        activityTitle: task.title || '',
        studentId: identity,
        studentName: studentName || '',
        formType: 'registration',
        regNumber: assignedNum,
        regCode: regCode,
        regGroup: assignedGroup,
        registeredAt: registeredAt,
        timestamp: serverTs,
        checkedIn: false,
        checkedInAt: '',
        checkedInBy: '',
        checkinLat: null,
        checkinLng: null,
        checkinDistance: null
      };

      tx.set(regRef, createdRecord);
      tx.set(cntRef, {
        activityId: actId,
        formType: 'reg_counter',
        nextNumber: assignedNum + 1,
        count: nextCount,
        groupCounts: nextGroupCounts,
        updatedAt: serverTs
      }, { merge: true });
    });

    if (identity !== currentStudentId || !createdRecord) return;
    saveRegLocalCache(actId, identity, createdRecord);
    DE06.invalidate('student:reg:' + identity + ':' + actId);
    syncRowToMasterSheet(
      task,
      createdRecord.regCode,
      ['เลขลงทะเบียน', 'รหัสนักศึกษา', 'ชื่อ', 'เวลาลงทะเบียน', 'สถานะเช็คอิน', 'เวลาเช็คอิน', 'วิธีเช็คอิน', 'กลุ่ม'],
      [createdRecord.regCode, identity, studentName || '', registeredAt, 'ยังไม่เช็คอิน', '', '', createdRecord.regGroup ? DE06.registration.groupLabel(createdRecord.regGroup) : '']
    );
    box = document.getElementById('reg-box-' + actId);
    if (box) renderRegistrationPass(box, task, createdRecord);
  } catch (err) {
    if (identity !== currentStudentId) return;
    if (err && (err.message === 'already_registered' || err.message === 'full')) {
      DE06.invalidate('student:reg:' + identity + ':' + actId);
      var retryTask = (allTasks || []).find(function(t) { return t.id === actId; });
      if (retryTask) initRegistrationSection(retryTask);
      return;
    }
    if (err && err.message === 'identity') return;
    var errEl = document.getElementById('reg-msg-' + actId);
    if (errEl) errEl.innerHTML = '<div class="checkin-status error">ลงทะเบียนไม่สำเร็จ กรุณาลองใหม่</div>';
    btn = document.getElementById('btn-reg-submit-' + actId);
    if (btn) setButtonLoading(btn, false, undefined, Icons.ticket + '<span>ลงทะเบียนรับหมายเลข</span>');
  } finally {
    DE06.unlock(lockKey);
  }
}

async function submitRegistrationCheckin(actId) {
  var identity = currentStudentId;
  if (!identity) return;

  var msgEl = document.getElementById('reg-checkin-msg-' + actId);
  if (!navigator.onLine) {
    if (msgEl) msgEl.innerHTML = '<div class="checkin-status error">ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่</div>';
    return;
  }

  var lockKey = 'student:write:regcheckin:' + identity + ':' + actId;
  if (!DE06.lock(lockKey)) return;
  var st = getOrCreateRegState(actId, identity);
  var btn = document.getElementById('btn-reg-checkin-' + actId);

  try {
    var task = (allTasks || []).find(function(t) { return t.id === actId; });
    if (!task) return;
    st.submitting = true;
    if (btn) setButtonLoading(btn, true, 'กำลังเช็คอิน...');
    if (msgEl) msgEl.innerHTML = '';

    var timeOk = await ensureServerTimeForTask(task);
    if (identity !== currentStudentId) return;
    var box = document.getElementById('reg-box-' + actId);
    if (!timeOk) {
      if (box) box.innerHTML = serverTimeErrorHtml('retryInitRegistration(' + DE06.arg(task.id) + ')');
      return;
    }
    if (DE06.registration.checkinWindow(task, serverNowMs()) !== 'open') {
      initRegistrationSection(task);
      return;
    }

    if (task.regCheckinRequireGeo && (!st.location || (serverNowMs() - st.location.fetchedAt > CHECKIN_LOCATION_TTL_MS))) {
      st.location = null;
      var locEl = document.getElementById('reg-loc-status-' + actId);
      var expiredHtml = '<div class="checkin-status warn">ตำแหน่งหมดอายุ กรุณาตรวจสอบตำแหน่งใหม่</div>';
      if (locEl) locEl.innerHTML = expiredHtml;
      if (msgEl) msgEl.innerHTML = expiredHtml;
      updateRegCheckinSubmitState(actId);
      return;
    }

    var nowMs = serverNowMs();
    var checkedInAt = formatBangkokNow(nowMs);
    var regDocId = 'reg_' + actId + '_' + identity;
    var updatedRecord = null;

    await db.runTransaction(async function(tx) {
      var regRef = db.collection('dynamic_submissions').doc(regDocId);
      var snap = await tx.get(regRef);
      if (identity !== currentStudentId) throw new Error('identity');
      if (!snap.exists) throw new Error('not_registered');
      var prev = snap.data() || {};
      if (prev.checkedIn) throw new Error('already_checked_in');
      var patch = {
        checkedIn: true,
        checkedInAt: checkedInAt,
        checkedInBy: 'self',
        checkinLat: task.regCheckinRequireGeo && st.location ? st.location.lat : null,
        checkinLng: task.regCheckinRequireGeo && st.location ? st.location.lng : null,
        checkinDistance: task.regCheckinRequireGeo && st.location ? st.location.distance : null
      };
      tx.set(regRef, patch, { merge: true });
      updatedRecord = Object.assign({}, prev, patch);
    });

    if (identity !== currentStudentId || !updatedRecord) return;
    saveRegLocalCache(actId, identity, updatedRecord);
    delete regState[actId];
    DE06.invalidate('student:reg:' + identity + ':' + actId);
    syncRowToMasterSheet(
      task,
      updatedRecord.regCode || String(updatedRecord.regNumber || identity),
      ['เลขลงทะเบียน', 'รหัสนักศึกษา', 'ชื่อ', 'เวลาลงทะเบียน', 'สถานะเช็คอิน', 'เวลาเช็คอิน', 'วิธีเช็คอิน', 'กลุ่ม'],
      [updatedRecord.regCode || '', identity, updatedRecord.studentName || currentStudentName || '', updatedRecord.registeredAt || '', 'เช็คอินแล้ว', checkedInAt, 'ตนเอง', updatedRecord.regGroup ? DE06.registration.groupLabel(updatedRecord.regGroup) : '']
    );
    box = document.getElementById('reg-box-' + actId);
    if (box) renderRegistrationPass(box, task, updatedRecord);
  } catch (err) {
    if (identity !== currentStudentId) return;
    st.submitting = false;
    if (err && (err.message === 'already_checked_in' || err.message === 'not_registered')) {
      DE06.invalidate('student:reg:' + identity + ':' + actId);
      var retryTask = (allTasks || []).find(function(t) { return t.id === actId; });
      if (retryTask) initRegistrationSection(retryTask);
      return;
    }
    if (err && err.message === 'identity') return;
    var errEl = document.getElementById('reg-checkin-msg-' + actId);
    if (errEl) errEl.innerHTML = '<div class="checkin-status error">เช็คอินไม่สำเร็จ กรุณาลองใหม่</div>';
    btn = document.getElementById('btn-reg-checkin-' + actId);
    if (btn) setButtonLoading(btn, false, undefined, Icons.check + '<span>เช็คอินเข้าร่วมงาน</span>');
    updateRegCheckinSubmitState(actId);
  } finally {
    st.submitting = false;
    DE06.unlock(lockKey);
  }
}

function getCurrentActivityId() {
  if (activeActivityId) return String(activeActivityId).trim();
  var task = resolveCurrentActivityTask();
  if (task && task.id) return String(task.id).trim();
  try {
    var params = new URLSearchParams(location.search || '');
    return String(params.get('id') || params.get('activity') || params.get('form') || '').trim();
  } catch (e) {
    return '';
  }
}

function getActivityShareUrl(actId) {
  var base = (typeof location !== 'undefined' && location.origin && location.origin !== 'null')
    ? (location.origin + location.pathname.replace(/[^/]*$/, ''))
    : 'https://de06.space/';
  var ref = String(actId || '').trim();
  var task = null;
  if (ref && typeof DE06 !== 'undefined' && DE06.shortLink && typeof DE06.shortLink.resolve === 'function') {
    task = DE06.shortLink.resolve(allTasks, ref);
  } else if (ref) {
    task = (allTasks || []).find(function(t) { return t.id === ref; }) || null;
  }
  if (!task) task = resolveCurrentActivityTask();
  if (task && typeof DE06 !== 'undefined' && DE06.shortLink && typeof DE06.shortLink.buildUrl === 'function') {
    return DE06.shortLink.buildUrl(task, base);
  }
  if (!ref && activeActivityShortParam) {
    return base + '?a=' + encodeURIComponent(activeActivityShortParam);
  }
  if (!ref) return '';
  if (typeof DE06 !== 'undefined' && DE06.shortLink && typeof DE06.shortLink.buildUrl === 'function') {
    return DE06.shortLink.buildUrl(ref, base);
  }
  return base + 'activity.html?id=' + encodeURIComponent(ref);
}

async function shareCurrentActivityLink(btn) {
  var task = resolveCurrentActivityTask();
  var actId = (task && task.id) || getCurrentActivityId();
  var url = getActivityShareUrl(actId);
  if (!url) return;
  if (!task && actId) task = (allTasks || []).find(function(t) { return t.id === actId; });
  var title = (task && stripEmojis(task.title || '').trim()) || 'DIGITAL ENTREPRENEUR';
  var defaultHtml = Icons.share + '<span>แชร์ลิงก์</span>';

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: title, url: url });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  var copied = false;
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch (e) {}
  }
  if (!copied && typeof document !== 'undefined') {
    try {
      var ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(0, url.length);
      copied = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) {}
  }

  if (copied && btn) {
    if (typeof setButtonFeedback === 'function') {
      setButtonFeedback(btn, 'success', 'คัดลอกลิงก์แล้ว', defaultHtml, 2200);
    } else {
      btn.innerHTML = Icons.check + '<span>คัดลอกลิงก์แล้ว</span>';
      clearTimeout(btn._shareTimer);
      btn._shareTimer = setTimeout(function() { btn.innerHTML = defaultHtml; }, 2200);
    }
  } else if (!copied && typeof prompt === 'function') {
    prompt('คัดลอกลิงก์กิจกรรม', url);
  }
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('pageshow', function(e) {
    if (!e || !e.persisted || !currentStudentId) return;
    var task = resolveCurrentActivityTask();
    if (task && task.type === 'registration') {
      DE06.invalidate('student:reg:' + currentStudentId + ':' + task.id);
      initRegistrationSection(task);
    }
  });
}

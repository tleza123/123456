// =============================================
//  Student Usage History Page
// =============================================
var usageHistory = { request: 0, rows: [], visible: 20 };

function historyText(value) {
  return escapeHtml(stripEmojis(value == null ? '' : String(value)));
}

function historyDate(value) {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value === 'object' && typeof value.seconds === 'number') return value.seconds * 1000;
  if (typeof value === 'string') {
    var thai = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\s,]+(?:เวลา\s*)?(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (thai) {
      var year = Number(thai[3]);
      if (year > 2400) year -= 543;
      return Date.parse(year + '-' + thai[2].padStart(2, '0') + '-' + thai[1].padStart(2, '0') + 'T' + (thai[4] || '00').padStart(2, '0') + ':' + (thai[5] || '00') + ':' + (thai[6] || '00') + '+07:00') || 0;
    }
  }
  return new Date(value).getTime() || 0;
}

function historyTime(value) {
  var time = historyDate(value);
  return time ? new Date(time).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' }) + ' น.' : 'ไม่ระบุวันเวลา';
}

function historyUrl(value) {
  if (typeof value !== 'string') return '';
  var trimmed = value.trim();
  if (/^data:image\/(?:jpe?g|png|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(trimmed)) return trimmed.replace(/\s+/g, '');
  try { var url = new URL(trimmed); return url.protocol === 'https:' ? url.href : ''; } catch (e) { return ''; }
}

function historyImageUrl(value, allowAnyHttps) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    value = value.imageUrl || value.dataUrl || value.url || '';
  }
  if (typeof value !== 'string') return '';
  var safe = historyUrl(value);
  if (!safe) return '';
  if (safe.indexOf('data:image/') === 0) return safe;
  if (allowAnyHttps) return safe;
  if (/\.(?:jpe?g|png|webp|gif)(?:[?#]|$)/i.test(safe)) return safe;
  if (/^https:\/\/(?:lh3\.googleusercontent\.com\/|firebasestorage\.googleapis\.com\/|storage\.googleapis\.com\/|drive\.google\.com\/(?:uc|thumbnail)\b)/i.test(safe)) return safe;
  return '';
}

function historyImageTag(src, alt) {
  return '<img loading="lazy" decoding="async" src="' + escapeHtml(src) + '" alt="' + escapeHtml(alt || 'รูปภาพที่แนบ') + '" role="button" tabindex="0" onclick="if(typeof openLightbox===\'function\') openLightbox(this.src)">';
}

function historyAnswerHtml(question, rawValue, isImageQuestion) {
  var items = Array.isArray(rawValue) ? rawValue : [rawValue];
  var imgTags = [];
  var textParts = [];
  items.forEach(function(item) {
    var img = historyImageUrl(item, isImageQuestion);
    if (img) imgTags.push(historyImageTag(img, 'รูปภาพประกอบ: ' + (question || 'คำตอบ')));
    else if (item !== undefined && item !== null && item !== '') textParts.push(typeof item === 'object' ? JSON.stringify(item) : String(item));
  });
  var out = '<div class="history-answer"><p>' + historyText(question) + '</p>';
  if (textParts.length) out += '<p>คำตอบ: ' + historyText(textParts.join(', ')) + '</p>';
  if (imgTags.length) out += imgTags.join('');
  if (!textParts.length && !imgTags.length) out += '<p>คำตอบ: ' + historyText(rawValue) + '</p>';
  return out + '</div>';
}

function historyAttachment(slip, index, fallbackTime) {
  if (!slip) return '';
  if (typeof slip === 'string') slip = { url: slip };
  var image = historyUrl(slip.imageUrl || slip.url);
  var file = historyUrl(slip.fileUrl || slip.url || slip.imageUrl);
  var label = 'สลิปที่ ' + (index + 1);
  return '<div class="history-attachment"><p>' + label + ' · โอน ' + historyText(slip.transferDateTime || slip.transferTime || fallbackTime || 'ไม่ระบุวันเวลา') + '</p>' +
    (image ? historyImageTag(image, label) : '') +
    (file && !file.startsWith('data:') ? '<a href="' + escapeHtml(file) + '" target="_blank" rel="noopener noreferrer">เปิดไฟล์สลิป</a>' : '') + '</div>';
}

function historyChevronSvg() {
  if (typeof Icons !== 'undefined' && Icons.chevronDown) return Icons.chevronDown;
  return '<svg class="ui-icon ui-icon-sm ui-chevron" viewBox="0 0 24 24" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>';
}

function historyBooking(data, source) {
  var slips = Array.isArray(data.slips) && data.slips.length ? data.slips :
    Array.isArray(data.slipUrls) && data.slipUrls.length ? data.slipUrls :
    (data.slipImageUrl || data.slipFileUrl || data.slipUrl ? [{ imageUrl: data.slipImageUrl || data.slipUrl, fileUrl: data.slipFileUrl || data.slipImageUrl || data.slipUrl }] : []);
  var sizes = data.details || data;
  var summary = data.summary || ['xs', 's', 'm', 'l', 'xl', 'xxl', 'custom', 'otherNum'].filter(function(key) { return Number(sizes[key]) > 0; }).map(function(key) {
    var label = { xxl: '2XL', custom: sizes.customText || 'ไซส์พิเศษ', otherNum: data.other || 'ไซส์พิเศษ' }[key] || key.toUpperCase();
    return label + ' ' + sizes[key] + ' ตัว';
  }).join(', ') || 'ไม่ระบุไซส์';
  var paid = data.paymentStatus === 'paid' || data.status === 'paid';
  var money = function(value) { return value !== null && value !== '' && Number.isFinite(Number(value)) ? Number(value).toLocaleString('th-TH') + ' บาท' : 'ไม่ระบุยอด'; };
  var body = '<p>ไซส์ที่จอง: ' + historyText(summary) + '</p><p>ยอดสั่งซื้อ: ' + money(data.totalPrice) + '</p>' +
    '<p>สถานะ: ' + (paid ? 'ชำระเงินแล้ว' : 'รอชำระเงิน') + '</p><p>ยอดชำระที่บันทึก: ' + money(data.paidAmount) + '</p>';
  if (data.updatedAt) body += '<p>ปรับปรุงล่าสุด: ' + historyText(historyTime(data.updatedAt)) + '</p>';
  body += slips.length ? '<details><summary class="ui-disclosure-btn"><span>สลิปที่แนบ ' + slips.length + ' ใบ</span>' + historyChevronSvg() + '</summary>' + slips.map(function(s, i) { return historyAttachment(s, i, data.transferDateTime || data.transferTime); }).join('') + '</details>' : '<p>ยังไม่มีสลิปแนบ</p>';
  if (source === 'bookings') body += '<div class="history-action-row"><button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" onclick="goToReuploadSlips()">' + (slips.length ? 'จัดการสลิป' : 'แนบสลิป') + '</button></div>';
  return { type: 'booking', title: 'จองเสื้อช็อป', time: historyDate(data.bookedAt || data.createdAt || data.updatedAt), timeLabel: data.bookedAt || data.createdAt ? 'จองเมื่อ' : 'บันทึกล่าสุด', body: body };
}

function historySubmission(data, source) {
  var type = data.formType || ({ votes: 'vote', comments: 'comment', inquiries: 'inquiry' }[source]) || 'form';
  var task = allTasks.find(function(t) { return t.id === data.activityId; });
  var title = data.activityTitle || (task && task.title) || data.topic || 'กิจกรรมเดิม';
  var body = '';
  if (type === 'vote') body = '<p>ตัวเลือกที่โหวต: ' + historyText(data.optionText == null ? 'ไม่ระบุตัวเลือก' : data.optionText) + '</p>';
  else if (type === 'comment' || type === 'inquiry') {
    body = '<p class="history-answer">' + historyText(data.message) + '</p>';
    var image = historyUrl(data.imageUrl);
    if (image) body += '<details><summary class="ui-disclosure-btn"><span>รูปภาพที่แนบ</span>' + historyChevronSvg() + '</summary>' + historyImageTag(image, 'รูปภาพประกอบความคิดเห็น') + '</details>';
  } else if (type === 'registration') {
    var groupLine = '';
    if (data.regGroup && (data.regGroup.name || data.regGroup.shape) && !(task && task.regGroupDisplay === 'hidden')) {
      var gDisp = task && ['both', 'icon', 'text'].includes(task.regGroupDisplay) ? task.regGroupDisplay : 'both';
      var gShowIcon = gDisp !== 'text' && typeof DE06 !== 'undefined' && DE06.registration;
      var gName = String(data.regGroup.name || '').trim();
      var gShowText = gDisp !== 'icon' && !!gName;
      if (gShowIcon || gShowText) {
        groupLine = '<p class="history-group-row">' +
          (gShowIcon ? DE06.registration.groupIcon(data.regGroup, gShowText ? 16 : 22) : '') +
          (gShowText ? '<span class="history-em">' + historyText(gName) + '</span>' : '') +
        '</p>';
      }
    }
    body = '<p>หมายเลขลงทะเบียน: <span class="history-em">' + historyText(data.regCode || String(data.regNumber || '-')) + '</span></p>' +
      groupLine +
      '<p>สถานะเช็คอิน: ' + (data.checkedIn ? 'เช็คอินแล้ว' + (data.checkedInAt ? ' · ' + historyText(data.checkedInAt) : '') : 'ยังไม่เช็คอิน') + '</p>';
  } else {
    var answers = data.formData && typeof data.formData === 'object' ? data.formData : {};
    var imageQuestions = new Set();
    if (task && Array.isArray(task.questions)) {
      task.questions.forEach(function(item, idx) {
        if (item && item.type === 'image_upload') {
          if (item.label) imageQuestions.add(String(item.label).trim());
          if (item.id) imageQuestions.add(String(item.id).trim());
          imageQuestions.add('คำถามที่ ' + (idx + 1));
        }
      });
    }
    body = Object.keys(answers).map(function(q) {
      return historyAnswerHtml(q, answers[q], imageQuestions.has(String(q).trim()));
    }).join('') || '<p>ไม่มีรายละเอียดคำตอบ</p>';
    var topImage = historyImageUrl(data.imageUrl, false);
    if (topImage && body.indexOf(escapeHtml(topImage)) === -1) {
      body += '<div class="history-answer"><p>รูปภาพที่แนบ</p>' + historyImageTag(topImage, 'รูปภาพที่แนบ') + '</div>';
    }
    if (type === 'product_order') {
      var pSlips = Array.isArray(data.slips) && data.slips.length ? data.slips : (data.slipImageUrl || data.slipFileUrl ? [{ imageUrl: data.slipImageUrl, fileUrl: data.slipFileUrl || data.slipImageUrl, transferDateTime: data.transferDateTime || '' }] : []);
      if (pSlips.length) {
        body += '<details><summary class="ui-disclosure-btn"><span>สลิปที่แนบ ' + pSlips.length + ' ใบ</span>' + historyChevronSvg() + '</summary>' + pSlips.map(function(s, i) { return historyAttachment(s, i, data.transferDateTime); }).join('') + '</details>';
      }
    }
  }
  return { type: type, title: ({ vote: 'โหวต', comment: 'แสดงความคิดเห็น', inquiry: 'ส่งคำสอบถาม', form: 'ตอบแบบสอบถาม', product_order: 'สั่งซื้อสินค้า', registration: 'ลงทะเบียน' }[type] || 'ส่งข้อมูล') + ' · ' + title, time: historyDate(data.timestamp || data.createdAt || data.votedAt || data.submittedAt || data.registeredAt || data.formattedTime || data.createdAtStr), timeLabel: 'บันทึกเมื่อ', body: body };
}

function renderUsageHistory() {
  var container = document.getElementById('booking-details-content');
  var rows = usageHistory.rows;
  var isFirstList = !container._staggered;
  container.innerHTML = rows.length ? '<ol class="history-list' + (isFirstList ? ' ui-stagger' : '') + '">' + rows.slice(0, usageHistory.visible).map(function(row) {
    return '<li class="history-card"><h3>' + historyText(row.title) + '</h3><p class="history-time">' + row.timeLabel + ' ' + historyText(historyTime(row.time)) + '</p>' + row.body + '</li>';
  }).join('') + '</ol>' : '<div class="empty-state-box">ยังไม่มีประวัติการใช้งาน</div>';
  if (rows.length) container._staggered = true;
  usageHistory.rendered = Math.min(rows.length, usageHistory.visible);
  if (rows.length > usageHistory.visible) {
    var more = document.createElement('button');
    more.type = 'button';
    more.className = 'ui-btn ui-btn-secondary ui-btn-block history-more-btn';
    more.textContent = 'ดูเพิ่มเติม';
    more.onclick = appendUsageHistory;
    container.appendChild(more);
  }
}

function appendUsageHistory() {
  var container = document.getElementById('booking-details-content');
  var list = container.querySelector('.history-list');
  var more = container.querySelector('button.history-more-btn');
  usageHistory.visible += 20;
  if (list) {
    list.insertAdjacentHTML('beforeend', usageHistory.rows.slice(usageHistory.rendered, usageHistory.visible).map(function(row) {
      return '<li class="history-card ui-row-in"><h3>' + historyText(row.title) + '</h3><p class="history-time">' + row.timeLabel + ' ' + historyText(historyTime(row.time)) + '</p>' + row.body + '</li>';
    }).join(''));
  }
  usageHistory.rendered = Math.min(usageHistory.rows.length, usageHistory.visible);
  if (more && usageHistory.visible >= usageHistory.rows.length) more.remove();
}

async function loadUsageHistory() {
  var identity = currentStudentId;
  if (typeof DE06 !== 'undefined') {
    return DE06.request('student:history:' + identity, function() {
      if (identity === currentStudentId) return readUsageHistory();
    });
  }
  return readUsageHistory();
}

async function readUsageHistory() {
  if (!currentStudentId) return;
  var studentId = currentStudentId;
  var request = ++usageHistory.request;
  usageHistory.rows = [];
  usageHistory.visible = 20;
  var container = document.getElementById('booking-details-content');
  var status = document.getElementById('history-status');
  var refreshBtn = typeof document !== 'undefined' && document.getElementById ? document.getElementById('btnRefreshHistory') : null;
  if (refreshBtn && refreshBtn.classList) {
    refreshBtn.classList.add('is-loading');
    refreshBtn.disabled = true;
    refreshBtn.setAttribute('aria-busy', 'true');
  }
  status.textContent = 'กำลังโหลด...';
  container.setAttribute('aria-busy', 'true');
  container.innerHTML = '<div class="history-list" aria-hidden="true">' + Array.from({ length: 3 }, function() {
    return '<div class="history-card"><div class="ui-skeleton ui-skeleton-title"></div><div class="ui-skeleton ui-skeleton-text" style="margin-top:0.75rem;"></div><div class="ui-skeleton ui-skeleton-text" style="width:65%; margin-top:0.625rem;"></div></div>';
  }).join('') + '</div>';
  var sources = ['bookings', 'orders_shirts', 'votes', 'comments', 'dynamic_submissions', 'inquiries'];
  var results;
  try {
    results = await Promise.allSettled(sources.map(function(source) {
      if (source === 'bookings') return db.collection(source).doc(studentId).get();
      var query = db.collection(source).where('studentId', '==', studentId);
      return typeof DE06 !== 'undefined' ? DE06.allDocuments(query) : query.get();
    }));
  } finally {
    if (refreshBtn && refreshBtn.classList) {
      refreshBtn.classList.remove('is-loading');
      refreshBtn.disabled = false;
      refreshBtn.removeAttribute('aria-busy');
    }
  }
  if (request !== usageHistory.request || currentStudentId !== studentId) return;
  var rows = [];
  var votes = new Map();
  var failures = [];
  results.forEach(function(result, index) {
    var source = sources[index];
    if (result.status !== 'fulfilled') { failures.push(source); return; }
    function collect(doc) {
      var data = doc.data();
      if (data.studentId && data.studentId !== studentId) return;
      if (data.formType === 'checkin' || data.formType === 'checkin_photo' || data.formType === 'checkin_device' || data.formType === 'push_subscription' || data.formType === 'reg_counter') return;
      var row = source === 'bookings' || source === 'orders_shirts' ? historyBooking(data, source) : historySubmission(data, source);
      if (row.type === 'vote') {
        var key = data.activityId || doc.id;
        if (!votes.has(key) || votes.get(key).time < row.time) votes.set(key, row);
      } else rows.push(row);
    }
    if (source === 'bookings') { if (result.value.exists) collect(result.value); }
    else result.value.forEach(collect);
  });
  votes.forEach(function(row) { rows.push(row); });
  usageHistory.studentId = studentId;
  usageHistory.loadedAt = failures.length ? 0 : Date.now();
  usageHistory.rows = rows.sort(function(a, b) { return b.time - a.time; });
  container.setAttribute('aria-busy', 'false');
  renderUsageHistory();
  var cachedOnly = results.some(function(result) {
    return result.status === 'fulfilled' && (result.value.fromCache || (result.value.metadata && result.value.metadata.fromCache));
  });
  status.textContent = failures.length ? 'โหลดประวัติบางส่วนไม่สำเร็จ กรุณาลองใหม่' : cachedOnly ? 'แสดงข้อมูลที่บันทึกไว้ อาจยังไม่อัปเดต' : 'ประวัติ ' + rows.length + ' รายการ';
  if (failures.length && !rows.length) container.innerHTML = '';
}

function goToReuploadSlips() {
  if (typeof switchSection === 'function') {
    switchSection('upload-section');
  } else if (typeof location !== 'undefined') {
    location.assign('booking.html?mode=reupload');
  }
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.onDE06Logout = function() {
    usageHistory.request++;
    usageHistory.rows = [];
    usageHistory.studentId = '';
    usageHistory.loadedAt = 0;
  };
  window.onDE06ConfigReady = function() {
    if (usageHistory.loadedAt && usageHistory.studentId === currentStudentId) return;
  };
  window.addEventListener('DOMContentLoaded', function() {
    if (!requireStudentSession()) return;
    loadConfigFromFirestore();
    loadUsageHistory();
  });
}

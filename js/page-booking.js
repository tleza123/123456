// =============================================
//  Shirt Booking & Multi-Slip Upload Page
// =============================================
var domTotalQty = null;
var domTotalPrice = null;
var domPayAmount = null;
var preUploadedImageUrl = '';
var preUploadedFileUrl = '';
var uploadedSlips = [];
var isProcessingSlipQueue = false;

async function copyPromptPay() {
  var ppEl = document.getElementById('show-pp-number');
  var number = (ppEl && ppEl.innerText.trim()) || appConfig.PROMPTPAY_NUMBER || '0643040487';
  var btn = document.getElementById('btnCopyPromptPay');
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(number);
    } else {
      var temp = document.createElement('textarea');
      temp.value = number;
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      document.body.appendChild(temp);
      temp.select();
      document.execCommand('copy');
      temp.remove();
    }
    if (btn) {
      if (typeof setButtonFeedback === 'function') {
        setButtonFeedback(btn, 'success', 'คัดลอกแล้ว', Icons.copy + '<span>คัดลอกพร้อมเพย์</span>', 2000);
      } else {
        btn.innerHTML = Icons.check + '<span>คัดลอกแล้ว</span>';
        clearTimeout(btn._copyTimer);
        btn._copyTimer = setTimeout(function() {
          if (btn) btn.innerHTML = Icons.copy + '<span>คัดลอกพร้อมเพย์</span>';
        }, 2000);
      }
    }
  } catch (e) {
    if (btn && typeof setButtonFeedback === 'function') {
      setButtonFeedback(btn, 'error', 'คัดลอกไม่สำเร็จ', Icons.copy + '<span>คัดลอกพร้อมเพย์</span>', 2200);
    } else if (btn) {
      btn.textContent = 'คัดลอกไม่สำเร็จ';
    }
  }
}

function stepBookingQty(id, delta) {
  var el = document.getElementById(id);
  if (!el) return;
  var cur = getSafeQuantity(id);
  var next = Math.max(0, Math.min(999, cur + Number(delta || 0)));
  el.value = next;
  calculateTotal();
}

function getSafeQuantity(id) {
  var el = document.getElementById(id);
  if (!el) return 0;
  var val = parseInt(el.value, 10);
  if (isNaN(val) || val < 0) {
    el.value = 0;
    return 0;
  }
  if (val > 999) {
    el.value = 999;
    return 999;
  }
  return val;
}

function calculateTotal() {
  var xs = getSafeQuantity('qty-xs');
  var s = getSafeQuantity('qty-s');
  var m = getSafeQuantity('qty-m');
  var l = getSafeQuantity('qty-l');
  var xl = getSafeQuantity('qty-xl');
  var xxl = getSafeQuantity('qty-xxl');
  var otherQty = getSafeQuantity('qty-other-num');
  var totalQty = xs + s + m + l + xl + xxl + otherQty;
  var normalQty = xs + s + m + l + xl + xxl;
  var totalPrice = (normalQty * PRICE_PER_SHIRT) + (otherQty * (PRICE_PER_SHIRT + EXTRA_PRICE));
  if (totalQty >= 2) totalPrice -= 10;

  var formattedPrice = totalPrice.toLocaleString();
  if (domTotalQty) {
    var prevQty = domTotalQty.textContent;
    domTotalQty.textContent = totalQty;
    if (prevQty !== '' && prevQty !== String(totalQty) && typeof DE06 !== 'undefined' && DE06.motion) DE06.motion.pulse(domTotalQty);
  }
  if (domTotalPrice) {
    var prevPrice = domTotalPrice.textContent;
    domTotalPrice.textContent = formattedPrice;
    if (prevPrice !== '' && prevPrice !== formattedPrice && typeof DE06 !== 'undefined' && DE06.motion) DE06.motion.pulse(domTotalPrice);
  }
  if (domPayAmount) domPayAmount.textContent = formattedPrice;
}

async function submitOrder() {
  var args = Array.prototype.slice.call(arguments);
  if (args[0] && typeof args[0].preventDefault === 'function') args[0].preventDefault();
  var identity = currentStudentId;
  if (!identity) return;
  if (!navigator.onLine) return alert('ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่');
  var key = 'student:booking:' + identity + ':' + args.filter(function(a) { return typeof a === 'string'; }).join(':');
  if (!DE06.lock(key)) return;
  try {
    return await perform_submitOrder.apply(null, args);
  } finally {
    DE06.unlock(key);
    DE06.invalidate('student:');
  }
}

async function perform_submitOrder() {
  var identity = currentStudentId;
  calculateTotal();
  var currentTotal = parseInt(document.getElementById('total-qty').innerText, 10) || 0;
  if (currentTotal <= 0) return alert('กรุณาเลือกเสื้ออย่างน้อย 1 ตัว');

  var btn = document.getElementById('btnBook');
  setButtonLoading(btn, true, 'กำลังบันทึก...');

  var otherNum = getSafeQuantity('qty-other-num');
  var xs = getSafeQuantity('qty-xs');
  var s = getSafeQuantity('qty-s');
  var m = getSafeQuantity('qty-m');
  var l = getSafeQuantity('qty-l');
  var xl = getSafeQuantity('qty-xl');
  var xxl = getSafeQuantity('qty-xxl');
  var otherText = otherNum > 0 ? (document.getElementById('qty-other-text').value.trim() || 'ไซส์อื่นๆ') + ' (' + otherNum + ' ตัว)' : '';

  var summary = [];
  if (xs > 0) summary.push('XS (' + xs + ')');
  if (s > 0) summary.push('S (' + s + ')');
  if (m > 0) summary.push('M (' + m + ')');
  if (l > 0) summary.push('L (' + l + ')');
  if (xl > 0) summary.push('XL (' + xl + ')');
  if (xxl > 0) summary.push('2XL (' + xxl + ')');
  if (otherText) summary.push(otherText);

  var totalQty = xs + s + m + l + xl + xxl + otherNum;
  var normalQty = xs + s + m + l + xl + xxl;
  var totalPrice = (normalQty * PRICE_PER_SHIRT) + (otherNum * (PRICE_PER_SHIRT + EXTRA_PRICE));
  if (totalQty >= 2) totalPrice -= 10;

  try {
    var bookingRef = db.collection('bookings').doc(currentStudentId);
    var nextStatus = 'pending';
    try {
      var existingSnap = await bookingRef.get();
      if (existingSnap && existingSnap.exists) {
        var existingData = existingSnap.data() || {};
        var hasExistingPayment = existingData.status === 'paid' ||
          existingData.paymentStatus === 'paid' ||
          (Array.isArray(existingData.slips) && existingData.slips.length > 0) ||
          !!(existingData.slipImageUrl || existingData.slipFileUrl || existingData.slipUrl);
        if (hasExistingPayment) nextStatus = existingData.status || 'paid';
      }
    } catch (readErr) {}

    await bookingRef.set({
      studentId: currentStudentId,
      studentName: currentStudentName,
      xs: xs, s: s, m: m, l: l, xl: xl, xxl: xxl,
      other: otherText, otherNum: otherNum,
      summary: summary.join(', '),
      totalPrice: totalPrice,
      status: nextStatus,
      bookedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    if (identity !== currentStudentId) return;
    calculateTotal();
    switchSection('upload-section');
  } catch (e) {
    alert('ส่งข้อมูลไม่สำเร็จ: ' + e.message);
  } finally {
    setButtonLoading(btn, false, undefined, '<span>ถัดไป</span>' + Icons.arrowRight);
  }
}

async function callAPI(action, dataPayload, retries, options) {
  return DE06.api(API_URL, action, dataPayload || {}, retries === undefined ? 0 : retries, options);
}

function getTodayDateString() {
  var nowMs = typeof DE06 !== 'undefined' && DE06.time ? DE06.time.now() : Date.now();
  try {
    var formatted = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs));
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) return formatted;
  } catch (e) {}
  var bkk = new Date(nowMs + 7 * 3600000);
  var year = bkk.getUTCFullYear();
  var month = (bkk.getUTCMonth() + 1).toString().padStart(2, '0');
  var day = bkk.getUTCDate().toString().padStart(2, '0');
  return year + '-' + month + '-' + day;
}

function getHourOptionsHtml(selectedVal) {
  var html = '<option value="">ชม.</option>';
  for (var i = 0; i <= 23; i++) {
    var val = i.toString().padStart(2, '0');
    var sel = (val === selectedVal) ? ' selected' : '';
    html += '<option value="' + val + '"' + sel + '>' + val + '</option>';
  }
  return html;
}

function getMinuteOptionsHtml(selectedVal) {
  var html = '<option value="">นาที</option>';
  for (var j = 0; j <= 59; j++) {
    var val = j.toString().padStart(2, '0');
    var sel = (val === selectedVal) ? ' selected' : '';
    html += '<option value="' + val + '"' + sel + '>' + val + '</option>';
  }
  return html;
}

function updateSlipDateTime(id, field, val) {
  var item = uploadedSlips.find(function(s) { return s.id === id; });
  if (item) {
    item[field] = val;
    syncLegacyDateTimeInputs();
  }
}

function syncLegacyDateTimeInputs() {
  if (uploadedSlips.length > 0) {
    var s0 = uploadedSlips[0];
    var dEl = document.getElementById('transfer-date');
    var hEl = document.getElementById('transfer-hour');
    var mEl = document.getElementById('transfer-minute');
    if (dEl && s0.transferDate) dEl.value = s0.transferDate;
    if (hEl && s0.transferHour) hEl.value = s0.transferHour;
    if (mEl && s0.transferMinute) mEl.value = s0.transferMinute;
  }
}

function handleFilesSelected(input) {
  var files = Array.from(input.files || []);
  if (files.length === 0) return;

  var todayStr = getTodayDateString();

  files.forEach(function(file) {
    var fileType = String(file.type || '').toLowerCase();
    var fileName = String(file.name || '');
    var allowedMime = /^image\/(?:jpeg|jpg|png|webp|gif|heic|heif)$/.test(fileType);
    var allowedExt = fileType === '' && /\.(?:jpe?g|png|webp|gif|heic|heif)$/i.test(fileName);
    if ((!allowedMime && !allowedExt) || file.size > 12 * 1024 * 1024) {
      alert('รองรับเฉพาะไฟล์รูปภาพขนาดไม่เกิน 12 MB');
      return;
    }
    var slipId = 'slip_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    uploadedSlips.push({
      id: slipId,
      file: file,
      fileName: file.name,
      previewUrl: URL.createObjectURL(file),
      imageUrl: '',
      fileUrl: '',
      status: 'uploading',
      inProgress: false,
      error: '',
      transferDate: todayStr,
      transferHour: '',
      transferMinute: ''
    });
  });

  input.value = '';
  renderSlipsList();
  updateUploadButtonState();
  syncLegacyDateTimeInputs();
  processSlipUploadQueue();
}

function handleBackgroundUpload(input) {
  handleFilesSelected(input);
}

async function processSlipUploadQueue() {
  if (isProcessingSlipQueue) return;
  isProcessingSlipQueue = true;

  try {
    for (var i = 0; i < uploadedSlips.length; i++) {
      var item = uploadedSlips[i];
      if (item.status === 'uploading' && !item.inProgress) {
        item.inProgress = true;
        renderSlipsList();
        updateUploadButtonState();
        await uploadSingleSlip(item);
        item.inProgress = false;
        renderSlipsList();
        updateUploadButtonState();
      }
    }
  } finally {
    isProcessingSlipQueue = false;
    if (uploadedSlips.some(function(slip) { return slip.status === 'uploading' && !slip.inProgress; })) {
      processSlipUploadQueue();
    }
  }
}

async function uploadSingleSlip(item) {
  var identity = currentStudentId;
  try {
    var compressed = await DE06.compress(item.file);
    if (identity !== currentStudentId || !uploadedSlips.includes(item)) return;
    var result = await callAPI('preUploadImage', {
      studentId: identity,
      base64Data: compressed.dataUrl.split(',')[1],
      fileName: item.fileName.replace(/\.[^.]+$/, '') + '.jpg',
      mimeType: compressed.mimeType
    });
    if (identity !== currentStudentId || !uploadedSlips.includes(item)) return;
    item.imageUrl = DE06.safeUrl(result.imageUrl || result.fileUrl, true);
    item.fileUrl = DE06.safeUrl(result.fileUrl || result.imageUrl, true);
    if (!item.imageUrl && !item.fileUrl) throw new Error('ไม่ได้รับลิงก์รูปภาพจากเซิร์ฟเวอร์');
    item.width = compressed.width;
    item.height = compressed.height;
    item.status = 'done';
    item.error = '';
  } catch (error) {
    item.status = 'error';
    item.error = error.message || 'อัปโหลดภาพไม่สำเร็จ';
  }
  syncLegacySlipUrls();
}

function syncLegacySlipUrls() {
  var firstDone = uploadedSlips.find(function(s) { return s.status === 'done'; });
  if (firstDone) {
    preUploadedImageUrl = firstDone.imageUrl;
    preUploadedFileUrl = firstDone.fileUrl;
  } else {
    preUploadedImageUrl = '';
    preUploadedFileUrl = '';
  }
}

function removeSlip(id) {
  var idx = uploadedSlips.findIndex(function(s) { return s.id === id; });
  if (idx !== -1) {
    var item = uploadedSlips[idx];
    if (item.previewUrl) {
      try { URL.revokeObjectURL(item.previewUrl); } catch (e) {}
    }
    uploadedSlips.splice(idx, 1);
    syncLegacySlipUrls();
    syncLegacyDateTimeInputs();
    var container = document.getElementById('slipPreviewContainer');
    var leaving = container && container.children[idx];
    if (leaving && typeof DE06 !== 'undefined' && DE06.motion) DE06.motion.leave(leaving, renderSlipsList);
    else renderSlipsList();
    updateUploadButtonState();
  }
}

function retrySlip(id) {
  var item = uploadedSlips.find(function(s) { return s.id === id; });
  if (item) {
    item.status = 'uploading';
    item.error = '';
    item.inProgress = false;
    renderSlipsList();
    updateUploadButtonState();
    processSlipUploadQueue();
  }
}

function renderSlipsList() {
  var container = document.getElementById('slipPreviewContainer');
  var addMoreBtn = document.getElementById('btnAddMoreSlip');
  if (!container) return;

  if (uploadedSlips.length === 0) {
    container.innerHTML = '';
    if (addMoreBtn) addMoreBtn.style.display = 'none';
    return;
  }

  if (addMoreBtn) addMoreBtn.style.display = 'flex';

  container.innerHTML = uploadedSlips.map(function(item, idx) {
    var isNew = !item.shown;
    item.shown = true;
    var statusBadge = '';
    if (item.status === 'uploading') {
      statusBadge = '<span class="slip-badge-uploading"><span class="ui-spinner ui-spinner-sm" aria-hidden="true"></span> กำลังอัปโหลด...</span>';
    } else if (item.status === 'done') {
      statusBadge = '<span class="slip-badge-done">' + Icons.check + ' อัปโหลดแล้ว</span>';
    } else {
      statusBadge = '<span class="slip-badge-error">' + escapeHtml(item.error || 'ล้มเหลว') + '</span> <button type="button" class="ui-btn ui-btn-secondary ui-btn-sm slip-retry-inline" onclick="retrySlip(' + DE06.arg(item.id) + ')">' + Icons.refresh + '<span>ลองใหม่</span></button>';
    }

    return '<div class="slip-item-card' + (isNew ? ' is-new' : '') + '">' +
      '<div class="slip-item-head">' +
        '<div class="slip-item-meta">' +
          '<span class="slip-item-index">สลิปที่ ' + (idx + 1) + '</span>' +
          statusBadge +
        '</div>' +
        '<button type="button" class="ui-close-btn slip-remove-btn" aria-label="ลบสลิปที่ ' + (idx + 1) + '" title="ลบสลิป" onclick="removeSlip(' + DE06.arg(item.id) + ')">' +
          Icons.x +
        '</button>' +
      '</div>' +
      '<div class="slip-item-body">' +
        '<div class="slip-thumb-col">' +
          '<img src="' + DE06.image(item.previewUrl) + '" class="slip-item-thumb" onclick="openLightbox(' + DE06.arg(item.previewUrl) + ')" alt="ภาพสลิปที่ ' + (idx + 1) + '" role="button" tabindex="0">' +
          '<div class="slip-file-name" title="' + escapeHtml(item.fileName) + '">' + escapeHtml(item.fileName) + '</div>' +
        '</div>' +
        '<div class="slip-datetime-col">' +
          '<label class="slip-datetime-label">' + Icons.clock + ' วันและเวลาที่โอน สลิปที่ ' + (idx + 1) + '</label>' +
          '<div class="slip-datetime-inputs">' +
            '<input type="date" value="' + escapeHtml(item.transferDate || '') + '" onchange="updateSlipDateTime(' + DE06.arg(item.id) + ', \'transferDate\', this.value)">' +
            '<select onchange="updateSlipDateTime(' + DE06.arg(item.id) + ', \'transferHour\', this.value)">' + getHourOptionsHtml(item.transferHour) + '</select>' +
            '<span class="slip-time-sep">:</span>' +
            '<select onchange="updateSlipDateTime(' + DE06.arg(item.id) + ', \'transferMinute\', this.value)">' + getMinuteOptionsHtml(item.transferMinute) + '</select>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');
}

function updateUploadButtonState() {
  var btnUpload = document.getElementById('btnUpload');
  var uploadMsg = document.getElementById('uploadMsg');
  if (!btnUpload) return;

  if (uploadedSlips.length === 0) {
    btnUpload.classList.remove('is-loading');
    btnUpload.removeAttribute('aria-busy');
    btnUpload.disabled = true;
    btnUpload.textContent = 'แนบสลิปก่อนยืนยัน';
    if (uploadMsg) uploadMsg.innerHTML = '';
    return;
  }

  var hasUploading = uploadedSlips.some(function(s) { return s.status === 'uploading'; });
  var hasError = uploadedSlips.some(function(s) { return s.status === 'error'; });
  var doneCount = uploadedSlips.filter(function(s) { return s.status === 'done'; }).length;

  if (hasUploading) {
    setButtonLoading(btnUpload, true, 'กำลังอัปโหลดสลิป...');
    if (uploadMsg) {
      uploadMsg.innerHTML = '<span class="activity-inline-warn">' + Icons.clock + ' กำลังอัปโหลดสลิป ' + doneCount + '/' + uploadedSlips.length + '...</span>';
    }
  } else if (hasError) {
    btnUpload.classList.remove('is-loading');
    btnUpload.removeAttribute('aria-busy');
    btnUpload.disabled = true;
    btnUpload.textContent = 'สลิปไม่สำเร็จ กรุณาแก้ไข';
    if (uploadMsg) {
      uploadMsg.innerHTML = '<span class="activity-inline-err">บางสลิปอัปโหลดไม่สำเร็จ กรุณาลองใหม่หรือลบออก</span>';
    }
  } else if (doneCount > 0) {
    btnUpload.classList.remove('is-loading');
    btnUpload.removeAttribute('aria-busy');
    btnUpload.disabled = false;
    var slipLabel = doneCount === 1 ? '1 สลิป' : doneCount + ' สลิป';
    btnUpload.innerHTML = Icons.check + '<span>ยืนยันชำระเงิน · ' + slipLabel + '</span>';
    if (uploadMsg) {
      uploadMsg.innerHTML = '<span class="activity-inline-ok">' + Icons.check + ' พร้อมส่งแล้ว ' + doneCount + ' ใบ</span>';
    }
  }
}

async function finalizeOrderFast() {
  var args = Array.prototype.slice.call(arguments);
  if (args[0] && typeof args[0].preventDefault === 'function') args[0].preventDefault();
  var identity = currentStudentId;
  if (!identity) return;
  if (!navigator.onLine) return alert('ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่');
  var key = 'student:booking:' + identity + ':' + args.filter(function(a) { return typeof a === 'string'; }).join(':');
  if (!DE06.lock(key)) return;
  try {
    return await perform_finalizeOrderFast.apply(null, args);
  } finally {
    DE06.unlock(key);
    DE06.invalidate('student:');
  }
}

async function perform_finalizeOrderFast() {
  var identity = currentStudentId;
  var phone = document.getElementById('contact-phone').value.trim();
  var email = document.getElementById('contact-email').value.trim();

  if (!phone) return alert('กรุณากรอกเบอร์โทรศัพท์');
  if (!email || !email.includes('@')) return alert('กรุณากรอกอีเมลให้ถูกต้อง');

  var doneSlips = uploadedSlips.filter(function(s) { return s.status === 'done'; });
  if (doneSlips.length === 0) return alert('กรุณาแนบสลิปและรอให้อัปโหลดเสร็จก่อน');
  if (uploadedSlips.some(function(s) { return s.status === 'uploading'; })) {
    return alert('กำลังอัปโหลดสลิป กรุณารอสักครู่');
  }

  for (var k = 0; k < doneSlips.length; k++) {
    var sItem = doneSlips[k];
    if (!sItem.transferDate || sItem.transferHour === '' || sItem.transferMinute === '') {
      return alert('กรุณาระบุวันและเวลาโอนของสลิปที่ ' + (k + 1));
    }
  }

  var btn = document.getElementById('btnUpload');
  setButtonLoading(btn, true, 'กำลังบันทึก...');

  try {
    var slipsData = doneSlips.map(function(s) {
      var parts = s.transferDate.split('-');
      var formattedSlipDateTime = parts[2] + '/' + parts[1] + '/' + parts[0] + ' เวลา ' + s.transferHour + ':' + s.transferMinute + ' น.';
      var slipEntry = {
        imageUrl: s.imageUrl,
        fileUrl: s.fileUrl,
        fileName: s.fileName,
        transferDate: s.transferDate,
        transferHour: s.transferHour,
        transferMinute: s.transferMinute,
        transferDateTime: formattedSlipDateTime
      };
      if (s.width && s.height) {
        slipEntry.width = s.width;
        slipEntry.height = s.height;
      }
      return slipEntry;
    });

    var studentId = currentStudentId;
    var bookingRef = db.collection('bookings').doc(studentId);
    await db.runTransaction(async function(transaction) {
      var existingDoc = await transaction.get(bookingRef);
      if (currentStudentId !== studentId) throw new Error('บัญชีผู้ใช้เปลี่ยน กรุณาเข้าสู่ระบบใหม่');
      if (!existingDoc.exists) throw new Error('ไม่พบรายการจอง กรุณาจองเสื้อก่อนแนบสลิป');
      var existing = existingDoc.data() || {};
      var previous = Array.isArray(existing.slips) ? existing.slips : [];
      if (!previous.length && Array.isArray(existing.slipUrls)) {
        previous = existing.slipUrls.map(function(url) { return { imageUrl: url, fileUrl: url, transferDateTime: existing.transferDateTime || '' }; });
      }
      if (!previous.length && (existing.slipFileUrl || existing.slipImageUrl || existing.slipUrl)) {
        previous = [{ imageUrl: existing.slipImageUrl || existing.slipUrl || existing.slipFileUrl, fileUrl: existing.slipFileUrl || existing.slipUrl || existing.slipImageUrl, transferDateTime: existing.transferDateTime || existing.transferTime || '' }];
      }
      var merged = new Map();
      previous.concat(slipsData).forEach(function(slip) {
        var slipKey = slip.fileUrl || slip.imageUrl || slip.url;
        if (slipKey) merged.set(slipKey, slip);
      });
      slipsData = Array.from(merged.values());
      var primary = slipsData[0] || {};
      transaction.set(bookingRef, {
        slipImageUrl: primary.imageUrl || primary.url || '',
        slipFileUrl: primary.fileUrl || primary.url || '',
        slips: slipsData,
        slipUrls: slipsData.map(function(s) { return s.fileUrl || s.imageUrl || s.url; }).filter(Boolean),
        slipCount: slipsData.length,
        phone: phone,
        email: email,
        transferDateTime: slipsData.map(function(s, i) { return 'สลิป ' + (i + 1) + ': ' + (s.transferDateTime || s.transferTime || ''); }).join('\n'),
        status: 'paid',
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    });

    var primarySlip = slipsData[0] || {};
    var slipUrls = slipsData.map(function(s) { return s.fileUrl || s.imageUrl || s.url; }).filter(Boolean);
    var overallTransferDateTime = slipsData.map(function(s, i) { return 'สลิป ' + (i + 1) + ': ' + (s.transferDateTime || s.transferTime || ''); }).join('\n');

    var bookingDoc = await bookingRef.get();
    if (studentId !== currentStudentId) return;
    var bookingData = bookingDoc.data() || {};
    var slipUrlsJoined = slipUrls.join('\n');

    var syncStatus = document.getElementById('receipt-status');
    if (syncStatus) syncStatus.textContent = 'กำลังส่งใบเสร็จยืนยัน...';
    callAPI('sendEmail', {
      studentId: currentStudentId,
      studentName: currentStudentName,
      orderSummary: bookingData.summary || '',
      totalPrice: bookingData.totalPrice || 0,
      email: email,
      transferDateTime: overallTransferDateTime,
      fileUrl: slipUrlsJoined || primarySlip.fileUrl || '',
      slipUrls: slipUrlsJoined
    }, 0, { keepalive: true }).then(function() {
      if (syncStatus && currentStudentId === studentId) syncStatus.textContent = 'ส่งใบเสร็จยืนยันแล้ว';
    }).catch(function() {
      if (syncStatus && currentStudentId === studentId) syncStatus.textContent = 'บันทึกการจองแล้ว แต่ยังยืนยันการส่งใบเสร็จไม่ได้';
    });

    uploadedSlips.forEach(function(s) { if (s.previewUrl) URL.revokeObjectURL(s.previewUrl); });
    uploadedSlips = [];
    renderSlipsList();
    updateUploadButtonState();
    switchSection('done-section');
  } catch (e) {
    alert('เกิดข้อผิดพลาด: ' + e.message);
    updateUploadButtonState();
  }
}

async function goToReuploadSlips() {
  var studentId = currentStudentId;
  try {
    var snap = await db.collection('bookings').doc(currentStudentId).get();
    if (studentId !== currentStudentId) return;
    if (snap.exists) {
      var data = snap.data();
      if (data.totalPrice) {
        var formattedPrice = data.totalPrice.toLocaleString();
        var payAmountEl = document.getElementById('pay-amount');
        if (payAmountEl) payAmountEl.textContent = formattedPrice;
      }
      if (data.phone) document.getElementById('contact-phone').value = data.phone;
      if (data.email) document.getElementById('contact-email').value = data.email;
    }
  } catch (e) {}
  if (studentId !== currentStudentId) return;

  uploadedSlips.forEach(function(s) { if (s.previewUrl) URL.revokeObjectURL(s.previewUrl); });
  uploadedSlips = [];
  renderSlipsList();
  updateUploadButtonState();
  switchSection('upload-section');
}

window.onDE06ConfigReady = function() {
  applyConfigToUI();
};

window.onDE06Logout = function() {
  uploadedSlips.forEach(function(s) { if (s.previewUrl) URL.revokeObjectURL(s.previewUrl); });
  uploadedSlips = [];
  ['contact-phone', 'contact-email'].forEach(function(id) {
    var input = document.getElementById(id);
    if (input) input.value = '';
  });
};

window.addEventListener('DOMContentLoaded', function() {
  domTotalQty = document.getElementById('total-qty');
  domTotalPrice = document.getElementById('total-price');
  domPayAmount = document.getElementById('pay-amount');

  var showPriceEl = document.getElementById('show-price');
  if (showPriceEl) showPriceEl.innerText = PRICE_PER_SHIRT;

  var hSel = document.getElementById('transfer-hour');
  var mSel = document.getElementById('transfer-minute');
  if (hSel && mSel) {
    var hFrag = document.createDocumentFragment();
    var mFrag = document.createDocumentFragment();
    for (var i = 0; i <= 23; i++) {
      var opt = document.createElement('option');
      var val = i.toString().padStart(2, '0');
      opt.value = val; opt.textContent = val;
      hFrag.appendChild(opt);
    }
    for (var j = 0; j <= 59; j++) {
      var opt2 = document.createElement('option');
      var val2 = j.toString().padStart(2, '0');
      opt2.value = val2; opt2.textContent = val2;
      mFrag.appendChild(opt2);
    }
    hSel.appendChild(hFrag);
    mSel.appendChild(mFrag);
  }

  if (!requireStudentSession()) return;
  loadConfigFromFirestore();

  var dropzone = document.querySelector('.slip-dropzone');
  if (dropzone) {
    dropzone.addEventListener('dragover', function(e) {
      e.preventDefault();
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragleave', function() {
      dropzone.classList.remove('is-dragover');
    });
    dropzone.addEventListener('drop', function(e) {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        handleFilesSelected({ files: e.dataTransfer.files, value: '' });
      }
    });
  }

  var params = new URLSearchParams(location.search);
  if (params.get('mode') === 'reupload' || location.hash === '#upload') {
    goToReuploadSlips();
  } else if (location.hash === '#done') {
    switchSection('done-section');
  }
});

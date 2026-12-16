// =============================================
//  Forms & Direct Inquiry Page
// =============================================
var renderFormsSectionSignature = '';

function renderFormsSection() {
  var timeReady = typeof DE06 !== 'undefined' && DE06.time ? String(DE06.time.isSynced()) : 'true';
  var signature = JSON.stringify(allTasks) + currentStudentId + ':' + timeReady;
  if (renderFormsSectionSignature === signature) return;
  renderFormsSectionSignature = signature;
  var container = document.getElementById('active-forms-list-container');
  if (!container) return;

  var formTasks = allTasks.filter(function(t) { return t.type === 'form' && activityIsOpen(t); });
  if (formTasks.length === 0) {
    container.innerHTML = '<div class="empty-state-box">ยังไม่มีแบบสอบถามที่เปิดรับในขณะนี้</div>';
    return;
  }

  container.innerHTML = formTasks.map(function(f) {
    return '<div class="task-card">' +
      '<div>' +
        '<div class="task-title">' +
          '<span class="task-card-title-group">' + Icons.file + '<span>' + escapeHtml(stripEmojis(f.title)) + '</span></span>' +
          '<span class="task-type-tag">แบบสอบถาม</span>' +
        '</div>' +
        '<div class="task-desc">' + escapeHtml(stripEmojis(f.desc || '')) + '</div>' +
      '</div>' +
      '<button type="button" class="ui-btn ui-btn-success ui-btn-block task-btn" onclick="goToSection(' + DE06.arg('dynamic-' + f.id) + ')"><span>ทำแบบสอบถาม</span>' + Icons.arrowRight + '</button>' +
    '</div>';
  }).join('');
  if (!container._staggered) {
    container._staggered = true;
    if (container.classList) container.classList.add('ui-stagger');
  }
}

async function submitInquiry() {
  var args = Array.prototype.slice.call(arguments);
  if (args[0] && typeof args[0].preventDefault === 'function') args[0].preventDefault();
  var identity = currentStudentId;
  if (!identity) return;
  if (!navigator.onLine) return alert('ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่');
  var key = 'student:write:submitInquiry:' + identity + ':' + args.filter(function(a) { return typeof a === 'string'; }).join(':');
  if (!DE06.lock(key)) return;
  try {
    return await perform_submitInquiry.apply(null, args);
  } finally {
    DE06.unlock(key);
    DE06.invalidate('student:');
  }
}

async function perform_submitInquiry(e) {
  var identity = currentStudentId;
  if (e) e.preventDefault();
  var topic = document.getElementById('inquiryTopic').value;
  var msg = document.getElementById('inquiryMessage').value.trim();
  var contact = document.getElementById('inquiryContact').value.trim();
  var btn = document.getElementById('btnSubmitInquiry');
  var feedbackEl = document.getElementById('inquiryMsg');

  if (!msg || !contact) {
    feedbackEl.innerHTML = '<span class="activity-inline-err">กรุณากรอกข้อความและช่องทางติดต่อกลับ</span>';
    return;
  }

  setButtonLoading(btn, true, 'กำลังส่ง...');
  feedbackEl.innerHTML = '';

  try {
    var payload = {
      studentId: currentStudentId || 'Guest',
      studentName: currentStudentName || '',
      topic: topic,
      message: msg,
      contact: contact,
      status: 'pending',
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      createdAtStr: new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }),
      activityId: 'inquiries',
      formType: 'inquiry'
    };

    try {
      await db.collection('inquiries').add(payload);
    } catch (inqErr) {
      if (isPermissionError(inqErr)) {
        await db.collection('dynamic_submissions').add(payload);
      } else {
        throw inqErr;
      }
    }

    feedbackEl.innerHTML = '<span class="activity-inline-ok">' + Icons.check + ' ส่งข้อความสอบถามแล้ว</span>';
    if (identity !== currentStudentId) return;
    document.getElementById('inquiryMessage').value = '';
    document.getElementById('inquiryContact').value = '';
  } catch (err) {
    console.error('Submit inquiry error:', err);
    feedbackEl.innerHTML = '<span class="activity-inline-err">ส่งข้อความไม่สำเร็จ: ' + escapeHtml(err.message) + '</span>';
  } finally {
    setButtonLoading(btn, false, undefined, Icons.send + '<span>ส่งคำถาม</span>');
  }
}

window.onDE06ConfigReady = function() {
  renderFormsSection();
};

window.addEventListener('DOMContentLoaded', function() {
  if (!requireStudentSession()) return;
  loadConfigFromFirestore();
});

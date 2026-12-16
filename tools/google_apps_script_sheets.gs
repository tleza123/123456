/**
 * DE 06 Master Google Sheet Multi-Tab Sync (Google Apps Script)
 *
 * วิธีติดตั้ง:
 * 1. เปิดโปรเจกต์ Google Apps Script ที่ผูกกับ API_URL ของสาขา
 * 2. ตั้งค่า Script Property ชื่อ MASTER_SHEET_ID เป็นรหัสไฟล์ Google Sheet หลักของสาขา
 *    หรือใส่รหัสไฟล์ในค่า FALLBACK_MASTER_SHEET_ID ด้านล่าง
 * 3. เพิ่มไฟล์นี้เข้าในโปรเจกต์ และเชื่อม doPost ให้เรียก routeActivitySheetAction(data)
 *    ก่อนส่วนจัดการคำสั่งจองเสื้อเดิม เพื่อคงการทำงานเดิมครบทุกฟังก์ชัน
 * 4. กด Deploy -> Manage deployments -> Edit -> New version แล้วบันทึก
 */

var FALLBACK_MASTER_SHEET_ID = 'REPLACE_WITH_MASTER_SHEET_ID';

function getMasterSpreadsheet() {
  var props = PropertiesService.getScriptProperties();
  var sheetId = (props.getProperty('MASTER_SHEET_ID') || FALLBACK_MASTER_SHEET_ID || '').trim();
  if (!sheetId || sheetId === 'REPLACE_WITH_MASTER_SHEET_ID') {
    throw new Error('ยังไม่ได้ตั้งค่า MASTER_SHEET_ID ใน Script Properties');
  }
  return SpreadsheetApp.openById(sheetId);
}

function sanitizeSheetTabName(name) {
  var cleaned = String(name || '')
    .replace(/[\[\]:*?/\\]/g, ' ')
    .replace(/[\x00-\x1F\x7F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90)
    .trim();
  return cleaned || 'DE06_Activity';
}

function sanitizeSheetCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  var text = String(value);
  if (text.length > 49000) {
    text = text.slice(0, 49000) + '...';
  }
  if (/^\s*[=+\-@]/.test(text) && !/^\s*-?\d+(?:\.\d+)?\s*$/.test(text)) {
    return "'" + text;
  }
  return text;
}

function buildTabUrl(spreadsheet, sheet) {
  return spreadsheet.getUrl() + '#gid=' + sheet.getSheetId();
}

function jsonSheetResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureSheetInternal(spreadsheet, tabName, headers) {
  var safeName = sanitizeSheetTabName(tabName);
  var sheet = spreadsheet.getSheetByName(safeName);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(safeName);
  }
  if (Array.isArray(headers) && headers.length > 0) {
    var safeHeaders = headers.map(sanitizeSheetCell);
    var firstRowEmpty = sheet.getLastRow() === 0;
    if (firstRowEmpty) {
      sheet.getRange(1, 1, 1, safeHeaders.length).setValues([safeHeaders]);
      sheet.getRange(1, 1, 1, safeHeaders.length).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
  }
  return { sheet: sheet, tabName: safeName };
}

function ensureActivitySheet(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getMasterSpreadsheet();
    var info = ensureSheetInternal(ss, payload.tabName || payload.activityId, payload.headers || []);
    return {
      ok: true,
      success: true,
      tabName: info.tabName,
      gid: info.sheet.getSheetId(),
      sheetUrl: buildTabUrl(ss, info.sheet)
    };
  } finally {
    lock.releaseLock();
  }
}

function appendActivityRow(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getMasterSpreadsheet();
    var headers = Array.isArray(payload.headers) ? payload.headers : [];
    var rowValues = Array.isArray(payload.rowValues) ? payload.rowValues.map(sanitizeSheetCell) : [];
    var rowKey = payload.rowKey == null ? '' : String(payload.rowKey).trim();
    var sanitizedKey = rowKey ? String(sanitizeSheetCell(rowKey)).trim() : '';
    var info = ensureSheetInternal(ss, payload.tabName || payload.activityId, headers);
    var sheet = info.sheet;
    var updated = false;
    var targetRow = sheet.getLastRow() + 1;

    if (rowKey && sheet.getLastRow() >= 2) {
      var keyValues = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
      for (var i = 0; i < keyValues.length; i++) {
        var cellKey = keyValues[i][0] == null ? '' : String(keyValues[i][0]).trim();
        if (cellKey === rowKey || cellKey === sanitizedKey) {
          targetRow = i + 2;
          updated = true;
          break;
        }
      }
    }

    if (rowValues.length > 0) {
      sheet.getRange(targetRow, 1, 1, rowValues.length).setValues([rowValues]);
    }
    return {
      ok: true,
      success: true,
      updated: updated,
      row: targetRow,
      tabName: info.tabName,
      gid: sheet.getSheetId(),
      sheetUrl: buildTabUrl(ss, sheet)
    };
  } finally {
    lock.releaseLock();
  }
}

function replaceActivitySheet(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getMasterSpreadsheet();
    var headers = Array.isArray(payload.headers) ? payload.headers.map(sanitizeSheetCell) : [];
    var rows = Array.isArray(payload.rows) ? payload.rows : [];
    var info = ensureSheetInternal(ss, payload.tabName || payload.activityId, headers);
    var sheet = info.sheet;
    var prevRows = sheet.getLastRow();
    var prevCols = sheet.getLastColumn();

    var colCount = headers.length;
    rows.forEach(function(r) {
      if (Array.isArray(r) && r.length > colCount) colCount = r.length;
    });

    var writtenRows = 0;
    if (colCount > 0) {
      var matrix = [];
      if (headers.length > 0) {
        var paddedHeader = headers.slice();
        while (paddedHeader.length < colCount) paddedHeader.push('');
        matrix.push(paddedHeader);
      }
      rows.forEach(function(r) {
        var padded = Array.isArray(r) ? r.map(sanitizeSheetCell) : [];
        while (padded.length < colCount) padded.push('');
        matrix.push(padded);
      });
      if (matrix.length > 0) {
        sheet.getRange(1, 1, matrix.length, colCount).setValues(matrix);
        writtenRows = matrix.length;
        if (headers.length > 0) {
          sheet.getRange(1, 1, 1, colCount).setFontWeight('bold');
          sheet.setFrozenRows(1);
        }
      }
    }
    if (writtenRows === 0) {
      if (prevRows > 0 && prevCols > 0) sheet.clearContents();
    } else {
      if (prevRows > writtenRows) {
        sheet.getRange(writtenRows + 1, 1, prevRows - writtenRows, Math.max(prevCols, colCount)).clearContent();
      }
      if (prevCols > colCount) {
        sheet.getRange(1, colCount + 1, writtenRows, prevCols - colCount).clearContent();
      }
    }

    return {
      ok: true,
      success: true,
      count: rows.length,
      tabName: info.tabName,
      gid: sheet.getSheetId(),
      sheetUrl: buildTabUrl(ss, sheet)
    };
  } finally {
    lock.releaseLock();
  }
}

function routeActivitySheetAction(data) {
  if (!data || !data.action) return null;
  if (data.action === 'ensureActivitySheet') return ensureActivitySheet(data);
  if (data.action === 'appendActivityRow') return appendActivityRow(data);
  if (data.action === 'replaceActivitySheet') return replaceActivitySheet(data);
  return null;
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var data = JSON.parse(raw);
    var sheetResult = routeActivitySheetAction(data);
    if (sheetResult) return jsonSheetResponse(sheetResult);
    if (typeof handleLegacyBookingAction === 'function') {
      return handleLegacyBookingAction(data, e);
    }
    return jsonSheetResponse({ ok: false, success: false, message: 'ไม่พบคำสั่งที่รองรับ' });
  } catch (err) {
    return jsonSheetResponse({ ok: false, success: false, message: err && err.message ? err.message : 'เกิดข้อผิดพลาดในระบบชีต' });
  }
}

/* Shared, dependency-free browser utilities. No private data is persisted here. */
(function (global) {
  'use strict';
  const pending = new Map();
  const cached = new Map();
  const locks = new Set();
  function storage(name) {
    const memory = new Map();
    return {
      getItem(key) { try { return global[name].getItem(key) ?? memory.get(key) ?? null; } catch { return memory.get(key) ?? null; } },
      setItem(key, value) { memory.set(key, String(value)); try { global[name].setItem(key, value); } catch {} },
      removeItem(key) { memory.delete(key); try { global[name].removeItem(key); } catch {} }
    };
  }
  const runtime = {
    scrollTop: 0,
    storage: storage('localStorage'), session: storage('sessionStorage'),
    isInAppBrowser() { return typeof navigator !== 'undefined' && /Line\/|Instagram|FBAN|FBAV|FB_IAB|Messenger/i.test(String(navigator.userAgent || '')); },
    fingerprint(value) { return JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item); },
    stripEmojis(value) { return String(value ?? '').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, ''); },
    read(key, validate) {
      try { const value = JSON.parse(localStorage.getItem(key)); return validate(value) ? value : null; } catch { return null; }
    },
    write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage can be unavailable or full. */ } },
    request(key, work, ttl = 0, force = false) {
      if (pending.has(key)) return pending.get(key);
      const previous = cached.get(key);
      if (!force && previous && Date.now() - previous.time < ttl) return Promise.resolve(previous.value);
      const promise = Promise.resolve().then(work).then(value => { if (ttl && pending.get(key) === promise) cached.set(key, { value, time: Date.now() }); return value; }).finally(() => { if (pending.get(key) === promise) pending.delete(key); });
      pending.set(key, promise); return promise;
    },
    invalidate(prefix) { for (const map of [cached, pending]) for (const key of map.keys()) if (key.startsWith(prefix)) map.delete(key); },
    lock(key) { if (locks.has(key)) return false; locks.add(key); return true; },
    unlock(key) { locks.delete(key); },
    async allDocuments(collection, pageSize = 200, alreadyOrdered = false, requireServer = false) {
      let cursor = null; const docs = []; let fromCache = false;
      for (;;) {
        let query = (alreadyOrdered ? collection : collection.orderBy(firebase.firestore.FieldPath.documentId())).limit(pageSize);
        if (cursor) query = query.startAfter(cursor);
        const page = await query.get(requireServer ? { source: 'server' } : undefined);
        fromCache = fromCache || !!page.metadata?.fromCache;
        docs.push(...page.docs);
        if (page.size < pageSize) break;
        cursor = page.docs[page.docs.length - 1];
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      return { docs, size: docs.length, fromCache, forEach: callback => docs.forEach(callback) };
    },
    skeleton(count = 3) {
      return '<div class="data-skeleton" aria-hidden="true">' + Array.from({ length: count }, () => '<div class="skeleton-card"><div class="skeleton-line"></div><div class="skeleton-line"></div><div class="skeleton-line"></div></div>').join('') + '</div>';
    },
    safeUrl(value, image = false) {
      if (typeof value !== 'string' || !value.trim()) return '';
      if (image && /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(value)) return value;
      try { const url = new URL(value, location.href); return ['http:', 'https:'].includes(url.protocol) || (image && url.protocol === 'blob:' && url.origin === location.origin) ? url.href : ''; } catch { return ''; }
    },
    escape(value) { return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;'); },
    isPermissionError(err) { return !!(err && (err.code === 'permission-denied' || (err.message && /permissions|permission-denied/i.test(err.message)))); },
    arg(value) { return runtime.escape(JSON.stringify(String(value ?? ''))); },
    image(value) { return runtime.escape(runtime.safeUrl(value, true)); },
    dimensions(width, height) { return Number.isFinite(Number(width)) && Number.isFinite(Number(height)) && Number(width) > 0 && Number(height) > 0 ? ' width="' + Math.round(Number(width)) + '" height="' + Math.round(Number(height)) + '"' : ''; },
    bindDialog(element, close) {
      if (!element) return;
      element.setAttribute('role', 'dialog'); element.setAttribute('aria-modal', 'true'); element.tabIndex = -1;
      let open = false, previous;
      const focusable = () => Array.from(element.querySelectorAll('button, a[href], input, select, textarea, [tabindex="0"]')).filter(node => node.getClientRects().length && !node.disabled);
      new MutationObserver(() => {
        const visible = element.style.display === 'flex';
        if (visible === open) return;
        open = visible;
        if (open) { previous = document.activeElement; (focusable()[0] || element).focus({ preventScroll: true }); }
        else if (previous?.isConnected) previous.focus({ preventScroll: true });
      }).observe(element, { attributes: true, attributeFilter: ['style'] });
      element.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); close(); }
        if (event.key !== 'Tab') return;
        const nodes = focusable(); const first = nodes[0] || element; const last = nodes[nodes.length - 1] || element;
        if (event.shiftKey && (document.activeElement === first || document.activeElement === element)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || document.activeElement === element)) { event.preventDefault(); first.focus(); }
      });
    },
    async compress(file, maxDimension = 1600, quality = .85) {
      const fileType = String(file?.type || '').toLowerCase();
      const allowedType = /^image\/(jpe?g|png|webp|gif|heic|heif)$/.test(fileType) || (!fileType && /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(String(file?.name || '')));
      if (!file || !allowedType || file.size > 12 * 1024 * 1024) throw new Error('กรุณาเลือกภาพขนาดไม่เกิน 12 MB');
      const url = URL.createObjectURL(file); const image = new Image();
      try {
        await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('ไฟล์ภาพไม่ถูกต้อง')); image.src = url; });
        if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 50000000) throw new Error('ภาพมีขนาดใหญ่เกินไป');
        const ratio = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio)); canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
        const context = canvas.getContext('2d'); context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(image, 0, 0, canvas.width, canvas.height);
        return { dataUrl: canvas.toDataURL('image/jpeg', quality), width: canvas.width, height: canvas.height, mimeType: 'image/jpeg' };
      } finally { URL.revokeObjectURL(url); }
    },
    paginate(container, size = 50) {
      const body = container?.querySelector('tbody');
      if (!body || body.children.length <= size) return;
      const rows = Array.from(body.children); let page = 0;
      const pager = document.createElement('div'); pager.className = 'pager';
      const previous = document.createElement('button'); previous.textContent = 'ก่อนหน้า'; previous.type = 'button'; previous.className = 'btn-secondary';
      const next = document.createElement('button'); next.textContent = 'ถัดไป'; next.type = 'button'; next.className = 'btn-secondary';
      const label = document.createElement('span');
      function render() { body.replaceChildren(...rows.slice(page * size, (page + 1) * size)); previous.disabled = page === 0; next.disabled = (page + 1) * size >= rows.length; label.textContent = 'หน้า ' + (page + 1) + ' / ' + Math.ceil(rows.length / size); }
      const turn = step => { page += step; render(); uiMotion.once(body, step > 0 ? 'ui-step-next' : 'ui-step-prev', 300); };
      previous.onclick = () => turn(-1); next.onclick = () => turn(1);
      pager.append(previous, label, next); container.appendChild(pager); render();
    },
    async api(url, action, payload = {}, retries = 0, options = {}) {
      const bodyStr = JSON.stringify({ action, ...payload });
      const useKeepalive = !!(options && options.keepalive && bodyStr.length < 60000);
      for (let attempt = 0; ; attempt++) {
        const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 20000);
        try {
          const fetchOpts = { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: bodyStr, signal: controller.signal };
          if (useKeepalive) fetchOpts.keepalive = true;
          const response = await fetch(url, fetchOpts);
          if (!response.ok) throw new Error('การเชื่อมต่อล้มเหลว');
          let result;
          try { result = await response.json(); } catch { throw new Error('ยังยืนยันผลการส่งข้อมูลไม่ได้'); }
          if (!result || (result.success !== true && result.ok !== true)) throw new Error(result?.message || 'ระบบปลายทางยังไม่ยืนยันผลสำเร็จ');
          return result;
        } catch (error) {
          if (attempt >= retries) throw error;
          await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1)));
        } finally { clearTimeout(timeout); }
      }
    }
  };
  let anchorServerMs = 0;
  let anchorPerfMs = 0;
  let timeSynced = false;
  let timeInFlight = null;
  let timeInitial = null;
  const perfNow = () => (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
  const canSyncTime = () => typeof fetch === 'function' && typeof location !== 'undefined' && /^https?:$/.test(location.protocol);
  const time = {
    sync() {
      if (timeInFlight) return timeInFlight;
      if (!canSyncTime()) { timeSynced = false; return Promise.resolve(false); }
      const basePath = location.pathname || '/index.html';
      const suffix = '?_ts=' + Math.random().toString(36).slice(2);
      const probeDate = (probeUrl, method) => {
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
        const t0 = perfNow();
        return Promise.resolve().then(() => fetch(probeUrl, { method, cache: 'no-store', signal: controller ? controller.signal : undefined }))
          .then(res => {
            const t1 = perfNow();
            if (!res || res.ok === false || (typeof res.status === 'number' && (res.status < 200 || res.status >= 300))) return null;
            const dateHdr = res.headers && typeof res.headers.get === 'function' ? res.headers.get('date') : null;
            const parsed = dateHdr ? Date.parse(dateHdr) : NaN;
            return Number.isFinite(parsed) ? { parsed, t0, t1 } : null;
          })
          .catch(() => null)
          .finally(() => { if (timer) clearTimeout(timer); });
      };
      const promise = probeDate(basePath + suffix, 'HEAD')
        .then(hit => hit || probeDate('manifest.webmanifest' + suffix, 'GET'))
        .then(hit => {
          if (!hit) { timeSynced = false; return false; }
          anchorServerMs = hit.parsed + Math.round(Math.max(0, hit.t1 - hit.t0) / 2);
          anchorPerfMs = hit.t1;
          timeSynced = true;
          return true;
        })
        .catch(() => { timeSynced = false; return false; })
        .finally(() => { if (timeInFlight === promise) timeInFlight = null; });
      timeInFlight = promise;
      timeInitial = promise;
      return promise;
    },
    ready() {
      if (timeSynced) return Promise.resolve(true);
      if (!timeInitial) timeInitial = time.sync();
      return timeInitial;
    },
    isSynced() { return timeSynced; },
    now() { return timeSynced ? Math.round(anchorServerMs + (perfNow() - anchorPerfMs)) : Date.now(); }
  };
  const geo = {
    valid(lat, lng) {
      return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
    },
    distance(lat1, lng1, lat2, lng2) {
      if (!geo.valid(lat1, lng1) || !geo.valid(lat2, lng2)) return NaN;
      const R = 6371000;
      const rad = d => d * Math.PI / 180;
      const dLat = rad(lat2 - lat1);
      const dLng = rad(lng2 - lng1);
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
      return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
    },
    parse(text) {
      if (text == null) return null;
      let s = String(text).trim();
      if (!s) return null;
      try { s = decodeURIComponent(s); } catch {}
      const match =
        s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)(?=$|[!&#\s?])/) ||
        s.match(/(?:[?&]|^)(?:q|ll|query)=(?:loc:)?[\s+]*(-?\d+(?:\.\d+)?)[\s+]*,[\s+]*(-?\d+(?:\.\d+)?)(?=$|[&#\s,;)(+])/) ||
        s.match(/\/search\/[\s+]*(-?\d+(?:\.\d+)?)[\s+]*,[\s+]*(-?\d+(?:\.\d+)?)(?=$|[/?&#\s,;)])/) ||
        s.match(/@(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?=$|[/?&#,\s])/) ||
        s.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
      if (!match) return null;
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      return geo.valid(lat, lng) ? { lat, lng } : null;
    },
    parseTime(str) {
      if (typeof str !== 'string') return null;
      const s = str.trim();
      if (!s) return null;
      const naive = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/);
      if (naive) {
        const y = Number(naive[1]), mo = Number(naive[2]), d = Number(naive[3]);
        const h = naive[4] != null ? Number(naive[4]) : 0;
        const mi = naive[5] != null ? Number(naive[5]) : 0;
        const sec = naive[6] != null ? Number(naive[6]) : 0;
        const frac = naive[7] != null ? Number(naive[7].padEnd(3, '0')) : 0;
        if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || sec > 59) return null;
        const iso = naive[1] + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0') + 'T' + String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0') + ':' + String(sec).padStart(2, '0') + (naive[7] != null ? '.' + naive[7].padEnd(3, '0') : '') + '+07:00';
        let ms = Date.parse(iso);
        if (Number.isFinite(ms)) return ms;
        if (typeof Date.UTC === 'function') return Date.UTC(y, mo - 1, d, h, mi, sec, frac) - 25200000;
        ms = Date.parse(naive[1] + '/' + String(mo).padStart(2, '0') + '/' + String(d).padStart(2, '0') + ' ' + String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0') + ':' + String(sec).padStart(2, '0') + ' GMT+0700');
        return Number.isFinite(ms) ? ms : null;
      }
      let ms = Date.parse(s);
      if (Number.isFinite(ms)) return ms;
      ms = Date.parse(s.replace(/-/g, '/').replace('T', ' ').split('.')[0]);
      return Number.isFinite(ms) ? ms : null;
    },
    status(act, timeMs = time.now()) {
      if (!act || !act.checkinLateAfter) return 'ontime';
      const lateMs = geo.parseTime(act.checkinLateAfter);
      return lateMs !== null && Number.isFinite(timeMs) && timeMs > lateMs ? 'late' : 'ontime';
    },
    window(act, nowMs = time.now()) {
      if (!act || act.active === false) return 'closed';
      const startMs = geo.parseTime(act.checkinStart);
      if (startMs !== null && nowMs < startMs) return 'before';
      const endMs = geo.parseTime(act.endDate);
      if (endMs !== null && nowMs >= endMs) return 'closed';
      return 'open';
    }
  };
  const FORM_TYPES = new Set(['text', 'textarea', 'number', 'radio', 'checkbox', 'select', 'date', 'time', 'scale', 'image_upload', 'section']);
  const form = {
    normalizeQuestion(q, idx = 0) {
      const src = q && typeof q === 'object' ? q : {};
      const type = FORM_TYPES.has(src.type) ? src.type : 'text';
      const rawOptions = Array.isArray(src.options) ? src.options : (typeof src.options === 'string' ? src.options.split(/\r?\n|,/) : []);
      const options = rawOptions.map(x => String(x ?? '').trim()).filter(Boolean);
      const rawMin = Number(src.scaleMin);
      const scaleMin = Number.isInteger(rawMin) && rawMin >= 0 && rawMin <= 9 ? rawMin : 1;
      const rawMax = Number(src.scaleMax);
      const scaleMax = Number.isInteger(rawMax) && rawMax > scaleMin && rawMax <= 10 ? rawMax : Math.max(scaleMin + 1, 5);
      const branchTargets = {};
      if (src.branchTargets && typeof src.branchTargets === 'object' && !Array.isArray(src.branchTargets)) {
        Object.keys(src.branchTargets).forEach(k => {
          const v = String(src.branchTargets[k] ?? '').trim();
          if (v) branchTargets[String(k)] = v;
        });
      }
      return {
        id: String(src.id ?? '').trim() || ('q_' + (idx + 1)),
        type,
        label: String(src.label ?? '').trim(),
        description: String(src.description ?? '').trim(),
        imageUrl: String(src.imageUrl ?? '').trim(),
        required: type === 'section' ? false : Boolean(src.required),
        options,
        allowOther: Boolean(src.allowOther),
        scaleMin,
        scaleMax,
        scaleMinLabel: String(src.scaleMinLabel ?? '').trim(),
        scaleMaxLabel: String(src.scaleMaxLabel ?? '').trim(),
        branchTargets
      };
    },
    splitSections(questions) {
      const list = Array.isArray(questions) ? questions : [];
      const sections = [{ id: 'sec_0', title: '', description: '', questions: [] }];
      list.forEach((raw, idx) => {
        const item = form.normalizeQuestion(raw, idx);
        if (item.type === 'section') {
          const next = { id: item.id, title: item.label, description: item.description, questions: [] };
          if (sections.length === 1 && sections[0].questions.length === 0 && !sections[0].title && !sections[0].description) {
            sections[0] = next;
          } else {
            sections.push(next);
          }
        } else {
          sections[sections.length - 1].questions.push(item);
        }
      });
      return sections;
    },
    nextSectionIndex(sections, currentIdx, answers) {
      if (!Array.isArray(sections) || currentIdx < 0 || currentIdx >= sections.length) return -1;
      const sec = sections[currentIdx];
      const ans = answers && typeof answers === 'object' ? answers : {};
      const qs = Array.isArray(sec?.questions) ? sec.questions : [];
      for (let i = 0; i < qs.length; i++) {
        const q = qs[i];
        if ((q.type !== 'radio' && q.type !== 'select') || !q.branchTargets) continue;
        const raw = ans[q.id] !== undefined ? ans[q.id] : ans[q.label];
        const val = raw && typeof raw === 'object' && !Array.isArray(raw) ? String(raw.value ?? '') : String(raw ?? '');
        if (!val) continue;
        const optIdx = Array.isArray(q.options) ? q.options.indexOf(val) : -1;
        const target = optIdx >= 0 ? q.branchTargets[String(optIdx)] : (val === '__other__' ? q.branchTargets['__other__'] : undefined);
        if (!target) continue;
        if (target === '__submit__') return -1;
        const targetIdx = sections.findIndex(s => s && s.id === target);
        if (targetIdx > currentIdx) return targetIdx;
      }
      return currentIdx + 1 < sections.length ? currentIdx + 1 : -1;
    },
    validateSection(sectionQuestions, answers) {
      const qs = Array.isArray(sectionQuestions) ? sectionQuestions : [];
      const ans = answers && typeof answers === 'object' ? answers : {};
      for (let i = 0; i < qs.length; i++) {
        const q = form.normalizeQuestion(qs[i], i);
        if (q.type === 'section') continue;
        const raw = ans[q.id];
        let val = raw;
        let otherFromObj = '';
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          val = Array.isArray(raw.values) ? raw.values : raw.value;
          otherFromObj = String(raw.other ?? raw.otherText ?? '');
        }
        const otherText = String(ans[q.id + '__other'] ?? otherFromObj ?? '').trim();
        const isEmpty = q.type === 'checkbox'
          ? (!Array.isArray(val) || val.length === 0)
          : (val === null || val === undefined || String(val).trim() === '');
        if (q.required && isEmpty) {
          return { ok: false, questionId: q.id, message: 'กรุณาตอบคำถาม: ' + (q.label || q.id) };
        }
        if (isEmpty) continue;
        if (q.type === 'number') {
          if (!Number.isFinite(Number(val))) return { ok: false, questionId: q.id, message: 'กรุณาระบุตัวเลขที่ถูกต้อง: ' + (q.label || q.id) };
        } else if (q.type === 'scale') {
          const n = Number(val);
          if (!Number.isFinite(n) || n < q.scaleMin || n > q.scaleMax) {
            return { ok: false, questionId: q.id, message: 'กรุณาเลือกคะแนนระหว่าง ' + q.scaleMin + ' ถึง ' + q.scaleMax + ': ' + (q.label || q.id) };
          }
        } else if (q.type === 'radio' && q.allowOther && String(val) === '__other__' && !otherText) {
          return { ok: false, questionId: q.id, message: 'กรุณาระบุรายละเอียดเพิ่มเติม: ' + (q.label || q.id) };
        } else if (q.type === 'checkbox' && q.allowOther && Array.isArray(val) && val.includes('__other__') && !otherText) {
          return { ok: false, questionId: q.id, message: 'กรุณาระบุรายละเอียดเพิ่มเติม: ' + (q.label || q.id) };
        }
      }
      return { ok: true };
    },
    formatAnswer(question, value) {
      const q = question && typeof question === 'object' ? question : {};
      if (value === null || value === undefined) return '';
      if (q.type === 'image_upload') {
        const s = typeof value === 'string' ? value.trim() : String(value.dataUrl ?? value.imageUrl ?? value.url ?? '').trim();
        return s ? 'แนบรูปภาพ' : '';
      }
      if (Array.isArray(value)) {
        return value.map(x => String(x ?? '').trim()).filter(Boolean).join(', ');
      }
      if (typeof value === 'object') {
        if (Array.isArray(value.values)) {
          const other = String(value.other ?? value.otherText ?? '').trim();
          return value.values.map(v => v === '__other__' ? other : String(v ?? '').trim()).filter(Boolean).join(', ');
        }
        if (String(value.value ?? '') === '__other__') return String(value.other ?? value.otherText ?? '').trim();
        return String(value.value ?? '').trim();
      }
      return String(value).trim();
    }
  };
  const sheets = {
    sanitizeTabName(name) {
      const cleaned = String(name ?? '')
        .replace(/[\[\]:*?/\\]/g, ' ')
        .replace(/[\x00-\x1F\x7F]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 90)
        .trim();
      return cleaned || 'DE06_Activity';
    },
    async syncTab(apiUrl, action, payload = {}) {
      if (!apiUrl || !action) return { ok: false };
      try {
        return await runtime.api(apiUrl, action, payload, 1);
      } catch (error) {
        return { ok: false, message: error?.message || 'sync_failed' };
      }
    }
  };
  const registration = {
    formatCode(act, num) {
      if (num === null || num === undefined || num === '' || !Number.isFinite(Number(num))) return '';
      const prefix = String((act && act.regPrefix) || '');
      const rawPad = Number(act && act.regPadDigits);
      const pad = Number.isInteger(rawPad) && rawPad >= 0 && rawPad <= 6 ? rawPad : 0;
      const nStr = String(Math.trunc(Number(num)));
      return prefix + (pad > 0 ? nStr.padStart(pad, '0') : nStr);
    },
    regWindow(act, nowMs = time.now()) {
      if (!act || act.active === false) return 'closed';
      const startMs = geo.parseTime(act.regStart);
      if (startMs !== null && nowMs < startMs) return 'before';
      const endMs = geo.parseTime(act.regEnd || act.endDate);
      if (endMs !== null && nowMs >= endMs) return 'closed';
      return 'open';
    },
    shapes: {
      heart: '<path d="M12 21s-7.5-4.6-9.6-9.2C1 8.6 3 5 6.5 5c2 0 3.5 1.1 5.5 3.2C14 6.1 15.5 5 17.5 5 21 5 23 8.6 21.6 11.8 19.5 16.4 12 21 12 21z"/>',
      star: '<path d="M12 2.5l2.9 6.2 6.6.7-5 4.5 1.4 6.6L12 17.2l-5.9 3.3 1.4-6.6-5-4.5 6.6-.7z"/>',
      circle: '<circle cx="12" cy="12" r="9"/>',
      square: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/>',
      triangle: '<path d="M12 3l9.5 17h-19z"/>',
      diamond: '<path d="M12 2.5l9 9.5-9 9.5-9-9.5z"/>'
    },
    groups(act) {
      if (!act || !act.regGroupEnabled || !Array.isArray(act.regGroups)) return [];
      const iconOnly = act.regGroupDisplay === 'icon';
      return act.regGroups.filter(g => g && (iconOnly || String(g.name || '').trim()));
    },
    parseLockedIds(val) {
      const raw = Array.isArray(val) ? val : String(val || '').split(/[\s,;\n]+/);
      return [...new Set(raw.map(x => String(x || '').trim()).filter(Boolean))];
    },
    sanitizeGroup(g) {
      return {
        name: String((g && g.name) || '').trim(),
        shape: registration.shapes[g && g.shape] ? g.shape : 'heart',
        color: /^#[0-9a-f]{6}$/i.test(g && g.color) ? g.color : '#133e87'
      };
    },
    groupLabel(g, fallbackIdx) {
      const n = String((g && g.name) || '').trim();
      if (n) return n;
      const shapeNames = { heart: 'หัวใจ', star: 'ดาว', circle: 'วงกลม', square: 'สี่เหลี่ยม', triangle: 'สามเหลี่ยม', diamond: 'ข้าวหลามตัด' };
      const sh = (g && shapeNames[g.shape]) || 'สัญลักษณ์';
      return fallbackIdx != null ? sh + ' ' + (fallbackIdx + 1) : sh;
    },
    groupFor(act, num) {
      const list = registration.groups(act);
      const start = Number(act && act.regStartNum);
      const n = Number(num);
      if (!list.length || !Number.isFinite(n)) return null;
      const idx = ((n - (Number.isInteger(start) ? start : 1)) % list.length + list.length) % list.length;
      return registration.sanitizeGroup(list[idx]);
    },
    assignGroup(act, num, studentId, groupCounts, rng) {
      const list = registration.groups(act);
      if (!list.length) return null;
      const sid = String(studentId || '').trim();
      if (sid) {
        const lockedIdx = list.findIndex(g => registration.parseLockedIds(g.lockedIds).includes(sid));
        if (lockedIdx >= 0) return { group: registration.sanitizeGroup(list[lockedIdx]), index: lockedIdx, locked: true };
      }
      const mode = act && act.regGroupMode ? String(act.regGroupMode) : 'sequential';
      if (mode === 'locked') return null;
      if (mode === 'random') {
        const counts = list.map((_, i) => {
          const c = groupCounts && groupCounts[String(i)];
          return Number.isFinite(Number(c)) && Number(c) >= 0 ? Number(c) : 0;
        });
        const minCount = Math.min(...counts);
        const candidates = [];
        counts.forEach((c, i) => { if (c === minCount) candidates.push(i); });
        const randVal = typeof rng === 'function' ? rng() : Math.random();
        const safeRand = Number.isFinite(randVal) ? Math.max(0, Math.min(0.999999, randVal)) : 0;
        const pick = candidates[Math.floor(safeRand * candidates.length)];
        return { group: registration.sanitizeGroup(list[pick]), index: pick, locked: false };
      }
      const start = Number(act && act.regStartNum);
      const n = Number(num);
      if (!Number.isFinite(n)) return null;
      const idx = ((n - (Number.isInteger(start) ? start : 1)) % list.length + list.length) % list.length;
      return { group: registration.sanitizeGroup(list[idx]), index: idx, locked: false };
    },
    groupIcon(group, size = 20) {
      if (!group) return '';
      const shape = registration.shapes[group.shape] || registration.shapes.heart;
      const color = /^#[0-9a-f]{6}$/i.test(group.color) ? group.color : '#133e87';
      return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="' + color + '" aria-hidden="true" style="vertical-align:middle;flex-shrink:0;">' + shape + '</svg>';
    },
    checkinWindow(act, nowMs = time.now()) {
      if (!act || !act.regCheckinEnabled) return 'disabled';
      if (act.active === false) return 'closed';
      const startMs = geo.parseTime(act.regCheckinStart);
      if (startMs !== null && nowMs < startMs) return 'before';
      const endMs = geo.parseTime(act.regCheckinEnd);
      if (endMs !== null && nowMs >= endMs) return 'closed';
      return 'open';
    }
  };
  const shortLink = (() => {
    const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
    const CODE_LEN = 6;
    const BASE = ALPHABET.length;
    const CODE_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/;

    function normalize(raw) {
      const cleaned = String(raw || '').trim().toLowerCase();
      return CODE_RE.test(cleaned) ? cleaned : '';
    }

    function fnv1a32(str, seed) {
      let h = seed >>> 0;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
      }
      return h >>> 0;
    }

    function fromId(id) {
      const s = String(id || '').trim();
      if (!s) return '';
      let h1 = fnv1a32(s, 0x811c9dc5);
      let h2 = fnv1a32('de06:' + s, 0x9e3779b9);
      let out = '';
      for (let i = 0; i < CODE_LEN; i++) {
        const v = (i % 2 === 0 ? h1 : h2) >>> 0;
        out += ALPHABET[v % BASE];
        if (i % 2 === 0) h1 = (Math.floor(h1 / BASE) ^ (h2 >>> (i + 1))) >>> 0;
        else h2 = (Math.floor(h2 / BASE) ^ (h1 >>> (i + 1))) >>> 0;
      }
      return out;
    }

    function generate(usedSet) {
      const used = usedSet instanceof Set ? usedSet : new Set(Array.isArray(usedSet) ? usedSet : []);
      const buf = (typeof crypto !== 'undefined' && crypto && typeof crypto.getRandomValues === 'function')
        ? new Uint32Array(CODE_LEN)
        : null;
      for (let attempt = 0; attempt < 64; attempt++) {
        let code = '';
        if (buf) {
          crypto.getRandomValues(buf);
          for (let i = 0; i < CODE_LEN; i++) code += ALPHABET[buf[i] % BASE];
        } else {
          for (let i = 0; i < CODE_LEN; i++) code += ALPHABET[Math.floor(Math.random() * BASE)];
        }
        if (!used.has(code)) return code;
      }
      return fromId('act-' + Date.now() + '-' + Math.random());
    }

    function codeFor(taskOrId) {
      if (!taskOrId) return '';
      if (typeof taskOrId === 'object') {
        const explicit = normalize(taskOrId.shortCode);
        if (explicit) return explicit;
        return fromId(taskOrId.id);
      }
      return fromId(taskOrId);
    }

    function resolve(tasks, ref) {
      const raw = String(ref || '').trim();
      if (!raw || !Array.isArray(tasks) || !tasks.length) return null;
      for (let i = 0; i < tasks.length; i++) {
        if (tasks[i] && tasks[i].id === raw) return tasks[i];
      }
      const norm = normalize(raw);
      if (!norm) return null;
      for (let i = 0; i < tasks.length; i++) {
        if (tasks[i] && normalize(tasks[i].shortCode) === norm) return tasks[i];
      }
      for (let i = 0; i < tasks.length; i++) {
        if (tasks[i] && tasks[i].id && fromId(tasks[i].id) === norm) return tasks[i];
      }
      return null;
    }

    function buildUrl(taskOrId, baseUrl) {
      const code = codeFor(taskOrId);
      if (!code) return '';
      const base = String(baseUrl || 'https://de06.space/').replace(/\/?$/, '/');
      return base + '?a=' + encodeURIComponent(code);
    }

    return { normalize, fromId, generate, codeFor, resolve, buildUrl };
  })();
  const uiMotion = {
    spinnerSvg: '<svg class="ui-spinner-svg" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.75" stroke-opacity="0.22"></circle><path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"></path></svg>',
    checkSvg: '<svg class="ui-icon ui-icon-sm ui-check-draw" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    reduced() {
      return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    },
    reveal(el) {
      if (!el || uiMotion.reduced()) return;
      el.classList.remove('ui-content-in');
      void el.offsetWidth;
      el.classList.add('ui-content-in');
    },
    pulse(el, cls = 'ui-val-bump') {
      if (!el || uiMotion.reduced()) return;
      el.classList.remove(cls);
      void el.offsetWidth;
      el.classList.add(cls);
    },
    // Class lives only for the length of its motion, so later re-renders do not replay it.
    once(el, cls, ms) {
      if (!el || uiMotion.reduced()) return;
      uiMotion.pulse(el, cls);
      clearTimeout(el._uiOnceTimer);
      el._uiOnceTimer = setTimeout(() => el.classList.remove(cls), ms);
    },
    // Fade a row out, then let the caller render the real state.
    leave(el, done) {
      if (!el || uiMotion.reduced()) { done(); return; }
      el.classList.add('ui-row-out');
      setTimeout(done, 150);
    },
    // Move a text-free pill from the previous segment to the next one.
    slidePill(from, to) {
      const bar = to && to.parentElement;
      if (!from || !bar || from === to || from.parentElement !== bar || !to.offsetWidth || typeof to.animate !== 'function' || uiMotion.reduced()) return;
      bar.querySelectorAll('.ui-slide-pill').forEach(node => node.remove());
      const pill = document.createElement('span');
      pill.className = 'ui-slide-pill';
      pill.setAttribute('aria-hidden', 'true');
      pill.style.cssText = 'left:' + to.offsetLeft + 'px;top:' + to.offsetTop + 'px;width:' + to.offsetWidth + 'px;height:' + to.offsetHeight + 'px;transform-origin:0 0;';
      bar.prepend(pill);
      bar.classList.add('is-sliding');
      const motion = pill.animate([
        { transform: 'translate(' + (from.offsetLeft - to.offsetLeft) + 'px,' + (from.offsetTop - to.offsetTop) + 'px) scale(' + (from.offsetWidth / to.offsetWidth) + ',' + (from.offsetHeight / to.offsetHeight) + ')' },
        { transform: 'none' }
      ], { duration: 250, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      motion.onfinish = () => {
        pill.remove();
        if (!bar.querySelector('.ui-slide-pill')) bar.classList.remove('is-sliding');
      };
    }
  };
  let navProgressEl = null;
  let navProgressTimer = null;
  const navProgress = {
    start() {
      if (typeof document === 'undefined' || !document.body) return;
      if (!navProgressEl) {
        navProgressEl = document.createElement('div');
        navProgressEl.className = 'ui-nav-progress';
        navProgressEl.setAttribute('aria-hidden', 'true');
        navProgressEl.innerHTML = '<div class="ui-nav-progress-bar"></div>';
        document.body.appendChild(navProgressEl);
      }
      clearTimeout(navProgressTimer);
      navProgressEl.classList.add('is-active');
      navProgressTimer = setTimeout(() => navProgress.stop(), 8000);
    },
    stop() {
      clearTimeout(navProgressTimer);
      navProgressTimer = null;
      if (navProgressEl) navProgressEl.classList.remove('is-active');
    }
  };
  runtime.time = time;
  runtime.geo = geo;
  runtime.form = form;
  runtime.sheets = sheets;
  runtime.registration = registration;
  runtime.shortLink = shortLink;
  runtime.motion = uiMotion;
  runtime.navProgress = navProgress;
  global.DE06 = runtime;
  if (typeof globalThis !== 'undefined' && !globalThis.DE06) globalThis.DE06 = runtime;
  if (typeof global.addEventListener === 'function') {
    global.addEventListener('scroll', () => { runtime.scrollTop = global.scrollY; }, { passive: true });
    global.addEventListener('pageshow', () => { navProgress.stop(); });
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('img[role="button"], .poll-option-card[role="button"]')) { event.preventDefault(); event.target.click(); }
    });
    // Tooltip for icon buttons: takes over the native title only while a mouse rests on the control.
    let tipHost = null, tipTimer = null, tipEl = null;
    const hideTip = () => {
      clearTimeout(tipTimer);
      if (tipEl) { tipEl.remove(); tipEl = null; }
      if (tipHost) { if (!tipHost.hasAttribute('title')) tipHost.setAttribute('title', tipHost._uiTitle); tipHost = null; }
    };
    document.addEventListener('pointerover', event => {
      if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return;
      const host = event.target.closest('button[title][aria-label], a[title][aria-label]');
      if (tipHost && tipHost.contains(event.target)) return;
      hideTip();
      const text = host && host.getAttribute('title').trim();
      if (!text) return;
      tipHost = host; host._uiTitle = text; host.removeAttribute('title');
      tipTimer = setTimeout(() => {
        if (!host.isConnected) { hideTip(); return; }
        tipEl = document.createElement('div');
        tipEl.className = 'ui-tooltip';
        tipEl.setAttribute('aria-hidden', 'true');
        tipEl.textContent = text;
        document.body.appendChild(tipEl);
        const box = host.getBoundingClientRect(), gap = 8;
        const top = box.top - tipEl.offsetHeight - gap;
        tipEl.style.top = (top < gap ? box.bottom + gap : top) + 'px';
        tipEl.style.left = Math.max(gap, Math.min(document.documentElement.clientWidth - tipEl.offsetWidth - gap, box.left + (box.width - tipEl.offsetWidth) / 2)) + 'px';
      }, 180);
    });
    document.addEventListener('pointerdown', hideTip);
    document.addEventListener('scroll', hideTip, { capture: true, passive: true });
    document.documentElement?.addEventListener?.('pointerleave', hideTip);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && canSyncTime() && (!timeSynced || (perfNow() - anchorPerfMs) >= 60000)) time.sync();
    });
  }
  if (canSyncTime()) time.ready();
})(typeof window !== 'undefined' ? window : globalThis);

// Product orders retain their own price snapshot; legacy shirt calculations remain independent.
DE06.productOptions = value => [...new Set((Array.isArray(value) ? value : String(value || '').split(',')).map(x => String(x).trim()).filter(Boolean))].slice(0, 50);
DE06.productQuote = (product, selection, quantity, requireSelection = true) => {
  const price = Number(product.price), extra = Number(product.customSizePrice || 0);
  const sale = product.salePrice === '' || product.salePrice == null ? null : Number(product.salePrice);
  const maximum = Number(product.maxQuantity || 99);
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(extra) || extra < 0 || (sale !== null && (!Number.isFinite(sale) || sale < 0 || sale > price)) || !Number.isInteger(maximum) || maximum < 1 || maximum > 999) throw new Error('กรุณาตรวจสอบราคาและจำนวนสูงสุดของสินค้า');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > maximum) throw new Error('จำนวนสินค้าไม่ถูกต้อง');
  if (requireSelection) ['designs', 'colors', 'sizes'].forEach(key => {
    const options = DE06.productOptions(product[key]);
    if (key === 'sizes' && product.hasCustomSize) options.push('ไซส์พิเศษ');
    if (options.length && !options.includes(selection[key])) throw new Error('กรุณาเลือกแบบ สี และไซส์ให้ครบ');
  });
  const unitPrice = Math.round(((sale ?? price) + (selection.sizes === 'ไซส์พิเศษ' && product.hasCustomSize ? extra : 0)) * 100) / 100;
  return { unitPrice, totalPrice: Math.round(unitPrice * quantity * 100) / 100, quantity };
};

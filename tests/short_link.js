const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const rootDir = path.join(__dirname, '..');
const runtimeCode = fs.readFileSync(path.join(rootDir, 'js', 'runtime.js'), 'utf8');
const studentCoreCode = fs.readFileSync(path.join(rootDir, 'js', 'student-core.js'), 'utf8');
const pageActivityCode = fs.readFileSync(path.join(rootDir, 'js', 'page-activity.js'), 'utf8');
const adminCode = fs.readFileSync(path.join(rootDir, 'js', 'admin.js'), 'utf8');

function makeCryptoMock() {
  return {
    randomUUID: () => crypto.randomUUID(),
    getRandomValues(arr) {
      const buf = crypto.randomBytes(arr.byteLength);
      new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength).set(buf);
      return arr;
    }
  };
}

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k)
  };
}

// =========================================================
// 1. Unit tests for DE06.shortLink in js/runtime.js
// =========================================================
const rtBox = {
  window: {},
  globalThis: {},
  crypto: makeCryptoMock(),
  console,
  setTimeout,
  clearTimeout
};
rtBox.window = rtBox;
rtBox.globalThis = rtBox;
vm.runInNewContext(runtimeCode, rtBox);

const sl = rtBox.DE06.shortLink;
assert(sl, 'DE06.shortLink must be defined');

const sampleId = 'act-registration-550e8400-e29b-41d4-a716-446655440000';
const code1 = sl.fromId(sampleId);
const code2 = sl.fromId(sampleId);
assert.strictEqual(code1, code2, 'fromId must be deterministic');
assert.strictEqual(code1.length, 6, 'short code must be 6 characters');
assert(/^[23456789abcdefghjkmnpqrstuvwxyz]{6}$/.test(code1), 'code must only use unambiguous base31 alphabet: ' + code1);
assert.strictEqual(sl.fromId(''), '');

// 1,000 UUID collision check
const seen = new Set();
for (let i = 0; i < 1000; i++) {
  const id = 'act-poll-' + crypto.randomUUID();
  const c = sl.fromId(id);
  assert(/^[23456789abcdefghjkmnpqrstuvwxyz]{6}$/.test(c), 'invalid generated fallback: ' + c);
  seen.add(c);
}
assert.strictEqual(seen.size, 1000, '1,000 random UUIDs must produce 1,000 distinct fallback codes');

// Random generator respects used set
const used = new Set(['aaaaaa', 'bbbbbb']);
for (let i = 0; i < 200; i++) {
  const g = sl.generate(used);
  assert(/^[23456789abcdefghjkmnpqrstuvwxyz]{6}$/.test(g), 'invalid random code: ' + g);
  assert(!used.has(g), 'generate must not collide with used set');
  used.add(g);
}

// Normalization and security rejection
assert.strictEqual(sl.normalize('  K7M2P9  '), 'k7m2p9');
assert.strictEqual(sl.normalize('shirt_69-a'), 'shirt_69-a');
assert.strictEqual(sl.normalize('//evil.com'), '');
assert.strictEqual(sl.normalize('https://evil.com'), '');
assert.strictEqual(sl.normalize('<script>alert(1)</script>'), '');
assert.strictEqual(sl.normalize('../admin.html'), '');
assert.strictEqual(sl.normalize('a'), '');
assert.strictEqual(sl.normalize('x'.repeat(33)), '');

// Resolution priority: exact ID -> explicit shortCode (case-insensitive) -> deterministic fallback
const sampleTasks = [
  { id: 'act-form-legacy-1234', title: 'Legacy Form' },
  { id: 'act-reg-new-9999', shortCode: 'k7m2p9', title: 'New Reg' },
  { id: 'form-pro', title: 'Form Pro' }
];
assert.strictEqual(sl.resolve(sampleTasks, 'act-form-legacy-1234').title, 'Legacy Form');
assert.strictEqual(sl.resolve(sampleTasks, 'act-reg-new-9999').title, 'New Reg');
assert.strictEqual(sl.resolve(sampleTasks, 'k7m2p9').title, 'New Reg');
assert.strictEqual(sl.resolve(sampleTasks, 'K7M2P9').title, 'New Reg');
assert.strictEqual(sl.resolve(sampleTasks, sl.fromId('act-form-legacy-1234')).title, 'Legacy Form');
assert.strictEqual(sl.resolve(sampleTasks, sl.fromId('act-form-legacy-1234').toUpperCase()).title, 'Legacy Form');
assert.strictEqual(sl.resolve(sampleTasks, sl.fromId('act-reg-new-9999')).title, 'New Reg');
assert.strictEqual(sl.resolve(sampleTasks, 'nonexistent'), null);
assert.strictEqual(sl.resolve(sampleTasks, '//evil.com'), null);

// buildUrl
assert.strictEqual(sl.buildUrl(sampleTasks[1], 'https://de06.space/'), 'https://de06.space/?a=k7m2p9');
assert.strictEqual(sl.buildUrl(sampleTasks[1], 'https://de06.space'), 'https://de06.space/?a=k7m2p9');
assert.strictEqual(sl.buildUrl(sampleTasks[0], 'https://de06.space/'), 'https://de06.space/?a=' + sl.fromId('act-form-legacy-1234'));
assert.strictEqual(sl.buildUrl('form-pro', 'http://127.0.0.1:8080/'), 'http://127.0.0.1:8080/?a=' + sl.fromId('form-pro'));
assert.strictEqual(sl.buildUrl(''), '');

// =========================================================
// 2. Integration tests for js/student-core.js + js/page-activity.js
// =========================================================
function bootStudentEnv(search, pathname = '/activity.html') {
  const listeners = {};
  const replaced = [];
  const doc = {
    hidden: false,
    addEventListener: (ev, fn) => { (listeners['doc:' + ev] = listeners['doc:' + ev] || []).push(fn); },
    getElementById: () => null,
    querySelector: () => null,
    createElement: () => ({ style: {}, focus() {}, select() {}, setSelectionRange() {}, setAttribute() {} }),
    body: { appendChild() {}, removeChild() {} },
    execCommand: () => true
  };
  const fakeDb = {
    app: { options: { projectId: 'test-proj' } },
    enablePersistence: () => Promise.resolve(),
    collection: () => ({ doc: () => ({ get: () => Promise.resolve({ exists: false }) }) })
  };
  const box = {
    window: null,
    globalThis: null,
    document: doc,
    navigator: { onLine: true, clipboard: { writeText: async () => {} } },
    location: {
      origin: 'https://de06.space',
      protocol: 'https:',
      pathname,
      search,
      hash: '',
      replace: url => replaced.push(url),
      assign: url => replaced.push(url)
    },
    URLSearchParams,
    localStorage: makeMemoryStorage(),
    sessionStorage: makeMemoryStorage(),
    crypto: makeCryptoMock(),
    firebase: {
      apps: [],
      initializeApp: () => ({}),
      firestore: () => fakeDb
    },
    addEventListener: (ev, fn) => { (listeners['win:' + ev] = listeners['win:' + ev] || []).push(fn); },
    console: { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    requestAnimationFrame: fn => fn(),
    cancelAnimationFrame: () => {}
  };
  box.window = box;
  box.globalThis = box;
  vm.runInNewContext(runtimeCode, box);
  vm.runInNewContext(studentCoreCode, box);
  vm.runInNewContext(pageActivityCode, box);
  return { box, listeners, replaced };
}

// 2A. getSafeNextUrl on index.html with short link, chat-app params, uppercase, legacy, and malicious inputs
{
  const { box } = bootStudentEnv('?a=K7M2P9&fbclid=IwAR123&openExternalBrowser=1', '/');
  assert.strictEqual(box.getSafeNextUrl(), 'activity.html?a=k7m2p9');

  box.location.search = '?a=//evil.com';
  assert.strictEqual(box.getSafeNextUrl(), '');

  box.location.search = '?a=<script>alert(1)</script>';
  assert.strictEqual(box.getSafeNextUrl(), '');

  box.location.search = '?next=activity.html%3Fa%3Dk7m2p9';
  assert.strictEqual(box.getSafeNextUrl(), 'activity.html?a=k7m2p9');

  box.location.search = '?activity=act-form-123';
  assert.strictEqual(box.getSafeNextUrl(), 'activity.html?id=act-form-123');

  box.location.search = '?form=act-form-123';
  assert.strictEqual(box.getSafeNextUrl(), 'activity.html?id=act-form-123');
}

// 2B. page-activity.js: short param before allTasks loads must NOT double-hash when sharing, and resolves cleanly once loaded
{
  const { box, listeners, replaced } = bootStudentEnv('?a=K7M2P9', '/activity.html');
  box.currentStudentId = '66000001';
  box.currentStudentName = 'ทดสอบ';
  box.loadConfigFromFirestore = () => Promise.resolve();
  (listeners['win:DOMContentLoaded'] || []).forEach(fn => fn());

  assert.strictEqual(replaced.length, 0, 'Valid ?a= must not redirect away');
  // Before allTasks finishes loading, getActivityShareUrl('') returns exact short code without double-hashing
  assert.strictEqual(box.getActivityShareUrl(''), 'https://de06.space/?a=k7m2p9');

  // Once allTasks is loaded, resolves task by shortCode and returns canonical short URL
  box.allTasks = [
    { id: 'act-reg-new-9999', shortCode: 'k7m2p9', title: 'New Reg', type: 'announcement', active: true },
    { id: 'act-legacy-0001', title: 'Legacy', type: 'announcement', active: true }
  ];
  const resolved = box.resolveCurrentActivityTask();
  assert.strictEqual(resolved.id, 'act-reg-new-9999');
  assert.strictEqual(box.getActivityShareUrl('act-reg-new-9999'), 'https://de06.space/?a=k7m2p9');
  assert.strictEqual(box.getActivityShareUrl('act-legacy-0001'), 'https://de06.space/?a=' + sl.fromId('act-legacy-0001'));
}

// 2C. page-activity.js: malicious ?a= redirects cleanly back to index.html
{
  const { box, listeners, replaced } = bootStudentEnv('?a=//evil.com', '/activity.html');
  box.currentStudentId = '66000001';
  box.currentStudentName = 'ทดสอบ';
  box.loadConfigFromFirestore = () => Promise.resolve();
  (listeners['win:DOMContentLoaded'] || []).forEach(fn => fn());
  assert.deepStrictEqual(replaced, ['index.html']);
}

// =========================================================
// 3. Integration tests for js/admin.js short link generation & copy
// =========================================================
{
  const copiedTexts = [];
  const toasts = [];
  const adminBox = {
    window: null,
    globalThis: null,
    document: {
      hidden: false,
      addEventListener: () => {},
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => ({ style: {}, focus() {}, select() {}, setSelectionRange() {}, setAttribute() {} }),
      body: { appendChild() {}, removeChild() {} },
      execCommand: () => false
    },
    navigator: {
      onLine: true,
      clipboard: {
        writeText: async text => { copiedTexts.push(text); }
      }
    },
    location: { origin: 'https://de06.space', protocol: 'https:', pathname: '/admin.html', search: '', hash: '' },
    URLSearchParams,
    localStorage: makeMemoryStorage(),
    sessionStorage: makeMemoryStorage(),
    crypto: makeCryptoMock(),
    firebase: {
      apps: [],
      initializeApp: () => ({}),
      firestore: () => ({
        app: { options: { projectId: 'test-proj' } },
        enablePersistence: () => Promise.resolve(),
        collection: () => ({})
      })
    },
    addEventListener: () => {},
    matchMedia: () => ({ matches: true }),
    requestAnimationFrame: () => {},
    console: { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    prompt: () => null,
    alert: () => {}
  };
  adminBox.window = adminBox;
  adminBox.globalThis = adminBox;
  vm.runInNewContext(runtimeCode, adminBox);
  vm.runInNewContext(adminCode, adminBox);

  // Verify copyActivityShareLink & resolvePushTargetUrl & unique shortCode generation
  adminBox.showGlobalToast = (msg, type) => toasts.push({ msg, type });
  adminBox.renderActivitiesList = () => {};
  adminBox.recordAuditLog = () => Promise.resolve();
  adminBox.markActivityChanges = () => {};
  vm.runInContext(`
    appActivities = [
      { id: 'act-poll-legacy-1', title: 'Legacy Poll', type: 'poll', active: true, order: 1 },
      { id: 'act-reg-2', shortCode: 'm8n3p4', title: 'Reg 2', type: 'registration', active: true, order: 2 }
    ];
  `, adminBox);

  adminBox.copyActivityShareLink('act-poll-legacy-1');
  adminBox.copyActivityShareLink('act-reg-2');

  const pushLegacy = adminBox.resolvePushTargetUrl('dynamic-act-poll-legacy-1');
  const pushNew = adminBox.resolvePushTargetUrl('dynamic-act-reg-2');
  assert.strictEqual(pushLegacy, 'https://de06.space/?a=' + sl.fromId('act-poll-legacy-1'));
  assert.strictEqual(pushNew, 'https://de06.space/?a=m8n3p4');

  // Add new activity & duplicate -> must get distinct valid shortCodes
  adminBox.addNewActivity('poll');
  const addedIdx = vm.runInContext('appActivities.length - 1', adminBox);
  adminBox.duplicateActivity(addedIdx);
  const acts = vm.runInContext('appActivities', adminBox);
  const added = acts[addedIdx];
  const duped = acts[addedIdx + 1];
  assert(/^[23456789abcdefghjkmnpqrstuvwxyz]{6}$/.test(added.shortCode), 'addNewActivity must generate 6-char shortCode: ' + added.shortCode);
  assert(/^[23456789abcdefghjkmnpqrstuvwxyz]{6}$/.test(duped.shortCode), 'duplicateActivity must generate 6-char shortCode: ' + duped.shortCode);
  assert.notStrictEqual(added.shortCode, duped.shortCode, 'duplicateActivity must not copy source shortCode');
  assert.notStrictEqual(added.shortCode, 'm8n3p4');
  assert.notStrictEqual(duped.shortCode, 'm8n3p4');

  setImmediate(() => {
    assert.deepStrictEqual(copiedTexts, [
      'https://de06.space/?a=' + sl.fromId('act-poll-legacy-1'),
      'https://de06.space/?a=m8n3p4'
    ]);
    assert.strictEqual(toasts.filter(t => t.msg === 'คัดลอกลิงก์แล้ว').length, 2);
    console.log('short_link unit & integration checks passed.');
  });
}

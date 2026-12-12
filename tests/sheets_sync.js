const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const runtimeCode = fs.readFileSync(path.join(root, 'js', 'runtime.js'), 'utf8');

// 1. Verify Google Apps Script syntax & required handlers
const gsPath = path.join(root, 'tools', 'google_apps_script_sheets.gs');
assert(fs.existsSync(gsPath), 'tools/google_apps_script_sheets.gs must exist');
const gsCode = fs.readFileSync(gsPath, 'utf8');
new Function(gsCode);
for (const fn of ['ensureActivitySheet', 'appendActivityRow', 'replaceActivitySheet', 'LockService']) {
  assert(gsCode.includes(fn), 'Apps Script must include ' + fn);
}

// 2. Unit test DE06.sheets.sanitizeTabName & DE06.sheets.syncTab
let fetchBehavior = async () => ({ ok: true, json: async () => ({ ok: true, gid: 12345, sheetUrl: 'https://docs.google.com/spreadsheets/d/test#gid=12345' }) });
const ctx = vm.createContext({
  URL, console, Date, Math, Number, String, Array, Object, Map, Set, Promise, setTimeout, clearTimeout, AbortController,
  fetch: (...args) => fetchBehavior(...args)
});
vm.runInContext(runtimeCode, ctx, { filename: 'js/runtime.js' });
const sheets = ctx.DE06.sheets;
assert(sheets, 'DE06.sheets must be exposed');

assert.strictEqual(sheets.sanitizeTabName('เช็คชื่อ [สัปดาห์:1] / 2*3?\\'), 'เช็คชื่อ สัปดาห์ 1 2 3');
assert.strictEqual(sheets.sanitizeTabName('   '), 'DE06_Activity');
assert.strictEqual(sheets.sanitizeTabName('ก'.repeat(120)).length, 90);

(async () => {
  const okRes = await sheets.syncTab('https://script.google.com/macros/s/test/exec', 'replaceActivitySheet', { activityId: 'a1', tabName: 'Test', headers: ['A'], rows: [['1']] });
  assert.strictEqual(okRes.ok, true);
  assert.strictEqual(okRes.gid, 12345);

  // Failure returns { ok: false } cleanly without throwing
  fetchBehavior = async () => { throw new Error('network down'); };
  const errRes = await sheets.syncTab('https://script.google.com/macros/s/test/exec', 'appendActivityRow', {});
  assert.strictEqual(errRes.ok, false);

  const missingUrlRes = await sheets.syncTab('', 'appendActivityRow', {});
  assert.strictEqual(missingUrlRes.ok, false);

  console.log('Phase 3 Google Sheets sync unit tests: sanitizeTabName, syncTab, and Apps Script syntax passed.');
})().catch(err => { console.error(err); process.exitCode = 1; });

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const runtimeCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'runtime.js'), 'utf8');

function loadRegistration(extra = {}) {
  const ctx = vm.createContext({
    URL,
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Map,
    Set,
    Promise,
    setTimeout,
    clearTimeout,
    ...extra
  });
  vm.runInContext(runtimeCode, ctx, { filename: 'js/runtime.js' });
  assert(ctx.DE06 && ctx.DE06.registration, 'DE06.registration should be exposed');
  return { registration: ctx.DE06.registration, geo: ctx.DE06.geo, runtime: ctx.DE06 };
}

const { registration, geo } = loadRegistration();

// Browser-like exposure check
const browserWindow = { addEventListener() {}, scrollY: 0 };
const browserReg = loadRegistration({ window: browserWindow, document: { addEventListener() {} } }).registration;
assert.strictEqual(typeof browserReg.formatCode, 'function');
assert.strictEqual(browserWindow.DE06.registration, browserReg);

// 1. formatCode()
assert.strictEqual(registration.formatCode({}, 1), '1');
assert.strictEqual(registration.formatCode({ regPrefix: '', regPadDigits: 0 }, 42), '42');
assert.strictEqual(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, 7), 'DE-007');
assert.strictEqual(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, 100), 'DE-100');
assert.strictEqual(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, 1000), 'DE-1000');
assert.strictEqual(registration.formatCode({ regPrefix: 'A', regPadDigits: 2 }, 0), 'A00');
assert.strictEqual(registration.formatCode({ regPrefix: 'X-', regPadDigits: 6 }, 5), 'X-000005');
// Out-of-range padding falls back to 0
assert.strictEqual(registration.formatCode({ regPrefix: 'B-', regPadDigits: -1 }, 5), 'B-5');
assert.strictEqual(registration.formatCode({ regPrefix: 'B-', regPadDigits: 7 }, 5), 'B-5');
// Invalid / empty numbers -> ''
assert.strictEqual(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, null), '');
assert.strictEqual(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, undefined), '');
assert.strictEqual(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, ''), '');
assert.strictEqual(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, NaN), '');
assert.strictEqual(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, Infinity), '');

// 2. regWindow() with Bangkok (+07:00) boundaries
const tBefore = geo.parseTime('2026-12-12T08:59:59+07:00');
const tStart = geo.parseTime('2026-12-12T09:00');
const tMid = geo.parseTime('2026-12-12T10:00+07:00');
const tEnd = geo.parseTime('2026-12-12T12:00');
const tAfter = geo.parseTime('2026-12-12T12:01+07:00');

const regAct = {
  active: true,
  regStart: '2026-12-12T09:00',
  regEnd: '2026-12-12T12:00'
};
assert.strictEqual(registration.regWindow(regAct, tBefore), 'before');
assert.strictEqual(registration.regWindow(regAct, tStart), 'open');
assert.strictEqual(registration.regWindow(regAct, tMid), 'open');
assert.strictEqual(registration.regWindow(regAct, tEnd), 'closed');
assert.strictEqual(registration.regWindow(regAct, tAfter), 'closed');
assert.strictEqual(registration.regWindow({ ...regAct, active: false }, tMid), 'closed');

// Fallback to endDate when regEnd omitted
const regFallbackEnd = {
  active: true,
  regStart: '2026-12-12T09:00',
  endDate: '2026-12-12T12:00'
};
assert.strictEqual(registration.regWindow(regFallbackEnd, tMid), 'open');
assert.strictEqual(registration.regWindow(regFallbackEnd, tEnd), 'closed');

// No window limits -> always open while active
assert.strictEqual(registration.regWindow({ active: true }, tMid), 'open');
assert.strictEqual(registration.regWindow(null, tMid), 'closed');

// 3. checkinWindow()
assert.strictEqual(registration.checkinWindow({ active: true, regCheckinEnabled: false }, tMid), 'disabled');
const ciAct = {
  active: true,
  regCheckinEnabled: true,
  regCheckinStart: '2026-12-12T09:00',
  regCheckinEnd: '2026-12-12T12:00'
};
assert.strictEqual(registration.checkinWindow(ciAct, tBefore), 'before');
assert.strictEqual(registration.checkinWindow(ciAct, tStart), 'open');
assert.strictEqual(registration.checkinWindow(ciAct, tMid), 'open');
assert.strictEqual(registration.checkinWindow(ciAct, tEnd), 'closed');
assert.strictEqual(registration.checkinWindow(ciAct, tAfter), 'closed');
assert.strictEqual(registration.checkinWindow({ ...ciAct, active: false }, tMid), 'closed');
assert.strictEqual(registration.checkinWindow({ active: true, regCheckinEnabled: true }, tMid), 'open');

// 4. groups(), groupFor(), groupIcon()
const grpAct = {
  regStartNum: 10,
  regGroupEnabled: true,
  regGroups: [
    { name: 'สีแดง', shape: 'heart', color: '#dc2626' },
    { name: 'สีน้ำเงิน', shape: 'star', color: '#2563eb' }
  ]
};
assert.strictEqual(registration.groups(grpAct).length, 2);
assert.strictEqual(registration.groups({ regGroupEnabled: false, regGroups: grpAct.regGroups }).length, 0);
assert.deepEqual(registration.groupFor(grpAct, 10), { name: 'สีแดง', shape: 'heart', color: '#dc2626' });
assert.deepEqual(registration.groupFor(grpAct, 11), { name: 'สีน้ำเงิน', shape: 'star', color: '#2563eb' });
assert.deepEqual(registration.groupFor(grpAct, 12), { name: 'สีแดง', shape: 'heart', color: '#dc2626' });
assert.strictEqual(registration.groupFor({ regGroupEnabled: false }, 10), null);
const svgHtml = registration.groupIcon({ shape: 'heart', color: '#dc2626' }, 24);
assert(svgHtml.includes('<svg') && svgHtml.includes('fill="#dc2626"') && svgHtml.includes('width="24"'));

// 5. parseLockedIds() & assignGroup() (random balanced, sequential, locked override, locked-only)
assert.deepEqual(registration.parseLockedIds(' 66000001, 66000002\n66000001 ; 66000003 '), ['66000001', '66000002', '66000003']);
assert.deepEqual(registration.parseLockedIds(['66000001', ' 66000001 ', '']), ['66000001']);

const randAct = {
  regStartNum: 1,
  regGroupEnabled: true,
  regGroupMode: 'random',
  regGroups: [
    { name: 'หัวใจแดง', shape: 'heart', color: '#dc2626', lockedIds: ['66000099'] },
    { name: 'หัวใจน้ำเงิน', shape: 'heart', color: '#2563eb', lockedIds: ['66000088'] }
  ]
};
// Locked student overrides random mode
const lockedPick = registration.assignGroup(randAct, 1, '66000088', { '0': 0, '1': 5 }, () => 0);
assert.strictEqual(lockedPick.locked, true);
assert.strictEqual(lockedPick.index, 1);
assert.strictEqual(lockedPick.group.name, 'หัวใจน้ำเงิน');

// Random mode balances toward least-filled group
const balPick = registration.assignGroup(randAct, 2, '66000001', { '0': 2, '1': 1 }, () => 0);
assert.strictEqual(balPick.locked, false);
assert.strictEqual(balPick.index, 1);
assert.strictEqual(balPick.group.name, 'หัวใจน้ำเงิน');

// Tied counts use rng
const tiePick0 = registration.assignGroup(randAct, 3, '66000002', { '0': 1, '1': 1 }, () => 0.1);
const tiePick1 = registration.assignGroup(randAct, 3, '66000002', { '0': 1, '1': 1 }, () => 0.9);
assert.strictEqual(tiePick0.index, 0);
assert.strictEqual(tiePick1.index, 1);

// Locked-only mode assigns null to unlocked students and locked group to locked students
const lockedOnlyAct = { ...randAct, regGroupMode: 'locked' };
assert.strictEqual(registration.assignGroup(lockedOnlyAct, 1, '66000001', {}), null);
assert.strictEqual(registration.assignGroup(lockedOnlyAct, 1, '66000099', {}).group.name, 'หัวใจแดง');

// Icon-only display allows blank group names and uses groupLabel fallback
const iconOnlyAct = {
  regGroupEnabled: true,
  regGroupDisplay: 'icon',
  regGroupMode: 'sequential',
  regStartNum: 1,
  regGroups: [{ name: '', shape: 'heart', color: '#dc2626' }, { name: '', shape: 'star', color: '#2563eb' }]
};
assert.strictEqual(registration.groups(iconOnlyAct).length, 2);
const iconPick = registration.assignGroup(iconOnlyAct, 1, '66000001', {});
assert.strictEqual(iconPick.group.name, '');
assert.strictEqual(iconPick.group.shape, 'heart');
assert.strictEqual(registration.groupLabel(iconPick.group, 0), 'หัวใจ 1');

console.log('ALL REGISTRATION UNIT TESTS PASSED!');

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const runtimeCode = fs.readFileSync(path.join(__dirname, '..', 'js', 'runtime.js'), 'utf8');
const ctx = vm.createContext({ URL, console, Date, Math, Number, String, Array, Object, Map, Set, Promise, setTimeout, clearTimeout });
vm.runInContext(runtimeCode, ctx, { filename: 'js/runtime.js' });
const form = ctx.DE06.form;
assert(form, 'DE06.form must be exposed');

// 1. normalizeQuestion
const qLegacy = form.normalizeQuestion({ label: 'ชื่อเล่น', type: 'text', required: true }, 0);
assert.strictEqual(qLegacy.id, 'q_1');
assert.strictEqual(qLegacy.type, 'text');
assert.strictEqual(qLegacy.required, true);
assert.deepEqual(Array.from(qLegacy.options), []);

const qScale = form.normalizeQuestion({ id: 'rate_1', label: 'ความพึงพอใจ', type: 'scale', scaleMin: 1, scaleMax: 5, scaleMinLabel: 'น้อยสุด', scaleMaxLabel: 'มากสุด' }, 1);
assert.strictEqual(qScale.scaleMin, 1);
assert.strictEqual(qScale.scaleMax, 5);
assert.strictEqual(qScale.scaleMinLabel, 'น้อยสุด');

const qSec = form.normalizeQuestion({ id: 'sec_2', type: 'section', label: 'ส่วนที่ 2', required: true }, 2);
assert.strictEqual(qSec.required, false, 'Section breaks must never be required');

// 2. splitSections
const sections = form.splitSections([
  { id: 'q1', type: 'radio', label: 'สนใจเข้าร่วมหรือไม่', options: ['เข้าร่วม', 'ไม่สะดวก'], branchTargets: { '0': 'sec_join', '1': '__submit__' }, required: true },
  { id: 'sec_join', type: 'section', label: 'ข้อมูลผู้เข้าร่วม', description: 'กรอกรายละเอียด' },
  { id: 'q2', type: 'checkbox', label: 'ช่วงเวลา', options: ['เช้า', 'บ่าย'], allowOther: true, required: true },
  { id: 'sec_end', type: 'section', label: 'ความคิดเห็น' },
  { id: 'q3', type: 'scale', label: 'คะแนน', scaleMin: 1, scaleMax: 5 }
]);
assert.strictEqual(sections.length, 3);
assert.strictEqual(sections[0].id, 'sec_0');
assert.strictEqual(sections[1].id, 'sec_join');
assert.strictEqual(sections[2].id, 'sec_end');

// 3. nextSectionIndex (normal, branching jump, __submit__, cycle/backward guard)
assert.strictEqual(form.nextSectionIndex(sections, 0, { q1: 'เข้าร่วม' }), 1);
assert.strictEqual(form.nextSectionIndex(sections, 0, { q1: 'ไม่สะดวก' }), -1);
assert.strictEqual(form.nextSectionIndex(sections, 1, {}), 2);
assert.strictEqual(form.nextSectionIndex(sections, 2, {}), -1);

const cyclicSections = form.splitSections([
  { id: 'q1', type: 'radio', label: 'ข้อ 1', options: ['ไป'], branchTargets: { '0': 'sec_0' } },
  { id: 'sec_2', type: 'section', label: 'ส่วน 2' },
  { id: 'q2', type: 'radio', label: 'ข้อ 2', options: ['ย้อน'], branchTargets: { '0': 'sec_0' } }
]);
assert.strictEqual(form.nextSectionIndex(cyclicSections, 0, { q1: 'ไป' }), 1, 'Self-loop branch must advance safely');
assert.strictEqual(form.nextSectionIndex(cyclicSections, 1, { q2: 'ย้อน' }), -1, 'Backward branch must not loop infinitely');

// 4. validateSection
assert.strictEqual(form.validateSection(sections[0].questions, {}).ok, false);
assert.strictEqual(form.validateSection(sections[0].questions, { q1: 'เข้าร่วม' }).ok, true);
assert.strictEqual(form.validateSection([{ id: 'n1', type: 'number', label: 'อายุ', required: true }], { n1: 'abc' }).ok, false);
assert.strictEqual(form.validateSection([{ id: 'n1', type: 'number', label: 'อายุ', required: true }], { n1: '20' }).ok, true);
assert.strictEqual(form.validateSection([{ id: 's1', type: 'scale', label: 'คะแนน', scaleMin: 1, scaleMax: 5 }], { s1: '9' }).ok, false);
assert.strictEqual(form.validateSection([{ id: 's1', type: 'scale', label: 'คะแนน', scaleMin: 1, scaleMax: 5 }], { s1: '4' }).ok, true);
assert.strictEqual(form.validateSection([{ id: 'r1', type: 'radio', label: 'เลือก', options: ['A'], allowOther: true, required: true }], { r1: { value: '__other__', other: '' } }).ok, false);
assert.strictEqual(form.validateSection([{ id: 'r1', type: 'radio', label: 'เลือก', options: ['A'], allowOther: true, required: true }], { r1: { value: '__other__', other: 'กำหนดเอง' } }).ok, true);
assert.strictEqual(form.validateSection([{ id: 'c1', type: 'checkbox', label: 'เลือกหลายข้อ', options: ['A'], allowOther: true, required: true }], { c1: { values: ['__other__'], other: '' } }).ok, false);
assert.strictEqual(form.validateSection([{ id: 'c1', type: 'checkbox', label: 'เลือกหลายข้อ', options: ['A'], allowOther: true, required: true }], { c1: { values: ['A', '__other__'], other: 'เพิ่ม' } }).ok, true);

// 5. formatAnswer
assert.strictEqual(form.formatAnswer({ type: 'text' }, ' สวัสดี '), 'สวัสดี');
assert.strictEqual(form.formatAnswer({ type: 'checkbox' }, { values: ['เช้า', '__other__'], other: 'เย็น' }), 'เช้า, เย็น');
assert.strictEqual(form.formatAnswer({ type: 'radio' }, { value: '__other__', other: 'อื่นๆ ระบุ' }), 'อื่นๆ ระบุ');
assert.strictEqual(form.formatAnswer({ type: 'image_upload' }, 'data:image/jpeg;base64,AAAA'), 'แนบรูปภาพ');
assert.strictEqual(form.formatAnswer({ type: 'image_upload' }, ''), '');

console.log('DE06.form unit tests: normalizeQuestion, splitSections, branching & cycle guard, validateSection, and formatAnswer passed.');

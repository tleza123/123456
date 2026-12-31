import { describe, expect, it } from 'vitest';
import { formEngine } from '../src/lib/formEngine';

describe('formEngine.ts (ported 100% from tests/forms.js)', () => {
  it('1. normalizeQuestion handles legacy defaults, scale metadata, and section required=false', () => {
    const qLegacy = formEngine.normalizeQuestion({ label: 'ชื่อเล่น', type: 'text', required: true }, 0);
    expect(qLegacy.id).toBe('q_1');
    expect(qLegacy.type).toBe('text');
    expect(qLegacy.required).toBe(true);
    expect(Array.from(qLegacy.options)).toEqual([]);

    const qScale = formEngine.normalizeQuestion(
      {
        id: 'rate_1',
        label: 'ความพึงพอใจ',
        type: 'scale',
        scaleMin: 1,
        scaleMax: 5,
        scaleMinLabel: 'น้อยสุด',
        scaleMaxLabel: 'มากสุด'
      },
      1
    );
    expect(qScale.scaleMin).toBe(1);
    expect(qScale.scaleMax).toBe(5);
    expect(qScale.scaleMinLabel).toBe('น้อยสุด');
    expect(qScale.scaleMaxLabel).toBe('มากสุด');

    const qSec = formEngine.normalizeQuestion(
      { id: 'sec_2', type: 'section', label: 'ส่วนที่ 2', required: true },
      2
    );
    expect(qSec.required).toBe(false);
  });

  it('2. splitSections splits questions into logical sections', () => {
    const sections = formEngine.splitSections([
      {
        id: 'q1',
        type: 'radio',
        label: 'สนใจเข้าร่วมหรือไม่',
        options: ['เข้าร่วม', 'ไม่สะดวก'],
        branchTargets: { '0': 'sec_join', '1': '__submit__' },
        required: true
      },
      { id: 'sec_join', type: 'section', label: 'ข้อมูลผู้เข้าร่วม', description: 'กรอกรายละเอียด' },
      { id: 'q2', type: 'checkbox', label: 'ช่วงเวลา', options: ['เช้า', 'บ่าย'], allowOther: true, required: true },
      { id: 'sec_end', type: 'section', label: 'ความคิดเห็น' },
      { id: 'q3', type: 'scale', label: 'คะแนน', scaleMin: 1, scaleMax: 5 }
    ]);
    expect(sections).toHaveLength(3);
    expect(sections[0].id).toBe('sec_0');
    expect(sections[1].id).toBe('sec_join');
    expect(sections[2].id).toBe('sec_end');
  });

  it('3. nextSectionIndex handles normal flow, branching jumps, __submit__, and cycle/backward guards', () => {
    const sections = formEngine.splitSections([
      {
        id: 'q1',
        type: 'radio',
        label: 'สนใจเข้าร่วมหรือไม่',
        options: ['เข้าร่วม', 'ไม่สะดวก'],
        branchTargets: { '0': 'sec_join', '1': '__submit__' },
        required: true
      },
      { id: 'sec_join', type: 'section', label: 'ข้อมูลผู้เข้าร่วม', description: 'กรอกรายละเอียด' },
      { id: 'q2', type: 'checkbox', label: 'ช่วงเวลา', options: ['เช้า', 'บ่าย'], allowOther: true, required: true },
      { id: 'sec_end', type: 'section', label: 'ความคิดเห็น' },
      { id: 'q3', type: 'scale', label: 'คะแนน', scaleMin: 1, scaleMax: 5 }
    ]);

    expect(formEngine.nextSectionIndex(sections, 0, { q1: 'เข้าร่วม' })).toBe(1);
    expect(formEngine.nextSectionIndex(sections, 0, { q1: 'ไม่สะดวก' })).toBe(-1);
    expect(formEngine.nextSectionIndex(sections, 1, {})).toBe(2);
    expect(formEngine.nextSectionIndex(sections, 2, {})).toBe(-1);

    const cyclicSections = formEngine.splitSections([
      { id: 'q1', type: 'radio', label: 'ข้อ 1', options: ['ไป'], branchTargets: { '0': 'sec_0' } },
      { id: 'sec_2', type: 'section', label: 'ส่วน 2' },
      { id: 'q2', type: 'radio', label: 'ข้อ 2', options: ['ย้อน'], branchTargets: { '0': 'sec_0' } }
    ]);
    expect(formEngine.nextSectionIndex(cyclicSections, 0, { q1: 'ไป' })).toBe(1);
    expect(formEngine.nextSectionIndex(cyclicSections, 1, { q2: 'ย้อน' })).toBe(-1);
  });

  it('4. validateSection enforces required, number, scale range, and allowOther details', () => {
    const sections = formEngine.splitSections([
      {
        id: 'q1',
        type: 'radio',
        label: 'สนใจเข้าร่วมหรือไม่',
        options: ['เข้าร่วม', 'ไม่สะดวก'],
        required: true
      }
    ]);

    expect(formEngine.validateSection(sections[0].questions, {}).ok).toBe(false);
    expect(formEngine.validateSection(sections[0].questions, { q1: 'เข้าร่วม' }).ok).toBe(true);
    expect(formEngine.validateSection([{ id: 'n1', type: 'number', label: 'อายุ', required: true }], { n1: 'abc' }).ok).toBe(false);
    expect(formEngine.validateSection([{ id: 'n1', type: 'number', label: 'อายุ', required: true }], { n1: '20' }).ok).toBe(true);
    expect(formEngine.validateSection([{ id: 's1', type: 'scale', label: 'คะแนน', scaleMin: 1, scaleMax: 5 }], { s1: '9' }).ok).toBe(false);
    expect(formEngine.validateSection([{ id: 's1', type: 'scale', label: 'คะแนน', scaleMin: 1, scaleMax: 5 }], { s1: '4' }).ok).toBe(true);
    expect(
      formEngine.validateSection(
        [{ id: 'r1', type: 'radio', label: 'เลือก', options: ['A'], allowOther: true, required: true }],
        { r1: { value: '__other__', other: '' } }
      ).ok
    ).toBe(false);
    expect(
      formEngine.validateSection(
        [{ id: 'r1', type: 'radio', label: 'เลือก', options: ['A'], allowOther: true, required: true }],
        { r1: { value: '__other__', other: 'กำหนดเอง' } }
      ).ok
    ).toBe(true);
    expect(
      formEngine.validateSection(
        [{ id: 'c1', type: 'checkbox', label: 'เลือกหลายข้อ', options: ['A'], allowOther: true, required: true }],
        { c1: { values: ['__other__'], other: '' } }
      ).ok
    ).toBe(false);
    expect(
      formEngine.validateSection(
        [{ id: 'c1', type: 'checkbox', label: 'เลือกหลายข้อ', options: ['A'], allowOther: true, required: true }],
        { c1: { values: ['A', '__other__'], other: 'เพิ่ม' } }
      ).ok
    ).toBe(true);
  });

  it('5. formatAnswer formats text, checkbox/radio with __other__, and image_upload', () => {
    expect(formEngine.formatAnswer({ type: 'text' }, ' สวัสดี ')).toBe('สวัสดี');
    expect(formEngine.formatAnswer({ type: 'checkbox' }, { values: ['เช้า', '__other__'], other: 'เย็น' })).toBe(
      'เช้า, เย็น'
    );
    expect(formEngine.formatAnswer({ type: 'radio' }, { value: '__other__', other: 'อื่นๆ ระบุ' })).toBe('อื่นๆ ระบุ');
    expect(formEngine.formatAnswer({ type: 'image_upload' }, 'data:image/jpeg;base64,AAAA')).toBe('แนบรูปภาพ');
    expect(formEngine.formatAnswer({ type: 'image_upload' }, '')).toBe('');
  });
});

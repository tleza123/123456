import { afterEach, describe, expect, it, vi } from 'vitest';
import { geo } from '../src/lib/geo';
import { getRegBounds, registration } from '../src/lib/registration';
import { attachGlobalRuntime } from '../src/lib/runtime';

describe('registration.ts (ported 100% from tests/registration.js)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('exposes registration on window.DE06.registration via attachGlobalRuntime', () => {
    const win: Record<string, unknown> = { addEventListener() {}, scrollY: 0 };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { hidden: false, addEventListener() {} });
    attachGlobalRuntime();
    const exposed = (win.DE06 as { registration: typeof registration }).registration;
    expect(typeof exposed.formatCode).toBe('function');
    expect(exposed).toBe(registration);
  });

  it('1. formatCode() formats prefixes, zero-padding, out-of-range padding, and empty/invalid inputs', () => {
    expect(registration.formatCode({}, 1)).toBe('1');
    expect(registration.formatCode({ regPrefix: '', regPadDigits: 0 }, 42)).toBe('42');
    expect(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, 7)).toBe('DE-007');
    expect(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, 100)).toBe('DE-100');
    expect(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, 1000)).toBe('DE-1000');
    expect(registration.formatCode({ regPrefix: 'A', regPadDigits: 2 }, 0)).toBe('A00');
    expect(registration.formatCode({ regPrefix: 'X-', regPadDigits: 6 }, 5)).toBe('X-000005');

    // Out-of-range padding falls back to 0
    expect(registration.formatCode({ regPrefix: 'B-', regPadDigits: -1 }, 5)).toBe('B-5');
    expect(registration.formatCode({ regPrefix: 'B-', regPadDigits: 7 }, 5)).toBe('B-5');

    // Invalid / empty numbers -> ''
    expect(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, null)).toBe('');
    expect(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, undefined)).toBe('');
    expect(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, '')).toBe('');
    expect(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, NaN)).toBe('');
    expect(registration.formatCode({ regPrefix: 'DE-', regPadDigits: 3 }, Infinity)).toBe('');
  });

  it('2. regWindow() respects Bangkok (+07:00) boundaries and endDate fallback', () => {
    const tBefore = geo.parseTime('2026-12-12T08:59:59+07:00')!;
    const tStart = geo.parseTime('2026-12-12T09:00')!;
    const tMid = geo.parseTime('2026-12-12T10:00+07:00')!;
    const tEnd = geo.parseTime('2026-12-12T12:00')!;
    const tAfter = geo.parseTime('2026-12-12T12:01+07:00')!;

    const regAct = { active: true, regStart: '2026-12-12T09:00', regEnd: '2026-12-12T12:00' };
    expect(registration.regWindow(regAct, tBefore)).toBe('before');
    expect(registration.regWindow(regAct, tStart)).toBe('open');
    expect(registration.regWindow(regAct, tMid)).toBe('open');
    expect(registration.regWindow(regAct, tEnd)).toBe('closed');
    expect(registration.regWindow(regAct, tAfter)).toBe('closed');
    expect(registration.regWindow({ ...regAct, active: false }, tMid)).toBe('closed');

    const regFallbackEnd = { active: true, regStart: '2026-12-12T09:00', endDate: '2026-12-12T12:00' };
    expect(registration.regWindow(regFallbackEnd, tMid)).toBe('open');
    expect(registration.regWindow(regFallbackEnd, tEnd)).toBe('closed');

    expect(registration.regWindow({ active: true }, tMid)).toBe('open');
    expect(registration.regWindow(null, tMid)).toBe('closed');
  });

  it('3. checkinWindow() handles disabled, active=false, and time boundaries', () => {
    const tBefore = geo.parseTime('2026-12-12T08:59:59+07:00')!;
    const tStart = geo.parseTime('2026-12-12T09:00')!;
    const tMid = geo.parseTime('2026-12-12T10:00+07:00')!;
    const tEnd = geo.parseTime('2026-12-12T12:00')!;
    const tAfter = geo.parseTime('2026-12-12T12:01+07:00')!;

    expect(registration.checkinWindow({ active: true, regCheckinEnabled: false }, tMid)).toBe('disabled');
    const ciAct = {
      active: true,
      regCheckinEnabled: true,
      regCheckinStart: '2026-12-12T09:00',
      regCheckinEnd: '2026-12-12T12:00'
    };
    expect(registration.checkinWindow(ciAct, tBefore)).toBe('before');
    expect(registration.checkinWindow(ciAct, tStart)).toBe('open');
    expect(registration.checkinWindow(ciAct, tMid)).toBe('open');
    expect(registration.checkinWindow(ciAct, tEnd)).toBe('closed');
    expect(registration.checkinWindow(ciAct, tAfter)).toBe('closed');
    expect(registration.checkinWindow({ ...ciAct, active: false }, tMid)).toBe('closed');
    expect(registration.checkinWindow({ active: true, regCheckinEnabled: true }, tMid)).toBe('open');
  });

  it('4. groups(), groupFor(), and groupIcon() resolve sequential groups and SVG markup', () => {
    const grpAct = {
      regStartNum: 10,
      regGroupEnabled: true,
      regGroups: [
        { name: 'สีแดง', shape: 'heart' as const, color: '#dc2626' },
        { name: 'สีน้ำเงิน', shape: 'star' as const, color: '#2563eb' }
      ]
    };
    expect(registration.groups(grpAct)).toHaveLength(2);
    expect(registration.groups({ regGroupEnabled: false, regGroups: grpAct.regGroups })).toHaveLength(0);
    expect(registration.groupFor(grpAct, 10)).toEqual({ name: 'สีแดง', shape: 'heart', color: '#dc2626' });
    expect(registration.groupFor(grpAct, 11)).toEqual({ name: 'สีน้ำเงิน', shape: 'star', color: '#2563eb' });
    expect(registration.groupFor(grpAct, 12)).toEqual({ name: 'สีแดง', shape: 'heart', color: '#dc2626' });
    expect(registration.groupFor({ regGroupEnabled: false }, 10)).toBeNull();

    const svgHtml = registration.groupIcon({ shape: 'heart', color: '#dc2626' }, 24);
    expect(svgHtml).toContain('<svg');
    expect(svgHtml).toContain('fill="#dc2626"');
    expect(svgHtml).toContain('width="24"');
  });

  it('5. parseLockedIds() & assignGroup() support random balanced, sequential, locked override, locked-only, and icon-only', () => {
    expect(registration.parseLockedIds(' 66000001, 66000002\n66000001 ; 66000003 ')).toEqual([
      '66000001',
      '66000002',
      '66000003'
    ]);
    expect(registration.parseLockedIds(['66000001', ' 66000001 ', ''])).toEqual(['66000001']);

    const randAct = {
      regStartNum: 1,
      regGroupEnabled: true,
      regGroupMode: 'random' as const,
      regGroups: [
        { name: 'หัวใจแดง', shape: 'heart' as const, color: '#dc2626', lockedIds: ['66000099'] },
        { name: 'หัวใจน้ำเงิน', shape: 'heart' as const, color: '#2563eb', lockedIds: ['66000088'] }
      ]
    };

    const lockedPick = registration.assignGroup(randAct, 1, '66000088', { '0': 0, '1': 5 }, () => 0)!;
    expect(lockedPick.locked).toBe(true);
    expect(lockedPick.index).toBe(1);
    expect(lockedPick.group.name).toBe('หัวใจน้ำเงิน');

    const balPick = registration.assignGroup(randAct, 2, '66000001', { '0': 2, '1': 1 }, () => 0)!;
    expect(balPick.locked).toBe(false);
    expect(balPick.index).toBe(1);
    expect(balPick.group.name).toBe('หัวใจน้ำเงิน');

    const tiePick0 = registration.assignGroup(randAct, 3, '66000002', { '0': 1, '1': 1 }, () => 0.1)!;
    const tiePick1 = registration.assignGroup(randAct, 3, '66000002', { '0': 1, '1': 1 }, () => 0.9)!;
    expect(tiePick0.index).toBe(0);
    expect(tiePick1.index).toBe(1);

    const lockedOnlyAct = { ...randAct, regGroupMode: 'locked' as const };
    expect(registration.assignGroup(lockedOnlyAct, 1, '66000001', {})).toBeNull();
    expect(registration.assignGroup(lockedOnlyAct, 1, '66000099', {})!.group.name).toBe('หัวใจแดง');

    const iconOnlyAct = {
      regGroupEnabled: true,
      regGroupDisplay: 'icon' as const,
      regGroupMode: 'sequential' as const,
      regStartNum: 1,
      regGroups: [
        { name: '', shape: 'heart' as const, color: '#dc2626' },
        { name: '', shape: 'star' as const, color: '#2563eb' }
      ]
    };
    expect(registration.groups(iconOnlyAct)).toHaveLength(2);
    const iconPick = registration.assignGroup(iconOnlyAct, 1, '66000001', {})!;
    expect(iconPick.group.name).toBe('');
    expect(iconPick.group.shape).toBe('heart');
    expect(registration.groupLabel(iconPick.group, 0)).toBe('หัวใจ 1');
  });

  it('getRegBounds() computes startNum, endNum, and total with defaults', () => {
    expect(getRegBounds(null)).toEqual({ startNum: 1, endNum: 100, total: 100 });
    expect(getRegBounds({ regStartNum: 10, regEndNum: 25 })).toEqual({ startNum: 10, endNum: 25, total: 16 });
    expect(getRegBounds({ regStartNum: 10, regEndNum: 5 })).toEqual({ startNum: 10, endNum: 109, total: 100 });
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runtime } from '../src/lib/runtime';
import { API_URL, sheets, syncRowToMasterSheet } from '../src/services/sheetsService';

describe('sheetsService.ts & tools/google_apps_script_sheets.gs (ported 100% from tests/sheets_sync.js)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('1. verifies tools/google_apps_script_sheets.gs exists, parses cleanly, and defines required handlers', () => {
    const gsPath = path.resolve(process.cwd(), 'tools', 'google_apps_script_sheets.gs');
    expect(fs.existsSync(gsPath)).toBe(true);
    const gsCode = fs.readFileSync(gsPath, 'utf8');
    expect(() => new Function(gsCode)).not.toThrow();
    for (const fn of ['ensureActivitySheet', 'appendActivityRow', 'replaceActivitySheet', 'LockService']) {
      expect(gsCode).toContain(fn);
    }
  });

  it('2. sheets.sanitizeTabName() strips forbidden characters, falls back when blank, and caps at 90 chars', () => {
    expect(sheets.sanitizeTabName('เช็คชื่อ [สัปดาห์:1] / 2*3?\\')).toBe('เช็คชื่อ สัปดาห์ 1 2 3');
    expect(sheets.sanitizeTabName('   ')).toBe('DE06_Activity');
    expect(sheets.sanitizeTabName('ก'.repeat(120))).toHaveLength(90);
    expect(runtime.sheets).toBe(sheets);
  });

  it('3. sheets.syncTab() handles success, network failure without throwing, and missing URL', async () => {
    vi.stubGlobal('fetch', async () => ({
      ok: true,
      json: async () => ({
        ok: true,
        gid: 12345,
        sheetUrl: 'https://docs.google.com/spreadsheets/d/test#gid=12345'
      })
    }));

    const okRes = await sheets.syncTab('https://script.google.com/macros/s/test/exec', 'replaceActivitySheet', {
      activityId: 'a1',
      tabName: 'Test',
      headers: ['A'],
      rows: [['1']]
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.gid).toBe(12345);

    // Failure returns { ok: false } cleanly without throwing (fast-forward retry delay with fake timers)
    vi.useFakeTimers();
    vi.stubGlobal('fetch', async () => {
      throw new Error('network down');
    });
    const errPromise = sheets.syncTab('https://script.google.com/macros/s/test/exec', 'appendActivityRow', {});
    await vi.runAllTimersAsync();
    const errRes = await errPromise;
    expect(errRes.ok).toBe(false);

    const missingUrlRes = await sheets.syncTab('', 'appendActivityRow', {});
    expect(missingUrlRes.ok).toBe(false);
  });

  it('4. syncRowToMasterSheet() skips when MASTER_SHEET_URL is absent and dispatches sanitized payload when set', () => {
    const spy = vi.spyOn(sheets, 'syncTab').mockResolvedValue({ ok: true });

    syncRowToMasterSheet({ MASTER_SHEET_URL: '' }, { id: 'a1', title: 'Test' }, '66000001', ['ID'], ['66000001']);
    expect(spy).not.toHaveBeenCalled();

    syncRowToMasterSheet(
      { MASTER_SHEET_URL: 'https://docs.google.com/spreadsheets/d/abc' },
      { id: 'a1', title: 'เช็คชื่อ [1/2]', sheetTabName: '' },
      '66000001',
      ['ID'],
      ['66000001']
    );
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(API_URL, 'appendActivityRow', {
      activityId: 'a1',
      tabName: 'เช็คชื่อ 1 2',
      headers: ['ID'],
      rowKey: '66000001',
      rowValues: ['66000001']
    });
  });
});

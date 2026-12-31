import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { shortLink } from '../src/lib/shortLink';
import {
  DEFAULT_DE_SHOP_ACTIVITY,
  getSafeNextPath,
  resolveActivity,
  resolveDeShopActivityId,
  sectionToSpaPath,
  translateLegacyTargetToSpaPath
} from '../src/services/configService';
import type { Activity } from '../src/types/activity';

describe('shortLink.ts & configService.ts (ported 100% from tests/short_link.js)', () => {
  it('1. fromId() is deterministic, 6 chars, base31 alphabet, and collision-free across 1,000 UUIDs', () => {
    const sampleId = 'act-registration-550e8400-e29b-41d4-a716-446655440000';
    const code1 = shortLink.fromId(sampleId);
    const code2 = shortLink.fromId(sampleId);
    expect(code1).toBe(code2);
    expect(code1).toHaveLength(6);
    expect(code1).toMatch(/^[23456789abcdefghjkmnpqrstuvwxyz]{6}$/);
    expect(shortLink.fromId('')).toBe('');

    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const id = 'act-poll-' + crypto.randomUUID();
      const c = shortLink.fromId(id);
      expect(c).toMatch(/^[23456789abcdefghjkmnpqrstuvwxyz]{6}$/);
      seen.add(c);
    }
    expect(seen.size).toBe(1000);
  });

  it('2. generate() produces valid base31 codes and respects used set', () => {
    const used = new Set<string>(['aaaaaa', 'bbbbbb']);
    for (let i = 0; i < 200; i++) {
      const g = shortLink.generate(used);
      expect(g).toMatch(/^[23456789abcdefghjkmnpqrstuvwxyz]{6}$/);
      expect(used.has(g)).toBe(false);
      used.add(g);
    }
  });

  it('3. normalize() trims, lowercases, and rejects malicious or out-of-bounds inputs', () => {
    expect(shortLink.normalize('  K7M2P9  ')).toBe('k7m2p9');
    expect(shortLink.normalize('shirt_69-a')).toBe('shirt_69-a');
    expect(shortLink.normalize('//evil.com')).toBe('');
    expect(shortLink.normalize('https://evil.com')).toBe('');
    expect(shortLink.normalize('<script>alert(1)</script>')).toBe('');
    expect(shortLink.normalize('../admin.html')).toBe('');
    expect(shortLink.normalize('a')).toBe('');
    expect(shortLink.normalize('x'.repeat(33))).toBe('');
  });

  it('4. resolve() prioritizes exact ID -> explicit shortCode -> deterministic fromId fallback', () => {
    const sampleTasks: Activity[] = [
      { id: 'act-form-legacy-1234', title: 'Legacy Form', type: 'form' },
      { id: 'act-reg-new-9999', shortCode: 'k7m2p9', title: 'New Reg', type: 'registration' },
      { id: 'form-pro', title: 'Form Pro', type: 'form' }
    ];
    expect(shortLink.resolve(sampleTasks, 'act-form-legacy-1234')?.title).toBe('Legacy Form');
    expect(shortLink.resolve(sampleTasks, 'act-reg-new-9999')?.title).toBe('New Reg');
    expect(shortLink.resolve(sampleTasks, 'k7m2p9')?.title).toBe('New Reg');
    expect(shortLink.resolve(sampleTasks, 'K7M2P9')?.title).toBe('New Reg');
    expect(shortLink.resolve(sampleTasks, shortLink.fromId('act-form-legacy-1234'))?.title).toBe('Legacy Form');
    expect(shortLink.resolve(sampleTasks, shortLink.fromId('act-form-legacy-1234').toUpperCase())?.title).toBe(
      'Legacy Form'
    );
    expect(shortLink.resolve(sampleTasks, shortLink.fromId('act-reg-new-9999'))?.title).toBe('New Reg');
    expect(shortLink.resolve(sampleTasks, 'nonexistent')).toBeNull();
    expect(shortLink.resolve(sampleTasks, '//evil.com')).toBeNull();
  });

  it('5. buildUrl() normalizes base URL and encodes explicit or fallback short code', () => {
    const sampleTasks: Activity[] = [
      { id: 'act-form-legacy-1234', title: 'Legacy Form', type: 'form' },
      { id: 'act-reg-new-9999', shortCode: 'k7m2p9', title: 'New Reg', type: 'registration' }
    ];
    expect(shortLink.buildUrl(sampleTasks[1], 'https://de06.space/')).toBe('https://de06.space/?a=k7m2p9');
    expect(shortLink.buildUrl(sampleTasks[1], 'https://de06.space')).toBe('https://de06.space/?a=k7m2p9');
    expect(shortLink.buildUrl(sampleTasks[0], 'https://de06.space/')).toBe(
      'https://de06.space/?a=' + shortLink.fromId('act-form-legacy-1234')
    );
    expect(shortLink.buildUrl('form-pro', 'http://127.0.0.1:8080/')).toBe(
      'http://127.0.0.1:8080/?a=' + shortLink.fromId('form-pro')
    );
    expect(shortLink.buildUrl('')).toBe('');
  });

  it('6. getSafeNextPath() & translateLegacyTargetToSpaPath() sanitize params and translate legacy URLs', () => {
    expect(getSafeNextPath('?a=K7M2P9&fbclid=IwAR123&openExternalBrowser=1')).toBe('/activity/item/k7m2p9');
    expect(getSafeNextPath('?a=//evil.com')).toBe('');
    expect(getSafeNextPath('?a=<script>alert(1)</script>')).toBe('');
    expect(getSafeNextPath('?next=activity.html%3Fa%3Dk7m2p9')).toBe('/activity/item/k7m2p9');
    expect(getSafeNextPath('?activity=act-form-123')).toBe('/activity/item/act-form-123');
    expect(getSafeNextPath('?form=act-form-123')).toBe('/activity/item/act-form-123');

    // Resolves canonical /activity/<type>/<id> when allTasks is provided
    const sampleList: Activity[] = [
      { id: 'act-form-legacy-1234', title: 'Legacy Form', type: 'form', active: true },
      { id: 'act-reg-new-9999', shortCode: 'k7m2p9', title: 'New Reg', type: 'registration', active: true }
    ];
    expect(getSafeNextPath('?a=K7M2P9', '', sampleList)).toBe('/activity/register/act-reg-new-9999');
    expect(getSafeNextPath('?activity=act-form-legacy-1234', '', sampleList)).toBe('/activity/form/act-form-legacy-1234');

    // Reject open redirects / protocol-relative / javascript: URLs
    expect(getSafeNextPath('?next=//evil.com')).toBe('');
    expect(getSafeNextPath('?next=https://evil.com')).toBe('');
    expect(getSafeNextPath('?next=javascript:alert(1)')).toBe('');

    // Legacy HTML pages map cleanly to 3-part SPA routes
    expect(translateLegacyTargetToSpaPath('booking.html')).toBe('/activity/shop/booking-shirt');
    expect(translateLegacyTargetToSpaPath('shop.html?catalog=1')).toBe('/activity/shop');
    expect(translateLegacyTargetToSpaPath('forms.html')).toBe('/activity/form');
    expect(translateLegacyTargetToSpaPath('history.html')).toBe('/history');
    expect(translateLegacyTargetToSpaPath('/activities/act-reg-new-9999', sampleList)).toBe('/activity/register/act-reg-new-9999');
    expect(translateLegacyTargetToSpaPath('/activity/poll')).toBe('/activity/vote');
    expect(sectionToSpaPath('upload-section')).toBe('/activity/shop/booking-shirt?mode=reupload');
    expect(sectionToSpaPath('dynamic-act-poll-1')).toBe('/activity/item/act-poll-1');
  });

  it('7. resolveActivity() supports DE Shop fallback when no booking activity exists in allTasks', () => {
    const tasksWithoutBooking: Activity[] = [
      { id: 'act-reg-new-9999', shortCode: 'k7m2p9', title: 'New Reg', type: 'registration', active: true },
      { id: 'act-legacy-0001', title: 'Legacy', type: 'announcement', active: true }
    ];

    // Resolves shortCode and legacy id
    expect(resolveActivity(tasksWithoutBooking, 'k7m2p9')?.id).toBe('act-reg-new-9999');
    expect(resolveActivity(tasksWithoutBooking, 'K7M2P9')?.id).toBe('act-reg-new-9999');
    expect(resolveActivity(tasksWithoutBooking, shortLink.fromId('act-legacy-0001'))?.id).toBe('act-legacy-0001');

    // DE Shop fallback aliases
    for (const alias of ['booking-shirt', 'booking-section', 'shop-section', 'upload-section', 'done-section']) {
      const resolved = resolveActivity(tasksWithoutBooking, alias);
      expect(resolved).toEqual(DEFAULT_DE_SHOP_ACTIVITY);
      expect(resolved).not.toBe(DEFAULT_DE_SHOP_ACTIVITY);
    }
    expect(resolveDeShopActivityId(tasksWithoutBooking)).toBe('booking-shirt');

    // When a real booking document exists, use it instead of fallback
    const tasksWithBooking: Activity[] = [
      { id: 'custom-shirt-69', title: 'เสื้อช็อป 69', type: 'booking', active: true },
      ...tasksWithoutBooking
    ];
    expect(resolveDeShopActivityId(tasksWithBooking)).toBe('custom-shirt-69');
    expect(resolveActivity(tasksWithBooking, 'custom-shirt-69')?.title).toBe('เสื้อช็อป 69');
    expect(resolveActivity(tasksWithBooking, 'booking-section')).toBeNull();
    expect(resolveActivity(tasksWithoutBooking, '//evil.com')).toBeNull();
  });
});

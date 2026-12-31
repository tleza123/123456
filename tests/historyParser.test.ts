import { describe, expect, it } from 'vitest';
import {
  buildBookingHistoryRow,
  buildSubmissionHistoryRow,
  historyDate,
  historyImageUrl,
  historyUrl
} from '../src/lib/historyParser';
import type { Activity } from '../src/types/activity';

describe('historyParser.ts (ported 100% from tests/usage_history.js)', () => {
  it('1. historyDate() parses Thai Buddhist Era strings, Firestore timestamps, and rejects invalid dates', () => {
    expect(historyDate('12/9/2569 14:35:00')).toBe(Date.parse('2026-09-12T14:35:00+07:00'));
    expect(historyDate({ seconds: 100 })).toBe(100000);
    expect(historyDate({ toMillis: () => 54321 })).toBe(54321);
    expect(historyDate('invalid')).toBe(0);
    expect(historyDate(null)).toBe(0);
  });

  it('2. historyUrl() & historyImageUrl() enforce https/raster data URLs and reject XSS/SVG payloads', () => {
    expect(historyUrl('javascript:alert(1)')).toBe('');
    expect(historyUrl('data:image/svg+xml;base64,AAAA')).toBe('');
    expect(historyUrl('http://example.test/a')).toBe('');
    expect(historyUrl('https://example.test/a')).toBe('https://example.test/a');

    expect(historyImageUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==', true)).toBe(
      'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
    );
    expect(historyImageUrl('data:image/svg+xml;base64,AAAA', true)).toBe('');
    expect(historyImageUrl('https://example.test/photo.webp', false)).toBe('https://example.test/photo.webp');
    expect(historyImageUrl('https://lh3.googleusercontent.com/d/abc', false)).toBe(
      'https://lh3.googleusercontent.com/d/abc'
    );
  });

  it('3. buildBookingHistoryRow() handles multi-slip, legacy slipUrl, slipUrls, and never invents paidAmount', () => {
    const booking = buildBookingHistoryRow(
      {
        summary: 'M 1 ตัว',
        totalPrice: 300,
        status: 'paid',
        slips: [
          { imageUrl: 'https://example.test/a', transferDateTime: '12/9/2569 14:35' },
          { url: 'https://example.test/b' }
        ]
      },
      'bookings'
    );
    expect(booking.slips).toHaveLength(2);
    expect(booking.paid).toBe(true);
    expect(booking.totalPrice).toBe(300);
    expect(booking.paidAmount).toBeNull();
    expect(booking.canManageSlips).toBe(true);

    const legacy = buildBookingHistoryRow({ slipUrl: 'https://example.test/a', paidAmount: 0 }, 'orders_shirts');
    expect(legacy.slips).toHaveLength(1);
    expect(legacy.paidAmount).toBe(0);
    expect(legacy.canManageSlips).toBe(false);

    const slipUrlsOnly = buildBookingHistoryRow({ slipUrls: ['https://example.test/a'] }, 'bookings');
    expect(slipUrlsOnly.slips).toHaveLength(1);
  });

  it('4. buildSubmissionHistoryRow() preserves XSS text unexecuted, keeps zero answers, renders raster images, and rejects SVG', () => {
    const row = buildSubmissionHistoryRow(
      {
        activityTitle: '<img onerror=alert(1)>',
        formData: {
          คำถาม: '<script>bad()</script>',
          zero: 0,
          แนบรูปภาพ: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
          รูปจากลิงก์: 'https://example.test/photo.webp',
          สคริปต์แฝง: 'data:image/svg+xml;base64,AAAA'
        }
      },
      'dynamic_submissions'
    );

    expect(row.type).toBe('form');
    expect(row.title).toContain('<img onerror=alert(1)>');

    const byQ = Object.fromEntries((row.answers || []).map(a => [a.question, a]));
    expect(byQ['คำถาม'].textAnswer).toBe('<script>bad()</script>');
    expect(byQ['zero'].textAnswer).toBe('0');
    expect(byQ['แนบรูปภาพ'].imageUrls).toEqual(['data:image/jpeg;base64,/9j/4AAQSkZJRg==']);
    expect(byQ['แนบรูปภาพ'].textAnswer).toBe('');
    expect(byQ['รูปจากลิงก์'].imageUrls).toEqual(['https://example.test/photo.webp']);
    expect(byQ['สคริปต์แฝง'].imageUrls).toEqual([]);
  });

  it('5. buildSubmissionHistoryRow() supports votes, comments, registrations, product orders, and sorting timestamps', () => {
    const tasks: Activity[] = [
      { id: 'poll', title: 'โพลเลือกสีเสื้อ', type: 'poll' },
      { id: 'reg1', title: 'ลงทะเบียน', type: 'registration', regGroupDisplay: 'icon' }
    ];

    const bookingRow = buildBookingHistoryRow(
      { studentId: 'one', summary: 'M 1', totalPrice: 300, updatedAt: { seconds: 1 } },
      'bookings'
    );
    const voteLegacy = buildSubmissionHistoryRow(
      { studentId: 'one', activityId: 'poll', optionText: 'A', timestamp: { seconds: 2 } },
      'votes',
      tasks
    );
    const voteDynamic = buildSubmissionHistoryRow(
      { studentId: 'one', activityId: 'poll', formType: 'vote', optionText: 'B', timestamp: { seconds: 3 } },
      'dynamic_submissions',
      tasks
    );
    const commentRow = buildSubmissionHistoryRow(
      { studentId: 'one', message: 'hello', createdAt: { seconds: 4 } },
      'comments',
      tasks
    );

    const rows = [bookingRow, voteLegacy, voteDynamic, commentRow].sort((a, b) => b.time - a.time);
    expect(rows).toHaveLength(4);
    expect(rows[0].type).toBe('comment');
    expect(rows[1].type).toBe('vote');
    expect(rows[1].optionText).toBe('B');
    expect(rows[1].title).toContain('โพลเลือกสีเสื้อ');

    const regRow = buildSubmissionHistoryRow(
      {
        activityId: 'reg1',
        formType: 'registration',
        regCode: 'DE-007',
        regGroup: { name: '', shape: 'heart', color: '#dc2626' },
        checkedIn: true,
        checkedInAt: '2026-09-12T09:00:00+07:00',
        registeredAt: '2026-09-12T08:00:00+07:00'
      },
      'dynamic_submissions',
      tasks
    );
    expect(regRow.regCode).toBe('DE-007');
    expect(regRow.regGroupDisplay).toBe('icon');
    expect(regRow.checkedIn).toBe(true);
  });
});

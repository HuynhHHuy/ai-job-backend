import { formatDateOnly, parseDateOnly, todayVn } from './date-vn.js';

describe('date-vn (BR-08)', () => {
  it('computes today in Asia/Ho_Chi_Minh across the UTC midnight boundary', () => {
    // 16:59:59 UTC is 23:59:59 VN (same date).
    expect(todayVn(new Date('2026-12-11T16:59:59.000Z'))).toBe('2026-12-11');
    // 17:00:00 UTC is 00:00:00 VN the next day.
    expect(todayVn(new Date('2026-12-11T17:00:00.000Z'))).toBe('2026-12-12');
  });

  it('roundtrips YYYY-MM-DD with parseDateOnly and formatDateOnly', () => {
    const parsed = parseDateOnly('2027-01-31');
    expect(parsed.toISOString()).toBe('2027-01-31T00:00:00.000Z');
    expect(formatDateOnly(parsed)).toBe('2027-01-31');
  });
});

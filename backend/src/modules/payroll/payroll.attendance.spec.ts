import { describe, expect, it } from 'vitest';
import { isFullAttendance } from './payroll.calc.js';

describe('isFullAttendance (thưởng chuyên cần)', () => {
  const day = (status = 'done', lateMinutes = 0) => ({ status, lateMinutes, cong: 1 });
  const check = (days: Record<string, ReturnType<typeof day>>, workDays = 27, excusedDays?: string[]) =>
    isFullAttendance({ days, workDays, standardDays: 27, maxLateDays: 10, excusedDays });

  it('đủ công, không quên quẹt, không muộn thì đạt', () => {
    expect(check({ a: day() })).toBe(true);
  });

  it('muộn đúng 10 ngày vẫn đạt, 11 ngày thì không', () => {
    const late = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`d${i}`, day('done', 5)]));
    expect(check(late(10))).toBe(true);
    expect(check(late(11))).toBe(false);
  });

  it('quên quẹt ra thì không đạt', () => {
    expect(check({ a: day('auto_out') })).toBe(false);
    expect(check({ a: day('missing_out') })).toBe(false);
  });

  it('nghỉ phép / lễ được tính như đủ công, nhưng ngày lễ đi làm không tính hai lần', () => {
    expect(check({ a: day() }, 25, ['x', 'y'])).toBe(true);
    expect(check({ a: day() }, 25, ['x'])).toBe(false);
    expect(check({ a: day() }, 26, ['a'])).toBe(false);
  });

  it('thiếu công thì không đạt', () => {
    expect(check({ a: day() }, 26)).toBe(false);
  });
});

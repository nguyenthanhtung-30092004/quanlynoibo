import { describe, expect, it } from 'vitest';
import { holidayExtras, parseSpecialDays, sanitizeSpecialDay, specialDaysOfMonth } from './special-days.js';

describe('sanitizeSpecialDay', () => {
  it('hệ số chỉ nhận 1, 2, 3; phạt âm về 0', () => {
    expect(sanitizeSpecialDay({ name: ' Tết ', congMultiplier: 5, overtimeMultiplier: 2, penalty: -1 })).toEqual({
      name: 'Tết',
      congMultiplier: 1,
      overtimeMultiplier: 2,
      penalty: 0,
    });
  });

  it('không còn gì đặc biệt thì là bỏ ngày (null)', () => {
    expect(sanitizeSpecialDay({ congMultiplier: 1, overtimeMultiplier: 1, penalty: 0 })).toBeNull();
  });
});

describe('parseSpecialDays / specialDaysOfMonth', () => {
  it('bỏ mục hỏng, lọc đúng tháng', () => {
    const all = parseSpecialDays(
      JSON.stringify({
        '2026-12-31': { overtimeMultiplier: 2 },
        '2027-01-01': { congMultiplier: 2, overtimeMultiplier: 2, penalty: 500_000 },
        sai: { congMultiplier: 2 },
      }),
    );
    expect(Object.keys(all)).toEqual(['2026-12-31', '2027-01-01']);
    expect(Object.keys(specialDaysOfMonth(all, '2027-01'))).toEqual(['2027-01-01']);
    expect(parseSpecialDays('không phải json')).toEqual({});
  });
});

describe('holidayExtras', () => {
  const special = {
    '2027-01-01': { name: 'Tết', congMultiplier: 2, overtimeMultiplier: 2, penalty: 500_000 },
    '2027-01-02': { name: 'Tết', congMultiplier: 1, overtimeMultiplier: 3, penalty: 0 },
  };

  it('x2 công làm 1 công thêm 1 công; x2 tăng ca 3 giờ thêm 3 giờ; x3 tăng ca 1,5 giờ thêm 3 giờ', () => {
    const days = {
      '2027-01-01': { cong: 1, overtimeHours: 3 },
      '2027-01-02': { cong: 1, overtimeHours: 1.5 },
      '2027-01-05': { cong: 1, overtimeHours: 2 },
    };
    expect(holidayExtras(days, special)).toEqual({ cong: 1, overtimeHours: 6 });
  });

  it('nửa công ngày x2 thì thêm nửa công; không đi làm thì không thêm gì', () => {
    expect(holidayExtras({ '2027-01-01': { cong: 0.5, overtimeHours: 0 } }, special)).toEqual({ cong: 0.5, overtimeHours: 0 });
    expect(holidayExtras({}, special)).toEqual({ cong: 0, overtimeHours: 0 });
  });
});

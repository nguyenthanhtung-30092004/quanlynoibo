import { describe, expect, it } from 'vitest';
import { computePayroll, dayBonus, holidayInput, monthLateMinutes, monthOvertimeHours, standardDays } from './calc';
import type { PayrollConfig, PayrollEntry } from './types';

const config: PayrollConfig = {
  levels: [
    { label: 'Bậc 1', note: '', base: 4_200_000 },
    { label: 'Bậc 2', note: '', base: 4_400_000 },
  ],
  standardDaysOffset: 4,
  topBase: { threshold: 55_000_000, base: 5_000_000 },
  dailyBonuses: [
    { threshold: 2_000_000, bonus: 50_000 },
    { threshold: 2_500_000, bonus: 100_000 },
  ],
  monthlyBonus: { threshold: 30_000_000, bonus: 100_000 },
  overRate: { threshold: 30_000_000, percent: 10 },
  latePenaltyPerMinute: 0,
  overtimePerHour: 0,
  // 0 để các phép tính khác không bị lẫn thưởng chuyên cần; phần này có bộ test riêng ở cuối file
  attendanceBonus: 0,
  maxLateDays: 10,
  // 0 để các phép tính khác không bị lẫn tiền ăn; phần tiền ăn có bộ test riêng bên dưới
  mealPerMonth: 0,
  // 0 để các phép tính khác không bị lẫn khoản bảo hiểm; phần bảo hiểm có bộ test riêng bên dưới
  insuranceDefault: 0,
  allowances: { manager: 1_000_000, training: 500_000, posting: 300_000 },
};

const entry = (over: Partial<PayrollEntry> = {}): PayrollEntry => ({
  level: 0,
  workDays: 27,
  adjustment: 0,
  note: '',
  insurance: null,
  advance: 0,
  allowances: [],
  deductions: [],
  ...over,
});

describe('standardDays', () => {
  it('công chuẩn = số ngày − 4', () => {
    expect(standardDays(31, 4)).toBe(27);
    expect(standardDays(30, 4)).toBe(26);
    expect(standardDays(29, 4)).toBe(25);
    expect(standardDays(28, 4)).toBe(24);
  });
});

describe('dayBonus', () => {
  it('chỉ tính mốc cao nhất, không cộng dồn', () => {
    expect(dayBonus(1_999_999, config.dailyBonuses)).toBe(0);
    expect(dayBonus(2_000_000, config.dailyBonuses)).toBe(50_000);
    expect(dayBonus(2_499_999, config.dailyBonuses)).toBe(50_000);
    expect(dayBonus(2_500_000, config.dailyBonuses)).toBe(100_000);
    expect(dayBonus(9_000_000, config.dailyBonuses)).toBe(100_000);
  });
});

describe('ngày đặc biệt (lễ, Tết)', () => {
  const special = {
    '2027-01-01': { name: 'Tết Dương lịch', congMultiplier: 2, overtimeMultiplier: 2, penalty: 500_000 },
    '2027-01-02': { name: 'Tết Dương lịch', congMultiplier: 1, overtimeMultiplier: 2, penalty: 500_000 },
  };

  it('holidayInput: x2 công làm 1 công thêm 1 công, x2 tăng ca làm 3 giờ thêm 3 giờ; phạt theo ngày nghỉ', () => {
    const h = holidayInput(
      { '2027-01-01': { cong: 1, overtimeHours: 3 }, '2027-01-03': { cong: 1, overtimeHours: 2 } },
      special,
      ['2027-01-02'],
    );
    expect(h).toEqual({
      cong: 1,
      overtimeHours: 3,
      penalties: [{ day: '2027-01-02', name: 'Tết Dương lịch', amount: 500_000 }],
    });
  });

  it('công thêm nhân lương cứng, giờ thêm nhân tiền tăng ca; tiền ăn và tiền ăn tăng ca giữ theo số thật; phạt trừ vào tổng', () => {
    const c = { ...config, overtimePerHour: 20_000, mealPerMonth: 600_000 };
    const base = { config: c, daysInMonth: 31, daily: {}, entry: entry({ workDays: 25 }), overtimeHours: 3 };
    const plain = computePayroll(base);
    const r = computePayroll({
      ...base,
      holiday: { cong: 1, overtimeHours: 3, penalties: [{ day: '2027-01-02', name: '', amount: 500_000 }] },
    });
    expect(r.baseSalary).toBe(Math.round((4_200_000 / 27) * 26));
    expect(r.overtimePay).toBe(6 * 20_000);
    expect(r.mealPay).toBe(plain.mealPay);
    expect(r.overtimeMealPay).toBe(plain.overtimeMealPay);
    expect(r.holidayPenaltyTotal).toBe(500_000);
    expect(r.total).toBe(plain.total + (r.baseSalary - plain.baseSalary) + 3 * 20_000 - 500_000);
  });
});

describe('phụ cấp (trưởng phòng, đào tạo, đăng bài)', () => {
  it('được tick loại nào thì cộng mức của loại đó vào tổng lương', () => {
    const r = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry({ allowances: ['manager'] }) });
    expect(r.allowances).toEqual([{ key: 'manager', label: 'Trưởng phòng', amount: 1_000_000 }]);
    expect(r.allowanceTotal).toBe(1_000_000);
    expect(r.total).toBe(4_200_000 + 1_000_000);
  });

  it('tick nhiều loại thì cộng dồn', () => {
    const r = computePayroll({
      config,
      daysInMonth: 31,
      daily: {},
      entry: entry({ allowances: ['posting', 'training'] }),
    });
    expect(r.allowanceTotal).toBe(500_000 + 300_000);
    expect(r.total).toBe(4_200_000 + 800_000);
  });

  it('không tick thì không được cộng', () => {
    const r = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry() });
    expect(r.allowances).toEqual([]);
    expect(r.allowanceTotal).toBe(0);
    expect(r.total).toBe(4_200_000);
  });

  it('mức đặt 0 thì không hiện dòng phụ cấp', () => {
    const zero = { ...config, allowances: { ...config.allowances, training: 0 } };
    const r = computePayroll({ config: zero, daysInMonth: 31, daily: {}, entry: entry({ allowances: ['training'] }) });
    expect(r.allowances).toEqual([]);
  });

  it('phụ cấp cố định, không chia theo công', () => {
    const r = computePayroll({
      config,
      daysInMonth: 31,
      daily: {},
      entry: entry({ allowances: ['manager'], workDays: 13.5 }),
    });
    expect(r.allowanceTotal).toBe(1_000_000);
  });
});

describe('khoản trừ do lỗi', () => {
  it('trừ tổng các khoản vào tổng lương và giữ lý do từng khoản', () => {
    const deductions = [
      { amount: 100_000, reason: 'Sai giờ xe' },
      { amount: 50_000, reason: '' },
    ];
    const r = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry({ deductions }) });
    expect(r.deductionTotal).toBe(150_000);
    expect(r.deductions).toEqual(deductions);
    expect(r.total).toBe(4_200_000 - 150_000);
  });

  it('khoản số 0 hoặc âm bị bỏ, không biến thành cộng tiền', () => {
    const deductions = [
      { amount: 0, reason: 'chưa nhập' },
      { amount: -20_000, reason: 'nhập nhầm' },
    ];
    const r = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry({ deductions }) });
    expect(r.deductions).toEqual([]);
    expect(r.total).toBe(4_200_000);
  });

  it('trưởng phòng bị trừ lỗi thì cộng phụ cấp rồi trừ khoản lỗi', () => {
    const r = computePayroll({
      config,
      daysInMonth: 31,
      daily: {},
      entry: entry({ allowances: ['manager'], deductions: [{ amount: 200_000, reason: 'Làm mất vé' }] }),
    });
    expect(r.total).toBe(4_200_000 + 1_000_000 - 200_000);
  });
});

describe('khoản cộng thêm', () => {
  it('cộng tổng các khoản vào tổng lương, giữ lý do; khoản 0 hoặc âm bị bỏ', () => {
    const additions = [
      { amount: 300_000, reason: 'Thưởng nóng' },
      { amount: 0, reason: 'chưa nhập' },
      { amount: -50_000, reason: 'nhập nhầm' },
    ];
    const r = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry({ additions }) });
    expect(r.additionTotal).toBe(300_000);
    expect(r.additions).toEqual([{ amount: 300_000, reason: 'Thưởng nóng' }]);
    expect(r.total).toBe(4_200_000 + 300_000);
  });

  it('bản lưu cũ chưa có khoản cộng thì coi như không có; có cả cộng lẫn trừ thì tính cả hai', () => {
    expect(computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry({ additions: undefined }) }).total).toBe(4_200_000);
    const r = computePayroll({
      config,
      daysInMonth: 31,
      daily: {},
      entry: entry({ additions: [{ amount: 500_000, reason: '' }], deductions: [{ amount: 200_000, reason: '' }] }),
    });
    expect(r.total).toBe(4_200_000 + 500_000 - 200_000);
  });
});

describe('ứng lương', () => {
  it('trừ vào tổng lương', () => {
    const r = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry({ advance: 1_000_000 }) });
    expect(r.advance).toBe(1_000_000);
    expect(r.total).toBe(4_200_000 - 1_000_000);
  });

  it('không ứng thì không trừ', () => {
    const r = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry() });
    expect(r.advance).toBe(0);
    expect(r.total).toBe(4_200_000);
  });

  it('số âm không biến thành cộng thêm tiền', () => {
    const r = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry({ advance: -500_000 }) });
    expect(r.advance).toBe(0);
    expect(r.total).toBe(4_200_000);
  });
});

describe('bảo hiểm', () => {
  const withDefault = { ...config, insuranceDefault: 567_000 };

  it('chưa điền thì không trừ, kể cả công thức cũ còn lưu mức mặc định', () => {
    const r = computePayroll({ config: withDefault, daysInMonth: 31, daily: {}, entry: entry() });
    expect(r.insurance).toBe(0);
    expect(r.total).toBe(4_200_000);
  });

  it('đã điền thì trừ đúng số đó', () => {
    const r = computePayroll({ config: withDefault, daysInMonth: 31, daily: {}, entry: entry({ insurance: 700_000 }) });
    expect(r.insurance).toBe(700_000);
    expect(r.total).toBe(4_200_000 - 700_000);
  });

  it('điền 0 là không trừ', () => {
    const r = computePayroll({ config: withDefault, daysInMonth: 31, daily: {}, entry: entry({ insurance: 0 }) });
    expect(r.insurance).toBe(0);
    expect(r.total).toBe(4_200_000);
  });
});

describe('computePayroll', () => {
  it('đủ công, không có doanh số: chỉ có lương cứng', () => {
    const r = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry() });
    expect(r.baseSalary).toBe(4_200_000);
    expect(r.total).toBe(4_200_000);
  });

  it('lương cứng tính theo công thực tế (31 ngày: chia 27)', () => {
    const r = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry({ workDays: 20 }) });
    expect(r.baseSalary).toBe(Math.round((4_200_000 / 27) * 20));
  });

  it('làm hơn công chuẩn thì được hơn', () => {
    const r = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry({ workDays: 29 }) });
    expect(r.baseSalary).toBeGreaterThan(4_200_000);
  });

  it('chưa nhập công thì lương cứng bằng 0', () => {
    const r = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry({ workDays: null }) });
    expect(r.baseSalary).toBe(0);
  });

  it('thưởng ngày + thưởng tháng + 10% phần vượt', () => {
    const daily = {
      '2026-10-01': { commission: 2_200_000, tickets: 4 },
      '2026-10-02': { commission: 2_600_000, tickets: 5 },
      '2026-10-03': { commission: 1_900_000, tickets: 3 },
      '2026-10-04': { commission: 28_000_000, tickets: 30 },
    };
    const r = computePayroll({ config, daysInMonth: 31, daily, entry: entry() });
    expect(r.commission).toBe(34_700_000);
    expect(r.bonusDays.map((d) => d.bonus)).toEqual([50_000, 100_000, 100_000]);
    expect(r.dailyBonus).toBe(250_000);
    expect(r.monthlyBonus).toBe(100_000);
    expect(r.overBonus).toBe(470_000);
    expect(r.total).toBe(4_200_000 + 250_000 + 100_000 + 470_000);
  });

  it('chưa tới mốc 30 triệu thì không có thưởng tháng và phần vượt', () => {
    const daily = { '2026-10-01': { commission: 29_999_999, tickets: 9 } };
    const r = computePayroll({ config, daysInMonth: 31, daily, entry: entry() });
    expect(r.monthlyBonus).toBe(0);
    expect(r.overBonus).toBe(0);
  });

  it('đạt 55 triệu thì lương cứng là 5 triệu thay cho bậc', () => {
    const daily = { '2026-10-01': { commission: 55_000_000, tickets: 99 } };
    const r = computePayroll({ config, daysInMonth: 31, daily, entry: entry({ level: 1 }) });
    expect(r.baseSource).toBe('top');
    expect(r.base).toBe(5_000_000);
    expect(r.baseSalary).toBe(5_000_000);
  });

  it('chưa đạt 55 triệu thì theo bậc đã chọn', () => {
    const daily = { '2026-10-01': { commission: 54_999_999, tickets: 99 } };
    const r = computePayroll({ config, daysInMonth: 31, daily, entry: entry({ level: 1 }) });
    expect(r.baseSource).toBe('level');
    expect(r.base).toBe(4_400_000);
  });

  it('điều chỉnh tay được cộng / trừ vào tổng', () => {
    const plus = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry({ adjustment: 300_000 }) });
    const minus = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry({ adjustment: -200_000 }) });
    expect(plus.total).toBe(4_500_000);
    expect(minus.total).toBe(4_000_000);
  });

  it('vào muộn: trừ số phút muộn × mức trừ mỗi phút khỏi tổng lương', () => {
    const late = { ...config, latePenaltyPerMinute: 1_000 };
    const r = computePayroll({ config: late, daysInMonth: 31, daily: {}, entry: entry(), lateMinutes: 45 });
    expect(r.lateMinutes).toBe(45);
    expect(r.latePenalty).toBe(45_000);
    expect(r.total).toBe(4_200_000 - 45_000);
  });

  it('mức trừ bằng 0 hoặc không có phút muộn thì không trừ gì', () => {
    const free = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry(), lateMinutes: 120 });
    expect(free.latePenalty).toBe(0);
    expect(free.total).toBe(4_200_000);
    const onTime = computePayroll({
      config: { ...config, latePenaltyPerMinute: 1_000 },
      daysInMonth: 31,
      daily: {},
      entry: entry(),
    });
    expect(onTime.latePenalty).toBe(0);
    expect(onTime.total).toBe(4_200_000);
  });

  it('trừ muộn cộng được với điều chỉnh tay', () => {
    const late = { ...config, latePenaltyPerMinute: 2_000 };
    const r = computePayroll({
      config: late,
      daysInMonth: 31,
      daily: {},
      entry: entry({ adjustment: 100_000 }),
      lateMinutes: 10,
    });
    expect(r.total).toBe(4_200_000 - 20_000 + 100_000);
  });
});

describe('monthLateMinutes', () => {
  const cell = (lateMinutes: number, over: { overridden?: boolean; status?: 'done' | 'working' } = {}) => ({
    lateMinutes,
    overridden: over.overridden ?? false,
    status: over.status ?? ('done' as const),
  });

  it('cộng phút muộn của các ngày đã quẹt đủ vào / ra', () => {
    expect(monthLateMinutes({ '2026-10-01': cell(5), '2026-10-02': cell(0), '2026-10-03': cell(20) })).toBe(25);
  });

  it('bỏ qua ngày Admin đã chỉnh tay và ngày chưa quẹt ra', () => {
    expect(
      monthLateMinutes({
        '2026-10-01': cell(30, { overridden: true }),
        '2026-10-02': cell(15, { status: 'working' }),
        '2026-10-03': cell(10),
      }),
    ).toBe(10);
  });

  it('ngày muộn từ 30 phút đã bị trừ nửa công nên không trừ tiền vào muộn nữa', () => {
    expect(monthLateMinutes({ '2026-10-01': cell(29), '2026-10-02': cell(30), '2026-10-03': cell(90) })).toBe(29);
  });

  it('không có ngày nào thì là 0', () => {
    expect(monthLateMinutes({})).toBe(0);
  });
});

describe('tăng ca', () => {
  it('cộng giờ tăng ca của từng ngày trong tháng', () => {
    expect(monthOvertimeHours({ '2026-10-01': { overtimeHours: 1.5 }, '2026-10-02': { overtimeHours: 0 }, '2026-10-03': { overtimeHours: 3 } })).toBe(4.5);
    expect(monthOvertimeHours({})).toBe(0);
  });

  it('tiền tăng ca = số giờ × mức mỗi giờ, cộng vào tổng lương', () => {
    const r = computePayroll({
      config: { ...config, overtimePerHour: 25_000 },
      daysInMonth: 31,
      daily: {},
      entry: entry({ workDays: 0 }),
      overtimeHours: 6.5,
    });
    expect(r).toMatchObject({ overtimeHours: 6.5, overtimePay: 162_500 });
    expect(r.total).toBe(162_500);
  });

  it('mức tăng ca 0 thì không cộng tiền; không truyền giờ thì coi như 0', () => {
    expect(computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry(), overtimeHours: 5 }).overtimePay).toBe(0);
    expect(
      computePayroll({ config: { ...config, overtimePerHour: 25_000 }, daysInMonth: 31, daily: {}, entry: entry() }).overtimePay,
    ).toBe(0);
  });
});

describe('tiền ăn và tiền ăn tăng ca', () => {
  const meal = { ...config, mealPerMonth: 600_000 };

  it('tiền ăn = 600.000 ÷ công chuẩn × công thực tế, cộng vào tổng lương', () => {
    // Tháng 31 ngày: công chuẩn 27; đi 25 công -> 600.000 / 27 * 25 = 555.556
    const r = computePayroll({ config: meal, daysInMonth: 31, daily: {}, entry: entry({ workDays: 25 }) });
    expect(r.mealPay).toBe(Math.round((600_000 / 27) * 25));
    const without = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry({ workDays: 25 }) });
    expect(r.total - without.total).toBe(r.mealPay);
  });

  it('đi đủ công thì được trọn 600.000', () => {
    expect(computePayroll({ config: meal, daysInMonth: 30, daily: {}, entry: entry({ workDays: 26 }) }).mealPay).toBe(600_000);
  });

  it('tăng ca cộng dồn cả tháng, đủ 3 giờ = 1 công ngày ăn, phần lẻ bỏ', () => {
    const at = (overtimeHours: number) =>
      computePayroll({ config: meal, daysInMonth: 31, daily: {}, entry: entry(), overtimeHours });
    expect(at(2.5)).toMatchObject({ overtimeMealDays: 0, overtimeMealPay: 0 });
    expect(at(3)).toMatchObject({ overtimeMealDays: 1, overtimeMealPay: Math.round(600_000 / 27) });
    expect(at(8.5)).toMatchObject({ overtimeMealDays: 2, overtimeMealPay: Math.round((600_000 / 27) * 2) });
    // Tiền ăn tăng ca cộng thêm vào tổng, độc lập với tiền tăng ca theo giờ
    expect(at(6).total - at(0).total).toBe(at(6).overtimeMealPay);
  });

  it('mức tiền ăn để 0 thì không tính cả hai khoản', () => {
    const r = computePayroll({ config, daysInMonth: 31, daily: {}, entry: entry(), overtimeHours: 9 });
    expect(r).toMatchObject({ mealPay: 0, overtimeMealDays: 3, overtimeMealPay: 0 });
  });
});

describe('thưởng chuyên cần', () => {
  const withBonus = { ...config, attendanceBonus: 500_000 };
  const day = (over: { status?: 'done' | 'auto_out' | 'missing_out'; lateMinutes?: number } = {}) => ({
    status: over.status ?? ('done' as const),
    lateMinutes: over.lateMinutes ?? 0,
    cong: 1,
  });
  const calc = (
    attendanceDays: Record<string, ReturnType<typeof day>> | undefined,
    workDays = 27,
    excusedDays?: string[],
  ) =>
    computePayroll({ config: withBonus, daysInMonth: 31, daily: {}, entry: entry({ workDays }), attendanceDays, excusedDays });

  it('đủ công, không quên quẹt, không muộn: được thưởng', () => {
    expect(calc({ '2026-10-01': day() }).attendanceBonus).toBe(500_000);
  });

  it('muộn đúng 10 ngày vẫn được, 11 ngày thì mất', () => {
    const late = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`d${i}`, day({ lateMinutes: 5 })]));
    expect(calc(late(10)).attendanceBonus).toBe(500_000);
    expect(calc(late(11)).attendanceBonus).toBe(0);
  });

  it('quên quẹt ra một ngày thì mất thưởng', () => {
    expect(calc({ a: day(), b: day({ status: 'auto_out' }) }).attendanceBonus).toBe(0);
    expect(calc({ a: day({ status: 'missing_out' }) }).attendanceBonus).toBe(0);
  });

  it('thiếu công (nghỉ) thì mất thưởng', () => {
    expect(calc({ a: day() }, 26).attendanceBonus).toBe(0);
  });

  it('thiếu công nhưng bù bằng ngày nghỉ phép / lễ thì vẫn được thưởng', () => {
    expect(calc({ a: day() }, 25, ['2026-10-05', '2026-10-06']).attendanceBonus).toBe(500_000);
    expect(calc({ a: day() }, 25, ['2026-10-05']).attendanceBonus).toBe(0);
  });

  it('ngày lễ mà vẫn đi làm thì không tính bù hai lần', () => {
    expect(calc({ '2026-10-05': day() }, 26, ['2026-10-05']).attendanceBonus).toBe(0);
  });

  it('không có dữ liệu chấm công thì không thưởng; thưởng cộng vào tổng lương', () => {
    expect(calc(undefined).attendanceBonus).toBe(0);
    expect(calc({ a: day() }).total - calc(undefined).total).toBe(500_000);
  });
});

import { describe, expect, it } from 'vitest';
import { DEFAULT_PAYROLL_CONFIG, EMPTY_PAYROLL_ENTRY, type PayrollConfig, type PayrollEntry } from './payroll.config.js';
import { monthLateMinutes, payrollTotal } from './payroll.calc.js';
import { PayrollService } from './payroll.service.js';

/** Công thức gọn để dễ tính tay: chỉ lương cứng + tiền ăn, các khoản khác tắt */
const config: PayrollConfig = {
  ...DEFAULT_PAYROLL_CONFIG,
  levels: [{ label: 'Bậc 1', note: '', base: 4_200_000 }],
  dailyBonuses: [],
  monthlyBonus: { threshold: 0, bonus: 0 },
  overRate: { threshold: 0, percent: 0 },
  topBase: { threshold: 0, base: 0 },
  latePenaltyPerMinute: 0,
  overtimePerHour: 0,
  mealPerMonth: 0,
  insuranceDefault: 0,
};
const entry = (over: Partial<PayrollEntry> = {}): PayrollEntry => ({ ...EMPTY_PAYROLL_ENTRY, ...over });
const total = (over: Partial<Parameters<typeof payrollTotal>[0]> = {}) =>
  payrollTotal({
    config,
    daysInMonth: 31,
    dailyCommission: [],
    entry: entry(),
    workDays: 27,
    lateMinutes: 0,
    overtimeHours: 0,
    ...over,
  });

describe('payrollTotal (khớp computePayroll ở frontend)', () => {
  it('lương cứng chia theo công: 4.200.000 ÷ 27 × 25', () => {
    expect(total({ workDays: 25 })).toBe(Math.round((4_200_000 / 27) * 25));
  });

  it('tiền ăn theo công và tiền ăn tăng ca (đủ 3 giờ = 1 công)', () => {
    const meal = { ...config, mealPerMonth: 600_000 };
    expect(total({ config: meal, workDays: 25, overtimeHours: 8.5 }) - total({ workDays: 25 })).toBe(
      Math.round((600_000 / 27) * 25) + Math.round((600_000 / 27) * 2),
    );
  });

  it('trừ bảo hiểm, ứng lương, khoản trừ do lỗi; cộng phụ cấp', () => {
    const t = total({
      config: { ...config, allowances: { manager: 1_000_000, training: 0, posting: 0 } },
      entry: entry({ insurance: 500_000, advance: 1_000_000, allowances: ['manager'], deductions: [{ amount: 200_000, reason: '' }] }),
    });
    expect(t).toBe(4_200_000 + 1_000_000 - 500_000 - 1_000_000 - 200_000);
  });

  it('ignoreDeductions: bỏ vào muộn, bảo hiểm, ứng lương, lỗi; vẫn cộng phụ cấp', () => {
    const t = total({
      config: { ...config, latePenaltyPerMinute: 1_000, allowances: { manager: 1_000_000, training: 0, posting: 0 } },
      lateMinutes: 20,
      entry: entry({ insurance: 500_000, advance: 1_000_000, allowances: ['manager'], deductions: [{ amount: 200_000, reason: '' }] }),
      ignoreDeductions: true,
    });
    expect(t).toBe(4_200_000 + 1_000_000);
  });

  it('khoản cộng: cộng vào tổng, vẫn tính khi bỏ qua khoản trừ (xếp hạng)', () => {
    const e = entry({ additions: [{ amount: 300_000, reason: 'Thưởng' }, { amount: 0, reason: '' }] });
    expect(total({ entry: e })).toBe(total() + 300_000);
    expect(total({ entry: e, ignoreDeductions: true })).toBe(total({ ignoreDeductions: true }) + 300_000);
  });

  it('ngày đặc biệt: công thêm nhân lương cứng, giờ thêm nhân tiền tăng ca, không đụng tiền ăn; phạt là khoản trừ', () => {
    const c = { ...config, overtimePerHour: 20_000, mealPerMonth: 600_000 };
    const plain = total({ config: c, workDays: 25, overtimeHours: 3 });
    const holiday = total({ config: c, workDays: 25, overtimeHours: 3, holidayCong: 1, holidayOvertimeHours: 3 });
    expect(holiday - plain).toBe(Math.round((4_200_000 / 27) * 26) - Math.round((4_200_000 / 27) * 25) + 3 * 20_000);
    expect(total({ holidayPenalty: 500_000 })).toBe(total() - 500_000);
    expect(total({ holidayPenalty: 500_000, ignoreDeductions: true })).toBe(total());
  });

  it('phút muộn: bỏ ngày muộn từ 30 phút (đã trừ nửa công) và ngày Admin chỉnh tay', () => {
    expect(
      monthLateMinutes({
        a: { status: 'done', overridden: false, lateMinutes: 10, overtimeHours: 0 },
        b: { status: 'done', overridden: false, lateMinutes: 45, overtimeHours: 0 },
        c: { status: 'done', overridden: true, lateMinutes: 5, overtimeHours: 0 },
      }),
    ).toBe(10);
  });
});

describe('PayrollService.ranking', () => {
  function build() {
    const staff = [
      { id: 1, fullName: 'An', isActive: true },
      { id: 2, fullName: 'Bình', isActive: true },
      { id: 3, fullName: 'Chi', isActive: false },
    ];
    const service = new PayrollService({} as never, {} as never, {} as never, {
      month: async () => ({
        staff: [
          { id: 1, totalCong: 20, days: {} },
          { id: 2, totalCong: 27, days: {} },
          { id: 3, totalCong: 27, days: {} },
        ],
      }),
    } as never);
    // Bỏ qua phần đọc DB của get(): trả thẳng dữ liệu tháng
    service.get = async () =>
      ({
        month: '2026-11',
        daysInMonth: 30,
        config,
        specialDays: {},
        staff: staff.map((s) => ({ ...s, entry: entry(), daily: {}, leaveDays: [] })),
      }) as never;
    return service;
  }

  it('xếp lương cao nhất lên đầu, bỏ người đã khóa, đánh dấu chính mình', async () => {
    const r = await build().ranking('2026-11', 1);
    expect(r.staff).toEqual([
      { rank: 1, staffId: 2, fullName: 'Bình', isMe: false },
      { rank: 2, staffId: 1, fullName: 'An', isMe: true },
    ]);
  });

  it('không trả bất kỳ số tiền nào', async () => {
    const r = await build().ranking('2026-11', 1);
    expect(JSON.stringify(r)).not.toMatch(/total|salary|amount|commission/i);
    for (const s of r.staff) expect(Object.keys(s).sort()).toEqual(['fullName', 'isMe', 'rank', 'staffId']);
  });

  it('ứng lương nhiều không làm tụt hạng', async () => {
    const service = build();
    const base = service.get.bind(service);
    service.get = async (m: string) => {
      const d = (await base(m)) as unknown as { staff: { id: number; entry: PayrollEntry }[] };
      d.staff.find((s) => s.id === 2)!.entry = entry({ advance: 4_000_000 });
      return d as never;
    };
    const r = await service.ranking('2026-11', 1);
    expect(r.staff[0].staffId).toBe(2);
  });
});

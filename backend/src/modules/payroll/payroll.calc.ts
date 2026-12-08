import type { PayrollConfig, PayrollEntry } from './payroll.config.js';

/**
 * Tổng lương phía server, dùng để xếp hạng lương cho nhân viên xem (không trả số tiền ra ngoài).
 * PHẢI khớp `computePayroll` ở frontend/src/features/payroll/calc.ts: sửa công thức bên đó thì sửa cả ở đây
 * (bộ test payroll.calc.spec.ts dùng cùng các ví dụ với calc.test.ts ở frontend).
 */

/** Vào muộn từ bấy nhiêu phút thì bị trừ nửa công, không trừ tiền nữa (trùng LATE_HALF_CONG_MINUTES ở frontend) */
export const LATE_HALF_CONG_MINUTES = 30;
/** Đủ bấy nhiêu giờ tăng ca (cộng dồn cả tháng) thì được 1 công ngày ăn */
export const OVERTIME_HOURS_PER_MEAL = 3;

/** Một ngày chấm công, chỉ các trường cần cho lương */
export interface PayrollAttendanceDay {
  status: string;
  overridden: boolean;
  lateMinutes: number;
  overtimeHours: number;
  /** Số công của ngày; thiếu thì coi như 0 */
  cong?: number;
}

/** Tổng phút muộn bị trừ tiền trong tháng: bỏ ngày đã bị trừ nửa công và ngày Admin đã chỉnh tay công */
export function monthLateMinutes(days: Record<string, PayrollAttendanceDay>): number {
  return Object.values(days).reduce(
    (sum, d) =>
      d.status === 'done' && !d.overridden && d.lateMinutes < LATE_HALF_CONG_MINUTES
        ? sum + Math.max(0, d.lateMinutes)
        : sum,
    0,
  );
}

export function monthOvertimeHours(days: Record<string, Pick<PayrollAttendanceDay, 'overtimeHours'>>): number {
  return Object.values(days).reduce((sum, d) => sum + Math.max(0, d.overtimeHours ?? 0), 0);
}

/**
 * Đủ điều kiện thưởng chuyên cần: đủ công chuẩn, không quên quẹt ra ngày nào và số ngày vào muộn
 * không quá `maxLateDays`. Ngày nghỉ phép và ngày lễ (`excusedDays`) mà người đó không đi làm được tính như đủ công.
 * PHẢI khớp `isFullAttendance` ở frontend.
 */
export function isFullAttendance(input: {
  days: Record<string, Pick<PayrollAttendanceDay, 'status' | 'lateMinutes' | 'cong'>>;
  workDays: number;
  standardDays: number;
  maxLateDays: number;
  /** Các ngày (YYYY-MM-DD) nghỉ phép hoặc ngày lễ */
  excusedDays?: string[];
}): boolean {
  const excused = new Set(input.excusedDays ?? []);
  const covered = [...excused].filter((day) => (input.days[day]?.cong ?? 0) <= 0).length;
  if (input.workDays + covered < input.standardDays) return false;
  const cells = Object.values(input.days);
  const forgot = cells.some((d) => d.status === 'auto_out' || d.status === 'missing_out');
  const lateDays = cells.filter((d) => d.lateMinutes > 0).length;
  return !forgot && lateDays <= input.maxLateDays;
}

export function standardDays(daysInMonth: number, offset: number): number {
  return Math.max(1, daysInMonth - offset);
}

function dayBonus(commission: number, tiers: PayrollConfig['dailyBonuses']): number {
  let best = 0;
  let bestThreshold = -1;
  for (const tier of tiers) {
    if (tier.threshold > 0 && commission >= tier.threshold && tier.threshold > bestThreshold) {
      best = tier.bonus;
      bestThreshold = tier.threshold;
    }
  }
  return best;
}

/** Tổng lương một tháng (giống `computePayroll(...).total` ở frontend) */
export function payrollTotal(input: {
  config: PayrollConfig;
  daysInMonth: number;
  /** Hoa hồng từng ngày */
  dailyCommission: number[];
  entry: PayrollEntry;
  workDays: number;
  lateMinutes: number;
  overtimeHours: number;
  /** Công cộng thêm nhờ hệ số ngày đặc biệt (chỉ nhân vào lương cứng, không vào tiền ăn) */
  holidayCong?: number;
  /** Giờ tăng ca cộng thêm nhờ hệ số ngày đặc biệt (không tính vào tiền ăn tăng ca) */
  holidayOvertimeHours?: number;
  /** Phạt nghỉ ngày đặc biệt (khoản trừ) */
  holidayPenalty?: number;
  /** Chấm công từng ngày, để xét thưởng chuyên cần; không truyền thì không có thưởng */
  attendanceDays?: Record<string, Pick<PayrollAttendanceDay, 'status' | 'lateMinutes' | 'cong'>>;
  /** Ngày nghỉ phép + ngày lễ của người đó trong tháng, tính như đủ công khi xét thưởng chuyên cần */
  excusedDays?: string[];
  /** Bỏ qua mọi khoản trừ (vào muộn, bảo hiểm, ứng lương, lỗi): dùng cho bảng xếp hạng */
  ignoreDeductions?: boolean;
}): number {
  const { config, entry } = input;
  const keep = input.ignoreDeductions ? 0 : 1;
  const std = standardDays(input.daysInMonth, config.standardDaysOffset);
  const lateMinutes = Math.max(0, Math.round(input.lateMinutes));
  const overtimeHours = Math.max(0, input.overtimeHours);
  const workDays = input.workDays;

  const commission = input.dailyCommission.reduce((sum, c) => sum + c, 0);
  const levelBase = config.levels[Math.min(entry.level, config.levels.length - 1)]?.base ?? 0;
  const reachedTop = config.topBase.threshold > 0 && commission >= config.topBase.threshold;
  const base = reachedTop ? config.topBase.base : levelBase;
  const holidayCong = Math.max(0, input.holidayCong ?? 0);
  const holidayOvertimeHours = Math.max(0, input.holidayOvertimeHours ?? 0);
  const holidayPenalty = Math.max(0, input.holidayPenalty ?? 0);
  const baseSalary = Math.round((base / std) * (workDays + holidayCong));

  const dailyBonusTotal = input.dailyCommission.reduce((sum, c) => sum + dayBonus(c, config.dailyBonuses), 0);
  const monthlyBonus =
    config.monthlyBonus.threshold > 0 && commission >= config.monthlyBonus.threshold ? config.monthlyBonus.bonus : 0;
  const overBonus = Math.round((Math.max(0, commission - config.overRate.threshold) * config.overRate.percent) / 100);

  const latePenalty = lateMinutes * Math.max(0, config.latePenaltyPerMinute);
  const overtimePay = Math.round((overtimeHours + holidayOvertimeHours) * Math.max(0, config.overtimePerHour));

  const attendanceBonus =
    input.attendanceDays &&
    isFullAttendance({
      days: input.attendanceDays,
      workDays,
      standardDays: std,
      maxLateDays: config.maxLateDays,
      excusedDays: input.excusedDays,
    })
      ? Math.max(0, config.attendanceBonus)
      : 0;

  const mealPerDay = Math.max(0, config.mealPerMonth) / std;
  const mealPay = Math.round(mealPerDay * workDays);
  const overtimeMealPay = Math.round(mealPerDay * Math.floor(overtimeHours / OVERTIME_HOURS_PER_MEAL));

  const insurance = Math.max(0, entry.insurance ?? 0);
  const advance = Math.max(0, entry.advance);
  const allowanceTotal = entry.allowances.reduce((sum, key) => sum + Math.max(0, config.allowances[key] ?? 0), 0);
  const deductionTotal = entry.deductions.filter((d) => d.amount > 0).reduce((sum, d) => sum + d.amount, 0);
  // Khoản cộng là tiền thật nhận được nên vẫn tính cả khi xếp hạng (bỏ qua khoản trừ)
  const additionTotal = (entry.additions ?? []).filter((d) => d.amount > 0).reduce((sum, d) => sum + d.amount, 0);

  return (
    baseSalary +
    dailyBonusTotal +
    monthlyBonus +
    overBonus +
    overtimePay +
    attendanceBonus +
    mealPay +
    overtimeMealPay +
    allowanceTotal +
    additionTotal +
    entry.adjustment -
    keep * (latePenalty + insurance + advance + deductionTotal + holidayPenalty)
  );
}

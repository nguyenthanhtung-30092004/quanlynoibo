import type { AttendanceDayCell } from '@/features/attendance/types';
import type { SpecialDay } from '@/features/leave/types';
import {
  ALLOWANCES,
  type AllowanceKey,
  type PayrollConfig,
  type PayrollDay,
  type PayrollDeduction,
  type PayrollEntry,
} from './types';

export interface DayBonus {
  /** YYYY-MM-DD */
  day: string;
  commission: number;
  bonus: number;
}

export interface PayrollResult {
  /** Công chuẩn của tháng */
  standardDays: number;
  /** Tổng hoa hồng (doanh số) cả tháng */
  commission: number;
  /** Lương cứng áp dụng (theo bậc, hoặc mức cao khi đạt mốc) */
  base: number;
  baseSource: 'level' | 'top';
  workDays: number;
  /** Lương cứng thực nhận = lương cứng / công chuẩn × công thực tế */
  baseSalary: number;
  dailyBonus: number;
  /** Các ngày đạt mốc thưởng ngày */
  bonusDays: DayBonus[];
  monthlyBonus: number;
  /** 10% (hoặc tỷ lệ cấu hình) phần hoa hồng vượt mốc */
  overBonus: number;
  /** Tổng số phút vào muộn trong tháng (lấy từ chấm công) */
  lateMinutes: number;
  /** Tiền trừ vì vào muộn = số phút muộn × mức trừ mỗi phút (số dương, đã trừ khỏi tổng lương) */
  latePenalty: number;
  /** Tổng số giờ tăng ca trong tháng (lấy từ chấm công, đã làm tròn theo mốc 0,5 giờ) */
  overtimeHours: number;
  /** Tiền tăng ca = số giờ tăng ca × mức mỗi giờ */
  overtimePay: number;
  /** Thưởng chuyên cần (0 nếu không đủ điều kiện) */
  attendanceBonus: number;
  /** Tiền ăn 1 công = tiền ăn cả tháng ÷ công chuẩn */
  mealPerDay: number;
  /** Tiền ăn = tiền ăn 1 công × công thực tế */
  mealPay: number;
  /** Số công ngày ăn được cộng nhờ tăng ca: cứ đủ 3 giờ tăng ca (cộng cả tháng) là 1 công */
  overtimeMealDays: number;
  /** Tiền ăn tăng ca = tiền ăn 1 công × số công ngày ăn tăng ca */
  overtimeMealPay: number;
  /** Bảo hiểm trừ vào lương tháng này (số dương, đã trừ khỏi tổng lương) */
  insurance: number;
  /** Tiền ứng lương đã trả trước trong tháng (số dương, đã trừ khỏi tổng lương) */
  advance: number;
  /** Từng phụ cấp được hưởng tháng này (đã cộng vào tổng lương) */
  allowances: Array<{ key: AllowanceKey; label: string; amount: number }>;
  /** Tổng các phụ cấp */
  allowanceTotal: number;
  /** Các khoản trừ do lỗi kèm lý do (số dương, đã trừ khỏi tổng lương) */
  deductions: PayrollDeduction[];
  /** Tổng các khoản trừ do lỗi */
  deductionTotal: number;
  /** Các khoản cộng thêm kèm lý do (số dương, đã cộng vào tổng lương) */
  additions: PayrollDeduction[];
  additionTotal: number;
  /** Công cộng thêm nhờ hệ số ngày đặc biệt (đã tính vào lương cứng, không tính tiền ăn) */
  holidayCong: number;
  /** Giờ tăng ca cộng thêm nhờ hệ số ngày đặc biệt (đã tính vào tiền tăng ca, không tính tiền ăn tăng ca) */
  holidayOvertimeHours: number;
  /** Phạt nghỉ ngày đặc biệt, từng ngày (số dương, đã trừ khỏi tổng lương) */
  holidayPenalties: HolidayPenalty[];
  holidayPenaltyTotal: number;
  adjustment: number;
  total: number;
}

export interface HolidayPenalty {
  day: string;
  name: string;
  amount: number;
}

/** Phần thưởng / phạt ngày đặc biệt của một nhân viên, đưa vào `computePayroll` */
export interface HolidayInput {
  cong: number;
  overtimeHours: number;
  penalties: HolidayPenalty[];
}

/**
 * Tính phần cộng thêm của ngày đặc biệt từ chấm công: ngày x2 công đi làm 1 công thì thêm 1 công,
 * ngày x2 tăng ca làm 3 giờ thì thêm 3 giờ. Phạt: các ngày có phạt mà người đó nghỉ.
 * PHẢI khớp `holidayExtras` ở backend (leave/special-days.ts).
 */
export function holidayInput(
  days: Record<string, Pick<AttendanceDayCell, 'cong' | 'overtimeHours'>> | undefined,
  special: Record<string, SpecialDay> | undefined,
  absentDays: string[] | undefined,
): HolidayInput {
  let cong = 0;
  let overtimeHours = 0;
  for (const [day, s] of Object.entries(special ?? {})) {
    const d = days?.[day];
    if (!d) continue;
    cong += Math.max(0, d.cong ?? 0) * (s.congMultiplier - 1);
    overtimeHours += Math.max(0, d.overtimeHours ?? 0) * (s.overtimeMultiplier - 1);
  }
  const penalties = (absentDays ?? [])
    .map((day) => ({ day, name: special?.[day]?.name ?? '', amount: special?.[day]?.penalty ?? 0 }))
    .filter((p) => p.amount > 0);
  return {
    cong: Math.round(cong * 100) / 100,
    overtimeHours: Math.round(overtimeHours * 100) / 100,
    penalties,
  };
}

/**
 * Vào muộn từ bấy nhiêu phút thì bị trừ nửa công, và khi đó không trừ tiền vào muộn nữa.
 * Phải trùng `LATE_KEEP_FULL_CONG_MINUTES` ở backend (attendance.logic.ts).
 */
export const LATE_HALF_CONG_MINUTES = 30;

/**
 * Tổng phút vào muộn bị trừ tiền của một nhân viên trong tháng, cộng từ từng ngày chấm công.
 * Ngày muộn từ 30 phút trở lên đã bị trừ nửa công nên không trừ tiền nữa.
 * Ngày Admin đã chỉnh tay số công thì bỏ qua (coi như Admin đã xem xét ngày đó).
 */
export function monthLateMinutes(
  days: Record<string, Pick<AttendanceDayCell, 'lateMinutes' | 'overridden' | 'status'>>,
): number {
  return Object.values(days).reduce(
    (sum, d) =>
      d.status === 'done' && !d.overridden && d.lateMinutes < LATE_HALF_CONG_MINUTES
        ? sum + Math.max(0, d.lateMinutes)
        : sum,
    0,
  );
}

/** Tổng giờ tăng ca của một nhân viên trong tháng, cộng từ từng ngày chấm công (mỗi ngày đã giới hạn 3 giờ) */
export function monthOvertimeHours(days: Record<string, Pick<AttendanceDayCell, 'overtimeHours'>>): number {
  return Object.values(days).reduce((sum, d) => sum + Math.max(0, d.overtimeHours ?? 0), 0);
}

/**
 * Đủ điều kiện thưởng chuyên cần: đủ công chuẩn, không quên quẹt ra ngày nào và số ngày vào muộn
 * không quá `maxLateDays`. Ngày nghỉ phép và ngày lễ (`excusedDays`) mà người đó không đi làm được tính như đủ công.
 * PHẢI khớp `isFullAttendance` ở backend (payroll.calc.ts).
 */
export function isFullAttendance(input: {
  days: Record<string, Pick<AttendanceDayCell, 'status' | 'lateMinutes' | 'cong'>>;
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

/** Công chuẩn = số ngày trong tháng − offset (31 → 27, 30 → 26, 29 → 25, 28 → 24) */
export function standardDays(daysInMonth: number, offset: number): number {
  return Math.max(1, daysInMonth - offset);
}

/** Thưởng của một ngày: mốc cao nhất mà hoa hồng ngày đạt được (không cộng dồn các mốc) */
export function dayBonus(commission: number, tiers: PayrollConfig['dailyBonuses']): number {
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

/** Đủ bấy nhiêu giờ tăng ca (cộng dồn cả tháng) thì được tính 1 công ngày ăn */
export const OVERTIME_HOURS_PER_MEAL = 3;

export function computePayroll(input: {
  config: PayrollConfig;
  daysInMonth: number;
  daily: Record<string, PayrollDay>;
  entry: PayrollEntry;
  /** Tổng phút vào muộn trong tháng; không truyền thì coi như 0 */
  lateMinutes?: number;
  /** Tổng giờ tăng ca trong tháng; không truyền thì coi như 0 */
  overtimeHours?: number;
  /** Ngày đặc biệt: công / giờ tăng ca cộng thêm và tiền phạt nghỉ */
  holiday?: HolidayInput;
  /** Chấm công từng ngày, để xét thưởng chuyên cần; không truyền thì không có thưởng */
  attendanceDays?: Record<string, Pick<AttendanceDayCell, 'status' | 'lateMinutes' | 'cong'>>;
  /** Ngày nghỉ phép + ngày lễ của người đó trong tháng, tính như đủ công khi xét thưởng chuyên cần */
  excusedDays?: string[];
}): PayrollResult {
  const { config, daysInMonth, daily, entry } = input;
  const lateMinutes = Math.max(0, Math.round(input.lateMinutes ?? 0));
  const overtimeHours = Math.max(0, input.overtimeHours ?? 0);
  const std = standardDays(daysInMonth, config.standardDaysOffset);

  const days = Object.entries(daily).sort(([a], [b]) => a.localeCompare(b));
  const commission = days.reduce((sum, [, d]) => sum + d.commission, 0);

  const levelBase = config.levels[Math.min(entry.level, config.levels.length - 1)]?.base ?? 0;
  const reachedTop = config.topBase.threshold > 0 && commission >= config.topBase.threshold;
  const base = reachedTop ? config.topBase.base : levelBase;

  const workDays = entry.workDays ?? 0;
  // Ngày đặc biệt: công thêm chỉ nhân vào lương cứng, giờ thêm chỉ nhân vào tiền tăng ca (tiền ăn giữ theo số thật)
  const holidayCong = Math.max(0, input.holiday?.cong ?? 0);
  const holidayOvertimeHours = Math.max(0, input.holiday?.overtimeHours ?? 0);
  const holidayPenalties = (input.holiday?.penalties ?? []).filter((p) => p.amount > 0);
  const holidayPenaltyTotal = holidayPenalties.reduce((sum, p) => sum + p.amount, 0);
  const baseSalary = Math.round((base / std) * (workDays + holidayCong));

  const bonusDays: DayBonus[] = [];
  for (const [day, d] of days) {
    const bonus = dayBonus(d.commission, config.dailyBonuses);
    if (bonus > 0) bonusDays.push({ day, commission: d.commission, bonus });
  }
  const dailyBonus = bonusDays.reduce((sum, d) => sum + d.bonus, 0);

  const monthlyBonus =
    config.monthlyBonus.threshold > 0 && commission >= config.monthlyBonus.threshold
      ? config.monthlyBonus.bonus
      : 0;

  const overBonus = Math.round(
    (Math.max(0, commission - config.overRate.threshold) * config.overRate.percent) / 100,
  );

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

  // Tiền ăn: chia theo công như lương cứng; tăng ca cộng dồn cả tháng, đủ 3 giờ thêm 1 công ngày ăn (phần lẻ bỏ)
  const mealPerDay = Math.max(0, config.mealPerMonth ?? 0) / std;
  const mealPay = Math.round(mealPerDay * workDays);
  const overtimeMealDays = Math.floor(overtimeHours / OVERTIME_HOURS_PER_MEAL);
  const overtimeMealPay = Math.round(mealPerDay * overtimeMealDays);

  // Bảo hiểm của từng người (tháng sau server mang sang từ tháng trước); chưa điền là không trừ
  const insurance = Math.max(0, entry.insurance ?? 0);

  const advance = Math.max(0, entry.advance);

  // Phụ cấp được tick, theo thứ tự cố định; mức 0 thì không hiện dòng nào
  const allowances = ALLOWANCES.filter((a) => entry.allowances.includes(a.key))
    .map((a) => ({ key: a.key, label: a.label, amount: Math.max(0, config.allowances[a.key]) }))
    .filter((a) => a.amount > 0);
  const allowanceTotal = allowances.reduce((sum, a) => sum + a.amount, 0);

  // Khoản trừ do lỗi luôn là số dương; số âm hoặc 0 bị bỏ để không thành cộng tiền
  const deductions = entry.deductions.filter((d) => d.amount > 0);
  const deductionTotal = deductions.reduce((sum, d) => sum + d.amount, 0);
  const additions = (entry.additions ?? []).filter((d) => d.amount > 0);
  const additionTotal = additions.reduce((sum, d) => sum + d.amount, 0);

  const total =
    baseSalary +
    dailyBonus +
    monthlyBonus +
    overBonus -
    latePenalty +
    overtimePay +
    attendanceBonus +
    mealPay +
    overtimeMealPay +
    allowanceTotal +
    additionTotal -
    insurance -
    advance -
    deductionTotal -
    holidayPenaltyTotal +
    entry.adjustment;

  return {
    standardDays: std,
    commission,
    base,
    baseSource: reachedTop ? 'top' : 'level',
    workDays,
    baseSalary,
    dailyBonus,
    bonusDays,
    monthlyBonus,
    overBonus,
    lateMinutes,
    latePenalty,
    overtimeHours,
    overtimePay,
    attendanceBonus,
    mealPerDay: Math.round(mealPerDay),
    mealPay,
    overtimeMealDays,
    overtimeMealPay,
    insurance,
    advance,
    allowances,
    allowanceTotal,
    deductions,
    deductionTotal,
    additions,
    additionTotal,
    holidayCong,
    holidayOvertimeHours,
    holidayPenalties,
    holidayPenaltyTotal,
    adjustment: entry.adjustment,
    total,
  };
}

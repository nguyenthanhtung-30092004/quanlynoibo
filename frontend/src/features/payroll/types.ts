import type { SpecialDay } from '@/features/leave/types';
/** Các loại phụ cấp cộng cố định theo tháng; khóa phải trùng `ALLOWANCE_KEYS` ở backend (payroll.config.ts) */
export const ALLOWANCES = [
  { key: 'manager', label: 'Trưởng phòng' },
  { key: 'training', label: 'Đào tạo nhân viên' },
  { key: 'posting', label: 'Đăng bài' },
] as const;
export type AllowanceKey = (typeof ALLOWANCES)[number]['key'];

export interface PayrollLevel {
  label: string;
  note: string;
  base: number;
}

export interface PayrollTier {
  threshold: number;
  bonus: number;
}

/** Công thức tính lương: mọi con số Admin sửa tay được */
export interface PayrollConfig {
  levels: PayrollLevel[];
  /** Công chuẩn = số ngày trong tháng − số này */
  standardDaysOffset: number;
  /** Đạt hoa hồng tháng từ mốc này thì lương cứng là `base` (thay cho bậc) */
  topBase: { threshold: number; base: number };
  /** Thưởng ngày: mỗi ngày chỉ tính một mốc cao nhất đạt được */
  dailyBonuses: PayrollTier[];
  monthlyBonus: PayrollTier;
  /** Hoa hồng vượt mốc thì được `percent`% phần vượt */
  overRate: { threshold: number; percent: number };
  /** Vào ca muộn: trừ bấy nhiêu đồng cho mỗi phút muộn (0 = không trừ) */
  latePenaltyPerMinute: number;
  /** Tăng ca: mỗi giờ tăng ca được bấy nhiêu đồng (0 = không tính) */
  overtimePerHour: number;
  /** Thưởng chuyên cần: đủ công, không quên quẹt, muộn không quá `maxLateDays` ngày (0 = không thưởng) */
  attendanceBonus: number;
  /** Số ngày vào muộn tối đa mà vẫn được thưởng chuyên cần */
  maxLateDays: number;
  /** Tiền ăn cả tháng khi đi đủ công (0 = không tính); tăng ca đủ 3 giờ được thêm 1 công ngày ăn */
  mealPerMonth: number;
  /** Bảo hiểm trừ vào lương mỗi tháng: không còn tự điền (giữ để đọc công thức cũ) */
  insuranceDefault: number;
  /** Mức phụ cấp (đồng/tháng) của từng loại: ai được tick loại nào thì tháng đó được cộng mức này */
  allowances: Record<AllowanceKey, number>;
}

/** Một khoản trừ lương do mắc lỗi; lý do có thể để trống */
export interface PayrollDeduction {
  /** Số tiền bị trừ, luôn dương */
  amount: number;
  reason: string;
}

export interface PayrollEntry {
  /** Vị trí bậc trong `levels`, bắt đầu từ 0 */
  level: number;
  /** Số công thực tế; null = chưa nhập */
  workDays: number | null;
  /** Cộng / trừ thêm bằng tay (âm = trừ) */
  adjustment: number;
  note: string;
  /** Bảo hiểm của tháng này; null = chưa điền, coi là 0. Tháng chưa lưu thì lấy số của tháng trước */
  insurance: number | null;
  /** Tiền đã ứng trước trong tháng, trừ vào tổng lương; chỉ có ở từng tháng, không có mức mặc định */
  advance: number;
  /** Các loại phụ cấp người đó được hưởng tháng này (mỗi loại cộng mức trong `config.allowances`) */
  allowances: AllowanceKey[];
  /** Các khoản trừ do mắc lỗi trong tháng, trừ vào tổng lương */
  deductions: PayrollDeduction[];
  /** Các khoản cộng thêm (thưởng nóng...), cộng vào tổng lương; cùng dạng với khoản trừ. Bản lưu cũ có thể thiếu */
  additions?: PayrollDeduction[];
}

export interface PayrollDay {
  commission: number;
  tickets: number;
}

export interface PayrollStaff {
  id: number;
  fullName: string;
  isActive: boolean;
  entry: PayrollEntry;
  /** Hoa hồng theo từng ngày (YYYY-MM-DD) trong tháng */
  daily: Record<string, PayrollDay>;
  /** Những ngày đặc biệt có phạt mà người này nghỉ (đăng ký nghỉ hoặc không quẹt máy chấm công) */
  holidayAbsentDays?: string[];
  /** Ngày nghỉ phép đã đăng ký trong tháng (tính như đủ công khi xét thưởng chuyên cần) */
  leaveDays?: string[];
}

export interface PayrollData {
  month: string;
  daysInMonth: number;
  config: PayrollConfig;
  /** Ngày đặc biệt của tháng (YYYY-MM-DD -> hệ số / phạt), Admin cài trên lịch nghỉ */
  specialDays?: Record<string, SpecialDay>;
  staff: PayrollStaff[];
}

/** Xếp hạng lương cả phòng cho nhân viên xem: chỉ thứ hạng và tên, server không gửi số tiền */
export interface PayrollRanking {
  month: string;
  staff: Array<{ rank: number; staffId: number; fullName: string; isMe: boolean }>;
}

export interface SavePayrollInput {
  month: string;
  config: PayrollConfig;
  entries: Record<number, PayrollEntry>;
}

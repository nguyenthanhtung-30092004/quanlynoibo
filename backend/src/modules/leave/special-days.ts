/**
 * Ngày đặc biệt (lễ, Tết...) do Admin cài trên lịch nghỉ: nhân hệ số công / tăng ca khi tính lương,
 * và phạt tiền nếu nhân viên nghỉ ngày đó. Lưu chung một dòng JSON trong bảng cài đặt (key bên dưới),
 * nên production không cần tạo bảng mới.
 */
export const SPECIAL_DAYS_KEY = 'leave_special_days';

export const MULTIPLIERS = [1, 2, 3] as const;
const MAX_PENALTY = 100_000_000;
const MAX_NAME = 60;

export interface SpecialDay {
  /** Tên dịp, VD "Tết Dương lịch" */
  name: string;
  /** Hệ số công: 2 = công ngày đó được tính gấp đôi */
  congMultiplier: number;
  /** Hệ số tăng ca: 2 = giờ tăng ca ngày đó được tính gấp đôi */
  overtimeMultiplier: number;
  /** Tiền phạt mỗi ngày nếu nhân viên nghỉ ngày này (0 = không phạt) */
  penalty: number;
}

const multiplier = (v: unknown): number => {
  const n = Number(v);
  return (MULTIPLIERS as readonly number[]).includes(n) ? n : 1;
};

/** Làm sạch một ngày đặc biệt; trả null khi không còn gì đặc biệt (hệ số 1, không phạt, không tên) */
export function sanitizeSpecialDay(input: unknown): SpecialDay | null {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const penalty = Math.round(Number(raw.penalty));
  const day: SpecialDay = {
    name: typeof raw.name === 'string' ? raw.name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : '',
    congMultiplier: multiplier(raw.congMultiplier),
    overtimeMultiplier: multiplier(raw.overtimeMultiplier),
    penalty: Number.isFinite(penalty) ? Math.min(MAX_PENALTY, Math.max(0, penalty)) : 0,
  };
  const empty = !day.name && day.congMultiplier === 1 && day.overtimeMultiplier === 1 && day.penalty === 0;
  return empty ? null : day;
}

/** Đọc cả bảng ngày đặc biệt từ chuỗi JSON đã lưu (ngày YYYY-MM-DD -> cấu hình), bỏ mục hỏng */
export function parseSpecialDays(value: string | null | undefined): Record<string, SpecialDay> {
  if (!value) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object') return {};
  const out: Record<string, SpecialDay> = {};
  for (const [day, raw] of Object.entries(parsed as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const clean = sanitizeSpecialDay(raw);
    if (clean) out[day] = clean;
  }
  return out;
}

/** Các ngày đặc biệt thuộc tháng YYYY-MM */
export function specialDaysOfMonth(all: Record<string, SpecialDay>, month: string): Record<string, SpecialDay> {
  return Object.fromEntries(Object.entries(all).filter(([day]) => day.startsWith(`${month}-`)));
}

/**
 * Phần công / giờ tăng ca được CỘNG THÊM nhờ hệ số ngày đặc biệt.
 * VD ngày x2 công đi làm 1 công thì thêm 1 công; ngày x2 tăng ca làm 3 giờ thì thêm 3 giờ.
 * Chấm công giữ nguyên số thật, phần thêm này chỉ dùng khi tính lương (tiền ăn không nhân hệ số).
 */
export function holidayExtras(
  days: Record<string, { cong?: number; overtimeHours?: number }>,
  special: Record<string, SpecialDay>,
): { cong: number; overtimeHours: number } {
  let cong = 0;
  let overtimeHours = 0;
  for (const [day, s] of Object.entries(special)) {
    const d = days[day];
    if (!d) continue;
    cong += Math.max(0, d.cong ?? 0) * (s.congMultiplier - 1);
    overtimeHours += Math.max(0, d.overtimeHours ?? 0) * (s.overtimeMultiplier - 1);
  }
  return { cong: Math.round(cong * 100) / 100, overtimeHours: Math.round(overtimeHours * 100) / 100 };
}

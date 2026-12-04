export interface LeaveConfig {
  /** Số người nghỉ tối đa cho các ngày đầu tuần (T2-T5) */
  earlyMax: number;
  /** Số người nghỉ tối đa cho các ngày cuối tuần (T6, T7, CN) */
  lateMax: number;
}

/** Ngày đặc biệt (lễ, Tết) Admin cài trên lịch nghỉ */
export interface SpecialDay {
  /** Tên dịp, VD "Tết Dương lịch" */
  name: string;
  /** Hệ số công: 2 = công ngày đó tính gấp đôi (chỉ lương cứng, không tính tiền ăn) */
  congMultiplier: number;
  /** Hệ số tăng ca: 2 = giờ tăng ca ngày đó tính gấp đôi (không tính tiền ăn tăng ca) */
  overtimeMultiplier: number;
  /** Tiền phạt mỗi ngày nếu nghỉ ngày này (0 = không phạt) */
  penalty: number;
}

export interface LeavePerson {
  /** null với người hệ thống tự ghi nhận nghỉ đột xuất (không có lượt đăng ký để hủy) */
  requestId: number | null;
  userId: number;
  fullName: string;
  /** Nghỉ đột xuất: Admin đăng ký hộ cho nhân viên báo nghỉ ngay trong ngày, hoặc hệ thống tự ghi nhận */
  urgent: boolean;
  /** Không quẹt máy chấm công và chưa đăng ký nghỉ nên hệ thống tự ghi nhận nghỉ đột xuất */
  auto: boolean;
}

export interface LeaveDay {
  day: string;
  limit: number;
  /** Admin đã chỉnh riêng giới hạn của ngày này */
  customLimit: boolean;
  count: number;
  mine: boolean;
  /** Admin đánh dấu ngày này là ngày nhận lương (chung cho mọi người) */
  payday: boolean;
  /** Ngày đặc biệt: hệ số công / tăng ca, phạt nếu nghỉ; null = ngày thường */
  special: SpecialDay | null;
  /** Những người đã đăng ký nghỉ ngày này */
  people: LeavePerson[];
}

export interface LeaveMonth {
  month: string;
  today: string;
  /** Ngày sớm nhất nhân viên được tự đăng ký nghỉ (hôm nay đi làm thì không xin nghỉ ngày mai được) */
  staffFirstDay: string;
  config: LeaveConfig;
  /** Quy định đăng ký nghỉ do Admin viết, đúng thứ tự hiển thị */
  rules: string[];
  /** Số ngày nghỉ tối đa mỗi người trong một tháng; vượt thì cảnh báo */
  quota: number;
  days: LeaveDay[];
}

export interface LeaveHistoryEntry {
  id: number;
  action: 'REGISTER' | 'CANCEL' | 'URGENT';
  /** Người được nghỉ */
  userName: string;
  actorId: number | null;
  /** Người thao tác (có thể là Admin hủy hộ) */
  actorName: string;
  createdAt: string;
}


/** Múi giờ nghiệp vụ của hệ thống (khóa giờ, báo cáo theo ngày đều tính theo giờ VN) */
export const BUSINESS_TIME_ZONE = 'Asia/Ho_Chi_Minh';

/** Nhân viên chỉ tạo được đơn từ 04h30 đến 22h30; ngoài khung này là khóa (Admin không bị khóa) */
export const ORDER_OPEN_MINUTE = 4 * 60 + 30;
export const ORDER_CLOSE_MINUTE = 22 * 60 + 30;

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: BUSINESS_TIME_ZONE,
});

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: BUSINESS_TIME_ZONE,
});

/** Số phút kể từ 00:00 tại múi giờ nghiệp vụ */
export function getBusinessMinuteOfDay(now: Date = new Date()): number {
  const [hour, minute] = timeFormatter.format(now).split(':').map(Number);
  return hour * 60 + minute;
}

/** Ngày dạng YYYY-MM-DD tại múi giờ nghiệp vụ */
export function getBusinessDate(now: Date = new Date()): string {
  return dateFormatter.format(now);
}

/** Giờ HH:mm tại múi giờ nghiệp vụ */
export function getBusinessTime(now: Date = new Date()): string {
  return timeFormatter.format(now);
}

/**
 * Chuyến đã qua chưa? 'DATE' nếu ngày khởi hành trước hôm nay,
 * 'TIME' nếu là hôm nay nhưng giờ đi đã qua, null nếu còn hợp lệ.
 */
export function departurePastReason(
  date: string,
  time: string,
  now: Date = new Date(),
): 'DATE' | 'TIME' | null {
  const today = getBusinessDate(now);
  if (date < today) return 'DATE';
  if (date === today && time < getBusinessTime(now)) return 'TIME';
  return null;
}

/** Nhắc khách trước giờ khởi hành bao lâu (1,5 tiếng) */
export const REMINDER_LEAD_MS = 90 * 60 * 1000;

/** Thời điểm xe khởi hành (ngày YYYY-MM-DD + giờ HH:mm theo giờ VN) */
export function departureInstant(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+07:00`);
}

/**
 * Đã tới lúc nhắc chưa: từ 1,5 tiếng trước giờ đi cho tới khi xe khởi hành.
 * Vé đặt sát giờ (còn dưới 1,5 tiếng) vẫn được nhắc ngay; chuyến đã đi rồi thì không nhắc.
 */
export function isReminderDue(date: string, time: string, now: Date = new Date()): boolean {
  const left = departureInstant(date, time).getTime() - now.getTime();
  return left > 0 && left <= REMINDER_LEAD_MS;
}

/**
 * Vé đặt khi còn từ 1,5 tiếng trở xuống là xe chạy thì khách chỉ nhận tin xác nhận,
 * không nhắc thêm nữa (vì lúc đặt đã sát giờ rồi). Tính theo lúc tạo vé.
 */
export function isBookedWithinReminderWindow(date: string, time: string, createdAt: Date): boolean {
  return departureInstant(date, time).getTime() - createdAt.getTime() <= REMINDER_LEAD_MS;
}

export function isOrderCreationLocked(now: Date = new Date()): boolean {
  const minute = getBusinessMinuteOfDay(now);
  return minute >= ORDER_CLOSE_MINUTE || minute < ORDER_OPEN_MINUTE;
}

/** Mốc bắt đầu của một ngày YYYY-MM-DD theo múi giờ nghiệp vụ (UTC+7, không có DST) */
export function startOfBusinessDay(date: string): Date {
  return new Date(`${date}T00:00:00+07:00`);
}

/** Mốc bắt đầu của ngày kế tiếp (dùng làm cận trên loại trừ) */
export function startOfNextBusinessDay(date: string): Date {
  return new Date(startOfBusinessDay(date).getTime() + 24 * 60 * 60 * 1000);
}

/**
 * Nhân viên chỉ sửa được hoa hồng của vé vào sổ hôm nay; vé của các ngày đã qua thì khóa
 * (hoa hồng đã tính vào lương theo ngày vào sổ). Admin không bị khóa.
 */
export function isCommissionLocked(entryDate: string | null | undefined, isAdmin: boolean, now: Date = new Date()): boolean {
  if (isAdmin || !entryDate) return false;
  return entryDate.slice(0, 10) < getBusinessDate(now);
}

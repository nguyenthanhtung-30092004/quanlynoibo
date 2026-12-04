const vndFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
});

export function formatVND(amount: number): string {
  return vndFormatter.format(amount);
}

/** Mã đơn hiển thị cho người dùng và gửi cho khách: 142 -> 'XV142' */
export function formatOrderCode(id: number): string {
  return `XV${id}`;
}

/** 'YYYY-MM-DD' -> 'DD/MM/YYYY' */
export function formatDateVN(date: string): string {
  const [year, month, day] = date.split('-');
  return year && month && day ? `${day}/${month}/${year}` : date;
}

/** ISO datetime -> 'HH:mm - DD/MM' theo giờ Việt Nam */
export function formatDateTimeShort(iso: string): string {
  const parts = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('hour')}:${get('minute')} - ${get('day')}/${get('month')}`;
}

/** ISO datetime -> 'HH:mm' theo giờ Việt Nam */
export function formatTimeVN(iso: string): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

import type { PhoneTrip } from './types';

/** Loại hình gửi hàng: một người gửi nhiều kiện trên cùng chuyến là bình thường, không chặn trùng */
const GOODS = 'Gửi Hàng';

/**
 * Giống hàm normalize_phone ở server (cột "phoneKey"): chỉ giữ chữ số, đầu số 84 / 0084 quy về 0.
 */
export function phoneKeyOf(phone: string | null | undefined): string {
  const d = (phone ?? '').replace(/\D/g, '');
  if (d.startsWith('0084')) return `0${d.slice(4)}`;
  if (d.startsWith('84') && d.length >= 11) return `0${d.slice(2)}`;
  return d;
}

/** Giờ đi so dạng HH:mm; người nhập có thể gõ 8:00 thay cho 08:00 */
function normalizeTime(time: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(time.trim());
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : time.trim();
}

/**
 * Vé đã có trùng đúng chuyến đang nhập (cùng tuyến, ngày, giờ đi). Có thì không cho lưu,
 * phải mở vé cũ ra sửa. Gửi hàng (vé đang nhập hoặc vé cũ) không tính.
 */
export function findDuplicateTrip(
  trips: PhoneTrip[] | undefined,
  form: { phone?: string; routeId: number; departureDate: string; departureTime: string; vehicleType: string },
): PhoneTrip | null {
  if (!trips?.length || form.vehicleType.trim() === GOODS) return null;
  if (!form.routeId || !form.departureDate || !form.departureTime.trim()) return null;
  const time = normalizeTime(form.departureTime);
  // Danh sách gợi ý khớp theo đầu số, nên chỉ vé đúng số đã gõ mới tính là trùng
  const key = form.phone === undefined ? null : phoneKeyOf(form.phone);
  return (
    trips.find(
      (t) =>
        (key === null || phoneKeyOf(t.phone) === key) &&
        (t.vehicleType ?? '').trim() !== GOODS &&
        t.routeId === form.routeId &&
        t.departureDate === form.departureDate &&
        t.departureTime === time,
    ) ?? null
  );
}

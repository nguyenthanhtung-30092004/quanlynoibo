import { GOODS_VEHICLE_TYPE } from './entities/order.entity.js';
import type { toOrderView } from './mappers/order.mapper.js';

/** Vé đã có của cùng số điện thoại, để cảnh báo / chặn nhập trùng */
export interface PhoneTrip {
  id: number;
  routeId: number;
  routeName: string | null;
  departureDate: string;
  departureTime: string;
  vehicleType: string | null;
  seatCount: number;
  vehicleCount: number;
  sellPrice: number;
  customerName: string | null;
  phone: string;
  staffName: string | null;
  createdAt: string;
  /** Toàn bộ vé, để form tạo vé mới điền sẵn các ô khi nhân viên chọn */
  order?: ReturnType<typeof toOrderView>;
}

/**
 * Giống hàm SQL normalize_phone (cột "phoneKey"): chỉ giữ chữ số, đầu số 84 / 0084 quy về 0.
 * Dùng để bỏ qua số quá ngắn (đang gõ dở).
 */
export function phoneKeyOf(phone: string | null | undefined): string {
  const d = (phone ?? '').replace(/\D/g, '');
  if (d.startsWith('0084')) return `0${d.slice(4)}`;
  if (d.startsWith('84') && d.length >= 11) return `0${d.slice(2)}`;
  return d;
}

/**
 * Gửi hàng không bị chặn trùng: một người gửi nhiều kiện trên cùng chuyến là chuyện thường.
 * Các loại hình khác cùng khách cùng chuyến coi là nhập trùng, phải sửa vé cũ.
 */
export function isDuplicateChecked(vehicleType: string | null | undefined): boolean {
  return (vehicleType ?? '').trim() !== GOODS_VEHICLE_TYPE;
}

function formatVnDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('hour')}:${get('minute')} ${get('day')}/${get('month')}`;
}

/** Lời báo khi chặn: chỉ rõ vé cũ để nhân viên mở ra sửa */
export function duplicateTripMessage(trip: PhoneTrip): string {
  const who = trip.staffName ? `${trip.staffName} nhập lúc ` : 'nhập lúc ';
  return (
    `Khách này đã có vé XV${trip.id} trên cùng chuyến (${who}${formatVnDateTime(trip.createdAt)}). ` +
    'Không tạo vé trùng: hãy mở vé cũ để sửa (thêm ghế, đổi giá...).'
  );
}

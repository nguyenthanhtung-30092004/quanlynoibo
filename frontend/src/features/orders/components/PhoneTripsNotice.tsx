'use client';

import { WarningCircle, Info } from '@phosphor-icons/react';
import { formatDateTimeShort, formatOrderCode, formatVND } from '@/lib/format';
import type { PhoneTrip } from '../types';

function tripSize(t: PhoneTrip): string {
  if (t.vehicleCount > 0) return `${t.vehicleCount} xe`;
  if (t.seatCount > 0) return `${t.seatCount} ghế`;
  return t.vehicleType ?? '';
}

/** 'YYYY-MM-DD' -> 'DD/MM' */
function shortDate(date: string): string {
  const [, m, d] = date.split('-');
  return m && d ? `${d}/${m}` : date;
}

/**
 * Hiện ngay dưới ô số điện thoại: các vé sắp đi của khách này (mọi nhân viên nhập).
 * Vé trùng đúng chuyến đang chọn tô đỏ và nút Lưu bị khóa (form tự xử lý).
 */
export function PhoneTripsNotice({
  trips,
  duplicate,
}: {
  trips: PhoneTrip[];
  duplicate: PhoneTrip | null;
}) {
  if (trips.length === 0) return null;
  // Vé trùng luôn nằm trong danh sách hiện ra, dù xếp sau 5 vé đầu
  const first = trips.slice(0, 5);
  const shown = duplicate && !first.some((t) => t.id === duplicate.id) ? [duplicate, ...first.slice(0, 4)] : first;
  return (
    <div
      role={duplicate ? 'alert' : 'status'}
      className={`rounded-xl border px-3 py-2.5 text-sm ${
        duplicate
          ? 'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200'
          : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
      }`}
    >
      <p className="flex items-start gap-1.5 font-bold">
        {duplicate ? (
          <WarningCircle size={18} weight="fill" className="mt-px shrink-0" />
        ) : (
          <Info size={18} weight="fill" className="mt-px shrink-0" />
        )}
        {duplicate
          ? `Trùng vé ${formatOrderCode(duplicate.id)}: khách này đã có vé đúng chuyến này. Không lưu được vé mới, hãy mở vé ${formatOrderCode(duplicate.id)} để sửa (thêm ghế, đổi giá...).`
          : `Khách này đang có ${trips.length} vé sắp đi. Kiểm tra kỹ để không nhập trùng.`}
      </p>
      <ul className="mt-1.5 space-y-1 pl-6">
        {shown.map((t) => (
          <li
            key={t.id}
            className={`tnum ${t.id === duplicate?.id ? 'font-bold text-red-700 dark:text-red-300' : ''}`}
          >
            <span className="font-mono font-bold">{formatOrderCode(t.id)}</span>
            {' · '}
            {t.routeName ?? 'Tuyến?'} · {t.departureTime} {shortDate(t.departureDate)}
            {tripSize(t) && ` · ${tripSize(t)}`}
            {t.sellPrice > 0 && ` · ${formatVND(t.sellPrice)}`}
            <span className="block text-xs font-semibold opacity-75">
              {t.staffName ?? 'Nhân viên'} nhập lúc {formatDateTimeShort(t.createdAt)}
            </span>
          </li>
        ))}
        {trips.length > shown.length && (
          <li className="text-xs font-semibold opacity-75">… và {trips.length - shown.length} vé khác</li>
        )}
      </ul>
    </div>
  );
}

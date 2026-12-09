'use client';

import { WarningCircle } from '@phosphor-icons/react';
import { formatOrderCode, formatVND } from '@/lib/format';
import { getVnToday } from '@/lib/time';
import { phoneKeyOf } from '../phone-duplicate';
import type { Order, PhoneTrip } from '../types';

function tripSize(t: PhoneTrip): string {
  if (t.vehicleCount > 0) return `${t.vehicleCount} xe`;
  if (t.seatCount > 0) return `${t.seatCount} ghế`;
  return '';
}

/** 'YYYY-MM-DD' -> 'DD/MM' */
function shortDate(date: string): string {
  const [, m, d] = date.split('-');
  return m && d ? `${d}/${m}` : date;
}

const TH = 'px-2 py-1 text-left font-bold';
const TD = 'px-2 py-1';

/**
 * Hiện ngay dưới ô số điện thoại:
 * - Cảnh báo: hôm nay (ngày lên đơn) số này đã được tạo đơn nào, chỉ ghi mã đơn, số và tuyến.
 * - Bảng gợi ý: các vé (cả vé đã đi) khớp số đang gõ (mọi nhân viên nhập).
 * Có `onPick` (đang tạo vé mới) thì bấm vào một dòng để điền sẵn các ô.
 * Vé trùng đúng chuyến đang chọn tô đỏ và nút Lưu bị khóa (form tự xử lý).
 */
export function PhoneTripsNotice({
  trips,
  duplicate,
  phone,
  onPick,
}: {
  trips: PhoneTrip[];
  duplicate: PhoneTrip | null;
  /** Số đang gõ: cảnh báo "hôm nay đã tạo đơn" chỉ tính vé đúng số này, không tính vé chỉ khớp đầu số */
  phone: string;
  onPick?: (order: Order) => void;
}) {
  if (trips.length === 0) return null;
  // Cùng số và cùng tuyến chỉ giữ vé gần nhất (danh sách đã xếp mới nhất lên đầu).
  // Vé trùng chuyến luôn được giữ để nhân viên thấy vé nào đang bị trùng.
  const seen = new Set<string>();
  const shown = trips.filter((t) => {
    const key = `${phoneKeyOf(t.phone)}|${t.routeId}`;
    if (t.id === duplicate?.id) {
      seen.add(key);
      return true;
    }
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const canPick = !!onPick;
  const typedKey = phoneKeyOf(phone);
  const today = getVnToday();
  const createdToday = trips.filter((t) => t.order?.entryDate === today && phoneKeyOf(t.phone) === typedKey);

  return (
    <div
      role={duplicate ? 'alert' : 'status'}
      className={`overflow-hidden rounded-lg border text-xs ${
        duplicate
          ? 'border-red-300 dark:border-red-800'
          : createdToday.length > 0
            ? 'border-amber-300 dark:border-amber-800'
            : 'border-slate-200 dark:border-slate-700'
      }`}
    >
      {duplicate && (
        <p className="flex items-start gap-1.5 bg-red-50 px-2 py-1.5 font-bold text-red-800 dark:bg-red-950/40 dark:text-red-200">
          <WarningCircle size={15} weight="fill" className="mt-px shrink-0" />
          <span>
            {`Trùng vé ${formatOrderCode(duplicate.id)}: khách này đã có vé đúng chuyến này. Không lưu được vé mới, hãy mở vé ${formatOrderCode(duplicate.id)} để sửa (thêm ghế, đổi giá...).`}
          </span>
        </p>
      )}
      {createdToday.length > 0 && (
        <div className="bg-amber-50 px-2 py-1.5 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="flex items-start gap-1.5 font-bold">
            <WarningCircle size={15} weight="fill" className="mt-px shrink-0" />
            <span>Cảnh báo: hôm nay đã tạo đơn cho số này</span>
          </p>
          <ul className="mt-0.5 space-y-0.5 pl-5 font-semibold">
            {createdToday.map((t) => (
              <li key={t.id}>
                <span className="font-mono font-bold">{formatOrderCode(t.id)}</span>
                {' · '}
                <span className="tnum font-mono">{t.phone}</span>
                {' · '}
                {t.routeName ?? 'Tuyến?'}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="bg-slate-50 px-2 py-1 font-bold text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        {`Vé gần nhất theo từng tuyến của số này (${shown.length}).${canPick ? ' Bấm vào một dòng để điền sẵn vào form.' : ''}`}
      </p>

      <div className="max-h-56 overflow-auto">
        <table className="w-full min-w-[34rem] border-t border-slate-200 dark:border-slate-700">
          <thead className="sticky top-0 bg-slate-100 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <tr>
              <th className={TH}>Mã</th>
              <th className={TH}>SĐT</th>
              <th className={TH}>Khách</th>
              <th className={TH}>Tuyến</th>
              <th className={TH}>Ngày</th>
              <th className={TH}>Giờ</th>
              <th className={TH}>Loại</th>
              <th className={`${TH} text-right`}>Giá bán</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {shown.map((t) => {
              const isDup = t.id === duplicate?.id;
              const clickable = canPick && !!t.order;
              const size = tripSize(t);
              const type = [t.vehicleType, size].filter(Boolean).join(' · ');
              return (
                <tr
                  key={t.id}
                  tabIndex={clickable ? 0 : undefined}
                  onClick={clickable ? () => onPick?.(t.order!) : undefined}
                  onKeyDown={
                    clickable
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onPick?.(t.order!);
                          }
                        }
                      : undefined
                  }
                  title={clickable ? 'Bấm để điền sẵn vào form' : undefined}
                  className={`${
                    isDup
                      ? 'bg-red-50 font-bold text-red-700 dark:bg-red-950/30 dark:text-red-300'
                      : 'text-slate-800 dark:text-slate-100'
                  } ${
                    clickable
                      ? 'cursor-pointer hover:bg-blue-50 focus-visible:bg-blue-50 focus-visible:outline-none dark:hover:bg-blue-950/30 dark:focus-visible:bg-blue-950/30'
                      : ''
                  }`}
                >
                  <td className={`${TD} font-mono font-bold`}>{formatOrderCode(t.id)}</td>
                  <td className={`${TD} tnum font-mono`}>{t.phone}</td>
                  <td className={`${TD} max-w-[8rem] truncate`}>{t.customerName ?? ''}</td>
                  <td className={`${TD} max-w-[10rem] truncate`}>{t.routeName ?? 'Tuyến?'}</td>
                  <td className={`${TD} tnum whitespace-nowrap`}>{shortDate(t.departureDate)}</td>
                  <td className={`${TD} tnum whitespace-nowrap`}>{t.departureTime}</td>
                  <td className={`${TD} whitespace-nowrap`}>{type}</td>
                  <td className={`${TD} tnum whitespace-nowrap text-right`}>
                    {t.sellPrice > 0 ? formatVND(t.sellPrice) : ''}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

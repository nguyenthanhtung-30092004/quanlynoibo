'use client';

import { Info, WarningCircle } from '@phosphor-icons/react';
import { formatOrderCode, formatVND } from '@/lib/format';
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
 * Hiện ngay dưới ô số điện thoại: bảng nhỏ các vé sắp đi khớp số đang gõ (mọi nhân viên nhập).
 * Có `onPick` (đang tạo vé mới) thì bấm vào một dòng để điền sẵn các ô.
 * Vé trùng đúng chuyến đang chọn tô đỏ và nút Lưu bị khóa (form tự xử lý).
 */
export function PhoneTripsNotice({
  trips,
  duplicate,
  onPick,
}: {
  trips: PhoneTrip[];
  duplicate: PhoneTrip | null;
  onPick?: (order: Order) => void;
}) {
  if (trips.length === 0) return null;
  // Vé trùng luôn nằm trong danh sách hiện ra, dù xếp sau 5 vé đầu
  const first = trips.slice(0, 5);
  const shown = duplicate && !first.some((t) => t.id === duplicate.id) ? [duplicate, ...first.slice(0, 4)] : first;
  const canPick = !!onPick;

  return (
    <div
      role={duplicate ? 'alert' : 'status'}
      className={`overflow-hidden rounded-lg border text-xs ${
        duplicate
          ? 'border-red-300 dark:border-red-800'
          : 'border-slate-200 dark:border-slate-700'
      }`}
    >
      <p
        className={`flex items-start gap-1.5 px-2 py-1.5 font-bold ${
          duplicate
            ? 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200'
            : 'bg-slate-50 text-slate-700 dark:bg-slate-800/60 dark:text-slate-200'
        }`}
      >
        {duplicate ? (
          <WarningCircle size={15} weight="fill" className="mt-px shrink-0" />
        ) : (
          <Info size={15} weight="fill" className="mt-px shrink-0" />
        )}
        <span>
          {duplicate
            ? `Trùng vé ${formatOrderCode(duplicate.id)}: khách này đã có vé đúng chuyến này. Không lưu được vé mới, hãy mở vé ${formatOrderCode(duplicate.id)} để sửa (thêm ghế, đổi giá...).`
            : `Tìm thấy ${trips.length} vé sắp đi.${canPick ? ' Bấm vào một dòng để điền sẵn vào form.' : ' Kiểm tra kỹ để không nhập trùng.'}`}
        </span>
      </p>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] border-t border-slate-200 dark:border-slate-700">
          <thead className="bg-slate-100/70 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-800/40 dark:text-slate-400">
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
      {trips.length > shown.length && (
        <p className="border-t border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400">
          … và {trips.length - shown.length} vé khác
        </p>
      )}
    </div>
  );
}

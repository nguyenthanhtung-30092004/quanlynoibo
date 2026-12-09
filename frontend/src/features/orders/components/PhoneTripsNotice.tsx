'use client';

import { CaretRight, WarningCircle } from '@phosphor-icons/react';
import { formatOrderCode } from '@/lib/format';
import { getVnToday } from '@/lib/time';
import { phoneKeyOf } from '../phone-duplicate';
import type { Order, PhoneTrip } from '../types';

const TH = 'px-2.5 py-1 text-left font-bold';
const TD = 'px-2.5 py-1.5';

/**
 * Hiện ngay dưới ô số điện thoại:
 * - Bảng gợi ý: các vé (cả vé đã đi) khớp số đang gõ (mọi nhân viên nhập).
 * Có `onPick` (đang tạo vé mới) thì bấm vào một dòng để điền sẵn các ô.
 * Vé trùng đúng chuyến đang chọn tô đỏ và nút Lưu bị khóa (form tự xử lý).
 */
/** Cảnh báo đặt trên thanh tiêu đề hộp thoại: hôm nay (ngày lên đơn) đã tạo đơn cho đúng số đang gõ. */
export function TodayOrderWarning({ trips, phone }: { trips: PhoneTrip[]; phone: string }) {
  const typedKey = phoneKeyOf(phone);
  const today = getVnToday();
  const list = trips.filter((t) => t.order?.entryDate === today && phoneKeyOf(t.phone) === typedKey);
  if (list.length === 0) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-1.5 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-black text-white shadow-sm"
    >
      <WarningCircle size={16} weight="fill" className="mt-px shrink-0" />
      <span className="min-w-0">
        {'HÔM NAY ĐÃ TẠO ĐƠN CHO SỐ NÀY: '}
        {list.map((t, i) => (
          <span key={t.id} className="font-bold">
            {i > 0 && ' | '}
            {formatOrderCode(t.id)} · {t.phone} · {t.routeName ?? 'Tuyến?'}
          </span>
        ))}
      </span>
    </div>
  );
}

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

  return (
    <div
      role={duplicate ? 'alert' : 'status'}
      className={`overflow-hidden rounded-lg border text-xs ${
        duplicate
          ? 'border-red-300 dark:border-red-800'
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
      <div className="max-h-56 overflow-auto">
        <table className="w-full border-t border-slate-200 dark:border-slate-700">
          <thead className="sticky top-0 bg-slate-100 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <tr>
              <th className={TH}>Tên khách</th>
              <th className={TH}>Tuyến</th>
              <th className="w-6" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {shown.map((t) => {
              const isDup = t.id === duplicate?.id;
              const clickable = canPick && !!t.order;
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
                  className={`group ${
                    isDup
                      ? 'bg-red-50 font-bold text-red-700 dark:bg-red-950/30 dark:text-red-300'
                      : 'text-slate-800 dark:text-slate-100'
                  } ${
                    clickable
                      ? 'cursor-pointer hover:bg-blue-50 focus-visible:bg-blue-50 focus-visible:outline-none dark:hover:bg-blue-950/30 dark:focus-visible:bg-blue-950/30'
                      : ''
                  }`}
                >
                  <td className={`${TD} max-w-[10rem] truncate font-bold`}>{t.customerName || 'Chưa có tên'}</td>
                  <td className={`${TD} truncate`}>
                    <span className="inline-block rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                      {t.routeName ?? 'Tuyến?'}
                    </span>
                  </td>
                  <td className="pr-2 text-right text-slate-300 group-hover:text-blue-500">
                    {clickable && <CaretRight size={12} weight="bold" />}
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

'use client';

import {
  ArrowRight,
  CalendarBlank,
  Clock,
  CursorClick,
  Info,
  MapPin,
  WarningCircle,
} from '@phosphor-icons/react';
import { formatDateTimeShort, formatOrderCode, formatVND } from '@/lib/format';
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

/**
 * Hiện ngay dưới ô số điện thoại: các vé sắp đi của khách này (mọi nhân viên nhập).
 * Có `onPick` (đang tạo vé mới) thì mỗi vé là một thẻ bấm được: chọn để điền sẵn các ô.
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
      className={`overflow-hidden rounded-2xl border shadow-sm ${
        duplicate
          ? 'border-red-300 bg-red-50/70 dark:border-red-800 dark:bg-red-950/30'
          : 'border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/20'
      }`}
    >
      <div
        className={`flex items-start gap-2 px-3.5 py-2.5 text-sm font-bold ${
          duplicate
            ? 'bg-red-100/80 text-red-800 dark:bg-red-950/60 dark:text-red-200'
            : 'bg-blue-100/70 text-blue-900 dark:bg-blue-950/50 dark:text-blue-200'
        }`}
      >
        {duplicate ? (
          <WarningCircle size={20} weight="fill" className="mt-px shrink-0" />
        ) : (
          <Info size={20} weight="fill" className="mt-px shrink-0" />
        )}
        <p className="leading-snug">
          {duplicate
            ? `Trùng vé ${formatOrderCode(duplicate.id)}: khách này đã có vé đúng chuyến này. Không lưu được vé mới, hãy mở vé ${formatOrderCode(duplicate.id)} để sửa (thêm ghế, đổi giá...).`
            : `Tìm thấy ${trips.length} vé sắp đi.${canPick ? ' Bấm vào một vé để điền sẵn số điện thoại và thông tin vào form.' : ' Kiểm tra kỹ để không nhập trùng.'}`}
        </p>
      </div>

      <ul className="space-y-2 p-2.5">
        {shown.map((t) => {
          const isDup = t.id === duplicate?.id;
          const clickable = canPick && !!t.order;
          const size = tripSize(t);
          const body = (
            <>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="tnum font-mono text-xs font-bold text-slate-600 dark:text-slate-300">{t.phone}</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-xs font-black ${
                    isDup
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                  }`}
                >
                  {formatOrderCode(t.id)}
                </span>
                <span className="flex min-w-0 items-center gap-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <MapPin size={15} weight="fill" className="shrink-0 text-blue-600 dark:text-blue-400" />
                  <span className="truncate">{t.routeName ?? 'Tuyến?'}</span>
                </span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                <span className="tnum inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700">
                  <CalendarBlank size={13} weight="bold" />
                  {shortDate(t.departureDate)}
                </span>
                <span className="tnum inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700">
                  <Clock size={13} weight="bold" />
                  {t.departureTime}
                </span>
                {t.vehicleType && (
                  <span className="rounded-full bg-white px-2 py-0.5 text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700">
                    {t.vehicleType}
                    {size && ` · ${size}`}
                  </span>
                )}
                {!t.vehicleType && size && (
                  <span className="rounded-full bg-white px-2 py-0.5 text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700">
                    {size}
                  </span>
                )}
                {t.sellPrice > 0 && (
                  <span className="tnum rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-800">
                    {formatVND(t.sellPrice)}
                  </span>
                )}
              </div>

              <p className="mt-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {t.staffName ?? 'Nhân viên'} nhập lúc {formatDateTimeShort(t.createdAt)}
              </p>
            </>
          );

          const cardClass = `flex w-full items-center gap-3 rounded-xl border bg-white px-3 py-2.5 text-left dark:bg-slate-900/60 ${
            isDup ? 'border-red-300 dark:border-red-800' : 'border-slate-200 dark:border-slate-700'
          }`;

          return (
            <li key={t.id}>
              {clickable ? (
                <button
                  type="button"
                  onClick={() => onPick?.(t.order!)}
                  className={`${cardClass} group transition hover:-translate-y-px hover:border-blue-400 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:border-blue-500`}
                >
                  <div className="min-w-0 flex-1">{body}</div>
                  <span className="flex shrink-0 flex-col items-center gap-0.5 rounded-lg bg-blue-600 px-2.5 py-2 text-[11px] font-black text-white shadow-sm transition group-hover:bg-blue-700">
                    <CursorClick size={18} weight="fill" />
                    <span className="flex items-center gap-0.5">
                      Chọn <ArrowRight size={11} weight="bold" />
                    </span>
                  </span>
                </button>
              ) : (
                <div className={cardClass}>
                  <div className="min-w-0 flex-1">{body}</div>
                </div>
              )}
            </li>
          );
        })}
        {trips.length > shown.length && (
          <li className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
            … và {trips.length - shown.length} vé khác
          </li>
        )}
      </ul>
    </div>
  );
}

'use client';

import { Crown, TrendDown } from '@phosphor-icons/react';
import { Avatar, Card } from '@/features/xvip/ui';
import type { PayrollRanking } from './types';

/** Màu huy hiệu hạng: 1 vàng, 2 bạc, 3 đồng, còn lại xám */
const badge = (rank: number) =>
  rank === 1
    ? 'bg-amber-400 text-slate-950'
    : rank === 2
      ? 'bg-slate-300 text-slate-900'
      : rank === 3
        ? 'bg-amber-600 text-white'
        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';

/**
 * Xếp hạng lương cả phòng cho nhân viên: ai cao nhất, ai thấp nhất, mình đứng thứ mấy.
 * Không có số tiền nào (server cũng không gửi số tiền về).
 */
export function RankingCard({ ranking, loading }: { ranking?: PayrollRanking; loading: boolean }) {
  const list = ranking?.staff ?? [];
  const me = list.find((s) => s.isMe);
  const last = list.length;

  return (
    <Card
      className="mt-5"
      title="Xếp hạng lương cả phòng"
      action={
        me ? (
          <span className="rounded-full bg-blue-600 px-2.5 py-1 text-xs font-black text-white">
            Bạn hạng {me.rank} / {last}
          </span>
        ) : undefined
      }
    >
      <p className="-mt-1 mb-3 text-xs text-slate-500 dark:text-slate-400">
        Chỉ hiện thứ tự từ cao xuống thấp, không hiện số tiền của ai.
      </p>
      {loading ? (
        <p className="py-4 text-center text-sm font-bold text-blue-600 animate-pulse dark:text-blue-400">Đang tải xếp hạng...</p>
      ) : list.length === 0 ? (
        <p className="py-4 text-center text-sm text-slate-500 dark:text-slate-400">Chưa có dữ liệu tháng này.</p>
      ) : (
        <ol className="divide-y divide-slate-100 dark:divide-slate-800">
          {list.map((s) => (
            <li
              key={s.staffId}
              className={`flex items-center gap-3 px-2 py-2.5 ${s.isMe ? 'rounded-lg bg-blue-50 dark:bg-blue-950/40' : ''}`}
            >
              <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-black shadow-sm ${badge(s.rank)}`}>
                {s.rank}
              </span>
              <Avatar name={s.fullName} />
              <span className="min-w-0 flex-1 break-words font-extrabold text-slate-900 dark:text-white">
                {s.fullName}
                {s.isMe && (
                  <span className="ml-2 rounded-md bg-blue-600 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-white">Bạn</span>
                )}
              </span>
              {s.rank === 1 && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-black text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                  <Crown size={13} weight="fill" /> Cao nhất
                </span>
              )}
              {s.rank === last && last > 1 && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-black text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                  <TrendDown size={13} weight="bold" /> Thấp nhất
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

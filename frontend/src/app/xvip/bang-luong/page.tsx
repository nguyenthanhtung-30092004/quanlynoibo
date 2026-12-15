'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  FloppyDisk,
  Function as FunctionIcon,
} from '@phosphor-icons/react';
import { ApiError } from '@/lib/api-client';
import { shiftMonth, monthLabel } from '@/lib/month';
import { getVnToday } from '@/lib/time';
import {
  computePayroll,
  holidayInput,
  monthLateMinutes,
  monthOvertimeHours,
  standardDays,
  type PayrollResult,
} from '@/features/payroll/calc';
import { DeductionsModal } from '@/features/payroll/DeductionsModal';
import { FormulaPanel } from '@/features/payroll/FormulaPanel';
import { PayrollDetailModal } from '@/features/payroll/PayrollDetailModal';
import { MoneyInput } from '@/features/payroll/MoneyInput';
import { useAttendanceMonth } from '@/features/attendance/hooks';
import { usePayroll, useSavePayroll } from '@/features/payroll/hooks';
import {
  ALLOWANCES,
  type AllowanceKey,
  type PayrollConfig,
  type PayrollData,
  type PayrollEntry,
} from '@/features/payroll/types';
import { exportPayslips } from '@/features/payroll/payslip-export';
import { money } from '@/features/xvip/data';
import { ScrollTable } from '@/features/xvip/ScrollTable';
import { matchesAllWords } from '@/features/xvip/search-rank';
import { StaffSearch } from '@/features/xvip/StaffSearch';
import { useToast } from '@/features/xvip/toast';
import { Avatar, Card, PageTitle, TD, TH } from '@/features/xvip/ui';

type Entries = Record<number, PayrollEntry>;

const entriesOf = (data: PayrollData): Entries =>
  Object.fromEntries(data.staff.map((s) => [s.id, s.entry]));

const vnd = (n: number) => `${n < 0 ? '-' : ''}${money(Math.abs(n))}đ`;

/** Chú thích dưới ô tiền ăn: tiền ăn 1 công × công thực tế */
function mealNote(result: PayrollResult, config: PayrollConfig): string {
  if (config.mealPerMonth <= 0) return 'chưa đặt mức tiền ăn';
  return `${money(result.mealPerDay)} × ${String(result.workDays).replace('.', ',')} công`;
}

/** Chú thích dưới ô tiền ăn tăng ca: cứ đủ 3 giờ tăng ca trong tháng = 1 công ngày ăn */
function overtimeMealNote(result: PayrollResult, config: PayrollConfig): string {
  if (config.mealPerMonth <= 0) return 'chưa đặt mức tiền ăn';
  if (result.overtimeMealDays === 0) return 'chưa đủ 3 giờ tăng ca';
  return `${String(result.overtimeHours).replace('.', ',')} giờ = ${result.overtimeMealDays} công ăn`;
}

/** Phần công lễ ghép sau công thức lương cứng, VD " + 1 công lễ" */
const holidayCongText = (r: PayrollResult) =>
  r.holidayCong > 0 ? ` + ${String(r.holidayCong).replace('.', ',')} công lễ` : '';

/** Phần giờ lễ ghép sau số giờ tăng ca, VD " + 3 giờ lễ" */
const holidayHoursText = (r: PayrollResult) =>
  r.holidayOvertimeHours > 0 ? ` + ${String(r.holidayOvertimeHours).replace('.', ',')} giờ lễ` : '';

/** Số tiền cộng: lớn hơn 0 thì có dấu + và màu xanh, bằng 0 thì xám */
function PlusMoney({ value }: { value: number }) {
  return (
    <span className={value > 0 ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400'}>
      {value > 0 ? `+${vnd(value)}` : vnd(0)}
    </span>
  );
}

/**
 * Một hàng nút nhỏ bật/tắt các phụ cấp (trưởng phòng, đào tạo, đăng bài) của người này trong tháng.
 * Nút sáng màu = đang được cộng phụ cấp; xuống dòng được nên vừa cả cột hẹp lẫn màn hình điện thoại.
 */
function AllowanceChips({
  selected,
  name,
  onChange,
}: {
  selected: AllowanceKey[];
  name: string;
  onChange: (selected: AllowanceKey[]) => void;
}) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-1" role="group" aria-label={`Phụ cấp của ${name}`}>
      {ALLOWANCES.map(({ key, label }) => {
        const on = selected.includes(key);
        return (
          <button
            key={key}
            type="button"
            aria-pressed={on}
            aria-label={`${label}: ${name}`}
            onClick={() => onChange(on ? selected.filter((k) => k !== key) : [...selected, key])}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-bold leading-none transition-colors ${
              on
                ? 'border-teal-600 bg-teal-600 text-white'
                : 'border-slate-300 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** Nút mở cửa sổ khoản trừ do lỗi (hoặc khoản cộng thêm): hiện tổng và số khoản */
function DeductionButton({
  total,
  count,
  name,
  addition = false,
  onClick,
}: {
  total: number;
  count: number;
  name: string;
  /** true = khoản cộng thêm (dấu +, màu xanh) */
  addition?: boolean;
  onClick: () => void;
}) {
  const tone = addition ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400';
  return (
    <button
      type="button"
      aria-label={`${addition ? 'Khoản cộng thêm' : 'Khoản trừ do lỗi'} của ${name}`}
      onClick={onClick}
      className="btn-3d btn-3d-white !h-9 !w-28 !px-2 !py-1 text-sm"
    >
      <span className={`tnum font-bold ${total > 0 ? tone : 'text-slate-500'}`}>
        {total > 0 ? `${addition ? '+' : '−'}${money(total)}` : 'Thêm'}
      </span>
      {count > 0 && <span className="block text-[10px] font-normal text-slate-400">{count} khoản</span>}
    </button>
  );
}

/** Một dòng "nhãn ... giá trị" trong thẻ nhân viên trên điện thoại */
function Line({ label, note, children }: { label: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</div>
        {note && <div className="text-[11px] leading-snug text-slate-400">{note}</div>}
      </div>
      <div className="tnum shrink-0 text-right text-sm font-bold text-slate-900 dark:text-white">{children}</div>
    </div>
  );
}

export default function PayrollPage() {
  const showToast = useToast();
  const [month, setMonth] = useState(() => getVnToday().slice(0, 7));
  const [formulaOpen, setFormulaOpen] = useState(true);
  // Nhân viên đang mở form xem chi tiết (null = đóng)
  const [detailId, setDetailId] = useState<number | null>(null);
  // Nhân viên đang mở cửa sổ khoản trừ do lỗi (null = đóng)
  const [deductionsId, setDeductionsId] = useState<number | null>(null);
  // Nhân viên đang mở cửa sổ khoản cộng thêm (null = đóng)
  const [additionsId, setAdditionsId] = useState<number | null>(null);
  // Ô tìm nhân viên theo tên: chỉ lọc phần hiển thị, tổng tiền vẫn tính trên mọi nhân viên
  const [search, setSearch] = useState('');
  // Hai tab: lương nhân viên đang làm / lương người đã nghỉ việc (tài khoản bị khóa)
  const [tab, setTab] = useState<'active' | 'resigned'>('active');

  // Header của trang cũng dính và cao không cố định (xuống dòng khi hẹp): đo để thanh tháng dính ngay bên dưới
  const [headerHeight, setHeaderHeight] = useState(0);
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const measure = () => setHeaderHeight(header.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  // Thanh chọn tháng dính dưới header: bảng lương ghim tiêu đề dưới cả thanh này nên cần biết chiều cao
  const barRef = useRef<HTMLDivElement>(null);
  const [barHeight, setBarHeight] = useState(0);
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const measure = () => setBarHeight(bar.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  const { data, isLoading, isError, error, refetch } = usePayroll(month);
  const saveMutation = useSavePayroll();

  // Bản đang sửa tay (chưa lưu); đồng bộ lại từ server mỗi khi tải xong tháng mới hoặc vừa lưu
  const [config, setConfig] = useState<PayrollConfig | null>(null);
  const [entries, setEntries] = useState<Entries>({});
  // Chấm công cả tháng (tự tải lại khi có lượt quẹt mới): công thực tế, phút vào muộn, giờ tăng ca của từng nhân viên
  const { data: attData, isError: attError, refetch: refetchAtt } = useAttendanceMonth(month);
  const att = attData ?? null;
  const congById = useMemo(
    () => new Map((att?.staff ?? []).map((s) => [s.id, Math.min(31, s.totalCong)])),
    [att],
  );
  const lateById = useMemo(
    () => new Map((att?.staff ?? []).map((s) => [s.id, monthLateMinutes(s.days)])),
    [att],
  );
  const overtimeById = useMemo(
    () => new Map((att?.staff ?? []).map((s) => [s.id, monthOvertimeHours(s.days)])),
    [att],
  );
  const attDaysById = useMemo(() => new Map((att?.staff ?? []).map((s) => [s.id, s.days])), [att]);

  useEffect(() => {
    if (!data) return;
    setConfig(data.config);
    setEntries(entriesOf(data));
  }, [data]);

  const baseline = useMemo(
    () => (data ? JSON.stringify({ config: data.config, entries: entriesOf(data) }) : ''),
    [data],
  );
  const dirty = !!data && !!config && JSON.stringify({ config, entries }) !== baseline;

  /** Lương một nhân viên theo công thức + phần nhập tay cho trước; công, muộn, tăng ca lấy từ chấm công */
  const payrollOf = (
    s: NonNullable<typeof data>['staff'][number],
    cfg: PayrollConfig,
    entry: PayrollEntry,
    daysInMonth: number,
  ) =>
    computePayroll({
      config: cfg,
      daysInMonth,
      daily: s.daily,
      // Công thực tế luôn lấy từ chấm công (máy chấm công), không nhập tay
      entry: { ...entry, workDays: att ? (congById.get(s.id) ?? 0) : null },
      lateMinutes: lateById.get(s.id) ?? 0,
      overtimeHours: overtimeById.get(s.id) ?? 0,
      // Ngày đặc biệt (cài trên lịch nghỉ): nhân hệ số công / tăng ca, phạt nếu nghỉ
      holiday: holidayInput(attDaysById.get(s.id), data?.specialDays, s.holidayAbsentDays),
      attendanceDays: attDaysById.get(s.id),
      excusedDays: [...new Set([...(s.leaveDays ?? []), ...Object.keys(data?.specialDays ?? {})])],
    });

  // Thứ tự dòng: tổng lương cao nhất lên đầu, tính theo số ĐÃ LƯU (không theo số đang sửa dở),
  // nên đang nhập ứng lương / khoản trừ thì dòng đứng yên; bấm Lưu (hoặc mở lại trang) mới xếp lại
  const savedOrder = useMemo(() => {
    if (!data) return new Map<number, number>();
    const ranked = data.staff
      .map((s) => ({ s, total: payrollOf(s, data.config, s.entry, data.daysInMonth).total }))
      .sort((a, b) => b.total - a.total || a.s.fullName.localeCompare(b.s.fullName, 'vi'));
    return new Map(ranked.map((r, i) => [r.s.id, i]));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- payrollOf chỉ đọc các giá trị chấm công đã liệt kê
  }, [data, att, congById, lateById, overtimeById, attDaysById]);

  const allRows = useMemo(() => {
    if (!data || !config) return [];
    return data.staff
      .map((s) => {
        const entry = entries[s.id] ?? s.entry;
        return { staff: s, entry, result: payrollOf(s, config, entry, data.daysInMonth) };
      })
      .sort((a, b) => (savedOrder.get(a.staff.id) ?? 0) - (savedOrder.get(b.staff.id) ?? 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- payrollOf chỉ đọc các giá trị chấm công đã liệt kê
  }, [data, config, entries, att, congById, lateById, overtimeById, attDaysById, savedOrder]);

  const resignedCount = useMemo(() => allRows.filter((r) => !r.staff.isActive).length, [allRows]);
  const activeCount = allRows.length - resignedCount;
  // Chỉ hiện nhân viên thuộc tab đang chọn; tổng tiền, xuất Excel cũng theo tab
  const rows = useMemo(
    () => allRows.filter((r) => (tab === 'resigned' ? !r.staff.isActive : r.staff.isActive)),
    [allRows, tab],
  );

  // Giữ số thứ tự gốc (theo bảng đầy đủ) để lọc xong STT không bị đánh lại từ 1
  const visibleRows = useMemo(
    () =>
      rows
        .map((r, i) => ({ ...r, no: i + 1 }))
        .filter((r) => !search.trim() || matchesAllWords(r.staff.fullName, search)),
    [rows, search],
  );

  const totals = useMemo(
    () => ({
      commission: rows.reduce((sum, r) => sum + r.result.commission, 0),
      baseSalary: rows.reduce((sum, r) => sum + r.result.baseSalary, 0),
      dailyBonus: rows.reduce((sum, r) => sum + r.result.dailyBonus, 0),
      monthlyBonus: rows.reduce((sum, r) => sum + r.result.monthlyBonus, 0),
      overBonus: rows.reduce((sum, r) => sum + r.result.overBonus, 0),
      latePenalty: rows.reduce((sum, r) => sum + r.result.latePenalty, 0),
      overtimePay: rows.reduce((sum, r) => sum + r.result.overtimePay, 0),
      mealPay: rows.reduce((sum, r) => sum + r.result.mealPay, 0),
      overtimeMealPay: rows.reduce((sum, r) => sum + r.result.overtimeMealPay, 0),
      insurance: rows.reduce((sum, r) => sum + r.result.insurance, 0),
      advance: rows.reduce((sum, r) => sum + r.result.advance, 0),
      deductionTotal: rows.reduce((sum, r) => sum + r.result.deductionTotal + r.result.holidayPenaltyTotal, 0),
      allowanceTotal: rows.reduce((sum, r) => sum + r.result.allowanceTotal, 0),
      additionTotal: rows.reduce((sum, r) => sum + r.result.additionTotal, 0),
      adjustment: rows.reduce((sum, r) => sum + r.result.adjustment, 0),
      total: rows.reduce((sum, r) => sum + r.result.total, 0),
    }),
    [rows],
  );

  const detailRow = detailId === null ? null : (rows.find((r) => r.staff.id === detailId) ?? null);
  const deductionsRow = deductionsId === null ? null : (rows.find((r) => r.staff.id === deductionsId) ?? null);
  const additionsRow = additionsId === null ? null : (rows.find((r) => r.staff.id === additionsId) ?? null);

  const std = data && config ? standardDays(data.daysInMonth, config.standardDaysOffset) : 0;

  const patchEntry = (id: number, patch: Partial<PayrollEntry>) =>
    setEntries((prev) => {
      const current = prev[id] ?? data?.staff.find((s) => s.id === id)?.entry;
      return current ? { ...prev, [id]: { ...current, ...patch } } : prev;
    });

  const changeMonth = (next: string) => {
    if (dirty && !window.confirm('Bạn đang có thay đổi chưa lưu. Chuyển tháng sẽ mất các thay đổi này, tiếp tục?')) {
      return;
    }
    setMonth(next);
    setDetailId(null);
    setDeductionsId(null);
    setAdditionsId(null);
  };

  const save = async () => {
    if (!config) return;
    try {
      await saveMutation.mutateAsync({ month, config, entries });
      showToast(`Đã lưu bảng lương ${monthLabel(month).toLowerCase()}.`);
    } catch (err) {
      showToast(`Lỗi: ${err instanceof ApiError ? err.message : 'Không lưu được bảng lương.'}`);
    }
  };

  /** Sau khi Admin đổi ca trong form chi tiết: tải lại chấm công để tính lại tăng ca / vào muộn */
  const reloadAttendance = async () => {
    await refetchAtt();
  };

  return (
    <>
      {/* Thanh chọn tháng dính ngay dưới header khi dùng máy tính; điện thoại không dính để nhường chỗ cho nội dung */}
      <div
        ref={barRef}
        className="z-10 -mx-4 md:sticky mb-5 border-b border-slate-200 bg-slate-50/95 px-4 pt-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90 sm:-mx-6 sm:px-6"
        style={{ top: headerHeight }}
      >
      <PageTitle
        className="!mb-3"
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => changeMonth(shiftMonth(month, -1))}
                aria-label="Tháng trước"
                className="flex size-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <CaretLeft size={16} weight="bold" />
              </button>
              <input
                type="month"
                value={month}
                onChange={(e) => e.target.value && changeMonth(e.target.value)}
                aria-label="Chọn tháng tính lương"
                className="h-8 bg-transparent px-2 text-sm font-bold text-slate-800 outline-none dark:text-white"
              />
              <button
                type="button"
                onClick={() => changeMonth(shiftMonth(month, 1))}
                aria-label="Tháng sau"
                className="flex size-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <CaretRight size={16} weight="bold" />
              </button>
            </div>
            <button
              type="button"
              disabled={!rows.length}
              onClick={async () => {
                try {
                  await exportPayslips(
                    month,
                    rows.map((r) => ({ name: r.staff.fullName, result: r.result })),
                  );
                } catch {
                  showToast('Lỗi: không xuất được file Excel.');
                }
              }}
              className="h-10 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Xuất Excel
            </button>
          </div>
        }
      >
        Bảng Lương Dự Kiến
      </PageTitle>
      </div>

      {isError && (
        <Card>
          <p className="text-sm font-bold text-red-600">
            {error instanceof ApiError ? error.message : 'Không tải được bảng lương.'}{' '}
            <button type="button" onClick={() => refetch()} className="underline">
              Thử lại
            </button>
          </p>
        </Card>
      )}

      {/* Tóm tắt tháng */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: monthLabel(month), value: data ? `${data.daysInMonth} ngày · ${std} công chuẩn` : '...' },
          { label: tab === 'resigned' ? 'Đã nghỉ việc' : 'Nhân viên', value: data ? `${rows.length} người` : '...' },
          { label: 'Tổng hoa hồng (doanh số)', value: data ? vnd(totals.commission) : '...' },
          { label: 'Tổng quỹ lương', value: data ? vnd(totals.total) : '...' },
        ].map((s, i) => (
          <div
            key={s.label}
            className={`rounded-2xl border px-4 py-3 ${
              i === 3
                ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30'
                : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900/60'
            }`}
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{s.label}</div>
            <div
              className={`tnum mt-1 text-lg font-black ${
                i === 3 ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-900 dark:text-white'
              }`}
            >
              {s.value}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 flex w-fit gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-700 dark:bg-slate-900" role="tablist">
        {([
          { key: 'active', label: 'Lương nhân viên', count: activeCount },
          { key: 'resigned', label: 'Lương người nghỉ việc', count: resignedCount },
        ] as const).map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-lg px-4 py-2 text-sm font-bold transition-colors ${
              tab === t.key
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {t.label} ({t.count})
          </button>
        ))}
      </div>

      <div className="mt-5">
        <StaffSearch value={search} onChange={setSearch} shown={visibleRows.length} total={rows.length} />
      </div>

      {/* Bảng lương */}
      <Card
        className="mt-5 !p-0 overflow-clip"
        title={`${tab === 'resigned' ? 'Bảng Lương Người Nghỉ Việc' : 'Bảng Lương Dự Kiến'} ${monthLabel(month).toLowerCase()}`}
      >
        {/* Máy tính: bảng đầy đủ các cột */}
        <div className="hidden md:block">
        <ScrollTable pinOffset={barHeight}>
          <table className="w-full">
            <thead>
              <tr>
                <th className={TH}>STT</th>
                <th className={TH}>Nhân viên</th>
                <th className={TH}>Bậc</th>
                <th className={`${TH} text-right`}>Công thực tế</th>
                <th className={`${TH} text-right`}>
                  Doanh số
                  <span className="block text-[10px] font-normal normal-case text-slate-400">Theo ngày vào sổ</span>
                </th>
                <th className={`${TH} text-right`}>Lương cứng</th>
                <th className={`${TH} text-right`}>Thưởng ngày</th>
                <th className={`${TH} text-right`}>Thưởng tháng</th>
                <th className={`${TH} text-right`}>Vượt mốc</th>
                <th className={`${TH} text-right`}>
                  Trừ vào muộn
                  <span className="block text-[10px] font-normal normal-case text-slate-400">Theo phút muộn</span>
                </th>
                <th className={`${TH} text-right`}>
                  Tăng ca
                  <span className="block text-[10px] font-normal normal-case text-slate-400">Theo giờ ở lại thêm</span>
                </th>
                <th className={`${TH} text-right`}>
                  Tiền ăn
                  <span className="block text-[10px] font-normal normal-case text-slate-400">Theo công thực tế</span>
                </th>
                <th className={`${TH} text-right`}>
                  Tiền ăn tăng ca
                  <span className="block text-[10px] font-normal normal-case text-slate-400">Đủ 3 giờ = 1 công ăn</span>
                </th>
                <th className={`${TH} text-right`}>
                  Bảo hiểm
                  <span className="block text-[10px] font-normal normal-case text-slate-400">Riêng từng tháng</span>
                </th>
                <th className={`${TH} text-right`}>
                  Ứng lương
                  <span className="block text-[10px] font-normal normal-case text-slate-400">Đã ứng trong tháng</span>
                </th>
                <th className={`${TH} text-right`}>
                  Trừ do lỗi
                  <span className="block text-[10px] font-normal normal-case text-slate-400">Kèm lý do</span>
                </th>
                <th className={`${TH} text-right`}>
                  Cộng thêm
                  <span className="block text-[10px] font-normal normal-case text-slate-400">Kèm lý do</span>
                </th>
                <th className={TH}>Ghi chú</th>
                <th className={`${TH} text-right`}>Tổng lương</th>
              </tr>
            </thead>
            <tbody>
              {isLoading || !config ? (
                <tr>
                  <td colSpan={19} className="p-8 text-center text-sm font-bold text-blue-600 dark:text-blue-400 animate-pulse">
                    Đang tải bảng lương...
                  </td>
                </tr>
              ) : visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={19} className="p-8 text-center text-sm font-semibold text-slate-500 dark:text-slate-400">
                    {rows.length === 0 ? (tab === 'resigned' ? 'Chưa có người nghỉ việc nào.' : 'Chưa có nhân viên nào.') : `Không tìm thấy nhân viên "${search.trim()}".`}
                  </td>
                </tr>
              ) : (
                visibleRows.map(({ staff, entry, result, no }) => {
                  const days = Object.entries(staff.daily)
                    .filter(([, d]) => d.commission > 0)
                    .sort(([a], [b]) => a.localeCompare(b));
                  return (
                    <tr
                      key={staff.id}
                      onClick={() => setDetailId(staff.id)}
                      title="Bấm để xem chi tiết"
                      className="cursor-pointer transition-colors hover:bg-blue-50/25 dark:hover:bg-slate-800/50"
                    >
                      <td className={`${TD} font-semibold text-slate-500 dark:text-slate-400`}>{no}</td>
                      <td className={TD}>
                        <div className="flex items-center gap-2.5 text-left">
                          <Avatar name={staff.fullName} />
                          <span>
                            <span className="block font-extrabold text-slate-900 dark:text-white">{staff.fullName}</span>
                            <span className="flex items-center gap-1 text-[11px] font-medium text-slate-400">
                              {days.length} ngày có doanh số
                              {!staff.isActive && <span className="ml-1 rounded bg-red-100 px-1 text-red-700">Đã khóa</span>}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className={TD} onClick={(e) => e.stopPropagation()}>
                        <select
                          className="input-3d !h-9 !w-28 !py-1 !px-2 text-sm"
                          aria-label={`Bậc lương của ${staff.fullName}`}
                          value={Math.min(entry.level, config.levels.length - 1)}
                          onChange={(e) => patchEntry(staff.id, { level: Number(e.target.value) })}
                        >
                          {config.levels.map((l, i) => (
                            <option key={i} value={i}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                        <AllowanceChips
                          selected={entry.allowances}
                          name={staff.fullName}
                          onChange={(allowances) => patchEntry(staff.id, { allowances })}
                        />
                        {result.allowanceTotal > 0 && (
                          <span className="mt-1 block text-[11px] font-bold text-teal-700 dark:text-teal-400">
                            +{money(result.allowanceTotal)} phụ cấp
                          </span>
                        )}
                      </td>
                      <td className={`${TD} text-right`}>
                        <span className="tnum text-base font-black text-slate-900 dark:text-white">
                          {att ? String(result.workDays).replace('.', ',') : attError ? '—' : '…'}
                        </span>
                        <span className="block text-[11px] text-slate-400">/ {std} công</span>
                        <span className="mt-0.5 inline-block rounded bg-blue-50 px-1 py-0.2 text-[10px] font-semibold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                          từ chấm công{month === getVnToday().slice(0, 7) ? ' (đang tính đến hôm nay)' : ''}
                        </span>
                      </td>
                      <td className={`${TD} text-right`}>
                        <span className="tnum font-bold text-slate-900 dark:text-white">{vnd(result.commission)}</span>
                      </td>
                      <td className={`${TD} text-right`}>
                        <span className="tnum font-bold text-slate-900 dark:text-white">{vnd(result.baseSalary)}</span>
                        <span className="block text-[11px] text-slate-400">
                          {result.baseSource === 'top' && (
                            <b className="mr-1 rounded bg-amber-100 px-1 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                              đạt mốc
                            </b>
                          )}
                          {money(result.base)} ÷ {result.standardDays} × {result.workDays}
                          {holidayCongText(result)}
                        </span>
                      </td>
                      <td className={`${TD} text-right`}>
                        <span className="tnum font-bold text-teal-700 dark:text-teal-400">{vnd(result.dailyBonus)}</span>
                        <span className="block text-[11px] text-slate-400">{result.bonusDays.length} ngày đạt</span>
                      </td>
                      <td className={`${TD} text-right`}>
                        <span className="tnum font-bold text-teal-700 dark:text-teal-400">{vnd(result.monthlyBonus)}</span>
                      </td>
                      <td className={`${TD} text-right`}>
                        <span className="tnum font-bold text-teal-700 dark:text-teal-400">{vnd(result.overBonus)}</span>
                      </td>
                      <td className={`${TD} text-right`}>
                        <span
                          className={`tnum font-bold ${
                            result.latePenalty > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-400'
                          }`}
                        >
                          {result.latePenalty > 0 ? `−${vnd(result.latePenalty)}` : vnd(0)}
                        </span>
                        <span className="block text-[11px] text-slate-400">
                          {result.lateMinutes > 0
                            ? `muộn ${result.lateMinutes} phút${
                                config.latePenaltyPerMinute > 0 ? '' : ' (chưa đặt mức trừ)'
                              }`
                            : 'không muộn'}
                        </span>
                      </td>
                      <td className={`${TD} text-right`}>
                        <span
                          className={`tnum font-bold ${
                            result.overtimePay > 0 ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400'
                          }`}
                        >
                          {result.overtimePay > 0 ? `+${vnd(result.overtimePay)}` : vnd(0)}
                        </span>
                        <span className="block text-[11px] text-slate-400">
                          {result.overtimeHours > 0
                            ? `${String(result.overtimeHours).replace('.', ',')} giờ${holidayHoursText(result)}${
                                config.overtimePerHour > 0 ? '' : ' (chưa đặt mức tiền)'
                              }`
                            : 'không tăng ca'}
                        </span>
                      </td>
                      <td className={`${TD} text-right`}>
                        <span className="tnum font-bold">
                          <PlusMoney value={result.mealPay} />
                        </span>
                        <span className="block text-[11px] text-slate-400">{mealNote(result, config)}</span>
                      </td>
                      <td className={`${TD} text-right`}>
                        <span className="tnum font-bold">
                          <PlusMoney value={result.overtimeMealPay} />
                        </span>
                        <span className="block text-[11px] text-slate-400">{overtimeMealNote(result, config)}</span>
                      </td>
                      <td className={`${TD} text-right`} onClick={(e) => e.stopPropagation()}>
                        <MoneyInput
                          align="right"
                          ariaLabel={`Bảo hiểm của ${staff.fullName}`}
                          className="!h-9 !w-28 !py-1 !px-2 text-sm"
                          value={result.insurance}
                          onChange={(insurance) => patchEntry(staff.id, { insurance })}
                        />
                      </td>
                      <td className={`${TD} text-right`} onClick={(e) => e.stopPropagation()}>
                        <MoneyInput
                          align="right"
                          ariaLabel={`Ứng lương của ${staff.fullName}`}
                          className="!h-9 !w-28 !py-1 !px-2 text-sm"
                          value={entry.advance}
                          onChange={(advance) => patchEntry(staff.id, { advance })}
                        />
                      </td>
                      <td className={`${TD} text-right`} onClick={(e) => e.stopPropagation()}>
                        <DeductionButton
                          total={result.deductionTotal}
                          count={result.deductions.length}
                          name={staff.fullName}
                          onClick={() => setDeductionsId(staff.id)}
                        />
                        {result.holidayPenaltyTotal > 0 && (
                          <span className="mt-1 block text-[11px] font-bold text-red-600 dark:text-red-400">
                            Nghỉ ngày lễ −{money(result.holidayPenaltyTotal)}đ
                          </span>
                        )}
                      </td>
                      <td className={`${TD} text-right`} onClick={(e) => e.stopPropagation()}>
                        <DeductionButton
                          addition
                          total={result.additionTotal}
                          count={result.additions.length}
                          name={staff.fullName}
                          onClick={() => setAdditionsId(staff.id)}
                        />
                      </td>
                      <td className={TD} onClick={(e) => e.stopPropagation()}>
                        <input
                          className="input-3d !h-9 !w-40 !py-1 !px-2 text-sm"
                          aria-label={`Ghi chú lương của ${staff.fullName}`}
                          placeholder="Ghi chú..."
                          maxLength={200}
                          value={entry.note}
                          onChange={(e) => patchEntry(staff.id, { note: e.target.value })}
                        />
                      </td>
                      <td className={`${TD} text-right`}>
                        <span className="tnum text-base font-black text-emerald-700 dark:text-emerald-400">
                          {vnd(result.total)}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="bg-slate-100/80 dark:bg-slate-800/80">
                  <td colSpan={4} className={`${TD} font-black uppercase text-slate-700 dark:text-slate-200`}>
                    Tổng cộng{search.trim() && ' (tất cả nhân viên)'}
                  </td>
                  <td className={`${TD} text-right tnum font-black`}>{vnd(totals.commission)}</td>
                  <td className={`${TD} text-right tnum font-black`}>{vnd(totals.baseSalary)}</td>
                  <td className={`${TD} text-right tnum font-black`}>{vnd(totals.dailyBonus)}</td>
                  <td className={`${TD} text-right tnum font-black`}>{vnd(totals.monthlyBonus)}</td>
                  <td className={`${TD} text-right tnum font-black`}>{vnd(totals.overBonus)}</td>
                  <td className={`${TD} text-right tnum font-black text-red-600 dark:text-red-400`}>
                    {totals.latePenalty > 0 ? `−${vnd(totals.latePenalty)}` : vnd(0)}
                  </td>
                  <td className={`${TD} text-right tnum font-black text-teal-700 dark:text-teal-400`}>
                    {totals.overtimePay > 0 ? `+${vnd(totals.overtimePay)}` : vnd(0)}
                  </td>
                  <td className={`${TD} text-right tnum font-black`}>
                    <PlusMoney value={totals.mealPay} />
                  </td>
                  <td className={`${TD} text-right tnum font-black`}>
                    <PlusMoney value={totals.overtimeMealPay} />
                  </td>
                  <td className={`${TD} text-right tnum font-black text-red-600 dark:text-red-400`}>
                    {totals.insurance > 0 ? `−${vnd(totals.insurance)}` : vnd(0)}
                  </td>
                  <td className={`${TD} text-right tnum font-black text-red-600 dark:text-red-400`}>
                    {totals.advance > 0 ? `−${vnd(totals.advance)}` : vnd(0)}
                  </td>
                  <td className={`${TD} text-right tnum font-black text-red-600 dark:text-red-400`}>
                    {totals.deductionTotal > 0 ? `−${vnd(totals.deductionTotal)}` : vnd(0)}
                  </td>
                  <td className={`${TD} text-right tnum font-black`}>
                    <PlusMoney value={totals.additionTotal} />
                  </td>
                  <td className={TD} />
                  <td className={`${TD} text-right tnum text-base font-black text-emerald-700 dark:text-emerald-400`}>
                    {vnd(totals.total)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </ScrollTable>
        </div>

        {/* Điện thoại: mỗi nhân viên một thẻ, tổng lương nằm ngay đầu thẻ */}
        <div className="space-y-3 p-3 md:hidden">
          {isLoading || !config ? (
            <p className="p-6 text-center text-sm font-bold text-blue-600 dark:text-blue-400 animate-pulse">
              Đang tải bảng lương...
            </p>
          ) : visibleRows.length === 0 ? (
            <p className="p-6 text-center text-sm font-semibold text-slate-500 dark:text-slate-400">
              {rows.length === 0 ? (tab === 'resigned' ? 'Chưa có người nghỉ việc nào.' : 'Chưa có nhân viên nào.') : `Không tìm thấy nhân viên "${search.trim()}".`}
            </p>
          ) : (
            <>
              {visibleRows.map(({ staff, entry, result, no }) => {
                const daysWithSales = Object.values(staff.daily).filter((d) => d.commission > 0).length;
                return (
                  <div
                    key={staff.id}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-900/60"
                  >
                    <button
                      type="button"
                      onClick={() => setDetailId(staff.id)}
                      aria-label={`Xem chi tiết lương của ${staff.fullName}`}
                      className="flex w-full items-center justify-between gap-3 text-left"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Avatar name={staff.fullName} />
                        <span className="min-w-0">
                          <span className="block truncate font-extrabold text-slate-900 dark:text-white">
                            {no}. {staff.fullName}
                          </span>
                          <span className="text-[11px] font-medium text-slate-400">
                            {daysWithSales} ngày có doanh số
                            {!staff.isActive && (
                              <span className="ml-1 rounded bg-red-100 px-1 text-red-700">Đã khóa</span>
                            )}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">
                          Tổng lương
                        </span>
                        <span className="tnum block text-lg font-black text-emerald-700 dark:text-emerald-400">
                          {vnd(result.total)}
                        </span>
                      </span>
                    </button>

                    <div className="mt-2 divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                      <Line
                        label="Công thực tế"
                        note={`từ chấm công${month === getVnToday().slice(0, 7) ? ' (đang tính đến hôm nay)' : ''}`}
                      >
                        {att ? String(result.workDays).replace('.', ',') : attError ? '—' : '…'}
                        <span className="font-medium text-slate-400"> / {std} công</span>
                      </Line>
                      <Line label="Doanh số" note="Theo ngày vào sổ">
                        {vnd(result.commission)}
                      </Line>
                      <Line
                        label="Lương cứng"
                        note={
                          <>
                            {result.baseSource === 'top' && (
                              <b className="mr-1 rounded bg-amber-100 px-1 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                                đạt mốc
                              </b>
                            )}
                            {money(result.base)} ÷ {result.standardDays} × {result.workDays}
                          {holidayCongText(result)}
                          </>
                        }
                      >
                        {vnd(result.baseSalary)}
                      </Line>
                      <Line label="Thưởng ngày" note={`${result.bonusDays.length} ngày đạt`}>
                        <span className="text-teal-700 dark:text-teal-400">{vnd(result.dailyBonus)}</span>
                      </Line>
                      <Line label="Thưởng tháng">
                        <span className="text-teal-700 dark:text-teal-400">{vnd(result.monthlyBonus)}</span>
                      </Line>
                      <Line label="Vượt mốc">
                        <span className="text-teal-700 dark:text-teal-400">{vnd(result.overBonus)}</span>
                      </Line>
                      <Line
                        label="Tăng ca"
                        note={
                          result.overtimeHours > 0
                            ? `${String(result.overtimeHours).replace('.', ',')} giờ${holidayHoursText(result)}${
                                config.overtimePerHour > 0 ? '' : ' (chưa đặt mức tiền)'
                              }`
                            : 'không tăng ca'
                        }
                      >
                        <span className={result.overtimePay > 0 ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400'}>
                          {result.overtimePay > 0 ? `+${vnd(result.overtimePay)}` : vnd(0)}
                        </span>
                      </Line>
                      <Line label="Tiền ăn" note={mealNote(result, config)}>
                        <PlusMoney value={result.mealPay} />
                      </Line>
                      <Line label="Tiền ăn tăng ca" note={overtimeMealNote(result, config)}>
                        <PlusMoney value={result.overtimeMealPay} />
                      </Line>
                      {result.allowances.map((a) => (
                        <Line key={a.key} label={`Phụ cấp ${a.label.toLowerCase()}`}>
                          <span className="text-teal-700 dark:text-teal-400">+{vnd(a.amount)}</span>
                        </Line>
                      ))}
                      {result.additions.map((d, i) => (
                        <Line key={i} label="Cộng thêm" note={d.reason || 'Chưa ghi lý do'}>
                          <span className="text-teal-700 dark:text-teal-400">+{vnd(d.amount)}</span>
                        </Line>
                      ))}
                      <Line
                        label="Trừ vào muộn"
                        note={
                          result.lateMinutes > 0
                            ? `muộn ${result.lateMinutes} phút${
                                config.latePenaltyPerMinute > 0 ? '' : ' (chưa đặt mức trừ)'
                              }`
                            : 'không muộn'
                        }
                      >
                        <span className={result.latePenalty > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-400'}>
                          {result.latePenalty > 0 ? `−${vnd(result.latePenalty)}` : vnd(0)}
                        </span>
                      </Line>
                      {/* Bảo hiểm bằng 0 thì bỏ dòng này (ô nhập bên dưới vẫn còn để đặt lại) */}
                      {result.insurance > 0 && (
                        <Line label="Bảo hiểm">
                          <span className="text-red-600 dark:text-red-400">−{vnd(result.insurance)}</span>
                        </Line>
                      )}
                      {/* Chưa ứng thì bỏ dòng này (ô nhập bên dưới vẫn còn) */}
                      {result.advance > 0 && (
                        <Line label="Ứng lương" note="đã ứng trong tháng">
                          <span className="text-red-600 dark:text-red-400">−{vnd(result.advance)}</span>
                        </Line>
                      )}
                      {result.deductions.map((d, i) => (
                        <Line key={i} label="Trừ do lỗi" note={d.reason || 'Chưa ghi lý do'}>
                          <span className="text-red-600 dark:text-red-400">−{vnd(d.amount)}</span>
                        </Line>
                      ))}
                      {result.holidayPenalties.map((p) => (
                        <Line
                          key={p.day}
                          label="Nghỉ ngày lễ"
                          note={`${p.day.slice(8)}/${p.day.slice(5, 7)}${p.name ? ` · ${p.name}` : ''}`}
                        >
                          <span className="text-red-600 dark:text-red-400">−{vnd(p.amount)}</span>
                        </Line>
                      ))}
                    </div>

                    {/* Ô nhập: cao 44px và chữ 16px để dễ chạm, iPhone không tự phóng to khi nhập */}
                    <div className="mt-2 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <label className="block min-w-0">
                        <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">Bậc</span>
                        <select
                          className="input-3d !h-11 !w-full !py-1 !px-2 !text-base"
                          aria-label={`Bậc lương của ${staff.fullName}`}
                          value={Math.min(entry.level, config.levels.length - 1)}
                          onChange={(e) => patchEntry(staff.id, { level: Number(e.target.value) })}
                        >
                          {config.levels.map((l, i) => (
                            <option key={i} value={i}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block min-w-0">
                        <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Bảo hiểm (tháng này)
                        </span>
                        <MoneyInput
                          align="right"
                          ariaLabel={`Bảo hiểm của ${staff.fullName}`}
                          className="!h-11 !w-full !py-1 !px-2 !text-base"
                          value={result.insurance}
                          onChange={(insurance) => patchEntry(staff.id, { insurance })}
                        />
                      </label>
                      <label className="block min-w-0">
                        <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Ứng lương (tháng này)
                        </span>
                        <MoneyInput
                          align="right"
                          ariaLabel={`Ứng lương của ${staff.fullName}`}
                          className="!h-11 !w-full !py-1 !px-2 !text-base"
                          value={entry.advance}
                          onChange={(advance) => patchEntry(staff.id, { advance })}
                        />
                      </label>
                      <div className="col-span-2 min-w-0">
                        <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Phụ cấp tháng này
                        </span>
                        <AllowanceChips
                          selected={entry.allowances}
                          name={staff.fullName}
                          onChange={(allowances) => patchEntry(staff.id, { allowances })}
                        />
                      </div>
                      <div className="col-span-2 min-w-0">
                        <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Trừ do lỗi
                        </span>
                        <button
                          type="button"
                          onClick={() => setDeductionsId(staff.id)}
                          aria-label={`Khoản trừ do lỗi của ${staff.fullName}`}
                          className="btn-3d btn-3d-white !h-11 !w-full !px-2 !text-base"
                        >
                          {result.deductionTotal > 0
                            ? `−${money(result.deductionTotal)} (${result.deductions.length})`
                            : 'Thêm khoản trừ'}
                        </button>
                      </div>
                      <div className="col-span-2 min-w-0">
                        <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Cộng thêm
                        </span>
                        <button
                          type="button"
                          onClick={() => setAdditionsId(staff.id)}
                          aria-label={`Khoản cộng thêm của ${staff.fullName}`}
                          className="btn-3d btn-3d-white !h-11 !w-full !px-2 !text-base"
                        >
                          {result.additionTotal > 0 ? (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              +{money(result.additionTotal)} ({result.additions.length})
                            </span>
                          ) : (
                            'Thêm khoản cộng'
                          )}
                        </button>
                      </div>
                      <label className="col-span-2 block min-w-0">
                        <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">Ghi chú</span>
                        <input
                          className="input-3d !h-11 !w-full !py-1 !px-2 !text-base"
                          aria-label={`Ghi chú lương của ${staff.fullName}`}
                          placeholder="Ghi chú..."
                          maxLength={200}
                          value={entry.note}
                          onChange={(e) => patchEntry(staff.id, { note: e.target.value })}
                        />
                      </label>
                    </div>
                  </div>
                );
              })}

              {/* Tổng cộng cả tháng */}
              <div className="rounded-2xl border border-slate-300 bg-slate-100/80 p-3.5 dark:border-slate-600 dark:bg-slate-800/80">
                <div className="mb-1 text-xs font-black uppercase tracking-wide text-slate-700 dark:text-slate-200">
                  Tổng cộng{search.trim() && ' (tất cả nhân viên)'}
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-700">
                  <Line label="Doanh số">{vnd(totals.commission)}</Line>
                  <Line label="Lương cứng">{vnd(totals.baseSalary)}</Line>
                  <Line label="Thưởng ngày">{vnd(totals.dailyBonus)}</Line>
                  <Line label="Thưởng tháng">{vnd(totals.monthlyBonus)}</Line>
                  <Line label="Vượt mốc">{vnd(totals.overBonus)}</Line>
                  <Line label="Tăng ca">
                    <span className="text-teal-700 dark:text-teal-400">
                      {totals.overtimePay > 0 ? `+${vnd(totals.overtimePay)}` : vnd(0)}
                    </span>
                  </Line>
                  <Line label="Tiền ăn">
                    <PlusMoney value={totals.mealPay} />
                  </Line>
                  <Line label="Tiền ăn tăng ca">
                    <PlusMoney value={totals.overtimeMealPay} />
                  </Line>
                  <Line label="Phụ cấp">
                    <span className="text-teal-700 dark:text-teal-400">
                      {totals.allowanceTotal > 0 ? `+${vnd(totals.allowanceTotal)}` : vnd(0)}
                    </span>
                  </Line>
                  <Line label="Cộng thêm">
                    <PlusMoney value={totals.additionTotal} />
                  </Line>
                  <Line label="Trừ vào muộn">
                    <span className="text-red-600 dark:text-red-400">
                      {totals.latePenalty > 0 ? `−${vnd(totals.latePenalty)}` : vnd(0)}
                    </span>
                  </Line>
                  <Line label="Bảo hiểm">
                    <span className="text-red-600 dark:text-red-400">
                      {totals.insurance > 0 ? `−${vnd(totals.insurance)}` : vnd(0)}
                    </span>
                  </Line>
                  <Line label="Ứng lương">
                    <span className="text-red-600 dark:text-red-400">
                      {totals.advance > 0 ? `−${vnd(totals.advance)}` : vnd(0)}
                    </span>
                  </Line>
                  <Line label="Trừ do lỗi">
                    <span className="text-red-600 dark:text-red-400">
                      {totals.deductionTotal > 0 ? `−${vnd(totals.deductionTotal)}` : vnd(0)}
                    </span>
                  </Line>
                  <Line label="Tổng lương">
                    <span className="text-base font-black text-emerald-700 dark:text-emerald-400">
                      {vnd(totals.total)}
                    </span>
                  </Line>
                </div>
              </div>
            </>
          )}
        </div>
      </Card>

      {detailRow && config && (
        <PayrollDetailModal
          staff={detailRow.staff}
          month={month}
          config={config}
          result={detailRow.result}
          attendance={att?.staff.find((a) => a.id === detailRow.staff.id) ?? null}
          shifts={att?.shifts ?? []}
          onClose={() => setDetailId(null)}
          onShiftChanged={reloadAttendance}
        />
      )}

      {deductionsRow && (
        <DeductionsModal
          staffName={deductionsRow.staff.fullName}
          month={month}
          deductions={deductionsRow.entry.deductions}
          onChange={(deductions) => patchEntry(deductionsRow.staff.id, { deductions })}
          onClose={() => setDeductionsId(null)}
        />
      )}

      {additionsRow && (
        <DeductionsModal
          kind="addition"
          staffName={additionsRow.staff.fullName}
          month={month}
          deductions={additionsRow.entry.additions ?? []}
          onChange={(additions) => patchEntry(additionsRow.staff.id, { additions })}
          onClose={() => setAdditionsId(null)}
        />
      )}

      {/* Công thức điền tay */}
      <Card
        className="mt-5"
        title="Công thức tính lương"
        action={
          <button
            type="button"
            onClick={() => setFormulaOpen((v) => !v)}
            className="btn-3d btn-3d-white flex items-center gap-1.5 px-3 py-1 text-xs"
          >
            <FunctionIcon size={14} weight="bold" />
            {formulaOpen ? 'Thu gọn' : 'Chỉnh công thức'}
            {formulaOpen ? <CaretUp size={12} weight="bold" /> : <CaretDown size={12} weight="bold" />}
          </button>
        }
      >
        {config && data ? (
          formulaOpen ? (
            <>
              <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm dark:border-emerald-900 dark:bg-emerald-950/30">
                <div className="font-black text-emerald-900 dark:text-emerald-200">
                  Tổng lương = Lương cứng (1·2·3) + Thưởng ngày (4) + Thưởng tháng (5) + Thưởng vượt mốc (6) − Trừ vào muộn (7) + Tiền tăng ca (8) + Tiền ăn và tiền ăn tăng ca (11) + Phụ cấp trưởng phòng / đào tạo / đăng bài (10) + Cộng thêm (nhập từng tháng) − Bảo hiểm (9) − Ứng lương (nhập từng tháng) − Trừ do lỗi (nhập từng tháng)
                </div>
                <p className="mt-1 text-xs text-emerald-800/80 dark:text-emerald-300/80">
                  &ldquo;Doanh số&rdquo; ở đây chính là hoa hồng được tổng hợp theo ngày vào sổ (ngày tạo vé), không tính theo ngày khách khởi hành. Công thức dùng chung cho mọi tháng; sửa số nào, bảng lương
                  bên dưới tính lại ngay, bấm <b>Lưu bảng lương</b> ở cuối trang để giữ lại.
                </p>
              </div>
              <FormulaPanel config={config} onChange={setConfig} daysInMonth={data.daysInMonth} />
            </>
          ) : (
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Lương cứng ({config.levels.map((l) => `${l.label}: ${money(l.base)}`).join(' · ')}) ÷ {std} công × công thực tế.
              Đạt {money(config.topBase.threshold)} thì lương cứng {money(config.topBase.base)}. Thưởng ngày{' '}
              {config.dailyBonuses.map((t) => `≥${money(t.threshold)}: ${money(t.bonus)}`).join(', ')}. Tháng ≥
              {money(config.monthlyBonus.threshold)}: +{money(config.monthlyBonus.bonus)}. Vượt{' '}
              {money(config.overRate.threshold)}: {config.overRate.percent}% phần vượt.
              {config.latePenaltyPerMinute > 0 && ` Vào muộn trừ ${money(config.latePenaltyPerMinute)}đ mỗi phút.`}
              {config.overtimePerHour > 0 && ` Tăng ca ${money(config.overtimePerHour)}đ mỗi giờ.`}
              {config.mealPerMonth > 0 &&
                ` Tiền ăn ${money(config.mealPerMonth)}đ/tháng ÷ ${std} × công thực tế, tăng ca đủ 3 giờ thêm 1 công ngày ăn.`}
              {' Bảo hiểm điền riêng từng người, tháng sau giữ như tháng trước.'}
              {` Phụ cấp mỗi tháng: ${ALLOWANCES.filter((a) => config.allowances[a.key] > 0)
                .map((a) => `${a.label} +${money(config.allowances[a.key])}đ`)
                .join(', ')}.`}
            </p>
          )
        ) : (
          <p className="text-sm text-slate-400">Đang tải...</p>
        )}
      </Card>

      {/* Chỉ hiện khi có thay đổi chưa lưu (công thức, bậc, điều chỉnh, ghi chú); công thực tế thì tự lấy từ chấm công */}
      {dirty && (
        <div className="sticky bottom-4 z-20 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur-md dark:border-blue-900 dark:bg-slate-900/95">
          <span className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Có thay đổi chưa lưu (công thức, bậc, trưởng phòng, bảo hiểm, ứng lương, khoản trừ hoặc ghi chú).
          </span>
          <button
            type="button"
            onClick={save}
            disabled={saveMutation.isPending}
            className="btn-3d btn-3d-blue flex items-center gap-2 px-4 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FloppyDisk size={18} weight="bold" />
            {saveMutation.isPending ? 'Đang lưu...' : 'Lưu bảng lương'}
          </button>
        </div>
      )}
    </>
  );
}

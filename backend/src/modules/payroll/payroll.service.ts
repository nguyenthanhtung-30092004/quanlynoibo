import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Like, Repository } from 'typeorm';
import { Order } from '../orders/entities/order.entity.js';
import { AppSetting } from '../settings/entities/app-setting.entity.js';
import { User, UserRole } from '../users/entities/user.entity.js';
import { AttendanceService } from '../attendance/attendance.service.js';
import { vietnamClock } from '../attendance/attendance.logic.js';
import {
  holidayExtras,
  parseSpecialDays,
  SPECIAL_DAYS_KEY,
  specialDaysOfMonth,
  type SpecialDay,
} from '../leave/special-days.js';
import { monthLateMinutes, monthOvertimeHours, payrollTotal } from './payroll.calc.js';
import {
  DEFAULT_PAYROLL_CONFIG,
  EMPTY_PAYROLL_ENTRY,
  sanitizeConfig,
  sanitizeEntry,
  type PayrollConfig,
  type PayrollEntry,
} from './payroll.config.js';

const CONFIG_KEY = 'payroll_config';
const entriesKey = (month: string) => `payroll_${month}`;

export interface PayrollDay {
  commission: number;
  tickets: number;
}

/**
 * Bảng lương: server chỉ gom hoa hồng theo ngày của từng nhân viên và lưu công thức / phần nhập tay
 * (vào bảng cài đặt có sẵn nên production không cần tạo bảng mới).
 * Phép tính lương nằm ở giao diện để Admin sửa công thức hoặc số công là thấy kết quả ngay.
 */
@Injectable()
export class PayrollService {
  constructor(
    @InjectRepository(AppSetting) private readonly settings: Repository<AppSetting>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    private readonly attendance: AttendanceService,
  ) {}

  /**
   * Xếp hạng lương của tháng cho nhân viên xem: chỉ có thứ hạng và tên, KHÔNG có số tiền.
   * Tính theo số đã lưu (giống thứ tự bảng lương của Admin); nhân viên đã khóa không xếp hạng.
   */
  async ranking(month: string, viewerId: number) {
    const data = await this.get(month);
    const att = await this.attendance.month(month, { sub: viewerId, role: UserRole.ADMIN } as never);
    const attById = new Map(att.staff.map((s) => [s.id, s]));
    const ranked = data.staff
      .filter((s) => s.isActive)
      .map((s) => {
        const a = attById.get(s.id);
        const days = a?.days ?? {};
        const extra = holidayExtras(days, data.specialDays);
        return {
          staffId: s.id,
          fullName: s.fullName,
          total: payrollTotal({
            config: data.config,
            daysInMonth: data.daysInMonth,
            dailyCommission: Object.values(s.daily).map((d) => d.commission),
            entry: s.entry,
            workDays: Math.min(31, a?.totalCong ?? 0),
            lateMinutes: monthLateMinutes(days),
            overtimeHours: monthOvertimeHours(days),
            attendanceDays: days,
            excusedDays: [...new Set([...s.leaveDays, ...Object.keys(data.specialDays)])],
            holidayCong: extra.cong,
            holidayOvertimeHours: extra.overtimeHours,
            holidayPenalty: 0,
            ignoreDeductions: true,
          }),
        };
      })
      .sort((x, y) => y.total - x.total || x.fullName.localeCompare(y.fullName, 'vi'));
    // Bỏ hẳn số tiền trước khi trả về
    return {
      month,
      staff: ranked.map((r, i) => ({ rank: i + 1, staffId: r.staffId, fullName: r.fullName, isMe: r.staffId === viewerId })),
    };
  }

  /**
   * Lương của chính nhân viên đang đăng nhập (chỉ xem). Chỉ trả đúng một người; bảng bậc lương cũng chỉ
   * giữ bậc của người đó để nhân viên không thấy mức lương cứng của bậc khác.
   */
  async getMine(month: string, userId: number) {
    const data = await this.get(month, userId);
    const me = data.staff[0];
    if (!me) return { ...data, staff: [] };
    const level = Math.min(me.entry.level, data.config.levels.length - 1);
    return {
      ...data,
      config: { ...data.config, levels: [data.config.levels[level]] },
      staff: [{ ...me, entry: { ...me.entry, level: 0 } }],
    };
  }

  async get(month: string, onlyUserId?: number) {
    const config = await this.loadConfig();
    const entries = await this.loadEntries(month, config);
    const carried = await this.carriedEntries(month, config);
    const [yearStr, monthStr] = month.split('-');
    const daysInMonth = new Date(Date.UTC(Number(yearStr), Number(monthStr), 0)).getUTCDate();
    const from = `${month}-01`;
    const to = `${month}-${String(daysInMonth).padStart(2, '0')}`;

    const staff = await this.users.find({
      where: {
        role: UserRole.STAFF,
        deletedAt: IsNull(),
        ...(onlyUserId !== undefined ? { id: onlyUserId } : {}),
      },
      select: { id: true, fullName: true, isActive: true, createdAt: true },
      order: { fullName: 'ASC' },
    });
    const specialDays = await this.loadSpecialDays(month);
    const absences = await this.holidayAbsences(
      specialDays,
      staff.map((u) => ({ id: u.id, since: vietnamClock(u.createdAt).day })),
    );

    // Hoa hồng từng ngày (theo ngày vào sổ / ngày tạo vé, không lấy theo ngày khởi hành); vé đã hủy không tính
    const effectiveDayExpr = `to_char(COALESCE("order"."entryDate", CAST("order"."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh' AS date)), 'YYYY-MM-DD')`;
    const rows = await this.orders
      .createQueryBuilder('order')
      .select('"order"."createdById"', 'staffId')
      .addSelect(effectiveDayExpr, 'day')
      .addSelect('COALESCE(SUM("order"."commission"), 0)', 'commission')
      .addSelect('COUNT(*)', 'tickets')
      .where(
        `COALESCE("order"."entryDate", CAST("order"."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh' AS date)) >= :from AND COALESCE("order"."entryDate", CAST("order"."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh' AS date)) <= :to`,
        { from, to },
      )
      .andWhere('"order"."cancelledAt" IS NULL')
      .andWhere(onlyUserId !== undefined ? '"order"."createdById" = :onlyUserId' : '1=1', { onlyUserId })
      .groupBy('"order"."createdById"')
      .addGroupBy(effectiveDayExpr)
      .getRawMany<{ staffId: number; day: string; commission: string; tickets: string }>();

    const dailyByStaff = new Map<number, Record<string, PayrollDay>>();
    for (const r of rows) {
      const id = Number(r.staffId);
      const days = dailyByStaff.get(id) ?? {};
      days[r.day] = { commission: Number(r.commission), tickets: Number(r.tickets) };
      dailyByStaff.set(id, days);
    }

    // Ngày nghỉ phép đã đăng ký trong tháng của từng người (tính như đủ công khi xét thưởng chuyên cần)
    const leaveRows = (await this.orders.manager.query(
      `SELECT "userId", "day" FROM "leave_requests" WHERE "day" >= $1 AND "day" <= $2`,
      [from, to],
    )) as Array<{ userId: number; day: string }>;
    const leaveByStaff = new Map<number, string[]>();
    for (const r of leaveRows) {
      const id = Number(r.userId);
      leaveByStaff.set(id, [...(leaveByStaff.get(id) ?? []), String(r.day).slice(0, 10)]);
    }

    const staffList = staff.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      isActive: u.isActive,
      // Chưa có phần nhập của tháng này: lấy bậc và phụ cấp của tháng gần nhất đã lưu (các khoản khác để trống)
      entry: entries[String(u.id)] ?? carried.get(u.id) ?? { ...EMPTY_PAYROLL_ENTRY },
      daily: dailyByStaff.get(u.id) ?? {},
      // Những ngày đặc biệt có phạt mà người này nghỉ (đăng ký nghỉ, hoặc không quẹt máy chấm công)
      holidayAbsentDays: absences.get(u.id) ?? [],
      leaveDays: leaveByStaff.get(u.id) ?? [],
    }));
    staffList.sort((a, b) => {
      const levelA = a.entry?.level ?? 0;
      const levelB = b.entry?.level ?? 0;
      if (levelB !== levelA) {
        return levelB - levelA;
      }
      return a.fullName.localeCompare(b.fullName, 'vi');
    });

    return {
      month,
      daysInMonth,
      config,
      specialDays,
      staff: staffList,
    };
  }

  private async loadSpecialDays(month: string): Promise<Record<string, SpecialDay>> {
    const row = await this.settings.findOne({ where: { key: SPECIAL_DAYS_KEY } });
    return specialDaysOfMonth(parseSpecialDays(row?.value), month);
  }

  /**
   * Ai nghỉ vào ngày đặc biệt có phạt: có đăng ký nghỉ ngày đó, hoặc ngày đã qua mà không quẹt máy chấm công
   * (cùng cách tính nghỉ đột xuất của lịch nghỉ: ngày không ai quẹt thì bỏ qua, chưa vào làm thì không tính).
   */
  private async holidayAbsences(
    special: Record<string, SpecialDay>,
    staff: Array<{ id: number; since: string }>,
  ): Promise<Map<number, string[]>> {
    const days = Object.keys(special)
      .filter((d) => special[d].penalty > 0)
      .sort();
    const result = new Map<number, string[]>();
    if (days.length === 0 || staff.length === 0) return result;
    const today = vietnamClock().day;
    const [leaveRows, punchRows] = await Promise.all([
      this.orders.manager.query(
        `SELECT DISTINCT "day", "userId" FROM "leave_requests" WHERE "day" = ANY($1::varchar[])`,
        [days],
      ) as Promise<Array<{ day: string; userId: number }>>,
      this.orders.manager.query(
        `SELECT DISTINCT to_char("day", 'YYYY-MM-DD') AS "day", "userId"
           FROM "attendance_punches" WHERE "day" = ANY($1::date[])`,
        [days],
      ) as Promise<Array<{ day: string; userId: number }>>,
    ]);
    const add = (userId: number, day: string) => {
      const list = result.get(userId) ?? [];
      if (!list.includes(day)) result.set(userId, [...list, day].sort());
    };
    for (const r of leaveRows) add(Number(r.userId), String(r.day).slice(0, 10));
    const punched = new Map<string, Set<number>>();
    for (const p of punchRows) punched.set(p.day, (punched.get(p.day) ?? new Set()).add(Number(p.userId)));
    for (const day of days) {
      const who = punched.get(day);
      if (day >= today || !who || who.size === 0) continue;
      for (const u of staff) if (u.since <= day && !who.has(u.id)) add(u.id, day);
    }
    return result;
  }

  async save(month: string, config?: Record<string, unknown>, entries?: Record<string, unknown>) {
    const nextConfig = config ? sanitizeConfig(config) : await this.loadConfig();
    if (config) {
      await this.settings.save(
        this.settings.create({ key: CONFIG_KEY, value: JSON.stringify(nextConfig) }),
      );
    }
    if (entries) {
      const clean: Record<string, PayrollEntry> = {};
      for (const [userId, value] of Object.entries(entries)) {
        if (!/^\d+$/.test(userId)) continue;
        const entry = sanitizeEntry(value, nextConfig.levels.length);
        // Chốt bảo hiểm của tháng này đúng số đang hiện; ô trống là không trừ (không tự điền mức mặc định)
        clean[userId] = { ...entry, insurance: entry.insurance ?? 0 };
      }
      await this.settings.save(
        this.settings.create({ key: entriesKey(month), value: JSON.stringify(clean) }),
      );
    }
    return this.get(month);
  }

  private async loadConfig(): Promise<PayrollConfig> {
    const row = await this.settings.findOne({ where: { key: CONFIG_KEY } });
    if (!row?.value) return DEFAULT_PAYROLL_CONFIG;
    try {
      return sanitizeConfig(JSON.parse(row.value));
    } catch {
      return DEFAULT_PAYROLL_CONFIG;
    }
  }

  /**
   * Bậc lương và phụ cấp mang sang từ tháng gần nhất trước `month` có lưu phần nhập của người đó.
   * Tháng đang xem đã lưu cho người đó thì dùng số của tháng này (bỏ tick ở tháng nào chỉ tháng đó và các tháng
   * sau chưa lưu đổi theo, các tháng đã lưu trước đó giữ nguyên). Bảo hiểm cũng mang sang (ai chưa từng điền thì để trống);
   * ứng lương, khoản trừ, cộng thêm không mang sang.
   */
  private async carriedEntries(month: string, config: PayrollConfig): Promise<Map<number, PayrollEntry>> {
    const rows = await this.settings.find({ where: { key: Like('payroll_%') } });
    const earlier = rows
      .filter((row) => /^payroll_\d{4}-\d{2}$/.test(row.key) && row.key < entriesKey(month))
      .sort((a, b) => b.key.localeCompare(a.key));
    const carried = new Map<number, PayrollEntry>();
    for (const row of earlier) {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(row.value) as Record<string, unknown>;
      } catch {
        continue;
      }
      for (const [id, raw] of Object.entries(parsed)) {
        const userId = Number(id);
        if (!Number.isInteger(userId) || carried.has(userId)) continue;
        const prev = sanitizeEntry(raw, config.levels.length);
        carried.set(userId, {
          ...EMPTY_PAYROLL_ENTRY,
          level: prev.level,
          allowances: prev.allowances,
          insurance: prev.insurance,
        });
      }
    }
    return carried;
  }

  private async loadEntries(month: string, config: PayrollConfig): Promise<Record<string, PayrollEntry>> {
    const row = await this.settings.findOne({ where: { key: entriesKey(month) } });
    if (!row?.value) return {};
    try {
      const parsed = JSON.parse(row.value) as Record<string, unknown>;
      return Object.fromEntries(
        Object.entries(parsed).map(([id, e]) => [id, sanitizeEntry(e, config.levels.length)]),
      );
    } catch {
      return {};
    }
  }
}

import { describe, expect, it } from 'vitest';
import { PayrollService } from './payroll.service.js';

/** Bảng cài đặt giả có sẵn phần nhập của các tháng đã lưu */
function build(saved: Record<string, Record<string, unknown>>) {
  const rows = Object.entries(saved).map(([key, value]) => ({ key, value: JSON.stringify(value) }));
  const settings = {
    findOne: async ({ where: { key } }: { where: { key: string } }) => rows.find((r) => r.key === key) ?? null,
    find: async () => rows,
  };
  const users = {
    find: async () => [
      { id: 1, fullName: 'An', isActive: true },
      { id: 2, fullName: 'Bình', isActive: true },
    ],
  };
  const query = {
    select: () => query,
    addSelect: () => query,
    where: () => query,
    andWhere: () => query,
    groupBy: () => query,
    addGroupBy: () => query,
    getRawMany: async () => [],
  };
  const orders = { createQueryBuilder: () => query, manager: { query: async () => [] } };
  return new PayrollService(settings as never, users as never, orders as never, {} as never);
}

const entryOf = async (service: PayrollService, month: string, id: number) =>
  (await service.get(month)).staff.find((s) => s.id === id)!.entry;

describe('mang bậc và phụ cấp sang tháng chưa lưu', () => {
  it('tháng mới chưa lưu lấy bậc + phụ cấp của tháng gần nhất đã lưu, không mang ứng lương / khoản trừ', async () => {
    const service = build({
      'payroll_2026-10': { 1: { level: 1, allowances: ['training'], advance: 500_000 } },
      'payroll_2026-11': {
        1: { level: 2, allowances: ['manager', 'posting'], advance: 1_000_000, deductions: [{ amount: 50_000, reason: 'x' }], additions: [{ amount: 200_000, reason: 'y' }] },
      },
    });
    const e = await entryOf(service, '2026-12', 1);
    expect(e).toMatchObject({ level: 2, allowances: ['manager', 'posting'], advance: 0, deductions: [], additions: [], insurance: null });
  });

  it('bảo hiểm tháng mới giữ đúng số của tháng trước; nhân viên chưa từng điền thì để trống', async () => {
    const service = build({
      'payroll_2026-10': { 1: { insurance: 567_000 } },
      'payroll_2026-11': { 1: { insurance: 700_000 }, 2: { insurance: 0 } },
    });
    expect((await entryOf(service, '2026-12', 1)).insurance).toBe(700_000);
    expect((await entryOf(service, '2026-12', 2)).insurance).toBe(0);
    const fresh = build({});
    expect((await entryOf(fresh, '2026-12', 1)).insurance).toBeNull();
  });

  it('bỏ tick ở tháng 11 thì tháng 12 (chưa lưu) cũng bỏ, tháng 10 đã lưu giữ nguyên', async () => {
    const service = build({
      'payroll_2026-10': { 1: { allowances: ['manager'] } },
      'payroll_2026-11': { 1: { allowances: [] } },
    });
    expect((await entryOf(service, '2026-12', 1)).allowances).toEqual([]);
    expect((await entryOf(service, '2026-10', 1)).allowances).toEqual(['manager']);
  });

  it('tháng đang xem đã lưu thì dùng số của tháng đó, không lấy từ tháng trước', async () => {
    const service = build({
      'payroll_2026-11': { 1: { allowances: ['manager'] } },
      'payroll_2026-12': { 1: { allowances: ['training'] } },
    });
    expect((await entryOf(service, '2026-12', 1)).allowances).toEqual(['training']);
  });

  it('không lấy từ tháng sau, người chưa từng lưu thì để trống', async () => {
    const service = build({ 'payroll_2027-01': { 1: { allowances: ['manager'] } } });
    expect((await entryOf(service, '2026-12', 1)).allowances).toEqual([]);
    expect((await entryOf(service, '2026-12', 2)).allowances).toEqual([]);
  });
});

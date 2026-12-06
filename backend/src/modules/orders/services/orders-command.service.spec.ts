import { BadRequestException, ConflictException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserRole } from '../../users/entities/user.entity.js';
import { CabinKind } from '../entities/order.entity.js';
import { getBusinessDate } from '../order-time-lock.js';
import { OrdersCommandService } from './orders-command.service.js';

const admin = { sub: 1, username: 'admin', role: UserRole.ADMIN } as never;
const staff = { sub: 2, username: 'nv', role: UserRole.STAFF } as never;

/** 10:00 giờ Việt Nam: trong khung nhân viên được tạo đơn, tránh test phụ thuộc giờ chạy thật */
const freezeAtMorning = () => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-21T03:00:00Z') });

/** Ngày khởi hành xa trong tương lai để không vướng chặn ngày đã qua */
const FUTURE = '2099-01-01';

function build(existing?: Record<string, unknown>, sameTrip: Record<string, unknown>[] = []) {
  const phoneTripCalls: unknown[][] = [];
  const saved: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
  const findEntityCalls: unknown[][] = [];
  const orderRepository = {
    create: (v: Record<string, unknown>) => v,
    save: async (v: Record<string, unknown>) => {
      saved.push(v);
      return { id: 1, ...v };
    },
    update: async (_id: number, v: Record<string, unknown>) => {
      updates.push(v);
    },
  };
  const service = new OrdersCommandService(
    orderRepository as never,
    { save: async (v: unknown) => v, create: (v: unknown) => v } as never,
    { findOne: async () => ({ id: 1, fullName: 'Admin' }) } as never,
    { findOne: async () => ({ id: 1, isActive: true, name: 'Tuyến' }) } as never,
    {} as never,
    {
      getCachedPartners: async () => [],
      findOne: async () => ({ id: 1 }),
      findEntity: async (...args: unknown[]) => {
        findEntityCalls.push(args);
        return existing;
      },
      findPhoneTrips: async (...args: unknown[]) => {
        phoneTripCalls.push(args);
        return sameTrip;
      },
    } as never,
    { clearCache: () => undefined } as never,
    { clearCache: () => undefined } as never,
  );
  return { service, saved, updates, findEntityCalls, phoneTripCalls };
}

const baseDto = {
  phone: '0912345678',
  routeId: 1,
  departureTime: '08:00',
  departureDate: FUTURE,
};

const lines = [
  { kind: CabinKind.SINGLE, quantity: 2, costPrice: 800_000, sellPrice: 1_000_000 },
  { kind: CabinKind.DOUBLE, quantity: 1, costPrice: 700_000, sellPrice: 900_000 },
  { kind: CabinKind.SINGLE_FLOOR1, quantity: 3, costPrice: 500_000, sellPrice: 650_000 },
];

describe('tạo đơn xe cabin', () => {
  it('server tự tính số ghế và tổng tiền từ các dòng, bỏ qua số client gửi sai', async () => {
    const { service, saved } = build();
    await service.create(
      {
        ...baseDto,
        vehicleType: 'Xe Cabin',
        cabinLines: lines,
        seatCount: 99,
        costPrice: 1,
        sellPrice: 2,
        seatFront: 5,
      } as never,
      admin,
    );
    expect(saved[0]).toMatchObject({
      seatCount: 6,
      seatFront: 0,
      seatMiddle: 0,
      seatBack: 0,
      costPrice: 3_800_000,
      sellPrice: 4_850_000,
    });
    // dòng được lưu theo thứ tự cố định: đơn, đơn tầng 1, đôi
    expect((saved[0].cabinLines as { kind: string }[]).map((l) => l.kind)).toEqual([
      'SINGLE',
      'SINGLE_FLOOR1',
      'DOUBLE',
    ]);
  });

  it('từ chối: thiếu dòng cabin, trùng loại, hoặc dòng cabin gắn vào loại hình khác', async () => {
    const { service } = build();
    await expect(
      service.create({ ...baseDto, vehicleType: 'Xe Cabin' } as never, admin),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create(
        { ...baseDto, vehicleType: 'Xe Cabin', cabinLines: [lines[0], lines[0]] } as never,
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create(
        { ...baseDto, vehicleType: 'Xe Limousine', cabinLines: lines } as never,
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('từ chối khi tổng tiền vượt giới hạn cột 2 tỷ', async () => {
    const { service } = build();
    await expect(
      service.create(
        {
          ...baseDto,
          vehicleType: 'Xe Cabin',
          cabinLines: [
            { kind: CabinKind.SINGLE, quantity: 60, costPrice: 0, sellPrice: 2_000_000_000 },
          ],
        } as never,
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('tạo đơn gửi hàng', () => {
  const goods = { goodsType: '  Mỹ phẩm ', quantity: 3, weightKg: 12.5, receiverName: 'nguyễn an', receiverPhone: ' 0900000000 ' };

  it('lưu chi tiết hàng hóa đã chuẩn hóa, không có ghế, cước phí là giá bán và hoa hồng giữ nguyên', async () => {
    const { service, saved } = build();
    await service.create(
      {
        ...baseDto,
        vehicleType: 'Gửi Hàng',
        goods,
        seatCount: 9,
        seatFront: 2,
        sellPrice: 150_000,
        commission: 15_000,
      } as never,
      admin,
    );
    expect(saved[0]).toMatchObject({
      seatCount: 0,
      seatFront: 0,
      seatMiddle: 0,
      seatBack: 0,
      sellPrice: 150_000,
      commission: 15_000,
      cabinLines: null,
      vehicleCount: 0,
      goods: { goodsType: 'Mỹ phẩm', quantity: 3, weightKg: 12.5, receiverName: 'Nguyễn An', receiverPhone: '0900000000' },
    });
  });

  it('từ chối: thiếu hoặc số lượng hàng bằng 0, hoặc gắn chi tiết hàng vào loại hình khác', async () => {
    const { service } = build();
    await expect(
      service.create({ ...baseDto, vehicleType: 'Gửi Hàng' } as never, admin),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create({ ...baseDto, vehicleType: 'Gửi Hàng', goods: { ...goods, quantity: 0 } } as never, admin),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create({ ...baseDto, vehicleType: 'Xe Limousine', seatCount: 1, goods } as never, admin),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('đổi đơn gửi hàng sang loại hình khác thì xóa chi tiết hàng hóa', async () => {
    const existing = {
      id: 1,
      cancelledAt: null,
      departureDate: FUTURE,
      departureTime: '08:00',
      routeId: 1,
      vehicleType: 'Gửi Hàng',
      goods: { goodsType: 'Mỹ phẩm', quantity: 3, weightKg: 0, receiverName: '', receiverPhone: '' },
      cabinLines: null,
      vehicleCount: 0,
      seatFront: 0,
      seatMiddle: 0,
      seatBack: 0,
      seatCount: 0,
      seatZone: null,
      costPrice: 0,
      sellPrice: 150_000,
      deposit: 0,
      collectOnDelivery: 0,
      commission: 0,
      customerName: 'Khách',
      phone: '0912345678',
      partner: null,
      pickupPoint: null,
      dropoffPoint: null,
      note: null,
      route: { name: 'Tuyến' },
    };
    const { service, updates } = build(existing);
    await service.update(1, { vehicleType: 'Xe Limousine', seatCount: 2 } as never, admin);
    expect(updates[0]).toMatchObject({ vehicleType: 'Xe Limousine', goods: null, seatCount: 2 });
  });
});

describe('tạo đơn xe riêng và đơn thường', () => {
  it('xe riêng: lưu số xe, số ghế bằng 0, giữ nguyên giá nhập giá bán nhập tay', async () => {
    const { service, saved } = build();
    await service.create(
      {
        ...baseDto,
        vehicleType: 'Xe Riêng',
        vehicleCount: 2,
        seatCount: 7,
        seatFront: 3,
        costPrice: 800_000,
        sellPrice: 1_000_000,
      } as never,
      admin,
    );
    expect(saved[0]).toMatchObject({
      vehicleCount: 2,
      seatCount: 0,
      seatFront: 0,
      costPrice: 800_000,
      sellPrice: 1_000_000,
      cabinLines: null,
    });
  });

  it('xe riêng phải có số xe; số xe không lưu cho loại hình khác', async () => {
    const { service, saved } = build();
    await expect(
      service.create({ ...baseDto, vehicleType: 'Xe Riêng' } as never, admin),
    ).rejects.toBeInstanceOf(BadRequestException);
    await service.create(
      { ...baseDto, vehicleType: 'Xe Limousine', vehicleCount: 4, seatCount: 2 } as never,
      admin,
    );
    expect(saved[0]).toMatchObject({ vehicleCount: 0, seatCount: 2, cabinLines: null });
  });

  it('đơn thường vẫn bắt buộc có ghế', async () => {
    const { service } = build();
    await expect(
      service.create(
        { ...baseDto, vehicleType: 'Xe Limousine', seatCount: 0 } as never,
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('giờ đi trong ngày hôm nay', () => {
  afterEach(() => vi.useRealTimers());

  it('nhân viên: giờ đi đã qua của hôm nay vẫn được tạo, chỉ ngày đã qua bị từ chối', async () => {
    freezeAtMorning();
    const today = getBusinessDate();
    const { service, saved } = build();
    await service.create(
      { ...baseDto, departureDate: today, departureTime: '00:00', vehicleType: 'Xe Limousine', seatCount: 1 } as never,
      staff,
    );
    expect(saved).toHaveLength(1);
    await expect(
      service.create(
        { ...baseDto, departureDate: '2000-01-01', vehicleType: 'Xe Limousine', seatCount: 1 } as never,
        staff,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('Admin được tạo vé (đặt lại đơn) cho giờ đã qua của hôm nay và cho ngày đã qua', async () => {
    freezeAtMorning();
    const { service, saved } = build();
    await service.create(
      { ...baseDto, departureDate: getBusinessDate(), departureTime: '00:00', vehicleType: 'Xe Limousine', seatCount: 1 } as never,
      admin,
    );
    await service.create(
      { ...baseDto, departureDate: '2000-01-01', departureTime: '00:00', vehicleType: 'Xe Limousine', seatCount: 1 } as never,
      admin,
    );
    expect(saved).toHaveLength(2);
  });
});

describe('sửa đơn', () => {
  const cabinOrder = {
    id: 1,
    routeId: 1,
    phone: '0912345678',
    customerName: 'Khách',
    departureTime: '08:00',
    departureDate: FUTURE,
    partner: null,
    vehicleType: 'Xe Cabin',
    vehicleCount: 0,
    cabinLines: lines,
    seatFront: 0,
    seatMiddle: 0,
    seatBack: 0,
    seatZone: null,
    seatCount: 6,
    costPrice: 3_800_000,
    sellPrice: 4_850_000,
    deposit: 0,
    collectOnDelivery: 0,
    commission: 1_050_000,
    pickupPoint: null,
    dropoffPoint: null,
    note: null,
    cancelledAt: null,
    route: { name: 'Tuyến' },
  };

  it('vé cabin cũ (dòng chưa có cọc riêng): sửa trường khác không làm mất cọc của vé', async () => {
    // `lines` ở đây vốn là dạng cũ: các dòng không có trường deposit
    const { service, updates } = build({ ...cabinOrder, cabinLines: lines, deposit: 700_000 });
    await service.update(1, { note: 'Khách đổi số điện thoại' } as never, admin);
    expect(updates[0]).toMatchObject({ deposit: 700_000 });
  });

  it('đổi giá một dòng cabin thì tổng đơn tính lại đúng', async () => {
    const { service, updates } = build(cabinOrder);
    await service.update(
      1,
      {
        vehicleType: 'Xe Cabin',
        cabinLines: [{ ...lines[0], sellPrice: 1_100_000 }, lines[1], lines[2]],
      } as never,
      admin,
    );
    // chỉ cabin đơn tăng 100k x 2
    expect(updates[0]).toMatchObject({ seatCount: 6, costPrice: 3_800_000, sellPrice: 5_050_000 });
  });

  it('sửa trường khác (không gửi dòng cabin) thì giữ nguyên dòng và tổng', async () => {
    const { service, updates } = build(cabinOrder);
    await service.update(1, { note: 'ghi chú mới' } as never, admin);
    expect(updates[0]).toMatchObject({ seatCount: 6, costPrice: 3_800_000, sellPrice: 4_850_000 });
    expect((updates[0].cabinLines as unknown[]).length).toBe(3);
  });

  it('Admin được đổi vé về ngày đã qua; nhân viên thì không, vé cũ có ngày đã qua vẫn sửa được trường khác', async () => {
    const { service, updates } = build(cabinOrder);
    await service.update(1, { departureDate: '2000-01-01' } as never, admin);
    expect(updates).toHaveLength(1);

    const staffCase = build(cabinOrder);
    await expect(staffCase.service.update(1, { departureDate: '2000-01-01' } as never, staff)).rejects.toThrow(
      'Không thể đổi vé sang ngày đã qua.',
    );
    expect(staffCase.updates).toHaveLength(0);

    const old = build({ ...cabinOrder, departureDate: '2000-01-01' });
    await old.service.update(1, { note: 'sửa ghi chú', departureDate: '2000-01-01' } as never, admin);
    expect(old.updates).toHaveLength(1);
  });

  it('đổi sang loại hình khác thì xóa dòng cabin và dùng số ghế/giá gửi lên', async () => {
    const { service, updates } = build(cabinOrder);
    await service.update(
      1,
      { vehicleType: 'Xe Limousine', seatCount: 2, costPrice: 300_000, sellPrice: 400_000 } as never,
      admin,
    );
    expect(updates[0]).toMatchObject({
      cabinLines: null,
      seatCount: 2,
      costPrice: 300_000,
      sellPrice: 400_000,
    });
  });
});

describe('sửa vé của người khác', () => {
  it('nhân viên được sửa vé của nhân viên khác', async () => {
    const { service, findEntityCalls } = build({ id: 5, createdById: 99, cancelledAt: null });
    await service.update(5, { note: 'Khách đổi số điện thoại' } as never, staff).catch(() => undefined);
    // Tham số thứ 3 (readOnly = true) bỏ chặn "chỉ vé của mình"
    expect(findEntityCalls[0][2]).toBe(true);
  });
});

describe('hủy vé', () => {
  it('nhân viên được hủy hộ vé của người khác', async () => {
    const { service, updates, findEntityCalls } = build({ id: 5, createdById: 99, cancelledAt: null });
    await service.cancel(5, staff, 'Khách không đi nữa');
    // Tham số thứ 3 (readOnly = true) bỏ chặn "chỉ vé của mình"
    expect(findEntityCalls[0][2]).toBe(true);
    expect(updates[0]).toMatchObject({ cancelReason: 'Khách không đi nữa' });
  });
});

describe('khóa hoa hồng vé ngày đã qua', () => {
  afterEach(() => vi.useRealTimers());

  const plainOrder = {
    id: 1,
    routeId: 1,
    phone: '0912345678',
    customerName: 'Khách',
    departureTime: '08:00',
    departureDate: FUTURE,
    partner: null,
    vehicleType: 'Xe Limousine',
    vehicleCount: 0,
    cabinLines: null,
    goods: null,
    seatFront: 0,
    seatMiddle: 0,
    seatBack: 0,
    seatZone: null,
    seatCount: 2,
    costPrice: 300_000,
    sellPrice: 400_000,
    deposit: 0,
    collectOnDelivery: 0,
    commission: 100_000,
    pickupPoint: null,
    dropoffPoint: null,
    note: null,
    cancelledAt: null,
    route: { name: 'Tuyến' },
  };

  it('nhân viên sửa vé vào sổ hôm qua: hoa hồng giữ nguyên, các trường khác vẫn sửa được', async () => {
    freezeAtMorning();
    const { service, updates } = build({ ...plainOrder, entryDate: '2026-10-20' });
    await service.update(1, { commission: 999_000, note: 'đổi ghi chú' } as never, staff);
    expect(updates[0]).toMatchObject({ commission: 100_000, note: 'đổi ghi chú' });
  });

  it('nhân viên sửa vé vào sổ hôm nay thì đổi được hoa hồng; Admin đổi được cả vé ngày cũ', async () => {
    freezeAtMorning();
    const today = build({ ...plainOrder, entryDate: getBusinessDate() });
    await today.service.update(1, { commission: 150_000 } as never, staff);
    expect(today.updates[0]).toMatchObject({ commission: 150_000 });

    const old = build({ ...plainOrder, entryDate: '2026-10-01' });
    await old.service.update(1, { commission: 150_000 } as never, admin);
    expect(old.updates[0]).toMatchObject({ commission: 150_000 });
  });
});

describe('chặn nhập trùng vé cùng khách cùng chuyến', () => {
  afterEach(() => vi.useRealTimers());

  const oldTrip = {
    id: 77,
    routeId: 1,
    routeName: 'Tuyến',
    departureDate: FUTURE,
    departureTime: '08:00',
    vehicleType: 'Xe Limousine',
    seatCount: 2,
    vehicleCount: 0,
    sellPrice: 500_000,
    customerName: 'Lan',
    staffName: 'Hoa',
    createdAt: '2026-10-21T07:32:00Z',
  };

  it('đã có vé cùng số, cùng tuyến, ngày, giờ: không cho tạo, báo mã vé cũ và người nhập', async () => {
    freezeAtMorning();
    const { service, saved, phoneTripCalls } = build(undefined, [oldTrip]);
    const err = await service.create({ ...baseDto, seatCount: 1 } as never, staff).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect((err as Error).message).toContain('XV77');
    expect((err as Error).message).toContain('Hoa nhập lúc 14:32 21/10');
    expect(saved).toHaveLength(0);
    expect(phoneTripCalls[0]).toEqual([
      '0912345678',
      { excludeId: undefined, trip: { routeId: 1, departureDate: FUTURE, departureTime: '08:00' } },
    ]);
  });

  it('chưa có vé trùng thì tạo bình thường', async () => {
    freezeAtMorning();
    const { service, saved } = build(undefined, []);
    await service.create({ ...baseDto, seatCount: 1 } as never, staff);
    expect(saved).toHaveLength(1);
  });

  it('gửi hàng không bị chặn, vé cũ là gửi hàng cũng không tính trùng', async () => {
    freezeAtMorning();
    const goods = build(undefined, [oldTrip]);
    await goods.service.create(
      { ...baseDto, vehicleType: 'Gửi Hàng', goods: { quantity: 1 } } as never,
      staff,
    );
    expect(goods.saved).toHaveLength(1);
    expect(goods.phoneTripCalls).toHaveLength(0);

    const oldGoods = build(undefined, [{ ...oldTrip, vehicleType: 'Gửi Hàng' }]);
    await oldGoods.service.create({ ...baseDto, seatCount: 1 } as never, staff);
    expect(oldGoods.saved).toHaveLength(1);
  });

  const plain = {
    id: 5,
    createdById: 2,
    cancelledAt: null,
    entryDate: '2026-10-21',
    phone: '0912345678',
    routeId: 1,
    departureDate: FUTURE,
    departureTime: '08:00',
    vehicleType: 'Xe Limousine',
    seatCount: 1,
    seatFront: 0,
    seatMiddle: 0,
    seatBack: 0,
    commission: 0,
    route: { id: 1, name: 'Tuyến' },
  };

  it('sửa vé sang chuyến đã có vé của cùng khách thì bị chặn, bỏ qua chính vé đang sửa', async () => {
    freezeAtMorning();
    const { service, updates, phoneTripCalls } = build(plain, [oldTrip]);
    const err = await service.update(5, { departureTime: '09:00' } as never, staff).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect(updates).toHaveLength(0);
    expect((phoneTripCalls[0][1] as { excludeId: number }).excludeId).toBe(5);
  });

  it('sửa ô khác (ghi chú) không kiểm tra trùng, để vé trùng có từ trước vẫn sửa được', async () => {
    freezeAtMorning();
    const { service, updates, phoneTripCalls } = build(plain, [oldTrip]);
    await service.update(5, { note: 'đón sớm' } as never, staff);
    expect(updates).toHaveLength(1);
    expect(phoneTripCalls).toHaveLength(0);
  });
});

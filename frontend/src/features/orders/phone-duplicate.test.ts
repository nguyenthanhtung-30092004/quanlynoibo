import { describe, expect, it } from 'vitest';
import { findDuplicateTrip, phoneKeyOf } from './phone-duplicate';
import type { PhoneTrip } from './types';

const trip = (over: Partial<PhoneTrip> = {}): PhoneTrip => ({
  id: 77,
  routeId: 1,
  routeName: 'Hà Nội - Hạ Long',
  departureDate: '2026-12-07',
  departureTime: '08:00',
  vehicleType: 'Xe Limousine',
  seatCount: 2,
  vehicleCount: 0,
  sellPrice: 500_000,
  customerName: 'Lan',
  phone: '0912345678',
  staffName: 'Hoa',
  createdAt: '2026-12-06T07:32:00Z',
  ...over,
});

const form = { routeId: 1, departureDate: '2026-12-07', departureTime: '08:00', vehicleType: 'Xe Limousine' };

describe('phoneKeyOf', () => {
  it('chuẩn hóa giống server', () => {
    expect(phoneKeyOf('+84 912 345 678')).toBe('0912345678');
    expect(phoneKeyOf('0084912345678')).toBe('0912345678');
    expect(phoneKeyOf('0912.345.678')).toBe('0912345678');
  });
});

describe('findDuplicateTrip', () => {
  it('cùng tuyến, ngày, giờ thì là trùng; giờ gõ 8:00 vẫn khớp 08:00', () => {
    expect(findDuplicateTrip([trip()], form)?.id).toBe(77);
    expect(findDuplicateTrip([trip()], { ...form, departureTime: '8:00' })?.id).toBe(77);
  });

  it('khác tuyến, ngày hoặc giờ thì không trùng', () => {
    expect(findDuplicateTrip([trip()], { ...form, routeId: 2 })).toBeNull();
    expect(findDuplicateTrip([trip()], { ...form, departureDate: '2026-12-08' })).toBeNull();
    expect(findDuplicateTrip([trip()], { ...form, departureTime: '09:00' })).toBeNull();
  });

  it('chưa chọn đủ chuyến thì chưa báo trùng', () => {
    expect(findDuplicateTrip([trip()], { ...form, routeId: 0 })).toBeNull();
    expect(findDuplicateTrip([trip()], { ...form, departureTime: '' })).toBeNull();
  });

  it('gõ dở số: vé của số khác (chỉ khớp đầu số) không tính là trùng', () => {
    expect(findDuplicateTrip([trip()], { ...form, phone: '0912' })).toBeNull();
    expect(findDuplicateTrip([trip()], { ...form, phone: '091 234 5678' })?.id).toBe(77);
  });

  it('gửi hàng không tính trùng', () => {
    expect(findDuplicateTrip([trip()], { ...form, vehicleType: 'Gửi Hàng' })).toBeNull();
    expect(findDuplicateTrip([trip({ vehicleType: 'Gửi Hàng' })], form)).toBeNull();
  });
});

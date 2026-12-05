import {
  departurePastReason,
  getBusinessDate,
  isCommissionLocked,
  isOrderCreationLocked,
  startOfBusinessDay,
  startOfNextBusinessDay,
} from './order-time-lock.js';

// Giờ VN = UTC+7
const vn = (iso: string) => new Date(`${iso}+07:00`);

describe('isOrderCreationLocked', () => {
  it.each([
    ['2026-10-08T22:29:59', false],
    ['2026-10-08T22:30:00', true],
    ['2026-10-08T23:30:00', true],
    ['2026-10-09T00:00:00', true],
    ['2026-10-09T04:29:59', true],
    ['2026-10-09T04:30:00', false],
    ['2026-10-09T12:00:00', false],
  ])('%s -> khóa=%s', (time, locked) => {
    expect(isOrderCreationLocked(vn(time))).toBe(locked);
  });

  it('tính theo giờ VN, không phụ thuộc múi giờ máy chủ', () => {
    // 16:00 UTC = 23:00 VN -> khóa
    expect(isOrderCreationLocked(new Date('2026-10-08T16:00:00Z'))).toBe(true);
    // 02:00 UTC = 09:00 VN -> mở
    expect(isOrderCreationLocked(new Date('2026-10-08T02:00:00Z'))).toBe(false);
  });
});

describe('business date helpers', () => {
  it('getBusinessDate lấy ngày theo giờ VN', () => {
    expect(getBusinessDate(new Date('2026-10-08T17:30:00Z'))).toBe('2026-10-09');
  });

  it('khoảng ngày dài đúng 24h', () => {
    const from = startOfBusinessDay('2026-10-08');
    const to = startOfNextBusinessDay('2026-10-08');
    expect(to.getTime() - from.getTime()).toBe(86_400_000);
    expect(from.toISOString()).toBe('2026-10-07T17:00:00.000Z');
  });
});

describe('departurePastReason', () => {
  // Bây giờ là 22:30 ngày 08/10/2026 giờ VN
  const now = vn('2026-10-08T22:30:00');

  it.each([
    ['2026-10-07', '23:59', 'DATE'],
    ['2026-10-08', '22:29', 'TIME'],
    ['2026-10-08', '08:00', 'TIME'],
    ['2026-10-08', '22:30', null],
    ['2026-10-08', '22:35', null],
    ['2026-10-08', '23:00', null],
    ['2026-10-09', '00:00', null],
  ])('%s %s -> %s', (date, time, reason) => {
    expect(departurePastReason(date, time, now)).toBe(reason);
  });
});

describe('isCommissionLocked', () => {
  const now = vn('2026-12-05T00:10:00');
  it('nhân viên: vé vào sổ hôm nay chưa khóa, từ hôm qua trở về trước thì khóa (tính theo giờ VN)', () => {
    expect(isCommissionLocked('2026-12-05', false, now)).toBe(false);
    expect(isCommissionLocked('2026-12-04', false, now)).toBe(true);
  });
  it('Admin không bị khóa; vé thiếu ngày vào sổ không khóa', () => {
    expect(isCommissionLocked('2026-12-04', true, now)).toBe(false);
    expect(isCommissionLocked(null, false, now)).toBe(false);
  });
});

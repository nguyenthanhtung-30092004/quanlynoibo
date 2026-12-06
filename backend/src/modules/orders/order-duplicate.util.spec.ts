import { describe, expect, it } from 'vitest';
import { isDuplicateChecked, phoneKeyOf } from './order-duplicate.util.js';

describe('phoneKeyOf', () => {
  it('chỉ giữ chữ số, đầu số 84 / 0084 quy về 0 giống cột phoneKey', () => {
    expect(phoneKeyOf('0912 345 678')).toBe('0912345678');
    expect(phoneKeyOf('+84 912.345.678')).toBe('0912345678');
    expect(phoneKeyOf('0084912345678')).toBe('0912345678');
    expect(phoneKeyOf('84123')).toBe('84123');
    expect(phoneKeyOf(null)).toBe('');
  });
});

describe('isDuplicateChecked', () => {
  it('gửi hàng không bị chặn trùng, các loại hình khác có', () => {
    expect(isDuplicateChecked('Gửi Hàng')).toBe(false);
    expect(isDuplicateChecked(' Gửi Hàng ')).toBe(false);
    expect(isDuplicateChecked('Xe Limousine')).toBe(true);
    expect(isDuplicateChecked(null)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { sheetNames } from './payslip-export';

describe('sheetNames', () => {
  it('tên sheet là tên nhân viên', () => {
    expect(sheetNames(['Minh Anh', 'Lan'])).toEqual(['Minh Anh', 'Lan']);
  });

  it('bỏ ký tự Excel cấm và cắt còn 31 ký tự', () => {
    expect(sheetNames(['A/B: C?'])).toEqual(['A B C']);
    expect(sheetNames(['x'.repeat(40)])[0]).toHaveLength(31);
  });

  it('trùng tên (kể cả khác hoa thường) thì thêm số', () => {
    expect(sheetNames(['Lan', 'lan', 'Lan'])).toEqual([
      'Lan',
      'lan (2)',
      'Lan (3)',
    ]);
  });

  it('tên rỗng vẫn có tên sheet', () => {
    expect(sheetNames(['  '])).toEqual(['Nhân viên']);
  });
});

import type { PayrollResult } from './calc';

/** Một dòng phiếu lương: tên | cột giữa | số tiền */
export interface PayslipLine {
  label: string;
  detail: number | string | null; // cột giữa
  amount: number | null; // cột tiền, số âm = khoản trừ
  highlight?: boolean; // dòng tổng thì tô màu vàng
  keep?: boolean; // luôn hiện dù tiền = 0
}

/** Lấy tiền của một phụ cấp (manager / training / posting), không có thì lấy 0 */
const allowanceOf = (r: PayrollResult, key: string) =>
  r.allowances.find((a) => a.key === key)?.amount || 0;

export function payslipLines(r: PayrollResult): PayslipLine[] {
  const phat = r.deductionTotal + r.holidayPenaltyTotal;

  // Tổng lương = số trước khi trừ, nên công ngược các khoản trừ vào "thực nhận"
  const tongLuong = r.total + r.insurance + r.latePenalty + r.advance + phat;

  const lines: PayslipLine[] = [
    { label: 'Ngày Công', detail: r.workDays, amount: r.baseSalary, keep: true },
    { label: 'Doanh Số', detail: r.commission, amount: r.overBonus, keep: true },
    { label: 'Thưởng Đạt Doanh Số', detail: null, amount: r.monthlyBonus },
    { label: 'Thưởng Ngày', detail: null, amount: r.dailyBonus },
    { label: 'Tăng Ca', detail: null, amount: r.overtimePay },
    { label: 'Thưởng chuyên cần', detail: null, amount: r.attendanceBonus },
    { label: 'Tiền ăn ngày công', detail: null, amount: r.mealPay },
    { label: 'Tiền ăn tăng ca', detail: null, amount: r.overtimeMealPay },
    { label: 'Lương Cứng', detail: r.base, amount: null },
    {
      label: 'Lương Trưởng Phòng',
      detail: null,
      amount: allowanceOf(r, 'manager'),
    },
    {
      label: 'Phụ cấp đào tạo',
      detail: null,
      amount: allowanceOf(r, 'training'),
    },
    {
      label: 'Phụ cấp đăng bài',
      detail: null,
      amount: allowanceOf(r, 'posting'),
    },
    { label: 'Cộng thêm', detail: null, amount: r.additionTotal },
    { label: 'Tổng Lương', detail: null, amount: tongLuong, highlight: true },
    { label: 'Bảo Hiểm', detail: null, amount: -r.insurance },
    { label: 'Đi muộn', detail: null, amount: -r.latePenalty },
    { label: 'Ứng lương', detail: null, amount: -r.advance },
    { label: 'Phạt', detail: null, amount: -phat },
    {
      label: 'Công ty còn phải thanh toán',
      detail: null,
      amount: r.total,
      highlight: true,
    },
  ];

  return lines.filter((l) => l.keep || l.highlight || l.amount === null || l.amount !== 0);
}

const thin = { style: 'thin' as const };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
const solid = (argb: string) => ({
  type: 'pattern' as const,
  pattern: 'solid' as const,
  fgColor: { argb },
});
const YELLOW = solid('FFFFFF00');
const GREEN = solid('FF92D050'); // nền ô tên nhân viên, giống mẫu
const MONEY = '#,##0 "₫"'; // 14139200 hiện thành 14.139.200 ₫
const WIDTHS = [28, 16, 18]; // cột tên dòng | cột giữa | cột tiền

/**
 * Tên sheet theo tên nhân viên. Excel bắt buộc: tối đa 31 ký tự, không có \ / ? * [ ] :
 * và không trùng nhau (không phân biệt hoa thường), nên hai người trùng tên thì thêm " (2)", " (3)"...
 */
export function sheetNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((raw) => {
    const base =
      raw
        .replace(/[\/?*[\]:]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 31) || 'Nhân viên';
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) {
      const suffix = ` (${n})`;
      name = base.slice(0, 31 - suffix.length) + suffix;
    }
    used.add(name.toLowerCase());
    return name;
  });
}

export async function exportPayslips(
  month: string,
  people: Array<{ name: string; result: PayrollResult }>,
) {
  // Chỉ tải thư viện khi bấm nút, để trang không nặng thêm lúc mở
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const names = sheetNames(people.map((p) => p.name));

  // Mỗi nhân viên một sheet, tên sheet là tên nhân viên
  people.forEach((p, i) => {
    const ws = wb.addWorksheet(names[i]);
    WIDTHS.forEach((w, col) => {
      ws.getColumn(col + 1).width = w;
    });

    // Dòng 1: tên nhân viên, gộp 3 ô, nền xanh
    ws.mergeCells(1, 1, 1, 3);
    const title = ws.getCell(1, 1);
    title.value = p.name;
    title.font = { bold: true, size: 12 };
    title.alignment = { horizontal: 'center', vertical: 'middle' };
    title.fill = GREEN;
    title.border = BORDER;
    ws.getRow(1).height = 22;

    payslipLines(p.result).forEach((line, j) => {
      const row = 2 + j;
      const a = ws.getCell(row, 1); // tên dòng
      const b = ws.getCell(row, 2); // cột giữa
      const c = ws.getCell(row, 3); // số tiền

      a.value = line.label;
      b.value = line.detail;
      c.value = line.amount;
      b.numFmt = '#,##0';
      c.numFmt = MONEY;
      a.alignment = b.alignment = { horizontal: 'center', vertical: 'middle' };
      c.alignment = { horizontal: 'right', vertical: 'middle' };
      a.border = b.border = c.border = BORDER;
      ws.getRow(row).height = 20;

      if (line.highlight) {
        a.font = { bold: true };
        c.font = { bold: true };
        c.fill = YELLOW;
      }
    });
  });

  // Tạo file và cho trình duyệt tải về
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `bang-luong-${month}.xlsx`;
  link.click();
  URL.revokeObjectURL(url);
}

import type { PayrollResult } from './calc';

/** Một dòng phiếu lương: tên | cột giữa | số tiền */
export interface PayslipLine {
  label: string;
  detail: number | string | null; // cột giữa
  amount: number | null; // cột tiền, số âm = khoản trừ
  highlight?: boolean; // dòng tổng thì tô màu vàng
}

/** Lấy tiền của một phụ cấp (manager / training / posting), không có thì lấy 0 */
const allowanceOf = (r: PayrollResult, key: string) =>
  r.allowances.find((a) => a.key === key)?.amount || 0;

export function payslipLines(r: PayrollResult): PayslipLine[] {
  const phat = r.deductionTotal + r.holidayPenaltyTotal;

  // Tổng lương = số trước khi trừ, nên công ngược các khoản trừ vào "thực nhận"
  const tongLuong = r.total + r.insurance + r.latePenalty + r.advance + phat;

  return [
    { label: 'Ngày Công', detail: r.workDays, amount: r.baseSalary },
    { label: 'Doanh Số', detail: r.commission, amount: r.overBonus },
    { label: 'Thưởng Đạt Doanh Số', detail: null, amount: r.monthlyBonus },
    { label: 'Thưởng Ngày', detail: null, amount: r.dailyBonus },
    { label: 'Tăng Ca', detail: null, amount: r.overtimePay },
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
}

const thin = { style: 'thin' as const };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
const YELLOW = {
  type: 'pattern' as const,
  pattern: 'solid' as const,
  fgColor: { argb: 'FFFFFF00' },
};
const MONEY = '#,##0 "₫"'; // 14139200 hiện thành 14.139.200 ₫
const PER_ROW = 3; // mỗi hàng ngang 3 phiếu
const WIDTHS = [26, 14, 16, 3]; // 3 cột phiếu + 1 cột trống ngăn cách

export async function exportPayslips(
  month: string,
  people: Array<{ name: string; result: PayrollResult }>,
) {
  // Chỉ tải thư viện khi bấm nút, để trang không nặng thêm lúc mở
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const [y, m] = month.split('-');
  const ws = wb.addWorksheet(`Lương T${Number(m)}-${y}`);

  people.forEach((p, i) => {
    const lines = payslipLines(p.result);
    // Vị trí góc trên-trái của phiếu thứ i
    const top = 1 + Math.floor(i / PER_ROW) * (lines.length + 2);
    const left = 1 + (i % PER_ROW) * 4;

    // Dòng tên: gộp 3 ô làm một
    ws.mergeCells(top, left, top, left + 2);
    const title = ws.getCell(top, left);
    title.value = p.name;
    title.font = { bold: true };
    title.alignment = { horizontal: 'center' };
    title.border = BORDER;

    lines.forEach((line, j) => {
      const row = top + 1 + j;
      const a = ws.getCell(row, left); // tên dòng
      const b = ws.getCell(row, left + 1); // cột giữa
      const c = ws.getCell(row, left + 2); // số tiền

      a.value = line.label;
      b.value = line.detail;
      c.value = line.amount;
      b.numFmt = '#,##0';
      c.numFmt = MONEY;
      a.alignment = b.alignment = { horizontal: 'center', vertical: 'middle' };
      c.alignment = { horizontal: 'right' };
      a.border = b.border = c.border = BORDER;

      if (line.highlight) {
        a.font = { bold: true };
        c.font = { bold: true };
        c.fill = YELLOW;
      }
    });
  });

  for (let col = 1; col <= PER_ROW * 4; col++) {
    ws.getColumn(col).width = WIDTHS[(col - 1) % 4];
  }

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

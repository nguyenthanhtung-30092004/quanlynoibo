import { api, type ApiResponse } from '@/lib/api-client';
import type { PayrollData, PayrollRanking, SavePayrollInput } from './types';

export const payrollApi = {
  get: (month: string, signal?: AbortSignal) =>
    api<ApiResponse<PayrollData>>('payroll', { query: { month }, signal }).then((res) => res.data),

  /** Nhân viên xem lương của chính mình (chỉ có một người trong `staff`) */
  mine: (month: string, signal?: AbortSignal) =>
    api<ApiResponse<PayrollData>>('payroll/me', { query: { month }, signal }).then((res) => res.data),

  /** Xếp hạng lương cả phòng: chỉ thứ hạng và tên, không có số tiền */
  ranking: (month: string, signal?: AbortSignal) =>
    api<ApiResponse<PayrollRanking>>('payroll/ranking', { query: { month }, signal }).then((res) => res.data),

  save: (input: SavePayrollInput) =>
    api<ApiResponse<PayrollData>>('payroll', { method: 'PUT', body: input }).then((res) => res.data),
};

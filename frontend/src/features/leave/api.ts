import { api, type ApiResponse } from '@/lib/api-client';
import type { LeaveConfig, LeaveHistoryEntry, LeaveMonth, SpecialDay } from './types';

export const leaveApi = {
  month: (month: string, signal?: AbortSignal) =>
    api<ApiResponse<LeaveMonth>>('leave', { query: { month }, signal }).then((r) => r.data),

  history: (day: string, signal?: AbortSignal) =>
    api<ApiResponse<LeaveHistoryEntry[]>>('leave/history', { query: { day }, signal }).then((r) => r.data),

  register: (day: string) =>
    api<ApiResponse<{ id: number; day: string }>>('leave', { method: 'POST', body: { day } }).then((r) => r.data),

  /** Admin đăng ký nghỉ hộ nhân viên; ngày hôm nay là nghỉ đột xuất */
  registerForStaff: (day: string, userId: number) =>
    api<ApiResponse<{ id: number; day: string; urgent: boolean }>>('leave/admin', {
      method: 'POST',
      body: { day, userId },
    }).then((r) => r.data),

  remove: (id: number) => api<ApiResponse<{ id: number }>>(`leave/${id}`, { method: 'DELETE' }).then((r) => r.data),

  saveConfig: (config: LeaveConfig) =>
    api<ApiResponse<LeaveConfig>>('leave/config', { method: 'PUT', body: config }).then((r) => r.data),

  /** Admin đánh dấu / bỏ đánh dấu ngày nhận lương */
  setPayday: (day: string, payday: boolean) =>
    api<ApiResponse<{ day: string; payday: boolean }>>('leave/payday', { method: 'PUT', body: { day, payday } }).then(
      (r) => r.data,
    ),

  /** Admin lưu toàn bộ bảng quy định đăng ký nghỉ */
  saveRules: (rules: string[]) =>
    api<ApiResponse<string[]>>('leave/rules', { method: 'PUT', body: { rules } }).then((r) => r.data),

  /** Admin cài ngày đặc biệt; hệ số 1, phạt 0, không tên = bỏ */
  setSpecialDay: (day: string, special: SpecialDay) =>
    api<ApiResponse<{ day: string; special: SpecialDay | null }>>('leave/special-day', {
      method: 'PUT',
      body: { day, ...special },
    }).then((r) => r.data),

  setDayLimit: (day: string, max: number | null) =>
    api<ApiResponse<{ day: string }>>('leave/day-limit', { method: 'PUT', body: { day, max } }).then((r) => r.data),
};

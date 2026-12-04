import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { leaveApi } from './api';
import type { LeaveConfig, SpecialDay } from './types';

const KEY = ['leave'] as const;

export function useLeaveMonth(month: string) {
  return useQuery({
    queryKey: [...KEY, month],
    queryFn: ({ signal }) => leaveApi.month(month, signal),
    // Lịch dùng chung nhiều người: quay lại tab thì tải lại để số chỗ còn lại luôn mới
    refetchOnWindowFocus: true,
  });
}

export function useLeaveHistory(day: string | null) {
  return useQuery({
    queryKey: [...KEY, 'history', day],
    queryFn: ({ signal }) => leaveApi.history(day!, signal),
    enabled: !!day,
  });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: KEY });
}

export function useRegisterLeave() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (day: string) => leaveApi.register(day),
    // Thành công hay bị từ chối (đủ người) đều tải lại để thấy số liệu mới nhất
    onSettled: invalidate,
  });
}

export function useRegisterLeaveForStaff() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ day, userId }: { day: string; userId: number }) => leaveApi.registerForStaff(day, userId),
    onSettled: invalidate,
  });
}

export function useRemoveLeave() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: number) => leaveApi.remove(id), onSuccess: invalidate });
}

export function useSaveLeaveConfig() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (config: LeaveConfig) => leaveApi.saveConfig(config), onSuccess: invalidate });
}

export function useSetDayLimit() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ day, max }: { day: string; max: number | null }) => leaveApi.setDayLimit(day, max),
    onSuccess: invalidate,
  });
}

export function useSetPayday() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ day, payday }: { day: string; payday: boolean }) => leaveApi.setPayday(day, payday),
    onSuccess: invalidate,
  });
}

export function useSaveLeaveRules() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (rules: string[]) => leaveApi.saveRules(rules), onSuccess: invalidate });
}

/** Admin cài / bỏ ngày đặc biệt; bảng lương cũng tải lại vì hệ số và tiền phạt đổi theo */
export function useSetSpecialDay() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ day, special }: { day: string; special: SpecialDay }) => leaveApi.setSpecialDay(day, special),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY });
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
    },
  });
}

'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useCancelOrder, useCreateOrder, useDeleteOrder, useUpdateOrder } from '@/features/orders/hooks';
import { ordersApi } from '@/features/orders/api';
import type { CreateOrderInput, MessageChannel, Order } from '@/features/orders/types';
import { useActiveRoutes } from '@/features/routes/hooks';
import { usePartners } from '@/features/partners/hooks';
import { useActiveStaff } from '@/features/users/hooks';
import { useToast } from '@/features/xvip/toast';
import { OrderFormModal } from './OrderFormModal';
import { CancelOrderModal } from './CancelOrderModal';
import { DeleteOrderModal } from './DeleteOrderModal';

const OrderDetailModal = dynamic(() => import('./OrderDetailModal').then((m) => m.OrderDetailModal), { ssr: false });
const OrderHistoryModal = dynamic(() => import('./OrderHistoryModal').then((m) => m.OrderHistoryModal), {
  ssr: false,
});

/** Đối tác "Hải Phòng Travel" đứng đầu gợi ý, giống trang Quản lý vé */
function partnerSuggestionsOf(names: string[]): string[] {
  const isHp = (n: string) =>
    n
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .includes('hai phong travel');
  return [...names.filter(isHp), ...names.filter((n) => !isHp(n))];
}

/**
 * Chi tiết đơn kèm đủ nút như trang Quản lý vé: sửa, đặt lại, lịch sử, hủy, xóa (Admin).
 * Dùng ở trang nào có bảng đơn mà chưa tự quản các cửa sổ này (vd Báo cáo).
 * Lưu xong các danh sách đơn và báo cáo tự tải lại (hook mutation đã làm mới cache).
 */
export function OrderActionsHost({
  order,
  isAdmin,
  onClose,
}: {
  /** Đơn đang mở chi tiết; null = không mở */
  order: Order | null;
  isAdmin: boolean;
  onClose: () => void;
}) {
  const showToast = useToast();
  const { data: activeRoutes = [] } = useActiveRoutes();
  const { data: activeStaff = [] } = useActiveStaff(isAdmin);
  const { data: partnerList = [] } = usePartners();
  const partnerSuggestions = useMemo(() => partnerSuggestionsOf(partnerList.map((p) => p.name)), [partnerList]);

  const createMutation = useCreateOrder();
  const updateMutation = useUpdateOrder();
  const cancelMutation = useCancelOrder();
  const deleteMutation = useDeleteOrder();

  const [formOpen, setFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [rebookOrder, setRebookOrder] = useState<Order | null>(null);
  const [historyOrderId, setHistoryOrderId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);

  const handleSave = async ({
    data,
    editingId,
    autoSend,
  }: {
    data: CreateOrderInput;
    editingId?: number;
    autoSend: Record<MessageChannel, boolean>;
  }) => {
    try {
      let saved: Order;
      if (editingId) {
        saved = await updateMutation.mutateAsync({ id: editingId, input: data });
        showToast('Cập nhật vé thành công.');
      } else {
        saved = await createMutation.mutateAsync(data);
        showToast('Tạo vé mới thành công.');
      }
      // Zalo lỗi thì server đã tự gửi SMS thay, không gửi SMS lần nữa cho cùng đơn
      let smsAlreadySent = false;
      for (const ch of (['ZALO', 'SMS'] as MessageChannel[]).filter((c) => autoSend[c])) {
        if (ch === 'SMS' && smsAlreadySent) continue;
        try {
          const res = await ordersApi.sendMessage(saved.id, ch);
          if (res.fallbackToSms) {
            smsAlreadySent = true;
            showToast(res.message || 'Zalo không gửi được, đã tự gửi SMS cho khách.', 'error');
          } else {
            showToast(`Đã gửi ${ch === 'ZALO' ? 'Zalo' : 'SMS'} cho khách.`);
          }
        } catch (err) {
          showToast(`Lỗi khi gửi ${ch}: ${err instanceof Error ? err.message : 'thất bại'}`, 'error');
        }
      }
      setFormOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi khi lưu vé.', 'error');
    }
  };

  const handleCancel = async (orderId: number, reason: string) => {
    try {
      await cancelMutation.mutateAsync({ id: orderId, reason });
      showToast('Đã hủy vé.');
      setCancelTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể hủy vé.', 'error');
    }
  };

  const handleDelete = async (orderId: number) => {
    try {
      await deleteMutation.mutateAsync(orderId);
      showToast('Đã xóa vé.');
      setDeleteTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể xóa vé.', 'error');
    }
  };

  return (
    <>
      {order && (
        <OrderDetailModal
          order={order}
          onClose={onClose}
          onEdit={(o) => {
            onClose();
            setRebookOrder(null);
            setEditingOrder(o);
            setFormOpen(true);
          }}
          onRebook={(o) => {
            onClose();
            setEditingOrder(null);
            setRebookOrder(o);
            setFormOpen(true);
          }}
          onHistory={(o) => {
            onClose();
            setHistoryOrderId(o.id);
          }}
          onCancel={(o) => {
            onClose();
            setCancelTarget(o);
          }}
          onDelete={
            isAdmin
              ? (o) => {
                  onClose();
                  setDeleteTarget(o);
                }
              : undefined
          }
        />
      )}

      <OrderFormModal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        editingOrder={editingOrder}
        rebookOrder={rebookOrder}
        activeRoutes={activeRoutes}
        activeStaff={activeStaff}
        partnerSuggestions={partnerSuggestions}
        isAdmin={isAdmin}
        onSave={handleSave}
        showToast={showToast}
      />

      {historyOrderId !== null && (
        <OrderHistoryModal orderId={historyOrderId} onClose={() => setHistoryOrderId(null)} />
      )}

      {cancelTarget && (
        <CancelOrderModal
          order={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onConfirm={handleCancel}
          isSubmitting={cancelMutation.isPending}
        />
      )}

      {deleteTarget && (
        <DeleteOrderModal
          order={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDelete}
          isSubmitting={deleteMutation.isPending}
        />
      )}
    </>
  );
}

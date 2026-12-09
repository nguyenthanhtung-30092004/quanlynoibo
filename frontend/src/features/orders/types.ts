export const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'running',
  'completed',
  'cancelled',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Kênh gửi tin cho khách */
export type MessageChannel = 'SMS' | 'ZALO';

export enum SeatZone {
  FRONT = 'FRONT',
  MIDDLE = 'MIDDLE',
  BACK = 'BACK',
}

export const SEAT_ZONE_LABELS: Record<SeatZone, string> = {
  [SeatZone.FRONT]: 'Đầu',
  [SeatZone.MIDDLE]: 'Giữa',
  [SeatZone.BACK]: 'Cuối',
};

export type CustomerType = 'REGULAR' | 'NEW';

export const CUSTOMER_TYPE_LABELS: Record<CustomerType, string> = {
  REGULAR: 'Khách quen',
  NEW: 'Khách mới',
};

/** Vé còn hiệu lực của cùng số điện thoại (mọi nhân viên), để báo nhập trùng khi đang nhập số */
export interface PhoneTrip {
  id: number;
  routeId: number;
  routeName: string | null;
  departureDate: string;
  departureTime: string;
  vehicleType: string | null;
  seatCount: number;
  vehicleCount: number;
  sellPrice: number;
  customerName: string | null;
  phone: string;
  staffName: string | null;
  createdAt: string;
  /** Toàn bộ vé: chọn thì form điền sẵn các ô */
  order?: Order;
}

export interface Order {
  id: number;
  entryDate: string;
  staff: { id: number; fullName: string };
  customerName: string | null;
  phone: string;
  /** Số đơn còn hiệu lực cùng số điện thoại; null = chưa tra (vd phản hồi sau khi tạo/sửa đơn) */
  orderCount?: number | null;
  /** Khách quen (từ 3 đơn trở lên) hoặc khách mới; null = chưa phân loại */
  customerType?: CustomerType | null;
  route: { id: number; name: string };
  /** HH:mm */
  departureTime: string;
  /** YYYY-MM-DD */
  departureDate: string;
  vehicleType: string | null;
  /** Chi tiết cabin đơn / cabin đôi; chỉ có khi loại hình là "Xe Cabin" */
  cabinLines: CabinLine[] | null;
  /** Chi tiết hàng hóa; chỉ có khi loại hình là "Gửi Hàng" (không có ghế, không tính vào số vé) */
  goods: GoodsDetail | null;
  /** Số xe của đơn "Xe Riêng" (không tính vào số vé); loại hình khác là 0 */
  vehicleCount: number;
  seatZone: SeatZone | null;
  seatFront: number;
  seatMiddle: number;
  seatBack: number;
  /** Số ghế nhập riêng (có thể 0 nếu nhà xe chỉ tính theo đầu/giữa/cuối) */
  seatCount: number;
  /** Số vé của đơn: số ghế, hoặc tổng đầu+giữa+cuối nếu không nhập số ghế */
  tickets: number;
  costPrice: number;
  sellPrice: number;
  deposit: number;
  collectOnDelivery: number;
  commission: number;
  partner: string | null;
  pickupPoint: string | null;
  dropoffPoint: string | null;
  note: string | null;
  smsSent: boolean;
  smsSentAt: string | null;
  /** Kênh đã dùng để gửi tin gần nhất */
  messageChannel: MessageChannel | null;
  /** Nội dung tin nhắn đã điền sẵn từ mẫu, do server sinh */
  smsContent: string;
  /** Thời điểm hủy vé; null = còn hiệu lực */
  cancelledAt: string | null;
  /** Lý do hủy do người hủy nhập */
  cancelReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderFilters {
  search: string;
  /** Số vé mỗi lần tải; bỏ trống = cỡ trang mặc định */
  pageSize?: number;
  staffId: number | 'all';
  routeId: number | 'all';
  /** Lọc nhiều tuyến cùng lúc; rỗng = không lọc theo nhiều tuyến */
  routeIds?: number[];
  /** true = bỏ vé đã hủy, để số dòng khớp số đơn của KPI */
  activeOnly?: boolean;
  /** true = chỉ đơn khách đã cọc (deposit > 0) */
  depositOnly?: boolean;
  /** Tên đối tác; bỏ trống = tất cả */
  partner?: string;
  /** Lọc nhiều đối tác cùng lúc (tên); rỗng = không lọc */
  partners?: string[];
  /** YYYY-MM-DD, theo ngày vào sổ (giờ VN) */
  dateFrom: string | null;
  dateTo: string | null;
  /** YYYY-MM-DD, theo ngày khởi hành */
  departureFrom?: string | null;
  departureTo?: string | null;
  page: number;

  /** Bộ lọc cột kiểu Excel */
  staffIds?: number[];
  customerNames?: string[];
  /** Lọc khách quen / khách mới; bỏ trống = tất cả */
  customerType?: CustomerType;
  phones?: string[];
  departureTimes?: string[];
  smsStatus?: 'sent' | 'unsent';
  messageStates?: Array<'sms' | 'zalo' | 'unsent'>;
  sellPriceMin?: number;
  sellPriceMax?: number;
  commissionMin?: number;
  commissionMax?: number;
  deposits?: number[];
  sellPrices?: number[];
  commissions?: number[];
  orderCode?: string;
  entryDates?: string[];
  departureDates?: string[];
  vehicleTypes?: string[];
  notes?: string[];
  pickupPoints?: string[];
  dropoffPoints?: string[];
  cancelReasons?: string[];
  seatFronts?: number[];
  seatMiddles?: number[];
  seatBacks?: number[];
  seatCounts?: number[];
  costPrices?: number[];
  collectOnDeliveries?: number[];
}

/** Các cột có danh sách giá trị để lọc (khớp `column` của API column-values) */
export type ColumnValuesKey =
  | 'customer'
  | 'phone'
  | 'staff'
  | 'route'
  | 'partner'
  | 'departureTime'
  | 'deposit'
  | 'sellPrice'
  | 'commission'
  | 'message'
  | 'entryDate'
  | 'departureDate'
  | 'vehicleType'
  | 'seatFront'
  | 'seatMiddle'
  | 'seatBack'
  | 'seatCount'
  | 'costPrice'
  | 'collectOnDelivery'
  | 'note'
  | 'pickupPoint'
  | 'dropoffPoint'
  | 'cancelReason';

export interface ColumnValueOption {
  value: string;
  label: string;
  count: number;
}

export type CabinKind = 'SINGLE' | 'SINGLE_FLOOR1' | 'DOUBLE';

export const CABIN_KINDS: CabinKind[] = ['SINGLE', 'DOUBLE', 'SINGLE_FLOOR1'];

export const CABIN_LABELS: Record<CabinKind, string> = {
  SINGLE: 'Cabin Đơn',
  SINGLE_FLOOR1: 'Cabin Đơn Tầng 1',
  DOUBLE: 'Cabin Đôi',
};

/** Một dòng chi tiết cabin; giá nhập / giá bán là tổng tiền của dòng đó; deposit là cọc riêng của dòng (không nhân số lượng) */
export interface CabinLine {
  kind: CabinKind;
  quantity: number;
  costPrice: number;
  sellPrice: number;
  deposit: number;
}

/** Chi tiết hàng hóa của đơn "Gửi Hàng"; cước phí là giá bán của đơn */
export interface GoodsDetail {
  /** Loại hàng hóa (vd mỹ phẩm, thùng túi ni lông) */
  goodsType: string;
  /** Số lượng (kiện / thùng / túi) */
  quantity: number;
  weightKg: number;
  receiverName: string;
  receiverPhone: string;
}

export interface CreateOrderInput {
  customerName?: string;
  phone: string;
  routeId: number;
  departureTime: string;
  departureDate: string;
  vehicleType?: string;
  cabinLines?: CabinLine[];
  goods?: GoodsDetail;
  vehicleCount?: number;
  seatZone?: SeatZone;
  seatFront?: number;
  seatMiddle?: number;
  seatBack?: number;
  seatCount?: number;
  costPrice?: number;
  sellPrice?: number;
  deposit?: number;
  collectOnDelivery?: number;
  commission?: number;
  partner?: string;
  pickupPoint?: string;
  dropoffPoint?: string;
  note?: string;
  staffId?: number;
}

export type UpdateOrderInput = Partial<Omit<CreateOrderInput, 'staffId'>>;

/** Bộ lọc KPI: theo ngày khởi hành hoặc ngày vào sổ, cộng thêm nhân viên / tuyến / đối tác */
export interface KpiRange {
  departureFrom?: string;
  departureTo?: string;
  dateFrom?: string;
  dateTo?: string;
  staffId?: number;
  staffIds?: number[];
  routeId?: number;
  partner?: string;
  routeIds?: number[];
  partners?: string[];
}

export interface KpiSummary {
  total: number;
  seats: number;
  smsSent: number;
  /** Trong số tin đã gửi: gửi qua Zalo / gửi qua SMS */
  zaloSent: number;
  smsOnlySent: number;
  /** Số vé đã được nhắc sắp tới giờ khởi hành (Zalo) */
  reminderSent: number;
  /** Chỉ Admin nhận được (server không trả cho nhân viên) */
  revenue?: number;
  cost?: number;
  deposit: number;
  collectOnDelivery: number;
  commission: number;
}

/** Tiêu chí vinh danh: theo vé, theo đơn hoặc theo doanh số (hoa hồng) */
export type StaffMetric = 'seats' | 'orders' | 'commission';

export interface StaffRankRow {
  staffId: number;
  fullName: string;
  total: number;
  seats: number;
  /** Doanh số (hoa hồng) */
  commission?: number;
}

export interface Kpi extends KpiSummary {
  date: string;
  /** Top nhân viên toàn hệ thống theo vé (mọi vai trò đều nhận) */
  leaderboard?: StaffRankRow[];
  /** Xếp hạng đầy đủ mọi nhân viên theo vé (không lộ doanh thu) */
  ranking?: StaffRankRow[];
  /** Tối đa 3 nhân viên cần cố gắng: ít vé nhất trước, kể cả người chưa có đơn nào; không trùng bục vinh danh */
  needsEffort?: StaffRankRow[];
  /** Top 3 vinh danh theo từng tiêu chí: vé, đơn, doanh số (hoa hồng) */
  leaderboards?: Record<StaffMetric, StaffRankRow[]>;
  /** Tối đa 3 nhân viên cần cố gắng theo từng tiêu chí */
  needsEfforts?: Record<StaffMetric, StaffRankRow[]>;
  /** Chỉ có với Admin */
  byStaff?: Array<KpiSummary & { staffId: number; fullName: string }>;
  /** Số đơn (total), số vé (seats) và doanh thu theo tuyến, nhiều đơn nhất trước */
  byRoute?: Array<{
    routeId: number;
    total: number;
    seats: number;
    revenue?: number;
    commission?: number;
    /** Chỉ Admin: số đơn của khách quen / khách mới trên tuyến */
    regularOrders?: number;
    newOrders?: number;
    /** Chỉ Admin: doanh số (hoa hồng) của khách quen / khách mới trên tuyến */
    regularCommission?: number;
    newCommission?: number;
    /** Chỉ Admin: số vé của khách quen / khách mới trên tuyến */
    regularSeats?: number;
    newSeats?: number;
  }>;
  /** Chỉ có với Admin: số vé và hoa hồng theo đối tác, nhiều hoa hồng nhất trước */
  byPartner?: Array<{ partner: string; total: number; seats: number; commission: number }>;
  /** Chỉ có với Admin: khách quen / khách mới trong khoảng lọc, tính theo số điện thoại */
  byCustomerType?: {
    /** Từ bấy nhiêu đơn trở lên là khách quen */
    minOrders: number;
    regular: { customers: number; orders: number; seats: number; commission: number };
    new: { customers: number; orders: number; seats: number; commission: number };
  };
}

export type OrderHistoryAction = 'CREATE' | 'UPDATE' | 'CANCEL' | 'SEND_MESSAGE';

export interface OrderChange {
  field: string;
  label: string;
  from: string | number | null;
  to: string | number | null;
}

/** Một dòng lịch sử thao tác trên đơn */
export interface OrderHistoryEntry {
  id: number;
  orderId: number;
  action: OrderHistoryAction;
  actorId: number | null;
  actorName: string;
  summary: string | null;
  changes: OrderChange[] | null;
  createdAt: string;
}

/** Dòng công nợ gộp theo một đối tác chuẩn */
export interface PartnerDebtItem {
  partner: string;
  orders: number;
  tickets: number;
  revenue: number;
  commission: number;
  /** Giá nhập: số tiền phải trả nhà xe */
  cost: number;
}

/** Thông tin các đơn đối tác ngoài danh sách bị loại */
export interface PartnerDebtExcluded {
  orders: number;
  partners: string[];
}

/** Công nợ gộp theo đối tác trong khoảng lọc kèm các đơn bị loại ngoài danh sách */
export interface PartnerDebt {
  items: PartnerDebtItem[];
  excluded: PartnerDebtExcluded;
}

/** Một hoạt động trên đơn, hiện trong chuông thông báo */
export interface OrderActivity {
  id: number;
  orderId: number;
  action: OrderHistoryAction;
  actorId: number | null;
  actorName: string;
  summary: string | null;
  createdAt: string;
  customerName: string | null;
  routeName: string | null;
  departureTime: string | null;
  departureDate: string | null;
}

/** Kết quả nhập đơn từ Excel */
export interface ImportResult {
  total: number;
  created: number;
  /** Mã các đơn vừa tạo, dùng để hoàn tác lần nhập */
  createdIds: number[];
  duplicates: number;
  failed: number;
  errors: Array<{ row: number; message: string }>;
}

/** Kết quả hoàn tác một lần nhập Excel */
export interface RollbackImportResult {
  deleted: number;
  skipped: number;
}

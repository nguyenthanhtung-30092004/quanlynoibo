import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, SelectQueryBuilder } from 'typeorm';
import type { JwtPayload } from '../../auth/decorators/current-user.decorator.js';
import { Partner } from '../../partners/entities/partner.entity.js';
import { UserRole } from '../../users/entities/user.entity.js';
import { Order } from '../entities/order.entity.js';
import { OrderHistory } from '../entities/order-history.entity.js';
import type {
  OrderFilterDto,
  QueryOrdersDto,
} from '../dto/query-orders.dto.js';
import { OrderFilterBuilder } from '../filters/order-filter.builder.js';
import { phoneKeyOf, type PhoneTrip } from '../order-duplicate.util.js';
import { toOrderView } from '../mappers/order.mapper.js';
import {
  summarizeUnlistedPartners,
  type UnlistedPartnerSummary,
} from '../order-partner.util.js';

const ACTIVITY_DAYS = 7;
const SEARCH_COUNT_CAP = 10000;

@Injectable()
export class OrdersQueryService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    @InjectRepository(OrderHistory)
    private readonly historyRepository: Repository<OrderHistory>,
    @InjectRepository(Partner)
    private readonly partnerRepository: Repository<Partner>,
  ) {}

  private cachedPartners: { data: Partner[]; expiresAt: number } | null = null;
  private readonly MASTER_DATA_TTL_MS = 30_000;

  async getCachedPartners(): Promise<Partner[]> {
    const now = Date.now();
    if (this.cachedPartners && this.cachedPartners.expiresAt > now) {
      return this.cachedPartners.data;
    }
    const data = await this.partnerRepository.find({
      select: { id: true, name: true },
    });
    this.cachedPartners = { data, expiresAt: now + this.MASTER_DATA_TTL_MS };
    return data;
  }

  buildListQuery(
    filter: OrderFilterDto,
    actor: JwtPayload,
    ownOnly = false,
  ): SelectQueryBuilder<Order> {
    const qb = this.orderRepository
      .createQueryBuilder('order')
      .leftJoin('order.createdBy', 'staff')
      .addSelect(['staff.id', 'staff.fullName'])
      .leftJoin('order.route', 'route')
      .addSelect(['route.id', 'route.name']);

    return OrderFilterBuilder.apply(qb, filter, actor, ownOnly);
  }

  async findAll(query: QueryOrdersDto, actor: JwtPayload) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    // Các join đều là nhiều-một nên dùng offset/limit (không bị TypeORM chèn thêm DISTINCT id như skip/take)
    // Tìm kiếm: xếp theo ngày xe chạy từ gần nhất (mới) đến xa nhất (cũ); xem thường: theo thời điểm tạo đơn
    const searching = !!query.search?.trim();
    const listQb = this.buildListQuery(query, actor).addSelect('order.phoneKey');
    if (searching) {
      listQb
        .orderBy('order.departureDate', 'DESC')
        .addOrderBy('order.departureTime', 'DESC')
        .addOrderBy('order.id', 'DESC');
    } else {
      listQb.orderBy('order.createdAt', 'DESC').addOrderBy('order.id', 'DESC');
    }
    const [items, total] = await Promise.all([
      listQb
        .offset((page - 1) * limit)
        .limit(limit)
        .getMany(),
      searching
        ? this.countCapped(query, actor)
        : this.buildListQuery(query, actor).getCount(),
    ]);

    const counts = await this.countOrdersByPhoneKey(items.map((o) => o.phoneKey));
    return {
      items: items.map((o) => toOrderView(o, counts.get(o.phoneKey ?? '') ?? 0)),
      total,
      page,
      limit,
    };
  }

  /**
   * Số đơn còn hiệu lực theo từng số điện thoại đã chuẩn hóa, để phân loại khách quen / khách lạ.
   * Chỉ tra các số có trên trang hiện tại (có index "phoneKey" một phần) chứ không đếm cả bảng.
   */
  private async countOrdersByPhoneKey(
    keys: Array<string | undefined>,
  ): Promise<Map<string, number>> {
    const unique = [...new Set(keys.filter((k): k is string => !!k))];
    if (unique.length === 0) return new Map();
    const rows = await this.orderRepository
      .createQueryBuilder('o')
      .select('o.phoneKey', 'phoneKey')
      .addSelect('COUNT(*)', 'orders')
      .where('o.cancelledAt IS NULL')
      .andWhere('o.phoneKey IN (:...unique)', { unique })
      .groupBy('o.phoneKey')
      .getRawMany<{ phoneKey: string; orders: string }>();
    return new Map(rows.map((r) => [r.phoneKey, Number(r.orders)]));
  }

  /** Khi tìm kiếm, chỉ đếm tối đa SEARCH_COUNT_CAP đơn để từ khóa quá rộng không phải đếm hết cả bảng */
  private async countCapped(
    query: QueryOrdersDto,
    actor: JwtPayload,
  ): Promise<number> {
    const rows = await this.buildListQuery(query, actor)
      .select('order.id')
      .limit(SEARCH_COUNT_CAP)
      .getRawMany();
    return rows.length;
  }

  async findOne(id: number, actor: JwtPayload) {
    const order = await this.findEntity(id, actor, true);
    return toOrderView(order);
  }

  /**
   * Mặc định Staff chỉ thao tác được đơn của chính mình (trả 404 để không lộ sự tồn tại);
   * `readOnly` = true bỏ chặn này: xem chi tiết, sửa và hủy hộ đơn của nhân viên khác.
   */
  async findEntity(
    id: number,
    actor: JwtPayload,
    readOnly = false,
  ): Promise<Order> {
    const order = await this.orderRepository.findOne({
      where: { id },
      relations: { createdBy: true, route: true },
      select: {
        createdBy: { id: true, fullName: true },
        route: { id: true, name: true },
      },
    });
    if (
      !order ||
      (!readOnly &&
        actor.role !== UserRole.ADMIN &&
        order.createdById !== actor.sub)
    ) {
      throw new NotFoundException(`Không tìm thấy đơn hàng "${id}".`);
    }
    return order;
  }

  /**
   * Vé còn hiệu lực của cùng số điện thoại (so theo "phoneKey" đã chuẩn hóa), của mọi nhân viên,
   * để báo nhập trùng ngay khi gõ số. Truyền `trip` thì chỉ lấy vé đúng chuyến đó.
   */
  async findPhoneTrips(
    phone: string,
    opts: {
      excludeId?: number;
      fromDate?: string;
      trip?: { routeId: number; departureDate: string; departureTime: string };
      /** Gợi ý khi đang gõ dở: khớp theo đầu số (từ 3 chữ số) thay vì khớp đúng cả số */
      prefix?: boolean;
      limit?: number;
    } = {},
  ): Promise<PhoneTrip[]> {
    const key = phoneKeyOf(phone);
    if (key.length < (opts.prefix ? 3 : 9)) return [];
    const qb = this.orderRepository
      .createQueryBuilder('o')
      .leftJoin('o.route', 'route')
      .leftJoin('o.createdBy', 'staff')
      .select(['o', 'route.id', 'route.name', 'staff.id', 'staff.fullName'])
      .where('o.cancelledAt IS NULL')
      .andWhere(
        opts.prefix ? "o.phoneKey LIKE normalize_phone(:phone) || '%'" : 'o.phoneKey = normalize_phone(:phone)',
        { phone },
      );
    if (opts.excludeId) qb.andWhere('o.id <> :excludeId', { excludeId: opts.excludeId });
    if (opts.fromDate) qb.andWhere('o.departureDate >= :fromDate', { fromDate: opts.fromDate });
    if (opts.trip) {
      qb.andWhere('o.routeId = :routeId', { routeId: opts.trip.routeId })
        .andWhere('o.departureDate = :departureDate', { departureDate: opts.trip.departureDate })
        .andWhere('o.departureTime = :departureTime', { departureTime: opts.trip.departureTime });
    }
    const rows = await qb
      // Vé mới nhất lên đầu (gợi ý khi gõ số lấy cả vé đã đi)
      .orderBy('o.departureDate', 'DESC')
      .addOrderBy('o.departureTime', 'DESC')
      .addOrderBy('o.id', 'DESC')
      .take(opts.limit ?? 20)
      .getMany();
    return rows.map((o) => ({
      id: o.id,
      routeId: o.routeId,
      routeName: o.route?.name ?? null,
      departureDate: o.departureDate,
      departureTime: o.departureTime,
      vehicleType: o.vehicleType,
      seatCount: o.seatCount,
      vehicleCount: o.vehicleCount,
      sellPrice: o.sellPrice,
      customerName: o.customerName,
      phone: o.phone,
      staffName: o.createdBy?.fullName ?? null,
      createdAt: new Date(o.createdAt).toISOString(),
      order: toOrderView(o),
    }));
  }

  /**
   * Nhân viên không được thấy các lần chỉnh sửa (UPDATE) do Admin thực hiện;
   * vẫn thấy chỉnh sửa của nhân viên khác và mọi thao tác còn lại (tạo, hủy, gửi tin).
   */
  hideAdminEdits(qb: SelectQueryBuilder<OrderHistory>, actor: JwtPayload) {
    if (actor.role === UserRole.ADMIN) return;
    qb.andWhere(
      `NOT (h.action = 'UPDATE' AND h.actorId IN (SELECT adm.id FROM users adm WHERE adm.role = :adminRole))`,
      { adminRole: UserRole.ADMIN },
    );
  }

  /** Lịch sử thao tác của một đơn (mới nhất trước) */
  async history(id: number, actor: JwtPayload) {
    await this.findEntity(id, actor, true);
    const qb = this.historyRepository
      .createQueryBuilder('h')
      .where('h.orderId = :id', { id });
    this.hideAdminEdits(qb, actor);
    return qb
      .orderBy('h.createdAt', 'DESC')
      .addOrderBy('h.id', 'DESC')
      .getMany();
  }

  /**
   * Hoạt động gần đây trên đơn (cho chuông thông báo): ai tạo / sửa / hủy / gửi tin.
   * Admin thấy tất cả; nhân viên chỉ thấy hoạt động trên đơn của mình.
   */
  async activity(actor: JwtPayload, limit = 30) {
    const since = new Date(Date.now() - ACTIVITY_DAYS * 24 * 60 * 60 * 1000);
    const qb = this.historyRepository
      .createQueryBuilder('h')
      .innerJoin(Order, 'o', 'o.id = h.orderId')
      .where('h.createdAt >= :since', { since });
    if (actor.role !== UserRole.ADMIN) {
      qb.andWhere('o.createdById = :uid', { uid: actor.sub });
    }
    this.hideAdminEdits(qb, actor);
    const rows = await qb
      .orderBy('h.createdAt', 'DESC')
      .addOrderBy('h.id', 'DESC')
      .limit(limit)
      .getMany();
    if (rows.length === 0) return [];

    const orders = await this.orderRepository.find({
      where: { id: In([...new Set(rows.map((r) => r.orderId))]) },
      relations: { route: true },
      select: {
        id: true,
        customerName: true,
        phone: true,
        departureTime: true,
        departureDate: true,
        route: { id: true, name: true },
      },
    });
    const byId = new Map(orders.map((o) => [o.id, o]));
    return rows.map((r) => {
      const o = byId.get(r.orderId);
      return {
        id: r.id,
        orderId: r.orderId,
        action: r.action,
        actorId: r.actorId,
        actorName: r.actorName,
        summary: r.summary,
        createdAt: r.createdAt,
        customerName: o?.customerName ?? null,
        routeName: o?.route?.name ?? null,
        departureTime: o?.departureTime ?? null,
        departureDate: o?.departureDate ?? null,
      };
    });
  }

  /** Danh sách đối tác lạ trên đơn còn hiệu lực không khớp bảng đối tác (chỉ Admin) */
  async unlistedPartners(): Promise<UnlistedPartnerSummary[]> {
    // Gom nhóm ở SQL: chỉ vài chục tên đối tác khác nhau, không tải hàng trăm nghìn đơn vào Node
    // (trước đây chặn luồng xử lý ~10 giây làm mọi yêu cầu khác bị chậm/timeout)
    const rows = await this.orderRepository
      .createQueryBuilder('order')
      .select('order.partner', 'partner')
      .addSelect('COUNT(*)', 'orders')
      .where('order.cancelledAt IS NULL')
      .andWhere('order.partner IS NOT NULL')
      .andWhere("TRIM(order.partner) != ''")
      .groupBy('order.partner')
      .getRawMany<{ partner: string; orders: string }>();

    const partners = await this.getCachedPartners();
    return summarizeUnlistedPartners(
      rows.map((r) => ({ partner: r.partner, orders: Number(r.orders) })),
      partners,
    );
  }
}

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { JwtPayload } from '../../auth/decorators/current-user.decorator.js';
import { Partner } from '../../partners/entities/partner.entity.js';
import { Route } from '../../routes/entities/route.entity.js';
import { User, UserRole } from '../../users/entities/user.entity.js';
import { CabinLineDto, CreateOrderDto, GoodsDto } from '../dto/create-order.dto.js';
import { UpdateOrderDto } from '../dto/update-order.dto.js';
import {
  CABIN_VEHICLE_TYPE,
  CabinLine,
  GOODS_VEHICLE_TYPE,
  GoodsDetail,
  Order,
  PRIVATE_VEHICLE_TYPE,
} from '../entities/order.entity.js';
import {
  OrderChange,
  OrderHistory,
  OrderHistoryAction,
} from '../entities/order-history.entity.js';
import {
  departurePastReason,
  getBusinessDate,
  isCommissionLocked,
  isOrderCreationLocked,
} from '../order-time-lock.js';
import { applyImportPartnerAlias, matchCanonicalPartner } from '../order-partner.util.js';
import { duplicateTripMessage, isDuplicateChecked } from '../order-duplicate.util.js';
import {
  cabinTotals,
  describeCabinLines,
  describeGoods,
  normalizeGoods,
  resolveSeats,
  seatsOf,
  cabinLinesWithDeposit,
  sortCabinLines,
  titleCaseName,
  TRACKED_FIELDS,
} from '../mappers/order.mapper.js';
import { OrdersQueryService } from './orders-query.service.js';
import { OrdersReportService } from './orders-report.service.js';
import { OrdersColumnValuesService } from './orders-column-values.service.js';

/** Cột tiền của đơn là int4; tổng đơn giá x số lượng không được vượt giới hạn này */
const MONEY_COLUMN_MAX = 2_000_000_000;

@Injectable()
export class OrdersCommandService {
  private readonly logger = new Logger(OrdersCommandService.name);

  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    @InjectRepository(OrderHistory)
    private readonly historyRepository: Repository<OrderHistory>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Route)
    private readonly routeRepository: Repository<Route>,
    @InjectRepository(Partner)
    private readonly partnerRepository: Repository<Partner>,
    private readonly queryService: OrdersQueryService,
    private readonly reportService: OrdersReportService,
    private readonly columnValuesService: OrdersColumnValuesService,
  ) {}

  private readonly usableRouteCache = new Map<number, { usable: boolean; expiresAt: number }>();
  private readonly MASTER_DATA_TTL_MS = 30_000;

  clearReportsAndFilterCache(): void {
    this.reportService.clearCache();
    this.columnValuesService.clearCache();
  }

  async assertRouteUsable(routeId: number) {
    const now = Date.now();
    const cached = this.usableRouteCache.get(routeId);
    if (cached && cached.expiresAt > now) {
      if (!cached.usable) {
        throw new BadRequestException(
          'Tuyến đi không tồn tại hoặc đã ngừng hoạt động.',
        );
      }
      return;
    }
    const route = await this.routeRepository.findOne({
      where: { id: routeId },
      select: { id: true, isActive: true },
    });
    const usable = !!route && route.isActive;
    this.usableRouteCache.set(routeId, { usable, expiresAt: now + this.MASTER_DATA_TTL_MS });
    if (!usable) {
      throw new BadRequestException(
        'Tuyến đi không tồn tại hoặc đã ngừng hoạt động.',
      );
    }
  }

  /**
   * Kiểm tra và chuẩn hóa dòng cabin. Trả null nếu đơn không phải "Xe Cabin";
   * ngược lại bắt buộc có ít nhất một dòng, không trùng loại cabin.
   */
  private resolveCabinLines(
    vehicleType: string | null | undefined,
    lines: CabinLineDto[] | CabinLine[] | null | undefined,
  ): CabinLine[] | null {
    const isCabin = (vehicleType ?? '').trim() === CABIN_VEHICLE_TYPE;
    const sorted = sortCabinLines(lines);
    if (!isCabin) {
      if (sorted) {
        throw new BadRequestException(`Chi tiết cabin chỉ dùng cho loại hình "${CABIN_VEHICLE_TYPE}".`);
      }
      return null;
    }
    if (!sorted) {
      throw new BadRequestException('Nhập số lượng cabin đơn hoặc cabin đôi (ít nhất 1).');
    }
    if (new Set(sorted.map((l) => l.kind)).size !== sorted.length) {
      throw new BadRequestException('Mỗi loại cabin chỉ được có một dòng.');
    }
    const normalized: CabinLine[] = sorted.map((l) => ({
      kind: l.kind,
      quantity: l.quantity,
      costPrice: l.costPrice,
      sellPrice: l.sellPrice,
      deposit: l.deposit ?? 0,
    }));
    const totals = cabinTotals(normalized);
    if (totals.costPrice > MONEY_COLUMN_MAX || totals.sellPrice > MONEY_COLUMN_MAX) {
      throw new BadRequestException('Tổng giá nhập hoặc giá bán của các dòng cabin quá lớn.');
    }
    return normalized;
  }

  /**
   * Kiểm tra và chuẩn hóa chi tiết hàng hóa. Trả null nếu đơn không phải "Gửi Hàng";
   * ngược lại bắt buộc có số lượng hàng ít nhất 1.
   */
  private resolveGoods(
    vehicleType: string | null | undefined,
    goods: GoodsDto | GoodsDetail | null | undefined,
  ): GoodsDetail | null {
    const isGoods = (vehicleType ?? '').trim() === GOODS_VEHICLE_TYPE;
    if (!isGoods) {
      if (goods) throw new BadRequestException(`Chi tiết hàng hóa chỉ dùng cho loại hình "${GOODS_VEHICLE_TYPE}".`);
      return null;
    }
    if (!goods || !(goods.quantity >= 1)) {
      throw new BadRequestException('Nhập số lượng hàng (ít nhất 1).');
    }
    return normalizeGoods(goods);
  }

  /**
   * Chặn nhập trùng: cùng số điện thoại đã có vé còn hiệu lực trên cùng tuyến, ngày, giờ đi
   * thì không cho tạo thêm (kể cả vé do nhân viên khác nhập), phải mở vé cũ ra sửa. Gửi hàng không bị chặn.
   */
  private async assertNoDuplicateTrip(
    trip: { phone: string; routeId: number; departureDate: string; departureTime: string; vehicleType?: string | null },
    excludeId?: number,
  ): Promise<void> {
    if (!isDuplicateChecked(trip.vehicleType)) return;
    const sameTrip = await this.queryService.findPhoneTrips(trip.phone, {
      excludeId,
      trip: { routeId: trip.routeId, departureDate: trip.departureDate, departureTime: trip.departureTime },
    });
    // Vé cũ là gửi hàng thì không tính là trùng với vé chở khách
    const existing = sameTrip.find((t) => isDuplicateChecked(t.vehicleType));
    if (existing) {
      throw new ConflictException(duplicateTripMessage(existing));
    }
  }

  /**
   * Tạo đơn. Nhân viên chỉ tạo được từ 04h30 đến 22h30 (giờ VN), Admin không bị khóa.
   * Ngày vào sổ và nhân viên được điền tự động.
   */
  async create(
    dto: CreateOrderDto,
    actor: JwtPayload,
    options: { entryDate?: string } = {},
  ) {
    if (actor.role !== UserRole.ADMIN && isOrderCreationLocked()) {
      throw new ForbiddenException(
        'Nhân viên chỉ được tạo đơn từ 04h30 đến 22h30. Khung giờ này đang khóa theo quy chế nội bộ.',
      );
    }

    // Nhân viên không tạo vé cho ngày đã qua. Admin được (đặt lại đơn từ vé cũ, nhập bù vé quên ghi).
    // Nhập bù có chỉ định ngày vào sổ (nhập file) thì không bị chặn
    if (actor.role !== UserRole.ADMIN && !options.entryDate) {
      const past = departurePastReason(dto.departureDate, dto.departureTime);
      if (past === 'DATE') throw new BadRequestException('Không thể tạo vé cho ngày đã qua.');
    }

    // Staff luôn tạo đơn cho chính mình; chỉ Admin được chỉ định nhân viên khác
    let ownerId = actor.sub;
    if (dto.staffId !== undefined && dto.staffId !== actor.sub) {
      if (actor.role !== UserRole.ADMIN) {
        throw new ForbiddenException('Bạn chỉ được tạo đơn cho chính mình.');
      }
      const owner = await this.userRepository.findOne({
        where: { id: dto.staffId, isActive: true },
      });
      if (!owner) {
        throw new BadRequestException(
          'Nhân viên phụ trách không tồn tại hoặc đã bị khóa.',
        );
      }
      ownerId = owner.id;
    }

    await this.assertRouteUsable(dto.routeId);
    await this.assertNoDuplicateTrip(dto);

    let canonicalPartner: string | null = null;
    if (dto.partner && dto.partner.trim()) {
      const allPartners = await this.queryService.getCachedPartners();
      // Đối tác chưa có trong danh sách vẫn được lưu theo đúng tên đã nhập (không tạo đối tác mới)
      const aliased = applyImportPartnerAlias(dto.partner);
      canonicalPartner = matchCanonicalPartner(aliased, allPartners) ?? aliased.trim();
    }

    // Xe cabin: số ghế và giá nhập, giá bán lấy bằng tổng các dòng cabin
    const cabinLines = this.resolveCabinLines(dto.vehicleType, dto.cabinLines);
    const cabin = cabinLines ? cabinTotals(cabinLines) : null;

    const costPrice = cabin ? cabin.costPrice : (dto.costPrice ?? 0);
    const sellPrice = cabin ? cabin.sellPrice : (dto.sellPrice ?? 0);

    // Xe riêng: chỉ ghi số xe, không có ghế và không tính vào số vé
    const isPrivate = (dto.vehicleType ?? '').trim() === PRIVATE_VEHICLE_TYPE;
    const vehicleCount = isPrivate ? (dto.vehicleCount ?? 0) : 0;
    if (isPrivate && vehicleCount < 1) {
      throw new BadRequestException('Nhập số xe (ít nhất 1).');
    }

    // Gửi hàng: chở hàng, không có ghế và không tính vào số vé; cước phí là giá bán
    const goods = this.resolveGoods(dto.vehicleType, dto.goods);

    const seats = cabin
      ? { seatFront: 0, seatMiddle: 0, seatBack: 0, seatCount: cabin.seatCount }
      : isPrivate || goods
        ? { seatFront: 0, seatMiddle: 0, seatBack: 0, seatCount: 0 }
        : resolveSeats(dto);
    if (!isPrivate && !goods && seats.seatCount + seats.seatFront + seats.seatMiddle + seats.seatBack < 1) {
      throw new BadRequestException('Nhập số ghế hoặc ghế đầu/giữa/cuối (ít nhất 1).');
    }

    const saved = await this.orderRepository.save(
      this.orderRepository.create({
        entryDate: options.entryDate ?? getBusinessDate(),
        createdById: ownerId,
        customerName: titleCaseName(dto.customerName) || null,
        phone: dto.phone,
        routeId: dto.routeId,
        departureTime: dto.departureTime,
        departureDate: dto.departureDate,
        vehicleType: dto.vehicleType || null,
        vehicleCount,
        cabinLines,
        goods,
        seatZone: null,
        ...seats,
        costPrice,
        sellPrice,
        // Xe cabin: cọc là tổng cọc riêng của từng dòng cabin, không dùng ô cọc chung của đơn
        deposit: cabin ? cabin.deposit : (dto.deposit ?? 0),
        collectOnDelivery: dto.collectOnDelivery ?? 0,
        commission: dto.commission ?? 0,
        partner: canonicalPartner,
        pickupPoint: dto.pickupPoint || null,
        dropoffPoint: dto.dropoffPoint || null,
        note: dto.note || null,
      }),
    );
    await this.record(saved.id, 'CREATE', actor, { summary: 'Tạo đơn' });
    this.clearReportsAndFilterCache();
    return this.queryService.findOne(saved.id, actor);
  }

  /** Nhân viên được sửa cả vé của nhân viên khác (giống hủy hộ); lịch sử vẫn ghi người sửa */
  async update(id: number, dto: UpdateOrderDto, actor: JwtPayload) {
    const order = await this.queryService.findEntity(id, actor, true);
    if (order.cancelledAt) {
      throw new BadRequestException('Vé đã hủy, không thể sửa.');
    }

    // Chỉ chặn khi đổi ngày hoặc giờ sang thời điểm đã qua; vé cũ vẫn sửa được các trường khác.
    // Admin được sửa vé về các ngày trước; nhân viên thì không được đổi sang ngày đã qua
    const nextDate = dto.departureDate ?? order.departureDate;
    const nextTime = dto.departureTime ?? order.departureTime;
    if (actor.role !== UserRole.ADMIN && (nextDate !== order.departureDate || nextTime !== order.departureTime)) {
      const past = departurePastReason(nextDate, nextTime);
      if (past === 'DATE' && nextDate !== order.departureDate) {
        throw new BadRequestException('Không thể đổi vé sang ngày đã qua.');
      }
    }

    if (dto.routeId !== undefined && dto.routeId !== order.routeId) {
      await this.assertRouteUsable(dto.routeId);
    }

    let nextPartner = order.partner;
    if (dto.partner !== undefined) {
      const currentPartnerRaw = order.partner ? order.partner.trim() : null;
      const newPartnerRaw =
        dto.partner && dto.partner.trim() ? applyImportPartnerAlias(dto.partner).trim() : null;
      if (newPartnerRaw !== currentPartnerRaw) {
        if (!newPartnerRaw) {
          nextPartner = null;
        } else {
          const allPartners = await this.queryService.getCachedPartners();
          // Đối tác chưa có trong danh sách vẫn được lưu theo đúng tên đã nhập
          nextPartner = matchCanonicalPartner(newPartnerRaw, allPartners) ?? newPartnerRaw;
        }
      }
    }

    // Loại hình sau khi sửa quyết định đơn có chi tiết cabin hay không
    const nextVehicleType =
      dto.vehicleType !== undefined ? dto.vehicleType || null : order.vehicleType;
    const nextCabinLines = this.resolveCabinLines(
      nextVehicleType,
      dto.cabinLines !== undefined
        ? dto.cabinLines
        : (nextVehicleType ?? '').trim() === CABIN_VEHICLE_TYPE
          ? // Vé cabin cũ chưa có cọc riêng từng dòng: giữ cọc chung của vé, không để sửa vé làm mất cọc
            cabinLinesWithDeposit(order.cabinLines, order.deposit)
          : null,
    );
    const cabin = nextCabinLines ? cabinTotals(nextCabinLines) : null;

    const nextIsPrivate = (nextVehicleType ?? '').trim() === PRIVATE_VEHICLE_TYPE;
    const nextVehicleCount = nextIsPrivate ? (dto.vehicleCount ?? order.vehicleCount) : 0;
    if (nextIsPrivate && nextVehicleCount < 1) {
      throw new BadRequestException('Nhập số xe (ít nhất 1).');
    }

    const nextGoods = this.resolveGoods(
      nextVehicleType,
      dto.goods !== undefined
        ? dto.goods
        : (nextVehicleType ?? '').trim() === GOODS_VEHICLE_TYPE
          ? order.goods
          : null,
    );

    const nextSeats = cabin
      ? { seatFront: 0, seatMiddle: 0, seatBack: 0, seatCount: cabin.seatCount }
      : nextIsPrivate || nextGoods
        ? { seatFront: 0, seatMiddle: 0, seatBack: 0, seatCount: 0 }
        : resolveSeats(dto, order);
    if (
      !nextIsPrivate &&
      !nextGoods &&
      nextSeats.seatCount + nextSeats.seatFront + nextSeats.seatMiddle + nextSeats.seatBack < 1
    ) {
      throw new BadRequestException('Nhập số ghế hoặc ghế đầu/giữa/cuối (ít nhất 1).');
    }

    const next = {
      customerName:
        dto.customerName !== undefined
          ? titleCaseName(dto.customerName) || null
          : order.customerName,
      phone: dto.phone ?? order.phone,
      routeId: dto.routeId ?? order.routeId,
      departureTime: dto.departureTime ?? order.departureTime,
      departureDate: dto.departureDate ?? order.departureDate,
      vehicleType: nextVehicleType,
      vehicleCount: nextVehicleCount,
      ...nextSeats,
      costPrice: cabin ? cabin.costPrice : (dto.costPrice ?? order.costPrice),
      sellPrice: cabin ? cabin.sellPrice : (dto.sellPrice ?? order.sellPrice),
      deposit: cabin ? cabin.deposit : (dto.deposit ?? order.deposit),
      collectOnDelivery: dto.collectOnDelivery ?? order.collectOnDelivery,
      partner: nextPartner,
      pickupPoint:
        dto.pickupPoint !== undefined
          ? dto.pickupPoint || null
          : order.pickupPoint,
      dropoffPoint:
        dto.dropoffPoint !== undefined
          ? dto.dropoffPoint || null
          : order.dropoffPoint,
      note: dto.note !== undefined ? dto.note || null : order.note,
    };

    // Chỉ kiểm tra trùng khi đổi khách hoặc chuyến, để vé trùng có từ trước vẫn sửa được các ô khác
    if (
      next.phone !== order.phone ||
      next.routeId !== order.routeId ||
      next.departureDate !== order.departureDate ||
      next.departureTime !== order.departureTime ||
      isDuplicateChecked(next.vehicleType) !== isDuplicateChecked(order.vehicleType)
    ) {
      await this.assertNoDuplicateTrip(next, order.id);
    }

    // Nhân viên không đổi được hoa hồng của vé vào sổ từ các ngày trước: giữ nguyên số cũ
    const nextCommission = isCommissionLocked(order.entryDate, actor.role === UserRole.ADMIN)
      ? order.commission
      : (dto.commission ?? order.commission);
    await this.orderRepository.update(order.id, {
      ...next,
      // null xóa chi tiết cabin khi đổi sang loại hình khác
      cabinLines: nextCabinLines,
      // null xóa chi tiết hàng hóa khi đổi sang loại hình khác
      goods: nextGoods,
      commission: nextCommission,
    });

    // Ghi lịch sử: chỉ những trường thật sự đổi
    const newRoute =
      next.routeId !== order.routeId
        ? await this.routeRepository.findOne({ where: { id: next.routeId } })
        : null;
    const before: Record<string, string | number | null> = {
      ...seatsOf(order),
      customerName: order.customerName,
      phone: order.phone,
      routeName: order.route?.name ?? null,
      departureTime: order.departureTime,
      departureDate: order.departureDate,
      partner: order.partner,
      vehicleType: order.vehicleType,
      cabinLines: describeCabinLines(order.cabinLines),
      goods: describeGoods(order.goods),
      vehicleCount: order.vehicleCount,
      seatCount: order.seatCount,
      pickupPoint: order.pickupPoint,
      dropoffPoint: order.dropoffPoint,
      sellPrice: order.sellPrice,
      costPrice: order.costPrice,
      deposit: order.deposit,
      collectOnDelivery: order.collectOnDelivery,
      commission: order.commission,
      note: order.note,
    };
    const after: Record<string, string | number | null> = {
      ...before,
      ...next,
      cabinLines: describeCabinLines(nextCabinLines),
      goods: describeGoods(nextGoods),
      commission: nextCommission,
      routeName: newRoute ? newRoute.name : before.routeName,
    };

    const changes: OrderChange[] = [];
    for (const { key, label } of TRACKED_FIELDS) {
      const from = before[key] ?? null;
      const to = after[key] ?? null;
      if ((from ?? '') !== (to ?? '')) changes.push({ field: key, label, from, to });
    }
    if (changes.length > 0) {
      await this.record(order.id, 'UPDATE', actor, { changes });
    }
    this.clearReportsAndFilterCache();
    return this.queryService.findOne(order.id, actor);
  }

  /**
   * Hủy vé (khách không đặt nữa): giữ lại đơn nhưng không tính vào doanh thu.
   * Nhân viên được hủy hộ vé của người khác (cùng kiểm tra như xem chi tiết); lịch sử vẫn ghi người hủy.
   */
  async cancel(id: number, actor: JwtPayload, reason?: string) {
    const order = await this.queryService.findEntity(id, actor, true);
    if (order.cancelledAt) {
      throw new BadRequestException('Vé này đã được hủy trước đó.');
    }
    const why = reason?.trim() || null;
    await this.orderRepository.update(order.id, { cancelledAt: new Date(), cancelReason: why });
    await this.record(order.id, 'CANCEL', actor, {
      summary: why ? `Hủy vé: ${why}`.slice(0, 250) : 'Hủy vé (khách không đặt nữa)',
    });
    this.clearReportsAndFilterCache();
    return this.queryService.findOne(order.id, actor);
  }

  async remove(id: number, actor: JwtPayload) {
    const order = await this.queryService.findEntity(id, actor);
    await this.orderRepository.delete(order.id);
    await this.historyRepository.delete({ orderId: order.id });
    this.clearReportsAndFilterCache();
  }

  /** Ghi một dòng lịch sử; lỗi ghi lịch sử không được làm hỏng thao tác chính */
  async record(
    orderId: number,
    action: OrderHistoryAction,
    actor: JwtPayload,
    detail: { summary?: string; changes?: OrderChange[] } = {},
  ) {
    try {
      const user = await this.userRepository.findOne({
        where: { id: actor.sub },
        select: { id: true, fullName: true },
      });
      await this.historyRepository.save(
        this.historyRepository.create({
          orderId,
          action,
          actorId: actor.sub,
          actorName: user?.fullName ?? actor.username ?? '',
          summary: detail.summary ?? null,
          changes: detail.changes ?? null,
        }),
      );
    } catch (err) {
      this.logger.error(`Không ghi được lịch sử đơn #${orderId}: ${(err as Error).message}`);
    }
  }
}

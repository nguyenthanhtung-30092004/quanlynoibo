import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  type JwtPayload,
} from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { UserRole } from '../users/entities/user.entity.js';
import { CancelOrderDto } from './dto/cancel-order.dto.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import {
  ColumnValuesQueryDto,
  KpiQueryDto,
  OrderFilterDto,
  PhoneTripsQueryDto,
  QueryOrdersDto,
} from './dto/query-orders.dto.js';
import { RollbackImportDto } from './dto/rollback-import.dto.js';
import { SendMessageDto } from './dto/send-message.dto.js';
import { UpdateOrderDto } from './dto/update-order.dto.js';
import { MessageChannel } from './messaging/message.types.js';
import { getBusinessDate } from './order-time-lock.js';
import { OrdersService } from './orders.service.js';

/**
 * Mọi route yêu cầu đăng nhập (AuthGuard toàn cục). Việc "Staff chỉ thấy đơn
 * của mình" được thực thi trong OrdersService, không dựa vào client.
 */
@ApiTags('Orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateOrderDto, @CurrentUser() user: JwtPayload) {
    return {
      statusCode: HttpStatus.CREATED,
      message: 'Tạo đơn hàng thành công',
      data: await this.ordersService.create(dto, user),
    };
  }

  @Get()
  async findAll(
    @Query() query: QueryOrdersDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const result = await this.ordersService.findAll(query, user);
    return {
      statusCode: HttpStatus.OK,
      message: 'Lấy danh sách đơn hàng thành công',
      data: result.items,
      total: result.total,
      page: result.page,
      limit: result.limit,
    };
  }

  // Các route cố định phải khai báo trước ':id'

  @Get('kpi')
  async kpi(@Query() query: KpiQueryDto, @CurrentUser() user: JwtPayload) {
    return {
      statusCode: HttpStatus.OK,
      message: 'Lấy báo cáo KPI thành công',
      data: await this.ordersService.kpi(query, user),
    };
  }

  /** Tuyến / đối tác có đơn theo ngày và nhân viên đang lọc, cho các ô lọc ở báo cáo */
  @Get('kpi/filter-options')
  async kpiFilterOptions(@Query() query: KpiQueryDto, @CurrentUser() user: JwtPayload) {
    return {
      statusCode: HttpStatus.OK,
      message: 'Lấy tùy chọn bộ lọc thành công',
      data: await this.ordersService.kpiFilterOptions(query, user),
    };
  }

  /** Lấy danh sách giá trị kèm số đơn cho bộ lọc cột kiểu Excel */
  @Get('column-values')
  async columnValues(
    @Query() query: ColumnValuesQueryDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const { column, q, ...filter } = query;
    return {
      statusCode: HttpStatus.OK,
      message: 'Lấy danh sách giá trị cột thành công',
      data: await this.ordersService.columnValues(column, q, filter, user),
    };
  }

  /** Vé sắp đi của cùng số điện thoại, để báo nhập trùng ngay khi đang gõ số */
  @Get('phone-trips')
  async phoneTrips(@Query() query: PhoneTripsQueryDto) {
    return {
      statusCode: HttpStatus.OK,
      message: 'Lấy vé theo số điện thoại thành công',
      data: await this.ordersService.phoneTrips(query.phone, query.excludeId),
    };
  }

  /** Hoạt động gần đây trên đơn, cho chuông thông báo */
  @Get('activity')
  async activity(@CurrentUser() user: JwtPayload) {
    return {
      statusCode: HttpStatus.OK,
      message: 'Lấy hoạt động gần đây thành công',
      data: await this.ordersService.activity(user),
    };
  }

  /** Công nợ theo đối tác (chỉ Admin) */
  @Get('debts')
  @Roles(UserRole.ADMIN)
  async debts(@Query() query: KpiQueryDto, @CurrentUser() user: JwtPayload) {
    return {
      statusCode: HttpStatus.OK,
      message: 'Lấy công nợ đối tác thành công',
      data: await this.ordersService.debts(query, user),
    };
  }

  @Get('debts/export')
  @Roles(UserRole.ADMIN)
  async exportDebts(@Query() query: KpiQueryDto, @CurrentUser() user: JwtPayload) {
    const buffer = await this.ordersService.exportDebts(query, user);
    return new StreamableFile(buffer, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: `attachment; filename="cong-no-${getBusinessDate()}.xlsx"`,
    });
  }

  /** Chỉ Admin được xuất Excel */
  @Get('export')
  @Roles(UserRole.ADMIN)
  async export(
    @Query() query: OrderFilterDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const buffer = await this.ordersService.exportExcel(query, user);
    return new StreamableFile(buffer, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: `attachment; filename="don-hang-${getBusinessDate()}.xlsx"`,
    });
  }

  /** Danh sách đối tác không có trong danh sách trên các đơn còn hiệu lực (chỉ Admin) */
  @Get('unlisted-partners')
  @Roles(UserRole.ADMIN)
  async unlistedPartners() {
    return {
      statusCode: HttpStatus.OK,
      message: 'Lấy danh sách đối tác không có trong danh sách thành công',
      data: await this.ordersService.unlistedPartners(),
    };
  }

  /** Nhập đơn từ file Excel (chỉ Admin), file gửi dạng multipart trường "file" */
  @Post('import')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }),
  )
  async importExcel(
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @CurrentUser() user: JwtPayload,
  ) {
    if (!file) throw new BadRequestException('Vui lòng chọn file Excel để nhập.');
    return {
      statusCode: HttpStatus.OK,
      message: 'Đã xử lý file Excel',
      data: await this.ordersService.importExcel(file.buffer, user),
    };
  }

  /** Hoàn tác lần nhập Excel vừa rồi: xóa các đơn đó (chỉ Admin) */
  @Post('import/rollback')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  async rollbackImport(
    @Body() dto: RollbackImportDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return {
      statusCode: HttpStatus.OK,
      message: 'Đã hoàn tác lần nhập Excel',
      data: await this.ordersService.rollbackImport(dto.ids, user),
    };
  }

  @Get(':id')
  async findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return {
      statusCode: HttpStatus.OK,
      message: 'Lấy chi tiết đơn hàng thành công',
      data: await this.ordersService.findOne(id, user),
    };
  }

  /** Admin và nhân viên đều sửa được mọi đơn (kể cả đơn của nhân viên khác); lịch sử ghi người sửa */
  @Patch(':id')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOrderDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return {
      statusCode: HttpStatus.OK,
      message: 'Cập nhật đơn hàng thành công',
      data: await this.ordersService.update(id, dto, user),
    };
  }

  /** Hủy vé khi khách không đặt nữa; nhân viên được hủy hộ cả vé của người khác */
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancel(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CancelOrderDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return {
      statusCode: HttpStatus.OK,
      message: 'Đã hủy vé',
      data: await this.ordersService.cancel(id, user, dto.reason),
    };
  }

  /** Chỉ Admin được xóa đơn */
  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  async remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    await this.ordersService.remove(id, user);
    return { statusCode: HttpStatus.OK, message: 'Xóa đơn hàng thành công' };
  }

  /** Lịch sử thao tác của đơn: ai làm gì, lúc nào, đổi những gì */
  @Get(':id/history')
  async history(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtPayload) {
    return {
      statusCode: HttpStatus.OK,
      message: 'Lấy lịch sử đơn hàng thành công',
      data: await this.ordersService.history(id, user),
    };
  }

  /** Tra trạng thái tin đã gửi: 0 chờ báo cáo, 1 thành công, 2 thất bại */
  @Get(':id/message-status')
  async messageStatus(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtPayload) {
    const data = await this.ordersService.messageStatus(id, user);
    return { statusCode: HttpStatus.OK, message: 'Thành công', data };
  }

  /** Gửi tin cho khách. Body { channel: "SMS" | "ZALO" }, bỏ trống thì gửi SMS */
  @Post(':id/send-sms')
  @HttpCode(HttpStatus.OK)
  async sendMessage(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SendMessageDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const channel = dto.channel ?? MessageChannel.SMS;
    const { order, dryRun, channel: usedChannel, fallbackReason } =
      await this.ordersService.sendMessage(id, channel, user);
    const label = usedChannel === MessageChannel.ZALO ? 'Zalo' : 'SMS';
    const fallbackToSms = !!fallbackReason;
    return {
      statusCode: HttpStatus.OK,
      message: dryRun
        ? `Chế độ thử: chưa gửi ${label} thật tới khách (Sandbox hoặc chưa cấu hình nhà cung cấp).`
        : fallbackToSms
          ? `Zalo không gửi được (${fallbackReason}), đã tự gửi SMS cho khách hàng`
          : `Đã gửi tin ${label} cho khách hàng`,
      data: order,
      dryRun,
      fallbackToSms,
    };
  }
}

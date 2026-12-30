import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ERROR_CODES,
  cancelBookingSchema,
  createBookingSchema,
  uuidSchema,
} from '@cliniflow/contracts';
import { parseOrThrow } from '../common/validate.js';
import { ApiException } from '../common/api-error.js';
import { SessionGuard, type AuthedRequest } from '../auth/auth.service.js';
import { BookingsService } from './bookings.service.js';

@Controller('api/v1/me/bookings')
@UseGuards(SessionGuard)
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post()
  async create(
    @Req() req: AuthedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idemKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const input = parseOrThrow(createBookingSchema, body);
    const result = await this.bookings.createBooking(
      req.auth!,
      input,
      idemKey ?? '',
    );
    res.status(result.status);
    return result.body;
  }

  @Get()
  async list(@Req() req: AuthedRequest) {
    const items = await this.bookings.listMyBookings(req.auth!);
    return { items };
  }

  @Get(':id')
  async getOne(@Req() req: AuthedRequest, @Param('id') id: string) {
    if (!uuidSchema.safeParse(id).success) {
      throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
    }
    return this.bookings.getMyBooking(req.auth!, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancel(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') idemKey: string | undefined,
  ) {
    if (!uuidSchema.safeParse(id).success) {
      throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
    }
    const input = parseOrThrow(cancelBookingSchema, body);
    return this.bookings.cancelBooking(req.auth!, id, input, idemKey);
  }
}

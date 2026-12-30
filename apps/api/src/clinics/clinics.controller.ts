import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ERROR_CODES,
  createShiftSchema,
  uuidSchema,
} from '@cliniflow/contracts';
import { parseOrThrow } from '../common/validate.js';
import { ApiException } from '../common/api-error.js';
import { SessionGuard, type AuthedRequest } from '../auth/auth.service.js';
import { ClinicsService } from './clinics.service.js';

@Controller('api/v1/clinics/:clinicId')
@UseGuards(SessionGuard)
export class ClinicsController {
  constructor(private readonly clinics: ClinicsService) {}

  @Get('overview')
  async overview(
    @Req() req: AuthedRequest,
    @Param('clinicId') clinicId: string,
  ) {
    if (!uuidSchema.safeParse(clinicId).success) {
      throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
    }
    return this.clinics.getOverview(req.auth!, clinicId);
  }

  @Get('patients/:patientId')
  async getPatient(
    @Req() req: AuthedRequest,
    @Param('clinicId') clinicId: string,
    @Param('patientId') patientId: string,
  ) {
    if (
      !uuidSchema.safeParse(clinicId).success ||
      !uuidSchema.safeParse(patientId).success
    ) {
      throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
    }
    return this.clinics.getPatientById(req.auth!, clinicId, patientId);
  }

  @Post('shifts')
  @HttpCode(HttpStatus.CREATED)
  async createShift(
    @Req() req: AuthedRequest,
    @Param('clinicId') clinicId: string,
    @Body() body: unknown,
  ) {
    if (!uuidSchema.safeParse(clinicId).success) {
      throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
    }
    const input = parseOrThrow(createShiftSchema, body);
    return this.clinics.createShift(req.auth!, clinicId, input);
  }
}

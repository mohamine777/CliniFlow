import { Controller, Get, HttpStatus, Param, Query } from '@nestjs/common';
import {
  ERROR_CODES,
  directoryQuerySchema,
  slotsQuerySchema,
  uuidSchema,
} from '@cliniflow/contracts';
import { parseOrThrow } from '../common/validate.js';
import { ApiException } from '../common/api-error.js';
import { DirectoryService } from './directory.service.js';

@Controller('api/v1')
export class DirectoryController {
  constructor(private readonly directory: DirectoryService) {}

  @Get('directory')
  async search(@Query() query: Record<string, unknown>) {
    const parsed = parseOrThrow(directoryQuerySchema, query);
    return this.directory.search(parsed);
  }

  @Get('affiliations/:id/slots')
  async getSlots(
    @Param('id') id: string,
    @Query() query: Record<string, unknown>,
  ) {
    if (!uuidSchema.safeParse(id).success) {
      throw new ApiException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND);
    }
    const parsed = parseOrThrow(slotsQuerySchema, query);
    return this.directory.getAffiliationSlots(id, parsed.date);
  }
}

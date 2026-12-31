import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { loginSchema } from '@cliniflow/contracts';
import { parseOrThrow } from '../common/validate.js';
import { getEnv } from '../env.js';
import {
  AuthService,
  SessionGuard,
  type AuthedRequest,
} from './auth.service.js';

@Controller('api/v1/sessions')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async login(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const input = parseOrThrow(loginSchema, body);
    const env = getEnv();
    const { rawToken, session } = await this.auth.login(
      input.identifier,
      input.password,
    );

    res.cookie(env.SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      path: '/',
      maxAge: env.SESSION_TTL_HOURS * 60 * 60 * 1000,
    });

    return {
      user: {
        id: session.userId,
        identifier: session.identifier,
        displayName: session.displayName,
        preferredLocale: session.preferredLocale,
      },
      isOperator: session.isOperator,
      memberships: session.memberships,
      csrfToken: session.csrfToken,
    };
  }

  @Get('current')
  @UseGuards(SessionGuard)
  getCurrent(@Req() req: AuthedRequest) {
    const session = req.auth!;
    return {
      user: {
        id: session.userId,
        identifier: session.identifier,
        displayName: session.displayName,
        preferredLocale: session.preferredLocale,
      },
      isOperator: session.isOperator,
      memberships: session.memberships,
      csrfToken: session.csrfToken,
    };
  }

  @Delete('current')
  @HttpCode(HttpStatus.OK)
  @UseGuards(SessionGuard)
  async logout(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const env = getEnv();
    await this.auth.revokeSession(req.auth!);
    res.clearCookie(env.SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      path: '/',
    });
    return { ok: true };
  }
}

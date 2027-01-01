import {
  Body,
  Header,
  Ip,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import {
  loginSchema,
  otpRequestSchema,
  passwordResetSchema,
  registerPatientSchema,
  updateProfileSchema,
} from '@cliniflow/contracts';
import { parseOrThrow } from '../common/validate.js';
import { getEnv } from '../env.js';
import { ApiException } from '../common/api-error.js';
import { LOGIN_WINDOW_SECONDS } from './login-throttle.js';
import {
  AuthService,
  SessionGuard,
  type AuthSession,
  type AuthedRequest,
} from './auth.service.js';

function toSessionPayload(session: AuthSession) {
  return {
    user: {
      id: session.userId,
      identifier: session.identifier,
      displayName: session.displayName,
      preferredLocale: session.preferredLocale,
      preferredWilaya: session.preferredWilaya,
    },
    isOperator: session.isOperator,
    memberships: session.memberships,
    csrfToken: session.csrfToken,
  };
}

@Controller('api/v1/sessions')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control','no-store')
  async login(
    @Body() body: unknown,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const input = parseOrThrow(loginSchema, body);
    const env = getEnv();
    const { rawToken, session } = await this.auth.login(
      input.identifier,
      input.password,
      ip || 'unknown',
    ).catch((error: unknown) => {
      if (error instanceof ApiException && error.getStatus() === HttpStatus.TOO_MANY_REQUESTS)
        res.setHeader('Retry-After',String(LOGIN_WINDOW_SECONDS));
      throw error;
    });

    res.cookie(env.SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      path: '/',
      maxAge: env.SESSION_TTL_HOURS * 3600000,
    });

    return toSessionPayload(session);
  }

  @Post('otp')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  sendCode(@Body() raw: unknown, @Ip() ip: string) {
    const input = parseOrThrow(otpRequestSchema, raw);
    return this.auth.requestCode(
      input.contact,
      input.purpose,
      input.locale,
      ip,
    );
  }

  @Post('verify-email/send')
  @HttpCode(202)
  @Header('Cache-Control','no-store')
  @UseGuards(SessionGuard)
  sendVerification(@Req() req:AuthedRequest,@Body() raw:unknown,@Ip() ip:string){
    const input=parseOrThrow(z.object({locale:z.enum(['ar','fr','en'])}).strict(),raw);
    return this.auth.requestEmailVerification(req.auth!,input.locale,ip);
  }

  @Post('verify-email')
  @HttpCode(200)
  @Header('Cache-Control','no-store')
  @UseGuards(SessionGuard)
  verifyEmail(@Req() req:AuthedRequest,@Body() raw:unknown){
    const input=parseOrThrow(z.object({code:z.string().regex(/^\d{6}$/),password:z.string().min(12).max(128)}).strict(),raw);
    return this.auth.verifyEmail(req.auth!,input.code,input.password);
  }

  @Post('reset-password')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  reset(@Body() raw: unknown) {
    const input = parseOrThrow(passwordResetSchema, raw);
    return this.auth.resetPassword(input.contact, input.code, input.password);
  }

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const input = parseOrThrow(registerPatientSchema, body);
    const env = getEnv();
    const { rawToken, session } = await this.auth.registerPatient(input);

    res.cookie(env.SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      path: '/',
      maxAge: env.SESSION_TTL_HOURS * 3600000,
    });

    return toSessionPayload(session);
  }

  @Get('current')
  @UseGuards(SessionGuard)
  getCurrent(@Req() req: AuthedRequest) {
    return toSessionPayload(req.auth!);
  }

  @Patch('current')
  @HttpCode(HttpStatus.OK)
  @UseGuards(SessionGuard)
  async updateProfile(@Req() req: AuthedRequest, @Body() body: unknown) {
    const input = parseOrThrow(updateProfileSchema, body);
    const session = await this.auth.updateProfile(req.auth!, input);
    return toSessionPayload(session);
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

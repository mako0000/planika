import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import { CurrentAuth, Public, type AuthContext } from './auth.decorators.js';
import {
  requestEmailCodeSchema,
  telegramLoginSchema,
  verifyEmailCodeSchema,
  type TelegramLogin,
  type VerifyEmailCode,
} from './auth.schemas.js';

@Controller()
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Post('auth/email/request')
  @HttpCode(200)
  requestEmailCode(@Body({ schema: requestEmailCodeSchema }) body: { email: string }) {
    return this.auth.requestEmailCode(body.email);
  }

  @Public()
  @Post('auth/email/verify')
  @HttpCode(200)
  verifyEmailCode(@Body({ schema: verifyEmailCodeSchema }) body: VerifyEmailCode) {
    return this.auth.verifyEmailCode(body);
  }

  @Public()
  @Post('auth/telegram')
  @HttpCode(200)
  loginWithTelegram(@Body({ schema: telegramLoginSchema }) body: TelegramLogin) {
    return this.auth.loginWithTelegram(body);
  }

  /** Текущий пользователь и его роли — по ним фронтенд выбирает интерфейс (Q35). */
  @Get('me')
  async me(@CurrentAuth() auth: AuthContext) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: {
        id: true,
        displayName: true,
        contactEmail: true,
        authIdentities: { select: { provider: true } },
      },
    });
    return {
      id: user.id,
      displayName: user.displayName,
      contactEmail: user.contactEmail,
      loginMethods: user.authIdentities.map((i) => i.provider),
      staffRole: auth.staffRole,
      contractorIds: auth.contractorIds,
    };
  }
}

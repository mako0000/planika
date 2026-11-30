import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthProvider } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { readConfig } from '../config.js';
import type { Acquisition, TelegramLogin, VerifyEmailCode } from './auth.schemas.js';
import { verifyTelegramInitData } from './telegram.js';
import { issueAccessToken } from './tokens.js';

const CODE_TTL_MS = 10 * 60 * 1000;
const CODE_RESEND_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
/** Версия текстов политики и условий, с которыми соглашается пользователь. */
const LEGAL_DOCS_VERSION = '2026-11-draft';

export interface LoginResult {
  accessToken: string;
  isNewUser: boolean;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly config = readConfig();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Создаёт одноразовый код входа. Почтового провайдера в MVP пока нет:
   * вне production код пишется в лог и возвращается в ответе (devCode).
   */
  async requestEmailCode(email: string): Promise<{ sent: true; devCode?: string }> {
    const last = await this.prisma.authCode.findFirst({
      where: { email },
      orderBy: { createdAt: 'desc' },
    });
    if (last && Date.now() - last.createdAt.getTime() < CODE_RESEND_MS) {
      throw new HttpException('Код уже отправлен, повторите через минуту', HttpStatus.TOO_MANY_REQUESTS);
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.prisma.authCode.create({
      data: { email, codeHash: this.hashCode(code), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
    });

    if (this.config.isProduction) {
      // TODO(R1): отправка письма через почтовый сервис.
      return { sent: true };
    }
    this.logger.log(`Код входа для ${email}: ${code}`);
    return { sent: true, devCode: code };
  }

  async verifyEmailCode(input: VerifyEmailCode): Promise<LoginResult> {
    const authCode = await this.prisma.authCode.findFirst({
      where: { email: input.email, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!authCode || authCode.attempts >= MAX_ATTEMPTS) {
      throw new UnauthorizedException('Код недействителен, запросите новый');
    }
    const ok = timingSafeEqual(Buffer.from(authCode.codeHash), Buffer.from(this.hashCode(input.code)));
    if (!ok) {
      await this.prisma.authCode.update({ where: { id: authCode.id }, data: { attempts: { increment: 1 } } });
      throw new UnauthorizedException('Неверный код');
    }
    // Новому пользователю нужно согласие. Проверяем до погашения кода,
    // чтобы после галочки можно было повторить вход с тем же кодом.
    if (input.acceptTerms !== true && !(await this.identityExists('email', input.email))) {
      throw this.termsRequired();
    }
    await this.prisma.authCode.update({ where: { id: authCode.id }, data: { consumedAt: new Date() } });

    return this.loginOrRegister('email', input.email, {
      acceptTerms: input.acceptTerms,
      acquisition: input.acquisition,
      contactEmail: input.email,
    });
  }

  async loginWithTelegram(input: TelegramLogin): Promise<LoginResult> {
    if (!this.config.telegramBotToken) {
      throw new ServiceUnavailableException('Вход через Telegram не настроен');
    }
    const verified = verifyTelegramInitData(input.initData, this.config.telegramBotToken);
    if (!verified) throw new UnauthorizedException('Не удалось проверить данные Telegram');

    const { user, startParam } = verified;
    const displayName = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username || null;
    return this.loginOrRegister('telegram', String(user.id), {
      acceptTerms: input.acceptTerms,
      acquisition: { ...input.acquisition, telegramStartParam: startParam ?? undefined },
      displayName,
    });
  }

  private async loginOrRegister(
    provider: AuthProvider,
    subject: string,
    opts: {
      acceptTerms?: boolean;
      acquisition?: Acquisition & { telegramStartParam?: string };
      contactEmail?: string;
      displayName?: string | null;
    },
  ): Promise<LoginResult> {
    const identity = await this.prisma.authIdentity.findUnique({
      where: { provider_providerSubject: { provider, providerSubject: subject } },
      include: { user: { select: { deletedAt: true } } },
    });
    if (identity) {
      if (identity.user.deletedAt) throw new UnauthorizedException('Аккаунт удалён');
      return { accessToken: await issueAccessToken(identity.userId, this.config.jwtSecret), isNewUser: false };
    }

    if (opts.acceptTerms !== true) throw this.termsRequired();

    const user = await this.prisma.user.create({
      data: {
        displayName: opts.displayName ?? null,
        contactEmail: opts.contactEmail ?? null,
        authIdentities: { create: { provider, providerSubject: subject, verifiedAt: new Date() } },
        consents: {
          create: [
            { kind: 'privacy_policy', docVersion: LEGAL_DOCS_VERSION },
            { kind: 'terms', docVersion: LEGAL_DOCS_VERSION },
          ],
        },
        acquisitionSource: { create: { ...opts.acquisition } },
      },
    });
    return { accessToken: await issueAccessToken(user.id, this.config.jwtSecret), isNewUser: true };
  }

  private async identityExists(provider: AuthProvider, subject: string): Promise<boolean> {
    const identity = await this.prisma.authIdentity.findUnique({
      where: { provider_providerSubject: { provider, providerSubject: subject } },
      select: { id: true },
    });
    return identity !== null;
  }

  private termsRequired(): BadRequestException {
    return new BadRequestException({
      code: 'TERMS_REQUIRED',
      message: 'Для регистрации нужно согласие с политикой обработки персональных данных и условиями',
    });
  }

  private hashCode(code: string): string {
    return createHash('sha256').update(`${code}:${this.config.jwtSecret}`).digest('hex');
  }
}

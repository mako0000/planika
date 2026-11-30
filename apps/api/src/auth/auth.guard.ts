import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { StaffRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { readConfig } from '../config.js';
import { AuthContext, IS_PUBLIC, STAFF_ROLES } from './auth.decorators.js';
import { verifyAccessToken } from './tokens.js';

/**
 * Глобальный guard: всё закрыто, кроме @Public().
 * Права проверяются на сервере (ТЗ §16); фронтенд только прячет кнопки.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly jwtSecret = readConfig().jwtSecret;

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    const userId = token ? await verifyAccessToken(token, this.jwtSecret) : null;
    if (!userId) throw new UnauthorizedException('Требуется вход');

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        deletedAt: true,
        staff: { select: { role: true, revokedAt: true } },
        contractorMemberships: {
          where: { disabledAt: null, contractor: { status: 'approved' } },
          select: { contractorId: true },
        },
      },
    });
    if (!user || user.deletedAt) throw new UnauthorizedException('Требуется вход');

    const auth: AuthContext = {
      userId,
      staffRole: user.staff && !user.staff.revokedAt ? user.staff.role : null,
      contractorIds: user.contractorMemberships.map((m) => m.contractorId),
    };
    req.auth = auth;

    const allowed = this.reflector.getAllAndOverride<StaffRole[] | undefined>(STAFF_ROLES, targets);
    if (allowed && (!auth.staffRole || !allowed.includes(auth.staffRole))) {
      throw new ForbiddenException('Недостаточно прав');
    }
    return true;
  }
}

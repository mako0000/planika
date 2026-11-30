import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthContext } from '../auth/auth.decorators.js';

const propertySelect = {
  id: true,
  title: true,
  address: true,
  regionCode: true,
  kind: true,
  clientUserId: true,
  createdAt: true,
} satisfies Prisma.PropertySelect;

@Injectable()
export class PropertiesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Объекты, которые пользователь ведёт сам или к которым приглашён (Q24). */
  listForUser(userId: string) {
    return this.prisma.property.findMany({
      where: { deletedAt: null, OR: [{ clientUserId: userId }, this.activeMemberWhere(userId)] },
      orderBy: { createdAt: 'desc' },
      select: propertySelect,
    });
  }

  create(userId: string, data: { address: string; title?: string }) {
    return this.prisma.property.create({
      data: { clientUserId: userId, address: data.address, title: data.title ?? null },
      select: propertySelect,
    });
  }

  /**
   * Объект доступен клиенту, действующему участнику и персоналу.
   * Чужой объект — 404, а не 403, чтобы не раскрывать, что он существует.
   * Исполнители объект целиком не видят — только документы своего заказа (Q30).
   */
  async getForUser(auth: AuthContext, id: string) {
    const where: Prisma.PropertyWhereInput = auth.staffRole
      ? { id, deletedAt: null }
      : { id, deletedAt: null, OR: [{ clientUserId: auth.userId }, this.activeMemberWhere(auth.userId)] };
    const property = await this.prisma.property.findFirst({
      where,
      select: {
        ...propertySelect,
        members: { where: { userId: auth.userId, revokedAt: null }, select: { role: true } },
      },
    });
    if (!property) throw new NotFoundException('Объект не найден');
    const { members, ...rest } = property;
    // Как пользователь связан с объектом — по этому фронтенд показывает или прячет действия.
    const access =
      property.clientUserId === auth.userId ? 'client' : (members[0]?.role ?? (auth.staffRole ? 'staff' : 'viewer'));
    return { ...rest, access, canEdit: access !== 'viewer' };
  }

  /**
   * Проверка доступа к объекту (Q24): смотреть могут клиент, участники и персонал;
   * менять — клиент, редакторы и персонал. Нет доступа на просмотр — 404, на изменение — 403.
   */
  async assertAccess(auth: AuthContext, propertyId: string, mode: 'view' | 'edit'): Promise<void> {
    const property = await this.prisma.property.findFirst({
      where: { id: propertyId, deletedAt: null },
      select: {
        clientUserId: true,
        members: {
          where: { userId: auth.userId, revokedAt: null, acceptedAt: { not: null } },
          select: { role: true },
        },
      },
    });
    if (!property) throw new NotFoundException('Объект не найден');
    if (auth.staffRole || property.clientUserId === auth.userId) return;

    const role = property.members[0]?.role;
    if (!role) throw new NotFoundException('Объект не найден');
    if (mode === 'edit' && role !== 'editor') {
      throw new ForbiddenException('У вас доступ только на просмотр');
    }
  }

  private activeMemberWhere(userId: string): Prisma.PropertyWhereInput {
    return { members: { some: { userId, revokedAt: null, acceptedAt: { not: null } } } };
  }
}

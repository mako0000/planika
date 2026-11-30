import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { StaffOnly } from '../auth/auth.decorators.js';

/** Начало CRM (ТЗ §13): клиенты и объекты. Доступно только персоналу. */
@StaffOnly()
@Controller('admin')
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('clients')
  async clients() {
    const users = await this.prisma.user.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        displayName: true,
        contactEmail: true,
        createdAt: true,
        staff: { select: { role: true } },
        authIdentities: { select: { provider: true } },
        acquisitionSource: { select: { utmSource: true, promoCode: true, telegramStartParam: true } },
        _count: { select: { properties: true } },
      },
    });
    return users.map((u) => ({
      id: u.id,
      displayName: u.displayName,
      contactEmail: u.contactEmail,
      createdAt: u.createdAt,
      staffRole: u.staff?.role ?? null,
      loginMethods: u.authIdentities.map((i) => i.provider),
      acquisition: u.acquisitionSource,
      propertiesCount: u._count.properties,
    }));
  }

  @Get('properties')
  properties() {
    return this.prisma.property.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        title: true,
        address: true,
        createdAt: true,
        client: { select: { id: true, displayName: true, contactEmail: true } },
      },
    });
  }
}

import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Public } from '../auth/auth.decorators.js';

/** Каталог услуг доступен без анкеты и без входа (ТЗ §8). */
@Controller('services')
export class CatalogController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  list() {
    return this.prisma.service.findMany({
      where: { isActive: true },
      orderBy: { position: 'asc' },
      select: {
        id: true,
        code: true,
        title: true,
        description: true,
        performerTitle: true,
        priceFrom: true,
        typicalDurationDays: true,
      },
    });
  }
}

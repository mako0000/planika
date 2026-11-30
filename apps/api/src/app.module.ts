import { Module } from '@nestjs/common';
import { AdminController } from './admin/admin.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogController } from './catalog/catalog.controller.js';
import { HealthController } from './health/health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PropertiesModule } from './properties/properties.module.js';

@Module({
  imports: [PrismaModule, AuthModule, PropertiesModule],
  controllers: [HealthController, CatalogController, AdminController],
})
export class AppModule {}

import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { readConfig } from './config.js';

/** Общая настройка приложения — и для main.ts, и для e2e-тестов. */
export function setupApp(app: INestApplication): void {
  const config = readConfig();
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableCors({ origin: config.corsOrigins, credentials: false });
  app.enableShutdownHooks();
}

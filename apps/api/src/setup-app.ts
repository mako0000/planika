import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { readConfig } from './config.js';

/** localhost и адреса частных сетей: чтобы открывать dev-сборку с телефона в той же сети. */
export function isLocalNetworkOrigin(origin: string): boolean {
  let host: string;
  try {
    host = new URL(origin).hostname;
  } catch {
    return false;
  }
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.local') ||
    /^192\.168\.\d+\.\d+$/.test(host) ||
    /^10\.\d+\.\d+\.\d+$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host)
  );
}

/** Общая настройка приложения — и для main.ts, и для e2e-тестов. */
export function setupApp(app: INestApplication): void {
  const config = readConfig();
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableCors({
    // В production — только явный список CORS_ORIGINS.
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      const allowed =
        !origin ||
        config.corsOrigins.includes(origin) ||
        (!config.isProduction && isLocalNetworkOrigin(origin));
      callback(null, allowed);
    },
    credentials: false,
  });
  app.enableShutdownHooks();
}

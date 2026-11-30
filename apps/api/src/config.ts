/** Загружает apps/api/.env, если он есть. Переменные окружения имеют приоритет. */
export function loadEnv(): void {
  try {
    process.loadEnvFile(new URL('../.env', import.meta.url));
  } catch {
    // .env необязателен
  }
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

export interface AppConfig {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  corsOrigins: string[];
  telegramBotToken: string | null;
  isProduction: boolean;
}

export function readConfig(): AppConfig {
  const jwtSecret = required('JWT_SECRET');
  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction && jwtSecret.length < 32) {
    throw new Error('JWT_SECRET должен быть не короче 32 символов');
  }
  return {
    port: Number(process.env.PORT ?? 4000),
    databaseUrl: required('DATABASE_URL'),
    jwtSecret,
    corsOrigins: (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || null,
    isProduction,
  };
}

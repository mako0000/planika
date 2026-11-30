import { defineConfig } from 'prisma/config';

try {
  process.loadEnvFile();
} catch {
  // .env необязателен: переменные могут прийти из окружения
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // prisma generate не ходит в БД, поэтому без DATABASE_URL работает;
    // migrate/seed без него упадут с понятной ошибкой подключения.
    url: process.env.DATABASE_URL ?? '',
  },
});

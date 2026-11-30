import { execSync } from 'node:child_process';
import { loadEnv } from '../src/config.js';

/** Применяет миграции и сид к тестовой БД перед прогоном. */
export default function setup(): void {
  loadEnv();
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return; // понятную ошибку выдаст setup-env.ts
  const env = { ...process.env, DATABASE_URL: url };
  execSync('prisma migrate deploy', { env, stdio: 'inherit' });
  execSync('prisma db seed', { env, stdio: 'inherit' });
}

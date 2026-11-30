import { loadEnv } from '../src/config.js';

// e2e-тесты работают в отдельной БД, чтобы не засорять базу для разработки.
loadEnv();
if (!process.env.TEST_DATABASE_URL) {
  throw new Error('Для e2e-тестов задайте TEST_DATABASE_URL (см. README: pnpm db:test:up)');
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

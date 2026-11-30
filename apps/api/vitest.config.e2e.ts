import { defineConfig } from 'vitest/config';

// e2e-тесты ходят в отдельную настоящую БД из TEST_DATABASE_URL (`pnpm db:test:up`).
// Данные не чистятся: каждый тест создаёт пользователей с уникальными email.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup-env.ts'],
    fileParallelism: false,
  },
});

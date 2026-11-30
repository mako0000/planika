# ПЛАНИКА

Платформа самостоятельного согласования перепланировок. Термины — [GLOSSARY.md](GLOSSARY.md), архитектурные решения — [docs/adr/](docs/adr/).

## Структура

| Путь | Что это | Порт |
|---|---|---|
| `apps/api` | API на NestJS 12 + Prisma 7 + PostgreSQL. Единый для всех платформ | 4000 |
| `apps/web` | Приложение клиента и исполнителя (Next.js 16, mobile-first): PWA и Telegram Mini App | 3000 |
| `apps/admin` | Панель управления для персонала (Next.js 16, десктоп) | 3001 |

Схема БД — `apps/api/prisma/schema.prisma`, миграции — `apps/api/prisma/migrations/`.

## Локальный запуск

Нужны Node.js 22+ и pnpm. Docker не нужен: локальную PostgreSQL поднимает `prisma dev`.

```sh
pnpm install

# 1. База данных (печатает адрес подключения)
pnpm db:up

# 2. Настройки API
cp .env.example apps/api/.env
#    вставьте в DATABASE_URL адрес из шага 1, задайте JWT_SECRET (openssl rand -hex 32)

# 3. Схема и базовые данные (регионы, сценарии, каталог услуг, ПЛАНИКА-исполнитель, Владелец платформы)
pnpm db:migrate
pnpm db:seed

# 4. Всё сразу: API, клиентское приложение, админка
pnpm dev
```

- Клиент: http://localhost:3000 — вход по email-коду.
- Админка: http://localhost:3001 — вход под `owner@planika.test` (или `SEED_OWNER_EMAIL`).

Почтового сервиса пока нет: вне production код входа пишется в лог API и показывается на экране входа.

### Telegram Mini App

Задайте `TELEGRAM_BOT_TOKEN` в `apps/api/.env`, у бота в BotFather укажите URL клиентского приложения (нужен HTTPS, например через туннель). Внутри Telegram вход происходит автоматически по `initData`.

## Тесты

```sh
pnpm test                 # модульные тесты

pnpm db:test:up           # отдельная тестовая БД, адрес → TEST_DATABASE_URL в apps/api/.env
pnpm test:e2e             # e2e-тесты API: миграции и сид применяются к тестовой БД автоматически
```

Сбросить локальную БД для разработки: `pnpm --filter @planika/api exec prisma migrate reset`, затем `pnpm db:seed`.

## Что уже работает

- Вход по email-коду и через Telegram Mini App; согласие с условиями при регистрации; фиксация источника привлечения (UTM, промокод, `start_param`).
- Серверная проверка прав: всё закрыто по умолчанию, `@Public()` и `@StaffOnly()` — явные исключения.
- Объекты клиента: создание и список; чужой объект недоступен (404).
- Каталог услуг из ТЗ §8.
- Админка: списки клиентов и объектов.

Дальше по плану ТЗ §20: анкета → алгоритмы и маршрут → документы → заказы.

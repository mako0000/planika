import { createHmac, timingSafeEqual } from 'node:crypto';

export interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

export interface VerifiedInitData {
  user: TelegramUser;
  startParam: string | null;
}

const MAX_AGE_SECONDS = 24 * 60 * 60;

/**
 * Проверяет initData из Telegram Mini App
 * (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app).
 * Возвращает null, если подпись не сходится, данные устарели или в них нет пользователя.
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): VerifiedInitData | null {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secretKey = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = createHmac('sha256', secretKey).update(dataCheckString).digest();
  const actual = Buffer.from(hash, 'hex');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  const authDate = Number(params.get('auth_date'));
  if (!Number.isFinite(authDate) || nowSeconds - authDate > MAX_AGE_SECONDS) return null;

  const rawUser = params.get('user');
  if (!rawUser) return null;
  let user: TelegramUser;
  try {
    user = JSON.parse(rawUser);
  } catch {
    return null;
  }
  if (typeof user?.id !== 'number') return null;

  return { user, startParam: params.get('start_param') };
}

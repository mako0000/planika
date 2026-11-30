import { createHmac } from 'node:crypto';
import { verifyTelegramInitData } from './telegram.js';

const BOT_TOKEN = '123456:TEST-TOKEN';
const NOW = 1_800_000_000;

function sign(fields: Record<string, string>, token = BOT_TOKEN): string {
  const dataCheckString = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = createHmac('sha256', secret).update(dataCheckString).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

const fields = {
  auth_date: String(NOW - 60),
  query_id: 'AAH',
  user: JSON.stringify({ id: 42, first_name: 'Анна' }),
  start_param: 'promo_spring',
};

describe('verifyTelegramInitData', () => {
  it('принимает корректно подписанные данные', () => {
    const result = verifyTelegramInitData(sign(fields), BOT_TOKEN, NOW);
    expect(result).toEqual({ user: { id: 42, first_name: 'Анна' }, startParam: 'promo_spring' });
  });

  it('отклоняет подпись другим токеном', () => {
    expect(verifyTelegramInitData(sign(fields, '999:OTHER'), BOT_TOKEN, NOW)).toBeNull();
  });

  it('отклоняет подменённые поля', () => {
    const tampered = sign(fields).replace('42', '43');
    expect(verifyTelegramInitData(tampered, BOT_TOKEN, NOW)).toBeNull();
  });

  it('отклоняет устаревшие данные', () => {
    const old = sign({ ...fields, auth_date: String(NOW - 2 * 24 * 60 * 60) });
    expect(verifyTelegramInitData(old, BOT_TOKEN, NOW)).toBeNull();
  });

  it('отклоняет данные без hash', () => {
    expect(verifyTelegramInitData('auth_date=1&user=%7B%7D', BOT_TOKEN, NOW)).toBeNull();
  });
});

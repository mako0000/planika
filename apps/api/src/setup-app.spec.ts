import { isLocalNetworkOrigin } from './setup-app.js';

describe('isLocalNetworkOrigin', () => {
  it.each([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://192.168.0.223:3000',
    'http://10.1.2.3:3001',
    'http://172.16.0.5:3000',
    'http://172.31.255.1:3000',
    'http://my-mac.local:3000',
  ])('разрешает %s', (origin) => {
    expect(isLocalNetworkOrigin(origin)).toBe(true);
  });

  it.each([
    'https://planika.ru',
    'http://172.32.0.1:3000',
    'http://192.168.0.1.evil.com',
    'http://8.8.8.8',
    'not a url',
  ])('отклоняет %s', (origin) => {
    expect(isLocalNetworkOrigin(origin)).toBe(false);
  });
});

interface TelegramWebApp {
  initData: string;
  ready(): void;
  expand(): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

/** initData, если приложение открыто как Telegram Mini App; иначе null. */
export function telegramInitData(): string | null {
  const webApp = window.Telegram?.WebApp;
  if (!webApp?.initData) return null;
  webApp.ready();
  webApp.expand();
  return webApp.initData;
}

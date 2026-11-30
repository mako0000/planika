import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import './globals.css';

export const metadata: Metadata = {
  title: 'ПЛАНИКА — перепланировка без паники',
  description: 'Пошаговое самостоятельное согласование перепланировки',
};

export const viewport: Viewport = {
  themeColor: '#112037',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    // SDK Telegram до гидратации пишет CSS-переменные в style у <html> — это ожидаемо.
    <html lang="ru" suppressHydrationWarning>
      <body>
        {/* SDK Telegram Mini App: вне Telegram просто ничего не делает. */}
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
        {children}
      </body>
    </html>
  );
}

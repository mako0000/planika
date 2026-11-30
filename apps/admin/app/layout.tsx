import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ПЛАНИКА — управление',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}

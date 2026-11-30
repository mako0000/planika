import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ПЛАНИКА',
    short_name: 'ПЛАНИКА',
    description: 'Перепланировка без паники',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#112037',
    lang: 'ru',
    icons: [{ src: '/favicon.ico', sizes: 'any', type: 'image/x-icon' }],
  };
}

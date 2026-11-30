const KEY = 'planika.acquisition';

export interface Acquisition {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  promoCode?: string;
  referrerUrl?: string;
}

/**
 * Запоминает источник привлечения с первого захода (Q45), чтобы передать его при регистрации.
 * Первый источник не перезаписывается.
 */
export function captureAcquisition(): void {
  if (sessionStorage.getItem(KEY)) return;
  const q = new URLSearchParams(window.location.search);
  const data: Acquisition = {
    utmSource: q.get('utm_source') ?? undefined,
    utmMedium: q.get('utm_medium') ?? undefined,
    utmCampaign: q.get('utm_campaign') ?? undefined,
    utmContent: q.get('utm_content') ?? undefined,
    promoCode: q.get('promo') ?? undefined,
    referrerUrl: document.referrer || undefined,
  };
  sessionStorage.setItem(KEY, JSON.stringify(data));
}

export function readAcquisition(): Acquisition | undefined {
  const raw = sessionStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as Acquisition) : undefined;
}

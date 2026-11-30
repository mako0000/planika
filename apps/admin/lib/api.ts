// API на том же хосте, с которого открыта страница: так приложение работает и с localhost,
// и с другого устройства в локальной сети. NEXT_PUBLIC_API_URL переопределяет адрес.
const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window === 'undefined' ? 'http://localhost:4000' : `${window.location.protocol}//${window.location.hostname}:4000`);
const TOKEN_KEY = 'planika.admin.accessToken';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: { code?: string; message?: string | string[] } | null,
  ) {
    const msg = body?.message;
    super(Array.isArray(msg) ? msg.join('; ') : (msg ?? `Ошибка ${status}`));
  }
}

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(`${API_URL}${path}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: {
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) tokenStore.clear();
    throw new ApiError(res.status, body);
  }
  return body as T;
}

export interface Me {
  id: string;
  displayName: string | null;
  contactEmail: string | null;
  loginMethods: string[];
  staffRole: 'admin' | 'platform_owner' | null;
  contractorIds: string[];
}

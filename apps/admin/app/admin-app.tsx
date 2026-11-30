'use client';

import { use, useEffect, useState, type FormEvent } from 'react';
import { browser } from 'react-dom';
import { api, ApiError, tokenStore, type Me } from '@/lib/api';

interface ClientRow {
  id: string;
  displayName: string | null;
  contactEmail: string | null;
  createdAt: string;
  staffRole: string | null;
  loginMethods: string[];
  acquisition: { utmSource: string | null; promoCode: string | null; telegramStartParam: string | null } | null;
  propertiesCount: number;
}

interface PropertyRow {
  id: string;
  title: string | null;
  address: string;
  createdAt: string;
  client: { displayName: string | null; contactEmail: string | null };
}

const ROLE_LABEL: Record<string, string> = { admin: 'Администратор', platform_owner: 'Владелец платформы' };
const date = (iso: string) => new Date(iso).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

export default function AdminApp() {
  use(browser('Токен доступа хранится в localStorage.'));
  const [token, setToken] = useState(() => tokenStore.get());

  if (!token) {
    return (
      <Login
        onLoggedIn={(t) => {
          tokenStore.set(t);
          setToken(t);
        }}
      />
    );
  }
  return (
    <Dashboard
      onLogout={() => {
        tokenStore.clear();
        setToken(null);
      }}
    />
  );
}

function Login({ onLoggedIn }: { onLoggedIn: (token: string) => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      if (!codeSent) {
        const res = await api<{ devCode?: string }>('/auth/email/request', { body: { email } });
        setDevCode(res.devCode ?? null);
        setCodeSent(true);
        return;
      }
      const res = await api<{ accessToken: string }>('/auth/email/verify', { body: { email, code } });
      onLoggedIn(res.accessToken);
    } catch (err) {
      setError(
        err instanceof ApiError && err.body?.code === 'TERMS_REQUIRED'
          ? 'Такого сотрудника нет. Доступ выдаёт Владелец платформы.'
          : err instanceof Error
            ? err.message
            : 'Ошибка входа',
      );
    }
  };

  return (
    <div className="login">
      <h2>ПЛАНИКА · управление</h2>
      <form onSubmit={submit}>
        <label>
          Рабочая почта
          <input type="email" required value={email} disabled={codeSent} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {codeSent && (
          <label>
            Код {devCode && <span className="muted">(для разработки: {devCode})</span>}
            <input inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
        )}
        <button>{codeSent ? 'Войти' : 'Получить код'}</button>
      </form>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

type Tab = 'clients' | 'properties';

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [me, setMe] = useState<Me | null>(null);
  const [tab, setTab] = useState<Tab>('clients');
  const [clients, setClients] = useState<ClientRow[] | null>(null);
  const [properties, setProperties] = useState<PropertyRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Me>('/me')
      .then(async (m) => {
        setMe(m);
        if (!m.staffRole) return;
        const [c, p] = await Promise.all([
          api<ClientRow[]>('/admin/clients'),
          api<PropertyRow[]>('/admin/properties'),
        ]);
        setClients(c);
        setProperties(p);
      })
      .catch((e: Error & { status?: number }) => (e.status === 401 ? onLogout() : setError(e.message)));
  }, [onLogout]);

  if (me && !me.staffRole) {
    return (
      <div className="login">
        <p>У этого аккаунта нет доступа к панели управления.</p>
        <button onClick={onLogout}>Выйти</button>
      </div>
    );
  }

  return (
    <>
      <header className="topbar">
        <strong>ПЛАНИКА</strong>
        <nav>
          <button aria-current={tab === 'clients' ? 'page' : undefined} onClick={() => setTab('clients')}>
            Клиенты
          </button>
          <button aria-current={tab === 'properties' ? 'page' : undefined} onClick={() => setTab('properties')}>
            Объекты
          </button>
        </nav>
        <span>{me?.staffRole ? ROLE_LABEL[me.staffRole] : ''}</span>
        <button className="link" onClick={onLogout}>
          Выйти
        </button>
      </header>
      <main className="content">
        {error && <p className="error">{error}</p>}
        <div className="panel">
          {tab === 'clients' ? <ClientsTable rows={clients} /> : <PropertiesTable rows={properties} />}
        </div>
      </main>
    </>
  );
}

function ClientsTable({ rows }: { rows: ClientRow[] | null }) {
  if (!rows) return <p className="content muted">Загрузка…</p>;
  return (
    <table>
      <thead>
        <tr>
          <th>Имя / почта</th>
          <th>Вход</th>
          <th>Источник</th>
          <th>Объекты</th>
          <th>Зарегистрирован</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((u) => (
          <tr key={u.id}>
            <td>
              {u.displayName ?? '—'}
              <div className="muted">{u.contactEmail}</div>
              {u.staffRole && <span className="badge">{ROLE_LABEL[u.staffRole]}</span>}
            </td>
            <td>{u.loginMethods.join(', ')}</td>
            <td className="muted">
              {[u.acquisition?.utmSource, u.acquisition?.promoCode, u.acquisition?.telegramStartParam]
                .filter(Boolean)
                .join(' · ') || '—'}
            </td>
            <td>{u.propertiesCount}</td>
            <td className="muted">{date(u.createdAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PropertiesTable({ rows }: { rows: PropertyRow[] | null }) {
  if (!rows) return <p className="content muted">Загрузка…</p>;
  if (rows.length === 0) return <p className="content muted">Объектов пока нет.</p>;
  return (
    <table>
      <thead>
        <tr>
          <th>Объект</th>
          <th>Клиент</th>
          <th>Создан</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p.id}>
            <td>
              {p.title ?? 'Объект'}
              <div className="muted">{p.address}</div>
            </td>
            <td>{p.client.displayName ?? p.client.contactEmail}</td>
            <td className="muted">{date(p.createdAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { api, type Me } from '@/lib/api';
import PropertyView from './property-view';

interface Property {
  id: string;
  title: string | null;
  address: string;
  createdAt: string;
}

interface Service {
  id: string;
  title: string;
  performerTitle: string | null;
  priceFrom: string | null;
}

export default function Home({ onLogout }: { onLogout: () => void }) {
  const [me, setMe] = useState<Me | null>(null);
  const [properties, setProperties] = useState<Property[] | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [address, setAddress] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api<Me>('/me'), api<Property[]>('/properties'), api<Service[]>('/services')])
      .then(([m, p, s]) => {
        setMe(m);
        setProperties(p);
        setServices(s);
      })
      .catch((e: Error & { status?: number }) => (e.status === 401 ? onLogout() : setError(e.message)));
  }, [onLogout]);

  const addProperty = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api<Property>('/properties', { body: { address, title: title || undefined } });
      setProperties((prev) => [created, ...(prev ?? [])]);
      setAddress('');
      setTitle('');
      setOpenId(created.id); // сразу к анкете
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить');
    } finally {
      setBusy(false);
    }
  };

  if (openId) return <PropertyView propertyId={openId} onBack={() => setOpenId(null)} />;

  return (
    <>
      <p className="hint">
        {me ? (me.displayName ?? me.contactEmail ?? 'Вы вошли') : '…'}{' '}
        <button className="link" onClick={onLogout}>
          Выйти
        </button>
      </p>

      <h2>Мои объекты</h2>
      {properties === null ? (
        <p className="hint">Загрузка…</p>
      ) : properties.length === 0 ? (
        <p className="empty">Пока нет объектов. Добавьте первый — и мы построим маршрут согласования.</p>
      ) : (
        properties.map((p) => (
          <button className="card card-button" key={p.id} onClick={() => setOpenId(p.id)}>
            <strong>{p.title ?? 'Объект'}</strong>
            <div className="meta">{p.address}</div>
          </button>
        ))
      )}

      <form onSubmit={addProperty}>
        <label>
          Адрес помещения
          <input type="text" required minLength={5} value={address} onChange={(e) => setAddress(e.target.value)} />
        </label>
        <label>
          Название (необязательно)
          <input type="text" value={title} placeholder="Например, «Квартира на Тверской»" onChange={(e) => setTitle(e.target.value)} />
        </label>
        <button disabled={busy}>Добавить объект</button>
      </form>
      {error && <p className="error">{error}</p>}

      <h2>Услуги</h2>
      {services.map((s) => (
        <div className="card" key={s.id}>
          <strong>{s.title}</strong>
          <div className="meta">
            {s.performerTitle}
            {s.priceFrom ? <span className="price"> · от {Number(s.priceFrom).toLocaleString('ru-RU')} ₽</span> : null}
          </div>
        </div>
      ))}
    </>
  );
}

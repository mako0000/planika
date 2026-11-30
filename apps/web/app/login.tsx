'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { readAcquisition } from '@/lib/acquisition';
import { telegramInitData } from '@/lib/telegram';

interface LoginResult {
  accessToken: string;
}

export default function Login({ onLoggedIn }: { onLoggedIn: (token: string) => void }) {
  const [initData] = useState(() => telegramInitData());
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [needsTerms, setNeedsTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      if (e instanceof ApiError && e.body?.code === 'TERMS_REQUIRED') {
        setNeedsTerms(true);
        setError('Чтобы зарегистрироваться, примите условия.');
      } else {
        setError(e instanceof Error ? e.message : 'Что-то пошло не так');
      }
    } finally {
      setBusy(false);
    }
  }

  const loginWithTelegram = (withTerms: boolean) =>
    run(async () => {
      const res = await api<LoginResult>('/auth/telegram', {
        body: { initData, acceptTerms: withTerms || undefined, acquisition: readAcquisition() },
      });
      onLoggedIn(res.accessToken);
    });

  // В Telegram входим автоматически: пользователь уже известен по initData.
  useEffect(() => {
    if (initData) void loginWithTelegram(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requestCode = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = await api<{ devCode?: string }>('/auth/email/request', { body: { email } });
      setCodeSent(true);
      setDevCode(res.devCode ?? null);
    });
  };

  const verifyCode = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = await api<LoginResult>('/auth/email/verify', {
        body: { email, code, acceptTerms: acceptTerms || undefined, acquisition: readAcquisition() },
      });
      onLoggedIn(res.accessToken);
    });
  };

  const terms = (
    <label className="check">
      <input type="checkbox" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} />
      <span>
        Я принимаю условия использования и согласен на обработку персональных данных
      </span>
    </label>
  );

  if (initData) {
    return (
      <section>
        <h2>Вход через Telegram</h2>
        {needsTerms ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loginWithTelegram(true);
            }}
          >
            {terms}
            <button disabled={busy || !acceptTerms}>Продолжить</button>
          </form>
        ) : (
          <p className="hint">{busy ? 'Входим…' : ''}</p>
        )}
        {error && <p className="error">{error}</p>}
      </section>
    );
  }

  return (
    <section>
      <h2>Вход</h2>
      {!codeSent ? (
        <form onSubmit={requestCode}>
          <label>
            Электронная почта
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </label>
          <button disabled={busy}>Получить код</button>
        </form>
      ) : (
        <form onSubmit={verifyCode}>
          <p className="hint">
            Код отправлен на {email}.{devCode && ` Код для разработки: ${devCode}`}
          </p>
          <label>
            Код из письма
            <input
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="one-time-code"
            />
          </label>
          {terms}
          <p className="hint">Если вы уже зарегистрированы, галочку можно не ставить.</p>
          <button disabled={busy}>Войти</button>
          <button type="button" className="link" onClick={() => setCodeSent(false)}>
            Указать другую почту
          </button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

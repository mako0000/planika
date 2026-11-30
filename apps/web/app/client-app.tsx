'use client';

import { use, useState } from 'react';
import { browser } from 'react-dom';
import { tokenStore } from '@/lib/api';
import { captureAcquisition } from '@/lib/acquisition';
import Home from './home';
import Login from './login';

/** Токен живёт в localStorage, поэтому приложение рендерится только в браузере. */
export default function ClientApp() {
  use(browser('Токен доступа хранится в localStorage.'));
  const [token, setToken] = useState(() => {
    captureAcquisition();
    return tokenStore.get();
  });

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
    <Home
      onLogout={() => {
        tokenStore.clear();
        setToken(null);
      }}
    />
  );
}

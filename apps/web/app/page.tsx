import { Suspense } from 'react';
import ClientApp from './client-app';

export default function Page() {
  return (
    <main className="shell">
      <header className="brand">
        <h1>ПЛАНИКА</h1>
        <small>перепланировка без паники</small>
      </header>
      <Suspense fallback={<p className="hint">Загрузка…</p>}>
        <ClientApp />
      </Suspense>
    </main>
  );
}

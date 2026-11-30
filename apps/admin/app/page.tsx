import { Suspense } from 'react';
import AdminApp from './admin-app';

export default function Page() {
  return (
    <Suspense fallback={<p className="content muted">Загрузка…</p>}>
      <AdminApp />
    </Suspense>
  );
}

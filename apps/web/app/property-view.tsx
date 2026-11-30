'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Questionnaire, Route, SyncResult } from '@/lib/types';
import QuestionnaireForm from './questionnaire-form';
import RouteView from './route-view';

interface PropertyCard {
  id: string;
  title: string | null;
  address: string;
  canEdit: boolean;
}

type Mode = 'questionnaire' | 'route';

export default function PropertyView({ propertyId, onBack }: { propertyId: string; onBack: () => void }) {
  const [property, setProperty] = useState<PropertyCard | null>(null);
  const [questionnaire, setQuestionnaire] = useState<Questionnaire | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [sync, setSync] = useState<SyncResult | null>(null);
  const [mode, setMode] = useState<Mode>('questionnaire');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api<PropertyCard>(`/properties/${propertyId}`),
      api<Questionnaire>(`/properties/${propertyId}/questionnaire`),
      api<{ route: Route | null }>(`/properties/${propertyId}/route`),
    ])
      .then(([p, q, r]) => {
        setProperty(p);
        setQuestionnaire(q);
        setRoute(r.route);
        setMode(r.route && q.isComplete ? 'route' : 'questionnaire');
      })
      .catch((e: Error) => setError(e.message));
  }, [propertyId]);

  async function afterSave(q: Questionnaire, result: SyncResult) {
    setQuestionnaire(q);
    setSync(result);
    if (result.status === 'ok') {
      setRoute((await api<{ route: Route | null }>(`/properties/${propertyId}/route`)).route);
    }
  }

  if (error) return <p className="error">{error}</p>;
  if (!property || !questionnaire) return <p className="hint">Загрузка…</p>;

  return (
    <>
      <button className="link" onClick={onBack}>
        ← Мои объекты
      </button>
      <h2>{property.title ?? 'Объект'}</h2>
      <p className="hint">{property.address}</p>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={mode === 'questionnaire'} onClick={() => setMode('questionnaire')}>
          Анкета
        </button>
        <button role="tab" aria-selected={mode === 'route'} disabled={!route} onClick={() => setMode('route')}>
          Маршрут
        </button>
      </div>

      {mode === 'questionnaire' ? (
        <>
          <QuestionnaireForm
            propertyId={propertyId}
            questionnaire={questionnaire}
            canEdit={property.canEdit}
            onSaved={(q, s) => void afterSave(q, s)}
          />
          <Outcome questionnaire={questionnaire} sync={sync} hasRoute={Boolean(route)} onOpen={() => setMode('route')} />
        </>
      ) : (
        route && (
          <RouteView propertyId={propertyId} route={route} canEdit={property.canEdit} onChange={setRoute} />
        )
      )}

      {/* ТЗ §5.3: анкета не выдаёт заключение о согласуемости */}
      <div className="disclaimer">
        <p>
          Сформированный маршрут определяет порядок действий для согласования перепланировки. Для подтверждения
          возможности согласования ваших планировочных решений необходимо обратиться к специалисту.
        </p>
        <button className="secondary" disabled title="Заказ услуг появится в следующем обновлении">
          Заказать консультацию эксперта
        </button>
      </div>
    </>
  );
}

function Outcome({
  questionnaire,
  sync,
  hasRoute,
  onOpen,
}: {
  questionnaire: Questionnaire;
  sync: SyncResult | null;
  hasRoute: boolean;
  onOpen: () => void;
}) {
  if (!questionnaire.isComplete) {
    return <p className="hint">Ответьте на оставшиеся вопросы — и мы построим маршрут.</p>;
  }
  if (sync?.status === 'no_algorithm' || (!sync && !hasRoute)) {
    return (
      <p className="warn">
        Маршрут для вашей ситуации ещё готовится. Пока можно обратиться к эксперту — он подскажет порядок действий.
      </p>
    );
  }
  return hasRoute ? <button onClick={onOpen}>Открыть маршрут</button> : null;
}

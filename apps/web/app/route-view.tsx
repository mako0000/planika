'use client';

import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { Route, RouteTask, TaskStatus } from '@/lib/types';

const STATUS_LABEL: Record<RouteTask['availability'] | 'in_progress', string> = {
  waiting: 'Ждёт предыдущих',
  available: 'Можно делать',
  in_progress: 'В процессе',
  done: 'Выполнено',
  skipped: 'Пропущено',
};

function badge(task: RouteTask): { label: string; cls: string } {
  if (task.status === 'in_progress') return { label: STATUS_LABEL.in_progress, cls: 'progress' };
  return { label: STATUS_LABEL[task.availability], cls: task.availability };
}

interface Props {
  propertyId: string;
  route: Route;
  canEdit: boolean;
  onChange: (route: Route) => void;
}

export default function RouteView({ propertyId, route, canEdit, onChange }: Props) {
  const [open, setOpen] = useState<string | null>(() => firstCurrent(route));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const percent = route.progress.total ? Math.round((route.progress.done / route.progress.total) * 100) : 0;

  async function run(action: () => Promise<{ route: Route }>) {
    setBusy(true);
    setError(null);
    try {
      onChange((await action()).route);
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Не удалось сохранить');
    } finally {
      setBusy(false);
    }
  }

  const setStatus = (task: RouteTask, status: TaskStatus) => {
    if (status === 'skipped') {
      const warning = [
        task.skipWarning,
        task.documents.some((d) => d.isRequired) ? 'У задачи есть обязательные документы.' : null,
        'Пропуск не считается выполнением.',
      ]
        .filter(Boolean)
        .join('\n');
      if (!window.confirm(`Пропустить «${task.title}»?\n\n${warning}`)) return;
    }
    void run(() =>
      api(`/properties/${propertyId}/route/tasks/${task.key}/status`, { method: 'PUT', body: { status } }),
    );
  };

  const reportRejection = (task: RouteTask) => {
    const note = window.prompt('Получен отказ. Что указано в причине? (можно оставить пустым)');
    if (note === null) return;
    void run(() =>
      api(`/properties/${propertyId}/route/tasks/${task.key}/rejection`, { body: { note: note || undefined } }),
    );
  };

  return (
    <div className="route">
      <div className="progress-bar" aria-label={`Прогресс ${percent}%`}>
        <div style={{ width: `${percent}%` }} />
      </div>
      <p className="hint">
        Выполнено {route.progress.done} из {route.progress.total} · {route.algorithm.title}
      </p>
      {error && <p className="error">{error}</p>}

      {route.stages.map((stage, i) => (
        <section key={stage.key} className="stage">
          <h3>
            <span className="stage-num">{i + 1}</span> {stage.title}
          </h3>
          {stage.tasks.map((task) => {
            const b = badge(task);
            const isOpen = open === task.key;
            return (
              <article key={task.key} className={`task ${b.cls}${task.needsAttention ? ' attention' : ''}`}>
                <button className="task-head" onClick={() => setOpen(isOpen ? null : task.key)} aria-expanded={isOpen}>
                  <span className="task-title">{task.title}</span>
                  <span className={`badge ${b.cls}`}>{b.label}</span>
                </button>

                {task.needsAttention && <p className="warn">⚠ {task.attentionReason ?? 'Требует внимания'}</p>}

                {isOpen && (
                  <div className="task-body">
                    {task.description && <p>{task.description}</p>}
                    {task.availability === 'waiting' && (
                      <p className="hint">Сначала: {task.blockedBy.join(', ')}</p>
                    )}
                    {task.skippedPrerequisites.length > 0 && (
                      <p className="warn">Пропущено ранее: {task.skippedPrerequisites.join(', ')}</p>
                    )}
                    {task.recommendedDurationDays && (
                      <p className="hint">Обычно занимает до {task.recommendedDurationDays} дн.</p>
                    )}
                    {task.documents.length > 0 && (
                      <>
                        <h4>Документы</h4>
                        <ul>
                          {task.documents.map((d) => (
                            <li key={d.category}>
                              {d.category}
                              {!d.isRequired && <span className="hint"> · по возможности</span>}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                    {task.materials.length > 0 && (
                      <ul>
                        {task.materials.map((m, j) => (
                          <li key={j}>
                            {m.url ? (
                              <a href={m.url} target="_blank" rel="noreferrer">
                                {m.title ?? m.url}
                              </a>
                            ) : (
                              (m.body ?? m.title)
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {task.services.length > 0 && (
                      <p className="hint">
                        Можно поручить специалисту: {task.services.map((s) => s.title).join(', ')}
                      </p>
                    )}

                    {canEdit && (
                      <div className="actions">
                        {task.availability === 'available' && task.status === 'not_started' && (
                          <button className="secondary" disabled={busy} onClick={() => setStatus(task, 'in_progress')}>
                            Начать
                          </button>
                        )}
                        {task.availability !== 'waiting' && task.status !== 'done' && (
                          <button disabled={busy} onClick={() => setStatus(task, 'done')}>
                            Выполнено
                          </button>
                        )}
                        {task.status !== 'done' && task.status !== 'skipped' && (
                          <button className="link" disabled={busy} onClick={() => setStatus(task, 'skipped')}>
                            Пропустить
                          </button>
                        )}
                        {(task.status === 'done' || task.status === 'skipped') && (
                          <button className="link" disabled={busy} onClick={() => setStatus(task, 'in_progress')}>
                            Вернуть в работу
                          </button>
                        )}
                        {task.canReportRejection && task.status === 'done' && (
                          <button className="link danger" disabled={busy} onClick={() => reportRejection(task)}>
                            Получен отказ
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      ))}
    </div>
  );
}

function firstCurrent(route: Route): string | null {
  for (const stage of route.stages) {
    const t = stage.tasks.find((x) => x.status === 'in_progress' || x.availability === 'available');
    if (t) return t.key;
  }
  return null;
}

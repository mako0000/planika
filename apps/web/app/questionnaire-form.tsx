'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import type { Question, Questionnaire, SyncResult } from '@/lib/types';

interface Props {
  propertyId: string;
  questionnaire: Questionnaire;
  canEdit: boolean;
  onSaved: (q: Questionnaire, sync: SyncResult) => void;
}

/** Анкета меняется прямо по ходу ответов: каждый ответ сохраняется и пересчитывает видимые вопросы. */
export default function QuestionnaireForm({ propertyId, questionnaire, canEdit, onSaved }: Props) {
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(question: Question, optionKeys: string[], textValue?: string) {
    setSaving(question.key);
    setError(null);
    try {
      const res = await api<{ questionnaire: Questionnaire; route: SyncResult }>(
        `/properties/${propertyId}/answers`,
        {
          method: 'PUT',
          body: {
            answers: [
              question.answerKind === 'text'
                ? { questionKey: question.key, textValue: textValue ?? '' }
                : { questionKey: question.key, optionKeys },
            ],
          },
        },
      );
      onSaved(res.questionnaire, res.route);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить ответ');
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="questionnaire">
      {questionnaire.questions.map((q) => {
        const selected = q.answer?.optionKeys ?? [];
        return (
          <fieldset key={q.key} className="question" disabled={!canEdit || saving !== null}>
            <legend>
              {q.text}
              {!q.isRequired && <span className="hint"> · необязательно</span>}
            </legend>
            {q.helpText && <p className="hint">{q.helpText}</p>}
            {q.answerKind === 'text' ? (
              <textarea
                defaultValue={q.answer?.textValue ?? ''}
                rows={3}
                onBlur={(e) => {
                  if (e.target.value !== (q.answer?.textValue ?? '')) void save(q, [], e.target.value);
                }}
              />
            ) : (
              q.options.map((o) => {
                const checked = selected.includes(o.key);
                return (
                  <label key={o.key} className={`option${checked ? ' selected' : ''}`}>
                    <input
                      type={q.answerKind === 'single' ? 'radio' : 'checkbox'}
                      name={q.key}
                      checked={checked}
                      onChange={() => {
                        const next =
                          q.answerKind === 'single'
                            ? [o.key]
                            : checked
                              ? selected.filter((k) => k !== o.key)
                              : [...selected, o.key];
                        void save(q, next);
                      }}
                    />
                    <span>{o.label}</span>
                  </label>
                );
              })
            )}
          </fieldset>
        );
      })}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

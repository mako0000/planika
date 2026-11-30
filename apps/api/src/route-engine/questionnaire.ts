import { evaluateCondition, type Answers } from './conditions.js';

export type SystemField = 'region' | 'property_kind' | 'scenario';

export interface QuestionDef {
  key: string;
  answerKind: 'single' | 'multi' | 'text';
  isRequired: boolean;
  systemField: SystemField | null;
  visibilityCondition: unknown;
  position: number;
  options: { key: string; systemValue: string | null }[];
}

export interface StoredAnswer {
  questionKey: string;
  optionKeys: readonly string[];
  textValue: string | null;
}

export interface QuestionnaireState {
  /** Видимые вопросы в порядке показа. */
  visibleKeys: string[];
  /**
   * Ответы только на видимые вопросы. Ответы на скрытые вопросы хранятся
   * (вопрос может снова появиться), но на маршрут не влияют.
   */
  effectiveAnswers: Map<string, readonly string[]>;
  /** Видимые обязательные вопросы без ответа. */
  missingRequired: string[];
  isComplete: boolean;
  selection: { regionCode: string | null; propertyKind: string | null; scenarioCode: string | null };
}

function isAnswered(q: QuestionDef, a: StoredAnswer | undefined): boolean {
  if (!a) return false;
  return q.answerKind === 'text' ? Boolean(a.textValue?.trim()) : a.optionKeys.length > 0;
}

/**
 * Видимость считается по порядку вопросов: условие вопроса видит ответы
 * только на уже видимые вопросы. Поэтому скрытый вопрос не может «включить» другой.
 */
export function evaluateQuestionnaire(questions: QuestionDef[], stored: StoredAnswer[]): QuestionnaireState {
  const byKey = new Map(stored.map((a) => [a.questionKey, a]));
  const ordered = [...questions].sort((a, b) => a.position - b.position);

  const effectiveAnswers = new Map<string, readonly string[]>();
  const visibleKeys: string[] = [];
  const missingRequired: string[] = [];
  const selection: QuestionnaireState['selection'] = { regionCode: null, propertyKind: null, scenarioCode: null };

  for (const q of ordered) {
    if (!evaluateCondition(q.visibilityCondition, effectiveAnswers as Answers)) continue;
    visibleKeys.push(q.key);

    const answer = byKey.get(q.key);
    const answered = isAnswered(q, answer);
    if (!answered) {
      if (q.isRequired) missingRequired.push(q.key);
      continue;
    }

    // Учитываем только существующие варианты: версия анкеты могла измениться.
    const validKeys = answer!.optionKeys.filter((k) => q.options.some((o) => o.key === k));
    if (q.answerKind !== 'text') {
      if (validKeys.length === 0) {
        if (q.isRequired) missingRequired.push(q.key);
        continue;
      }
      effectiveAnswers.set(q.key, validKeys);
    }

    if (q.systemField && q.answerKind === 'single') {
      const value = q.options.find((o) => o.key === validKeys[0])?.systemValue ?? null;
      if (q.systemField === 'region') selection.regionCode = value;
      if (q.systemField === 'property_kind') selection.propertyKind = value;
      if (q.systemField === 'scenario') selection.scenarioCode = value;
    }
  }

  return {
    visibleKeys,
    effectiveAnswers,
    missingRequired,
    isComplete: missingRequired.length === 0,
    selection,
  };
}

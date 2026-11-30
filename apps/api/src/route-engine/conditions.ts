import { z } from 'zod';

/**
 * Условие показа вопроса, этапа или задачи (Q16):
 * ИЛИ групп, внутри группы — И утверждений «ответ на вопрос q ∈ in».
 * null — показывать всегда.
 */
export const conditionSchema = z
  .object({
    any: z
      .array(
        z.object({
          all: z.array(z.object({ q: z.string().min(1), in: z.array(z.string().min(1)).min(1) })).min(1),
        }),
      )
      .min(1),
  })
  .nullable();

export type Condition = z.infer<typeof conditionSchema>;

/** Ответы объекта: ключ вопроса → выбранные ключи вариантов. */
export type Answers = ReadonlyMap<string, readonly string[]>;

/**
 * Неотвеченный вопрос не удовлетворяет ни одному утверждению.
 * Некорректное условие трактуется как «не показывать», а не как ошибка:
 * публикация алгоритма должна не пропускать такие условия.
 */
export function evaluateCondition(raw: unknown, answers: Answers): boolean {
  if (raw === null || raw === undefined) return true;
  const parsed = conditionSchema.safeParse(raw);
  if (!parsed.success || parsed.data === null) return false;
  return parsed.data.any.some((group) =>
    group.all.every((clause) => {
      const selected = answers.get(clause.q);
      return selected !== undefined && selected.some((key) => clause.in.includes(key));
    }),
  );
}

/** Все ключи вопросов, на которые ссылается условие (для проверки при публикации). */
export function referencedQuestionKeys(raw: unknown): string[] {
  const parsed = conditionSchema.safeParse(raw);
  if (!parsed.success || parsed.data === null) return [];
  return [...new Set(parsed.data.any.flatMap((g) => g.all.map((c) => c.q)))];
}

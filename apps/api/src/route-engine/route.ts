import { evaluateCondition, type Answers } from './conditions.js';

export type TaskStatus = 'not_started' | 'in_progress' | 'done' | 'skipped';

export interface AlgorithmTaskDef {
  key: string;
  stageKey: string;
  visibilityCondition: unknown;
  dependsOn: string[];
}

export interface AlgorithmStageDef {
  key: string;
  visibilityCondition: unknown;
}

export interface AlgorithmDef {
  stages: AlgorithmStageDef[];
  tasks: AlgorithmTaskDef[];
}

/** Строка состояния задачи в маршруте (route_tasks). */
export interface RouteTaskRow {
  taskKey: string;
  status: TaskStatus;
  isRelevant: boolean;
  origin: 'algorithm' | 'manual';
  hiddenByAdmin: boolean;
  manualStageKey?: string | null;
  manualDependsOn?: readonly string[];
}

export interface RoutePlan {
  /** Задачи, которых ещё нет в маршруте: создаются со статусом «не начат». */
  create: string[];
  /** Существующие задачи, у которых меняется актуальность. Статус сохраняется (Q18). */
  relevanceChanges: { taskKey: string; isRelevant: boolean }[];
}

/**
 * Сравнивает, какие задачи алгоритма нужны при текущих ответах, с тем, что уже есть в маршруте.
 * Задача нужна, если видны и её этап, и она сама. Ручные задачи админа не трогаются (Q22).
 * Ненужные задачи не удаляются, а становятся неактуальными — при возврате ответов
 * они вернутся вместе со статусом.
 */
export function planRoute(algorithm: AlgorithmDef, answers: Answers, existing: RouteTaskRow[]): RoutePlan {
  const visibleStages = new Set(
    algorithm.stages.filter((s) => evaluateCondition(s.visibilityCondition, answers)).map((s) => s.key),
  );
  const needed = new Set(
    algorithm.tasks
      .filter((t) => visibleStages.has(t.stageKey) && evaluateCondition(t.visibilityCondition, answers))
      .map((t) => t.key),
  );
  const existingByKey = new Map(existing.map((r) => [r.taskKey, r]));

  const create = algorithm.tasks.filter((t) => needed.has(t.key) && !existingByKey.has(t.key)).map((t) => t.key);
  const relevanceChanges = existing
    .filter((r) => r.origin === 'algorithm')
    .map((r) => ({ taskKey: r.taskKey, isRelevant: needed.has(r.taskKey) }))
    .filter((c) => existingByKey.get(c.taskKey)!.isRelevant !== c.isRelevant);

  return { create, relevanceChanges };
}

export type TaskAvailability = 'waiting' | 'available' | 'done' | 'skipped';

export interface TaskView extends RouteTaskRow {
  availability: TaskAvailability;
  /** Предшественники, которые пропущены, а не выполнены — повод для предупреждения (Q19). */
  skippedPrerequisites: string[];
  /** Предшественники, которые ещё не закрыты. */
  blockedBy: string[];
}

function dependenciesOf(row: RouteTaskRow, algorithmDeps: Map<string, string[]>): readonly string[] {
  return row.origin === 'manual' ? (row.manualDependsOn ?? []) : (algorithmDeps.get(row.taskKey) ?? []);
}

/** Задача видна клиенту: актуальна и не скрыта администратором. */
export function isActive(row: RouteTaskRow): boolean {
  return row.isRelevant && !row.hiddenByAdmin;
}

/**
 * «Ожидает выполнения предыдущих задач» — вычисляемое состояние, не хранится (Q20).
 * Задача закрыта для зависимых, если она выполнена или пропущена (Q19).
 * Зависимости от неактивных задач игнорируются.
 */
export function computeTaskViews(algorithm: AlgorithmDef, rows: RouteTaskRow[]): TaskView[] {
  const algorithmDeps = new Map(algorithm.tasks.map((t) => [t.key, t.dependsOn]));
  const activeByKey = new Map(rows.filter(isActive).map((r) => [r.taskKey, r]));

  return rows.map((row) => {
    const deps = dependenciesOf(row, algorithmDeps)
      .map((k) => activeByKey.get(k))
      .filter((d): d is RouteTaskRow => d !== undefined);
    const blockedBy = deps.filter((d) => d.status !== 'done' && d.status !== 'skipped').map((d) => d.taskKey);
    const skippedPrerequisites = deps.filter((d) => d.status === 'skipped').map((d) => d.taskKey);

    let availability: TaskAvailability;
    if (row.status === 'done') availability = 'done';
    else if (row.status === 'skipped') availability = 'skipped';
    else availability = blockedBy.length ? 'waiting' : 'available';

    return { ...row, availability, blockedBy, skippedPrerequisites };
  });
}

/** Прогресс: доля выполненных среди активных задач. Пропуск не считается выполнением (§6.2). */
export function routeProgress(rows: RouteTaskRow[]): { done: number; total: number } {
  const active = rows.filter(isActive);
  return { done: active.filter((r) => r.status === 'done').length, total: active.length };
}

/**
 * Отказ госоргана (Q21): маршрут возвращается к задаче returnTo.
 * Сбрасываются returnTo и все задачи, которые от неё транзитивно зависят
 * (включая ту, по которой пришёл отказ). Возвращает ключи сбрасываемых задач.
 */
export function tasksToResetOnRejection(algorithm: AlgorithmDef, rows: RouteTaskRow[], returnTo: string): string[] {
  const algorithmDeps = new Map(algorithm.tasks.map((t) => [t.key, t.dependsOn]));
  const dependents = new Map<string, string[]>();
  for (const row of rows) {
    for (const dep of dependenciesOf(row, algorithmDeps)) {
      dependents.set(dep, [...(dependents.get(dep) ?? []), row.taskKey]);
    }
  }

  const reset = new Set<string>([returnTo]);
  const queue = [returnTo];
  while (queue.length) {
    for (const next of dependents.get(queue.shift()!) ?? []) {
      if (!reset.has(next)) {
        reset.add(next);
        queue.push(next);
      }
    }
  }
  const present = new Set(rows.map((r) => r.taskKey));
  return [...reset].filter((k) => present.has(k));
}

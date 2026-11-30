import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QuestionnaireRepository } from '../questionnaire/questionnaire.repository.js';
import {
  computeTaskViews,
  isActive,
  planRoute,
  routeProgress,
  tasksToResetOnRejection,
  type AlgorithmDef,
  type RouteTaskRow,
  type TaskStatus,
} from '../route-engine/route.js';

const versionInclude = {
  algorithm: { select: { id: true, title: true, scenarioCode: true, regionCode: true } },
  stages: { orderBy: { position: 'asc' } },
  tasks: {
    orderBy: { position: 'asc' },
    include: {
      dependsOn: { include: { dependsOn: { select: { key: true } } } },
      materials: { orderBy: { position: 'asc' } },
      documentRequirements: { include: { category: { select: { name: true } } } },
      services: { include: { service: { select: { id: true, code: true, title: true, priceFrom: true } } } },
    },
  },
} satisfies Prisma.AlgorithmVersionInclude;

type LoadedVersion = Prisma.AlgorithmVersionGetPayload<{ include: typeof versionInclude }>;

/** Итог синхронизации маршрута с анкетой. */
export type SyncResult =
  | { status: 'questionnaire_incomplete' }
  | { status: 'no_algorithm'; regionCode: string | null; scenarioCode: string | null }
  | { status: 'ok'; routeId: string; created: number; relevanceChanged: number };

function toDef(version: LoadedVersion): AlgorithmDef {
  const stageKeyById = new Map(version.stages.map((s) => [s.id, s.key]));
  return {
    stages: version.stages.map((s) => ({ key: s.key, visibilityCondition: s.visibilityCondition })),
    tasks: version.tasks.map((t) => ({
      key: t.key,
      stageKey: stageKeyById.get(t.stageId)!,
      visibilityCondition: t.visibilityCondition,
      dependsOn: t.dependsOn.map((d) => d.dependsOn.key),
    })),
  };
}

function toRow(r: {
  taskKey: string;
  status: TaskStatus;
  isRelevant: boolean;
  origin: 'algorithm' | 'manual';
  hiddenByAdmin: boolean;
  manualStageKey: string | null;
  manualDependsOn: string[];
}): RouteTaskRow {
  return { ...r };
}

@Injectable()
export class RouteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly questionnaire: QuestionnaireRepository,
  ) {}

  /**
   * Приводит Маршрут объекта в соответствие с ответами анкеты.
   * - Анкета не заполнена — маршрут не трогаем.
   * - Алгоритм определяется парой (регион, сценарий) (Q14).
   * - Сменился Алгоритм (другой сценарий) — старый маршрут уходит в историю, строится новый (Q13).
   * - Тот же Алгоритм — маршрут остаётся на своей версии (миграция явная, ADR 0002) и перестраивается.
   */
  async sync(propertyId: string, actorUserId: string): Promise<SyncResult> {
    const { state } = await this.questionnaire.stateFor(propertyId);
    if (!state.isComplete) return { status: 'questionnaire_incomplete' };

    const { regionCode, scenarioCode } = state.selection;
    const published =
      regionCode && scenarioCode
        ? await this.prisma.algorithmVersion.findFirst({
            where: { status: 'published', algorithm: { regionCode, scenarioCode } },
            select: { id: true, algorithmId: true },
          })
        : null;
    if (!published) return { status: 'no_algorithm', regionCode, scenarioCode };

    return this.prisma.$transaction(async (tx) => {
      let route = await tx.route.findFirst({
        where: { propertyId, status: 'active' },
        include: { algorithmVersion: { select: { algorithmId: true } }, tasks: true },
      });
      if (route && route.algorithmVersion.algorithmId !== published.algorithmId) {
        await tx.route.update({ where: { id: route.id }, data: { status: 'superseded', finishedAt: new Date() } });
        route = null;
      }
      if (!route) {
        route = await tx.route.create({
          data: { propertyId, algorithmVersionId: published.id },
          include: { algorithmVersion: { select: { algorithmId: true } }, tasks: true },
        });
      }

      const version = await tx.algorithmVersion.findUniqueOrThrow({
        where: { id: route.algorithmVersionId },
        include: versionInclude,
      });
      const plan = planRoute(toDef(version), state.effectiveAnswers, route.tasks.map(toRow));

      if (plan.create.length) {
        await tx.routeTask.createMany({
          data: plan.create.map((taskKey) => ({ routeId: route.id, taskKey })),
        });
      }
      for (const change of plan.relevanceChanges) {
        const updated = await tx.routeTask.update({
          where: { routeId_taskKey: { routeId: route.id, taskKey: change.taskKey } },
          data: { isRelevant: change.isRelevant },
        });
        await tx.routeTaskEvent.create({
          data: {
            routeTaskId: updated.id,
            kind: 'relevance_changed',
            actorUserId,
            note: change.isRelevant ? 'Снова актуальна после изменения анкеты' : 'Неактуальна после изменения анкеты',
          },
        });
      }
      return {
        status: 'ok' as const,
        routeId: route.id,
        created: plan.create.length,
        relevanceChanged: plan.relevanceChanges.length,
      };
    });
  }

  /** Маршрут объекта для клиента: этапы, активные задачи, их состояние и прогресс. */
  async view(propertyId: string) {
    const route = await this.prisma.route.findFirst({
      where: { propertyId, status: 'active' },
      include: { tasks: true },
    });
    if (!route) return null;

    const version = await this.prisma.algorithmVersion.findUniqueOrThrow({
      where: { id: route.algorithmVersionId },
      include: versionInclude,
    });
    const def = toDef(version);
    const views = new Map(computeTaskViews(def, route.tasks.map(toRow)).map((v) => [v.taskKey, v]));
    const rowsByKey = new Map(route.tasks.map((r) => [r.taskKey, r]));
    const taskTitles = new Map(version.tasks.map((t) => [t.key, t.title]));
    const titleOf = (key: string) => taskTitles.get(key) ?? rowsByKey.get(key)?.manualTitle ?? key;

    const stages = version.stages.map((stage) => {
      const algorithmTasks = version.tasks
        .filter((t) => t.stageId === stage.id && rowsByKey.has(t.key) && isActive(rowsByKey.get(t.key)!))
        .map((t) => {
          const row = rowsByKey.get(t.key)!;
          const v = views.get(t.key)!;
          return {
            key: t.key,
            title: t.title,
            description: t.description,
            isRequired: t.isRequired,
            recommendedDurationDays: t.recommendedDurationDays,
            skipWarning: t.skipWarning,
            canReportRejection: Boolean(t.rejectionReturnTaskKey),
            materials: t.materials.map((m) => ({ kind: m.kind, title: m.title, body: m.body, url: m.url })),
            documents: t.documentRequirements.map((d) => ({
              category: d.category.name,
              isRequired: d.isRequired,
              note: d.note,
            })),
            services: t.services.map((s) => s.service),
            status: row.status,
            availability: v.availability,
            blockedBy: v.blockedBy.map(titleOf),
            skippedPrerequisites: v.skippedPrerequisites.map(titleOf),
            needsAttention: row.needsAttention,
            attentionReason: row.attentionReason,
          };
        });
      const manualTasks = route.tasks
        .filter((r) => r.origin === 'manual' && r.manualStageKey === stage.key && isActive(r))
        .map((r) => {
          const v = views.get(r.taskKey)!;
          return {
            key: r.taskKey,
            title: r.manualTitle ?? r.taskKey,
            description: r.manualDescription,
            isRequired: true,
            recommendedDurationDays: null,
            skipWarning: null,
            canReportRejection: false,
            materials: [],
            documents: [],
            services: [],
            status: r.status,
            availability: v.availability,
            blockedBy: v.blockedBy.map(titleOf),
            skippedPrerequisites: v.skippedPrerequisites.map(titleOf),
            needsAttention: r.needsAttention,
            attentionReason: r.attentionReason,
          };
        });
      return { key: stage.key, title: stage.title, tasks: [...algorithmTasks, ...manualTasks] };
    });

    return {
      id: route.id,
      algorithm: { title: version.algorithm.title, scenarioCode: version.algorithm.scenarioCode, version: version.version },
      progress: routeProgress(route.tasks.map(toRow)),
      stages: stages.filter((s) => s.tasks.length > 0),
    };
  }

  /**
   * Клиент сам отмечает статус задачи, файл не обязателен (§6.2).
   * Начать или выполнить задачу, которая ждёт предыдущих, нельзя; пропустить — можно всегда.
   */
  async setStatus(propertyId: string, taskKey: string, status: TaskStatus, actorUserId: string) {
    const { row, view } = await this.loadTask(propertyId, taskKey);
    if ((status === 'in_progress' || status === 'done') && view.availability === 'waiting') {
      throw new ConflictException({
        code: 'TASK_WAITING',
        message: 'Сначала нужно закрыть предыдущие задачи',
        blockedBy: view.blockedBy,
      });
    }
    if (row.status === status) return;
    await this.prisma.$transaction([
      this.prisma.routeTask.update({
        where: { id: row.id },
        data: { status, statusChangedAt: new Date(), statusChangedBy: actorUserId },
      }),
      this.prisma.routeTaskEvent.create({
        data: { routeTaskId: row.id, kind: 'status_changed', fromStatus: row.status, toStatus: status, actorUserId },
      }),
    ]);
  }

  /** Отказ по задаче-заявлению: маршрут возвращается к нужной задаче (Q21). */
  async reportRejection(propertyId: string, taskKey: string, note: string | undefined, actorUserId: string) {
    const { route, row, version, def } = await this.loadTask(propertyId, taskKey);
    const returnTo = version.tasks.find((t) => t.key === taskKey)?.rejectionReturnTaskKey;
    if (!returnTo) throw new BadRequestException('По этой задаче отказ не предусмотрен');

    const resetKeys = tasksToResetOnRejection(def, route.tasks.map(toRow), returnTo);
    const reason = note ? `Отказ: ${note}` : 'Получен отказ — нужно доработать';
    await this.prisma.$transaction(async (tx) => {
      await tx.routeTaskEvent.create({
        data: { routeTaskId: row.id, kind: 'rejection', actorUserId, note: note ?? null },
      });
      for (const key of resetKeys) {
        const current = route.tasks.find((t) => t.taskKey === key)!;
        await tx.routeTask.update({
          where: { id: current.id },
          data: {
            status: 'not_started',
            statusChangedAt: new Date(),
            statusChangedBy: actorUserId,
            ...(key === returnTo ? { needsAttention: true, attentionReason: reason } : {}),
          },
        });
        await tx.routeTaskEvent.create({
          data: {
            routeTaskId: current.id,
            kind: 'reset_by_rejection',
            fromStatus: current.status,
            toStatus: 'not_started',
            actorUserId,
          },
        });
      }
    });
    return { returnedTo: returnTo, reset: resetKeys };
  }

  private async loadTask(propertyId: string, taskKey: string) {
    const route = await this.prisma.route.findFirst({
      where: { propertyId, status: 'active' },
      include: { tasks: true },
    });
    if (!route) throw new NotFoundException('Маршрут ещё не построен — заполните анкету');
    const row = route.tasks.find((t) => t.taskKey === taskKey);
    if (!row || !isActive(row)) throw new NotFoundException('Задача не найдена');

    const version = await this.prisma.algorithmVersion.findUniqueOrThrow({
      where: { id: route.algorithmVersionId },
      include: versionInclude,
    });
    const def = toDef(version);
    const view = computeTaskViews(def, route.tasks.map(toRow)).find((v) => v.taskKey === taskKey)!;
    return { route, row, version, def, view };
  }
}

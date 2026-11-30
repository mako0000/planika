// ДЕМО-контент: анкета и алгоритм «Москва · планируемая перепланировка».
// Нужен, чтобы маршрут можно было пройти руками до появления приложения
// «Бизнес-логика алгоритмов согласования перепланировок в Москве».
// Содержание — упрощённая иллюстрация, НЕ методология: её заполняет эксперт заказчика.
import type { PrismaClient } from '../src/generated/prisma/client.js';

const when = (q: string, ...values: string[]) => ({ any: [{ all: [{ q, in: values }] }] });

interface QuestionSeed {
  key: string;
  text: string;
  helpText?: string;
  answerKind: 'single' | 'multi' | 'text';
  isRequired?: boolean;
  systemField?: 'region' | 'property_kind' | 'scenario';
  visibilityCondition?: object;
  options?: { key: string; label: string; systemValue?: string }[];
}

const questions: QuestionSeed[] = [
  {
    key: 'region',
    text: 'Где находится помещение?',
    answerKind: 'single',
    systemField: 'region',
    options: [{ key: 'moscow', label: 'Москва', systemValue: 'moscow' }],
  },
  {
    key: 'property_kind',
    text: 'Какое это помещение?',
    answerKind: 'single',
    systemField: 'property_kind',
    options: [
      { key: 'apartment', label: 'Квартира в многоквартирном доме', systemValue: 'residential' },
      { key: 'non_residential', label: 'Нежилое помещение', systemValue: 'non_residential' },
    ],
  },
  {
    key: 'scenario',
    text: 'На каком вы этапе?',
    answerKind: 'single',
    systemField: 'scenario',
    options: [
      { key: 'planning', label: 'Только планирую перепланировку', systemValue: 'planned' },
      { key: 'already_done', label: 'Перепланировка уже сделана', systemValue: 'completed' },
      { key: 'acceptance', label: 'Решение получено, ремонт закончен — нужен акт', systemValue: 'acceptance' },
    ],
  },
  {
    key: 'works',
    text: 'Что вы планируете изменить?',
    helpText: 'Можно выбрать несколько вариантов',
    answerKind: 'multi',
    visibilityCondition: when('scenario', 'planning'),
    options: [
      { key: 'partitions', label: 'Перенести или убрать ненесущие перегородки' },
      { key: 'wet_zones', label: 'Перенести санузел, ванную или кухонную мойку' },
      { key: 'kitchen_merge', label: 'Объединить кухню с комнатой' },
      { key: 'load_bearing', label: 'Сделать проём в несущей стене' },
    ],
  },
  {
    key: 'gas',
    text: 'Кухня газифицирована?',
    answerKind: 'single',
    visibilityCondition: when('works', 'kitchen_merge'),
    options: [
      { key: 'yes', label: 'Да, газовая плита' },
      { key: 'no', label: 'Нет, электроплита' },
    ],
  },
  {
    key: 'has_bti',
    text: 'Есть ли у вас актуальный технический паспорт или поэтажный план БТИ?',
    answerKind: 'single',
    visibilityCondition: when('scenario', 'planning'),
    options: [
      { key: 'yes', label: 'Да' },
      { key: 'no', label: 'Нет или не уверен' },
    ],
  },
  {
    key: 'comment',
    text: 'Что ещё важно знать о вашей ситуации?',
    answerKind: 'text',
    isRequired: false,
  },
];

interface TaskSeed {
  key: string;
  title: string;
  description?: string;
  isRequired?: boolean;
  recommendedDurationDays?: number;
  skipWarning?: string;
  visibilityCondition?: object;
  rejectionReturnTaskKey?: string;
  dependsOn?: string[];
  documents?: { category: string; isRequired?: boolean; note?: string }[];
  services?: string[];
  materials?: { kind: 'text' | 'link'; title?: string; body?: string; url?: string }[];
}

interface StageSeed {
  key: string;
  title: string;
  visibilityCondition?: object;
  tasks: TaskSeed[];
}

const DEMO_NOTE = 'Демо-описание. Настоящую инструкцию добавит эксперт ПЛАНИКИ.';

const stages: StageSeed[] = [
  {
    key: 'preparation',
    title: 'Подготовка документов',
    tasks: [
      {
        key: 'ownership_docs',
        title: 'Соберите правоустанавливающие документы',
        description: `Выписка ЕГРН или свидетельство о собственности, документы-основания. ${DEMO_NOTE}`,
        recommendedDurationDays: 7,
        documents: [{ category: 'ownership' }, { category: 'egrn' }],
      },
      {
        key: 'bti_docs',
        title: 'Закажите техпаспорт или поэтажный план',
        description: DEMO_NOTE,
        recommendedDurationDays: 14,
        visibilityCondition: when('has_bti', 'no'),
        documents: [{ category: 'bti' }],
        services: ['measurements'],
      },
      {
        key: 'expert_check',
        title: 'Проверьте согласуемость решения',
        description: `Анкета не даёт заключения о согласуемости — это может сделать только специалист. ${DEMO_NOTE}`,
        isRequired: false,
        skipWarning: 'Без проверки специалиста есть риск получить отказ на этапе заявления.',
        services: ['expert_consultation'],
      },
    ],
  },
  {
    key: 'project',
    title: 'Проект',
    tasks: [
      {
        key: 'tech_conclusion',
        title: 'Получите техническое заключение',
        description: `Нужно при работах с несущими конструкциями и мокрыми зонами. ${DEMO_NOTE}`,
        recommendedDurationDays: 21,
        visibilityCondition: when('works', 'load_bearing', 'wet_zones'),
        dependsOn: ['ownership_docs', 'bti_docs'],
        documents: [{ category: 'technical_conclusion' }],
        services: ['design_documentation'],
      },
      {
        key: 'project',
        title: 'Подготовьте проект перепланировки',
        description: DEMO_NOTE,
        recommendedDurationDays: 30,
        dependsOn: ['ownership_docs', 'bti_docs'],
        skipWarning: 'Заявление без проекта, скорее всего, не примут.',
        documents: [{ category: 'project' }],
        services: ['design_documentation'],
      },
      {
        key: 'gas_approval',
        title: 'Согласуйте изменения с газовой службой',
        description: `Объединение газифицированной кухни с комнатой требует отдельных решений. ${DEMO_NOTE}`,
        visibilityCondition: when('gas', 'yes'),
        dependsOn: ['project'],
        services: ['expert_consultation'],
      },
    ],
  },
  {
    key: 'application',
    title: 'Заявление и решение',
    tasks: [
      {
        key: 'submit_application',
        title: 'Подайте заявление о согласовании',
        description: DEMO_NOTE,
        dependsOn: ['project', 'tech_conclusion', 'gas_approval'],
        rejectionReturnTaskKey: 'project',
        documents: [{ category: 'application' }],
        services: ['document_review', 'support'],
        materials: [{ kind: 'link', title: 'Портал mos.ru', url: 'https://www.mos.ru/' }],
      },
      {
        key: 'decision',
        title: 'Получите решение о согласовании',
        description: DEMO_NOTE,
        recommendedDurationDays: 45,
        dependsOn: ['submit_application'],
        documents: [{ category: 'decision' }],
      },
    ],
  },
  {
    key: 'works',
    title: 'Ремонт и приёмка',
    tasks: [
      {
        key: 'repair',
        title: 'Выполните работы по согласованному проекту',
        description: DEMO_NOTE,
        dependsOn: ['decision'],
      },
      {
        key: 'acceptance_act',
        title: 'Получите акт о завершённой перепланировке',
        description: DEMO_NOTE,
        dependsOn: ['repair'],
        documents: [{ category: 'act' }],
      },
      {
        key: 'update_records',
        title: 'Обновите техпаспорт и сведения ЕГРН',
        description: DEMO_NOTE,
        dependsOn: ['acceptance_act'],
        services: ['technical_plan'],
      },
    ],
  },
];

export async function seedDemoContent(prisma: PrismaClient): Promise<void> {
  if (!(await prisma.questionnaireVersion.findFirst())) {
    await prisma.questionnaireVersion.create({
      data: {
        version: 1,
        status: 'published',
        publishedAt: new Date(),
        questions: {
          create: questions.map((q, i) => ({
            key: q.key,
            text: q.text,
            helpText: q.helpText ?? null,
            answerKind: q.answerKind,
            isRequired: q.isRequired ?? true,
            systemField: q.systemField ?? null,
            visibilityCondition: q.visibilityCondition ?? undefined,
            position: i,
            options: {
              create: (q.options ?? []).map((o, j) => ({
                key: o.key,
                label: o.label,
                systemValue: o.systemValue ?? null,
                position: j,
              })),
            },
          })),
        },
      },
    });
    console.log('Демо-анкета создана');
  }

  const algorithm = await prisma.algorithm.upsert({
    where: { regionCode_scenarioCode: { regionCode: 'moscow', scenarioCode: 'planned' } },
    update: {},
    create: { regionCode: 'moscow', scenarioCode: 'planned', title: 'Москва · планируемая перепланировка (ДЕМО)' },
  });
  if (await prisma.algorithmVersion.findFirst({ where: { algorithmId: algorithm.id } })) return;

  const services = new Map((await prisma.service.findMany()).map((s) => [s.code, s.id]));
  await prisma.$transaction(async (tx) => {
    const version = await tx.algorithmVersion.create({
      data: {
        algorithmId: algorithm.id,
        version: 1,
        status: 'published',
        publishedAt: new Date(),
        changeNote: 'Демо-версия',
      },
    });
    const taskIds = new Map<string, string>();
    let taskPosition = 0;
    for (const [i, s] of stages.entries()) {
      const stage = await tx.stage.create({
        data: {
          algorithmVersionId: version.id,
          key: s.key,
          title: s.title,
          visibilityCondition: s.visibilityCondition ?? undefined,
          position: i,
        },
      });
      for (const t of s.tasks) {
        const task = await tx.task.create({
          data: {
            algorithmVersionId: version.id,
            stageId: stage.id,
            key: t.key,
            title: t.title,
            description: t.description ?? null,
            isRequired: t.isRequired ?? true,
            recommendedDurationDays: t.recommendedDurationDays ?? null,
            skipWarning: t.skipWarning ?? null,
            visibilityCondition: t.visibilityCondition ?? undefined,
            rejectionReturnTaskKey: t.rejectionReturnTaskKey ?? null,
            position: taskPosition++,
            documentRequirements: {
              create: (t.documents ?? []).map((d) => ({
                categoryCode: d.category,
                isRequired: d.isRequired ?? true,
                note: d.note ?? null,
              })),
            },
            materials: {
              create: (t.materials ?? []).map((m, j) => ({ ...m, position: j })),
            },
            services: {
              create: (t.services ?? []).map((code) => ({ serviceId: services.get(code)! })),
            },
          },
        });
        taskIds.set(t.key, task.id);
      }
    }
    for (const t of stages.flatMap((s) => s.tasks)) {
      for (const dep of t.dependsOn ?? []) {
        await tx.taskDependency.create({ data: { taskId: taskIds.get(t.key)!, dependsOnTaskId: taskIds.get(dep)! } });
      }
    }
  });
  console.log('Демо-алгоритм «Москва · планируемая перепланировка» создан');
}

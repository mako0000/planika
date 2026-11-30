import { evaluateCondition, referencedQuestionKeys } from './conditions.js';
import { evaluateQuestionnaire, type QuestionDef } from './questionnaire.js';
import {
  computeTaskViews,
  planRoute,
  routeProgress,
  tasksToResetOnRejection,
  type AlgorithmDef,
  type RouteTaskRow,
} from './route.js';

const answers = (o: Record<string, string[]>) => new Map(Object.entries(o));
const when = (q: string, ...values: string[]) => ({ any: [{ all: [{ q, in: values }] }] });

describe('evaluateCondition', () => {
  it('null — всегда истина', () => {
    expect(evaluateCondition(null, answers({}))).toBe(true);
  });

  it('И внутри группы, ИЛИ между группами', () => {
    const cond = {
      any: [
        { all: [{ q: 'a', in: ['x'] }, { q: 'b', in: ['y'] }] },
        { all: [{ q: 'c', in: ['z'] }] },
      ],
    };
    expect(evaluateCondition(cond, answers({ a: ['x'], b: ['y'] }))).toBe(true);
    expect(evaluateCondition(cond, answers({ a: ['x'] }))).toBe(false);
    expect(evaluateCondition(cond, answers({ c: ['z'] }))).toBe(true);
  });

  it('для множественного выбора достаточно пересечения', () => {
    expect(evaluateCondition(when('works', 'walls'), answers({ works: ['kitchen', 'walls'] }))).toBe(true);
  });

  it('неотвеченный вопрос — ложь', () => {
    expect(evaluateCondition(when('a', 'x'), answers({}))).toBe(false);
  });

  it('некорректное условие — ложь, а не исключение', () => {
    expect(evaluateCondition({ foo: 1 }, answers({}))).toBe(false);
  });

  it('собирает ключи вопросов из условия', () => {
    expect(referencedQuestionKeys({ any: [{ all: [{ q: 'a', in: ['x'] }, { q: 'b', in: ['y'] }] }] })).toEqual([
      'a',
      'b',
    ]);
  });
});

describe('evaluateQuestionnaire', () => {
  const q = (p: Partial<QuestionDef> & { key: string; position: number }): QuestionDef => ({
    answerKind: 'single',
    isRequired: true,
    systemField: null,
    visibilityCondition: null,
    options: [],
    ...p,
  });
  const questions: QuestionDef[] = [
    q({
      key: 'scenario',
      position: 1,
      systemField: 'scenario',
      options: [
        { key: 'plan', systemValue: 'planned' },
        { key: 'done', systemValue: 'completed' },
      ],
    }),
    q({
      key: 'works',
      position: 2,
      answerKind: 'multi',
      visibilityCondition: when('scenario', 'plan'),
      options: [
        { key: 'walls', systemValue: null },
        { key: 'wet', systemValue: null },
      ],
    }),
    q({
      key: 'gas',
      position: 3,
      visibilityCondition: when('works', 'wet'),
      options: [
        { key: 'yes', systemValue: null },
        { key: 'no', systemValue: null },
      ],
    }),
    q({ key: 'comment', position: 4, answerKind: 'text', isRequired: false }),
  ];
  const stored = (o: Record<string, string[]>) =>
    Object.entries(o).map(([questionKey, optionKeys]) => ({ questionKey, optionKeys, textValue: null }));

  it('показывает вопросы по условиям и выбирает сценарий', () => {
    const s = evaluateQuestionnaire(questions, stored({ scenario: ['plan'] }));
    expect(s.visibleKeys).toEqual(['scenario', 'works', 'comment']);
    expect(s.missingRequired).toEqual(['works']);
    expect(s.isComplete).toBe(false);
    expect(s.selection.scenarioCode).toBe('planned');
  });

  it('ответы на скрытые вопросы не действуют и не включают зависимые вопросы', () => {
    // works скрыт (сценарий «уже сделано»), поэтому gas не появляется, хотя works=wet сохранён
    const s = evaluateQuestionnaire(questions, stored({ scenario: ['done'], works: ['wet'], gas: ['yes'] }));
    expect(s.visibleKeys).toEqual(['scenario', 'comment']);
    expect(s.effectiveAnswers.has('works')).toBe(false);
    expect(s.effectiveAnswers.has('gas')).toBe(false);
    expect(s.isComplete).toBe(true);
    expect(s.selection.scenarioCode).toBe('completed');
  });

  it('варианты, которых больше нет в версии анкеты, игнорируются', () => {
    const s = evaluateQuestionnaire(questions, stored({ scenario: ['removed'] }));
    expect(s.missingRequired).toContain('scenario');
    expect(s.selection.scenarioCode).toBeNull();
  });
});

describe('маршрут', () => {
  // collect → project → submit → decision; tech_conclusion — только для мокрых зон, нужен для submit
  const algorithm: AlgorithmDef = {
    stages: [
      { key: 'prep', visibilityCondition: null },
      { key: 'gas', visibilityCondition: when('gas', 'yes') },
    ],
    tasks: [
      { key: 'collect', stageKey: 'prep', visibilityCondition: null, dependsOn: [] },
      { key: 'tech_conclusion', stageKey: 'prep', visibilityCondition: when('works', 'wet'), dependsOn: [] },
      { key: 'project', stageKey: 'prep', visibilityCondition: null, dependsOn: ['collect'] },
      { key: 'submit', stageKey: 'prep', visibilityCondition: null, dependsOn: ['project', 'tech_conclusion'] },
      { key: 'decision', stageKey: 'prep', visibilityCondition: null, dependsOn: ['submit'] },
      { key: 'gas_approval', stageKey: 'gas', visibilityCondition: null, dependsOn: [] },
    ],
  };
  const row = (taskKey: string, status: RouteTaskRow['status'] = 'not_started', extra: Partial<RouteTaskRow> = {}) =>
    ({ taskKey, status, isRelevant: true, origin: 'algorithm', hiddenByAdmin: false, ...extra }) as RouteTaskRow;

  it('строит маршрут по ответам: условия задач и этапов', () => {
    const plan = planRoute(algorithm, answers({ works: ['walls'] }), []);
    expect(plan.create).toEqual(['collect', 'project', 'submit', 'decision']);
    expect(planRoute(algorithm, answers({ works: ['wet'], gas: ['yes'] }), []).create).toEqual([
      'collect',
      'tech_conclusion',
      'project',
      'submit',
      'decision',
      'gas_approval',
    ]);
  });

  it('при смене ответов выполненная задача становится неактуальной, но сохраняется (Q18)', () => {
    const existing = [row('collect', 'done'), row('tech_conclusion', 'done'), row('project')];
    const plan = planRoute(algorithm, answers({ works: ['walls'] }), existing);
    expect(plan.relevanceChanges).toEqual([{ taskKey: 'tech_conclusion', isRelevant: false }]);
    expect(plan.create).toEqual(['submit', 'decision']);
  });

  it('при возврате ответов неактуальная задача снова актуальна, без пересоздания', () => {
    const existing = [row('tech_conclusion', 'done', { isRelevant: false })];
    const plan = planRoute(algorithm, answers({ works: ['wet'] }), existing);
    expect(plan.relevanceChanges).toEqual([{ taskKey: 'tech_conclusion', isRelevant: true }]);
    expect(plan.create).not.toContain('tech_conclusion');
  });

  it('ручные задачи администратора не трогаются при перестройке (Q22)', () => {
    const existing = [row('admin_extra', 'not_started', { origin: 'manual', manualStageKey: 'prep' })];
    expect(planRoute(algorithm, answers({}), existing).relevanceChanges).toEqual([]);
  });

  it('задача ждёт незакрытых предшественников', () => {
    const views = computeTaskViews(algorithm, [row('collect'), row('project'), row('submit')]);
    const byKey = Object.fromEntries(views.map((v) => [v.taskKey, v]));
    expect(byKey.collect.availability).toBe('available');
    expect(byKey.project.availability).toBe('waiting');
    expect(byKey.project.blockedBy).toEqual(['collect']);
  });

  it('пропуск разблокирует следующие задачи с предупреждением (Q19)', () => {
    const views = computeTaskViews(algorithm, [row('collect', 'skipped'), row('project')]);
    const project = views.find((v) => v.taskKey === 'project')!;
    expect(project.availability).toBe('available');
    expect(project.skippedPrerequisites).toEqual(['collect']);
  });

  it('зависимость от неактуальной задачи не блокирует', () => {
    const views = computeTaskViews(algorithm, [
      row('project', 'done'),
      row('tech_conclusion', 'not_started', { isRelevant: false }),
      row('submit'),
    ]);
    expect(views.find((v) => v.taskKey === 'submit')!.availability).toBe('available');
  });

  it('прогресс считает только выполненные активные задачи', () => {
    expect(
      routeProgress([
        row('collect', 'done'),
        row('project', 'skipped'),
        row('submit'),
        row('tech_conclusion', 'done', { isRelevant: false }),
      ]),
    ).toEqual({ done: 1, total: 3 });
  });

  it('отказ возвращает к задаче и сбрасывает всё, что от неё зависит (Q21)', () => {
    const rows = [row('collect', 'done'), row('project', 'done'), row('submit', 'done'), row('decision', 'in_progress')];
    expect(tasksToResetOnRejection(algorithm, rows, 'project').sort()).toEqual(['decision', 'project', 'submit']);
  });
});

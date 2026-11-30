import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

// Работает на демо-контенте из сида (prisma/seed-demo-content.ts).
describe('Анкета → Маршрут (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  async function login(): Promise<{ auth: { Authorization: string }; userId: string }> {
    const email = `route-${randomUUID()}@test.planika`;
    const sent = await http().post('/auth/email/request').send({ email }).expect(200);
    const res = await http()
      .post('/auth/email/verify')
      .send({ email, code: sent.body.devCode, acceptTerms: true })
      .expect(200);
    const auth = { Authorization: `Bearer ${res.body.accessToken}` };
    const me = await http().get('/me').set(auth).expect(200);
    return { auth, userId: me.body.id };
  }

  async function newProperty(auth: { Authorization: string }): Promise<string> {
    const res = await http().post('/properties').set(auth).send({ address: 'Москва, ул. Тестовая, 1' }).expect(201);
    return res.body.id;
  }

  const baseAnswers = [
    { questionKey: 'region', optionKeys: ['moscow'] },
    { questionKey: 'property_kind', optionKeys: ['apartment'] },
    { questionKey: 'scenario', optionKeys: ['planning'] },
    { questionKey: 'has_bti', optionKeys: ['yes'] },
  ];

  type RouteTask = { key: string; status: string; availability: string; skippedPrerequisites: string[] };
  const tasksOf = (route: { stages: { tasks: RouteTask[] }[] }) =>
    Object.fromEntries(route.stages.flatMap((s) => s.tasks).map((t) => [t.key, t]));

  it('анкета показывает вопросы по условиям', async () => {
    const { auth } = await login();
    const id = await newProperty(auth);

    const empty = await http().get(`/properties/${id}/questionnaire`).set(auth).expect(200);
    expect(empty.body.questions.map((q: { key: string }) => q.key)).toEqual([
      'region',
      'property_kind',
      'scenario',
      'comment',
    ]);
    expect(empty.body.isComplete).toBe(false);

    const res = await http()
      .put(`/properties/${id}/answers`)
      .set(auth)
      .send({ answers: [{ questionKey: 'scenario', optionKeys: ['planning'] }] })
      .expect(200);
    expect(res.body.questionnaire.questions.map((q: { key: string }) => q.key)).toContain('works');
    expect(res.body.route.status).toBe('questionnaire_incomplete');
  });

  it('анкета формирует маршрут (§22)', async () => {
    const { auth } = await login();
    const id = await newProperty(auth);

    const res = await http()
      .put(`/properties/${id}/answers`)
      .set(auth)
      .send({ answers: [...baseAnswers, { questionKey: 'works', optionKeys: ['partitions'] }] })
      .expect(200);
    expect(res.body.route.status).toBe('ok');

    const { body } = await http().get(`/properties/${id}/route`).set(auth).expect(200);
    const tasks = tasksOf(body.route);
    expect(Object.keys(tasks)).toEqual(
      expect.arrayContaining(['ownership_docs', 'expert_check', 'project', 'submit_application', 'decision']),
    );
    expect(tasks.tech_conclusion).toBeUndefined(); // только для несущих стен и мокрых зон
    expect(tasks.bti_docs).toBeUndefined(); // техпаспорт есть
    expect(tasks.ownership_docs.availability).toBe('available');
    expect(tasks.project.availability).toBe('waiting');

    const property = await prisma.property.findUniqueOrThrow({ where: { id } });
    expect(property).toMatchObject({ regionCode: 'moscow', kind: 'residential' });
  });

  it('изменение ответов сохраняет выполненные задачи (§22)', async () => {
    const { auth } = await login();
    const id = await newProperty(auth);
    const put = (works: string[]) =>
      http()
        .put(`/properties/${id}/answers`)
        .set(auth)
        .send({ answers: [...baseAnswers, { questionKey: 'works', optionKeys: works }] })
        .expect(200);

    await put(['wet_zones']);
    await http()
      .put(`/properties/${id}/route/tasks/ownership_docs/status`)
      .set(auth)
      .send({ status: 'done' })
      .expect(200);
    await http()
      .put(`/properties/${id}/route/tasks/tech_conclusion/status`)
      .set(auth)
      .send({ status: 'done' })
      .expect(200);

    // Убрали мокрые зоны — техзаключение больше не нужно, но и не потеряно
    await put(['partitions']);
    let route = (await http().get(`/properties/${id}/route`).set(auth).expect(200)).body.route;
    expect(tasksOf(route).tech_conclusion).toBeUndefined();
    expect(tasksOf(route).ownership_docs.status).toBe('done');

    // Вернули — задача снова на месте, выполненной
    await put(['partitions', 'wet_zones']);
    route = (await http().get(`/properties/${id}/route`).set(auth).expect(200)).body.route;
    expect(tasksOf(route).tech_conclusion.status).toBe('done');
  });

  it('этап закрывается без файла, но нельзя выполнить задачу, ждущую предыдущих', async () => {
    const { auth } = await login();
    const id = await newProperty(auth);
    await http()
      .put(`/properties/${id}/answers`)
      .set(auth)
      .send({ answers: [...baseAnswers, { questionKey: 'works', optionKeys: ['partitions'] }] })
      .expect(200);

    const blocked = await http()
      .put(`/properties/${id}/route/tasks/project/status`)
      .set(auth)
      .send({ status: 'done' })
      .expect(409);
    expect(blocked.body.code).toBe('TASK_WAITING');

    const res = await http()
      .put(`/properties/${id}/route/tasks/ownership_docs/status`)
      .set(auth)
      .send({ status: 'done' })
      .expect(200);
    expect(tasksOf(res.body.route).project.availability).toBe('available');
    expect(res.body.route.progress.done).toBe(1);
  });

  it('пропуск разблокирует следующие задачи и не считается выполнением', async () => {
    const { auth } = await login();
    const id = await newProperty(auth);
    await http()
      .put(`/properties/${id}/answers`)
      .set(auth)
      .send({ answers: [...baseAnswers, { questionKey: 'works', optionKeys: ['partitions'] }] })
      .expect(200);

    const res = await http()
      .put(`/properties/${id}/route/tasks/ownership_docs/status`)
      .set(auth)
      .send({ status: 'skipped' })
      .expect(200);
    const project = tasksOf(res.body.route).project;
    expect(project.availability).toBe('available');
    expect(project.skippedPrerequisites).toEqual(['Соберите правоустанавливающие документы']);
    expect(res.body.route.progress.done).toBe(0);
  });

  it('отказ возвращает маршрут к проекту', async () => {
    const { auth } = await login();
    const id = await newProperty(auth);
    await http()
      .put(`/properties/${id}/answers`)
      .set(auth)
      .send({ answers: [...baseAnswers, { questionKey: 'works', optionKeys: ['partitions'] }] })
      .expect(200);
    for (const key of ['ownership_docs', 'project', 'submit_application']) {
      await http().put(`/properties/${id}/route/tasks/${key}/status`).set(auth).send({ status: 'done' }).expect(200);
    }

    await http()
      .post(`/properties/${id}/route/tasks/ownership_docs/rejection`)
      .set(auth)
      .send({})
      .expect(400);
    const res = await http()
      .post(`/properties/${id}/route/tasks/submit_application/rejection`)
      .set(auth)
      .send({ note: 'Не хватает листа с экспликацией' })
      .expect(200);
    expect(res.body.returnedTo).toBe('project');

    const tasks = tasksOf(res.body.route);
    expect(tasks.ownership_docs.status).toBe('done');
    expect(tasks.project).toMatchObject({ status: 'not_started', needsAttention: true });
    expect(tasks.submit_application.status).toBe('not_started');
  });

  it('смена сценария строит новый маршрут, старый уходит в историю', async () => {
    const { auth } = await login();
    const id = await newProperty(auth);
    await http()
      .put(`/properties/${id}/answers`)
      .set(auth)
      .send({ answers: [...baseAnswers, { questionKey: 'works', optionKeys: ['partitions'] }] })
      .expect(200);

    const res = await http()
      .put(`/properties/${id}/answers`)
      .set(auth)
      .send({ answers: [{ questionKey: 'scenario', optionKeys: ['already_done'] }] })
      .expect(200);
    // Для «уже сделанной» перепланировки демо-алгоритма нет
    expect(res.body.route).toMatchObject({ status: 'no_algorithm', scenarioCode: 'completed' });
    // Прежний маршрут остаётся активным, пока нового алгоритма нет
    expect((await http().get(`/properties/${id}/route`).set(auth).expect(200)).body.route).not.toBeNull();
  });

  it('неизвестные вопросы и варианты отклоняются', async () => {
    const { auth } = await login();
    const id = await newProperty(auth);
    await http()
      .put(`/properties/${id}/answers`)
      .set(auth)
      .send({ answers: [{ questionKey: 'nope', optionKeys: ['x'] }] })
      .expect(400);
    await http()
      .put(`/properties/${id}/answers`)
      .set(auth)
      .send({ answers: [{ questionKey: 'region', optionKeys: ['moscow', 'spb'] }] })
      .expect(400);
  });

  describe('права', () => {
    it('чужой маршрут недоступен', async () => {
      const alice = await login();
      const bob = await login();
      const id = await newProperty(alice.auth);
      await http().get(`/properties/${id}/questionnaire`).set(bob.auth).expect(404);
      await http().get(`/properties/${id}/route`).set(bob.auth).expect(404);
      await http().put(`/properties/${id}/answers`).set(bob.auth).send({ answers: baseAnswers }).expect(404);
    });

    it('наблюдатель видит, но не меняет; редактор меняет', async () => {
      const owner = await login();
      const viewer = await login();
      const editor = await login();
      const id = await newProperty(owner.auth);
      for (const [member, role] of [
        [viewer, 'viewer'],
        [editor, 'editor'],
      ] as const) {
        await prisma.propertyMember.create({
          data: { propertyId: id, userId: member.userId, role, invitedBy: owner.userId, acceptedAt: new Date() },
        });
      }
      const answers = { answers: [...baseAnswers, { questionKey: 'works', optionKeys: ['partitions'] }] };

      await http().get(`/properties/${id}/questionnaire`).set(viewer.auth).expect(200);
      await http().put(`/properties/${id}/answers`).set(viewer.auth).send(answers).expect(403);
      await http().put(`/properties/${id}/answers`).set(editor.auth).send(answers).expect(200);
      await http()
        .put(`/properties/${id}/route/tasks/ownership_docs/status`)
        .set(viewer.auth)
        .send({ status: 'done' })
        .expect(403);
      await http().get(`/properties/${id}/route`).set(viewer.auth).expect(200);
    });
  });
});

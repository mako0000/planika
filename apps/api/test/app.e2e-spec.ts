import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

describe('API (e2e)', () => {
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

  /** Регистрирует нового клиента по email-коду и возвращает токен. */
  async function registerClient(): Promise<{ token: string; email: string }> {
    const email = `client-${randomUUID()}@test.planika`;
    const sent = await http().post('/auth/email/request').send({ email }).expect(200);
    const res = await http()
      .post('/auth/email/verify')
      .send({ email, code: sent.body.devCode, acceptTerms: true, acquisition: { utmSource: 'e2e' } })
      .expect(200);
    expect(res.body.isNewUser).toBe(true);
    return { token: res.body.accessToken, email };
  }

  it('GET /health отвечает без входа', async () => {
    await http().get('/health').expect(200, { status: 'ok' });
  });

  it('каталог услуг доступен без входа', async () => {
    const res = await http().get('/services').expect(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('закрытые эндпоинты требуют входа', async () => {
    await http().get('/me').expect(401);
    await http().get('/properties').set('Authorization', 'Bearer garbage').expect(401);
  });

  describe('вход по email-коду', () => {
    it('регистрация без согласия отклоняется, но код остаётся действительным', async () => {
      const email = `noterms-${randomUUID()}@test.planika`;
      const sent = await http().post('/auth/email/request').send({ email }).expect(200);
      const res = await http().post('/auth/email/verify').send({ email, code: sent.body.devCode }).expect(400);
      expect(res.body.code).toBe('TERMS_REQUIRED');

      await http()
        .post('/auth/email/verify')
        .send({ email, code: sent.body.devCode, acceptTerms: true })
        .expect(200);
    });

    it('зарегистрированному пользователю согласие повторно не нужно', async () => {
      const { email } = await registerClient();
      await prisma.authCode.updateMany({ where: { email }, data: { createdAt: new Date(0) } });
      const sent = await http().post('/auth/email/request').send({ email }).expect(200);
      const res = await http().post('/auth/email/verify').send({ email, code: sent.body.devCode }).expect(200);
      expect(res.body.isNewUser).toBe(false);
    });

    it('неверный код отклоняется', async () => {
      const email = `wrong-${randomUUID()}@test.planika`;
      const sent = await http().post('/auth/email/request').send({ email }).expect(200);
      const wrong = sent.body.devCode === '000000' ? '111111' : '000000';
      await http().post('/auth/email/verify').send({ email, code: wrong, acceptTerms: true }).expect(401);
    });

    it('повторный запрос кода раньше чем через минуту отклоняется', async () => {
      const email = `resend-${randomUUID()}@test.planika`;
      await http().post('/auth/email/request').send({ email }).expect(200);
      await http().post('/auth/email/request').send({ email }).expect(429);
    });

    it('новый клиент получает токен, согласия и источник привлечения фиксируются', async () => {
      const { token, email } = await registerClient();
      const me = await http().get('/me').set('Authorization', `Bearer ${token}`).expect(200);
      expect(me.body).toMatchObject({ contactEmail: email, loginMethods: ['email'], staffRole: null });

      const user = await prisma.user.findUniqueOrThrow({
        where: { id: me.body.id },
        include: { consents: true, acquisitionSource: true },
      });
      expect(user.consents.map((c) => c.kind).sort()).toEqual(['privacy_policy', 'terms']);
      expect(user.acquisitionSource?.utmSource).toBe('e2e');
    });

    it('код одноразовый', async () => {
      const email = `once-${randomUUID()}@test.planika`;
      const sent = await http().post('/auth/email/request').send({ email }).expect(200);
      const body = { email, code: sent.body.devCode, acceptTerms: true };
      await http().post('/auth/email/verify').send(body).expect(200);
      await http().post('/auth/email/verify').send(body).expect(401);
    });
  });

  describe('объекты', () => {
    it('клиент создаёт объект и видит его в списке', async () => {
      const { token } = await registerClient();
      const auth = { Authorization: `Bearer ${token}` };
      const created = await http()
        .post('/properties')
        .set(auth)
        .send({ address: 'Москва, ул. Тестовая, д. 1, кв. 2' })
        .expect(201);
      const list = await http().get('/properties').set(auth).expect(200);
      expect(list.body.map((p: { id: string }) => p.id)).toContain(created.body.id);
    });

    it('некорректные данные отклоняются валидацией', async () => {
      const { token } = await registerClient();
      await http().post('/properties').set('Authorization', `Bearer ${token}`).send({ address: '' }).expect(400);
    });

    it('чужой объект недоступен (§22: «чужой заказ недоступен»)', async () => {
      const alice = await registerClient();
      const bob = await registerClient();
      const created = await http()
        .post('/properties')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ address: 'Москва, ул. Алисы, д. 1' })
        .expect(201);

      await http().get(`/properties/${created.body.id}`).set('Authorization', `Bearer ${bob.token}`).expect(404);
      const bobList = await http().get('/properties').set('Authorization', `Bearer ${bob.token}`).expect(200);
      expect(bobList.body).toEqual([]);
    });
  });

  describe('админка', () => {
    it('клиенту запрещена, персоналу доступна', async () => {
      const client = await registerClient();
      await http().get('/admin/clients').set('Authorization', `Bearer ${client.token}`).expect(403);

      const admin = await registerClient();
      const me = await http().get('/me').set('Authorization', `Bearer ${admin.token}`).expect(200);
      await prisma.platformStaff.create({ data: { userId: me.body.id, role: 'admin' } });

      const res = await http().get('/admin/clients').set('Authorization', `Bearer ${admin.token}`).expect(200);
      expect(res.body.some((u: { id: string }) => u.id === me.body.id)).toBe(true);
    });
  });
});

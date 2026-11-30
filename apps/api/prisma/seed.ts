// Базовые справочники и первый Владелец платформы. Идемпотентен: можно запускать повторно.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { loadEnv, readConfig } from '../src/config.js';
import { seedDemoContent } from './seed-demo-content.js';

loadEnv();
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: readConfig().databaseUrl }) });

const regions = [{ code: 'moscow', name: 'Москва', isActive: true }];

const scenarios = [
  { code: 'planned', name: 'Планируемая перепланировка' },
  { code: 'completed', name: 'Выполненная перепланировка' },
  { code: 'acceptance', name: 'Актирование ремонта' },
];

const documentCategories = [
  { code: 'ownership', name: 'Правоустанавливающие документы' },
  { code: 'bti', name: 'Документы БТИ / техпаспорт' },
  { code: 'egrn', name: 'Выписка ЕГРН' },
  { code: 'project', name: 'Проект перепланировки' },
  { code: 'technical_conclusion', name: 'Техническое заключение' },
  { code: 'application', name: 'Заявления и обращения' },
  { code: 'decision', name: 'Решения и распоряжения' },
  { code: 'act', name: 'Акты' },
  { code: 'other', name: 'Прочее' },
].map((c, i) => ({ ...c, position: i }));

// Каталог из ТЗ §8. Цены «от» задаёт администратор — здесь пусто.
const services = [
  { code: 'expert_consultation', title: 'Консультация по согласуемости', performerTitle: 'Эксперт' },
  { code: 'document_review', title: 'Проверка документов', performerTitle: 'Согласователь' },
  { code: 'design_documentation', title: 'Проектно-техническая документация', performerTitle: 'Проектировщик' },
  { code: 'technical_plan', title: 'Технический план', performerTitle: 'Кадастровый инженер' },
  { code: 'measurements', title: 'Обмеры', performerTitle: 'Замерщик' },
  { code: 'support', title: 'Сопровождение согласования', performerTitle: 'Согласователь' },
  { code: 'turnkey', title: 'Согласование под ключ', performerTitle: 'ПЛАНИКА' },
].map((s, i) => ({ ...s, position: i }));

async function main() {
  for (const r of regions) {
    await prisma.region.upsert({ where: { code: r.code }, update: r, create: r });
  }
  for (const s of scenarios) {
    await prisma.scenario.upsert({ where: { code: s.code }, update: s, create: s });
  }
  for (const c of documentCategories) {
    await prisma.documentCategory.upsert({ where: { code: c.code }, update: c, create: c });
  }
  for (const s of services) {
    await prisma.service.upsert({ where: { code: s.code }, update: s, create: s });
  }

  // ПЛАНИКА как Исполнитель (ADR 0001).
  const platform = await prisma.contractor.findFirst({ where: { legalForm: 'platform' } });
  const planika =
    platform ??
    (await prisma.contractor.create({
      data: { name: 'ПЛАНИКА', legalForm: 'platform', status: 'approved', approvedAt: new Date() },
    }));
  const turnkey = await prisma.service.findUniqueOrThrow({ where: { code: 'turnkey' } });
  await prisma.contractorService.upsert({
    where: { contractorId_serviceId: { contractorId: planika.id, serviceId: turnkey.id } },
    update: {},
    create: { contractorId: planika.id, serviceId: turnkey.id },
  });

  // Первый Владелец платформы — входит по email-коду.
  const ownerEmail = (process.env.SEED_OWNER_EMAIL ?? 'owner@planika.test').toLowerCase();
  const identity = await prisma.authIdentity.findUnique({
    where: { provider_providerSubject: { provider: 'email', providerSubject: ownerEmail } },
  });
  const ownerId =
    identity?.userId ??
    (
      await prisma.user.create({
        data: {
          displayName: 'Владелец платформы',
          contactEmail: ownerEmail,
          authIdentities: { create: { provider: 'email', providerSubject: ownerEmail, verifiedAt: new Date() } },
        },
      })
    ).id;
  await prisma.platformStaff.upsert({
    where: { userId: ownerId },
    update: { role: 'platform_owner', revokedAt: null },
    create: { userId: ownerId, role: 'platform_owner' },
  });

  await seedDemoContent(prisma);

  console.log(`Сид готов. Владелец платформы: ${ownerEmail}`);
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}

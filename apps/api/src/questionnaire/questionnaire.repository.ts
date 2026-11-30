import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { evaluateQuestionnaire, type QuestionDef, type QuestionnaireState } from '../route-engine/questionnaire.js';

/** Загружает опубликованную анкету и ответы объекта, считает её состояние. */
@Injectable()
export class QuestionnaireRepository {
  constructor(private readonly prisma: PrismaService) {}

  async loadPublished() {
    const version = await this.prisma.questionnaireVersion.findFirst({
      where: { status: 'published' },
      include: {
        questions: { orderBy: { position: 'asc' }, include: { options: { orderBy: { position: 'asc' } } } },
      },
    });
    if (!version) throw new NotFoundException('Анкета ещё не опубликована');
    return version;
  }

  async stateFor(propertyId: string): Promise<{
    version: Awaited<ReturnType<QuestionnaireRepository['loadPublished']>>;
    answers: { questionKey: string; optionKeys: string[]; textValue: string | null }[];
    state: QuestionnaireState;
  }> {
    const version = await this.loadPublished();
    const answers = await this.prisma.propertyAnswer.findMany({
      where: { propertyId },
      select: { questionKey: true, optionKeys: true, textValue: true },
    });
    const defs: QuestionDef[] = version.questions.map((q) => ({
      key: q.key,
      answerKind: q.answerKind,
      isRequired: q.isRequired,
      systemField: q.systemField,
      visibilityCondition: q.visibilityCondition,
      position: q.position,
      options: q.options.map((o) => ({ key: o.key, systemValue: o.systemValue })),
    }));
    return { version, answers, state: evaluateQuestionnaire(defs, answers) };
  }
}

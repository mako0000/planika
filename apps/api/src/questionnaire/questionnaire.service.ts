import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { RouteService } from '../route/route.service.js';
import { QuestionnaireRepository } from './questionnaire.repository.js';

export interface AnswerInput {
  questionKey: string;
  optionKeys?: string[];
  textValue?: string;
}

@Injectable()
export class QuestionnaireService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: QuestionnaireRepository,
    private readonly routes: RouteService,
  ) {}

  /** Анкета объекта: видимые вопросы с текущими ответами и итог (§5.3). */
  async view(propertyId: string) {
    const { version, answers, state } = await this.repo.stateFor(propertyId);
    const answerByKey = new Map(answers.map((a) => [a.questionKey, a]));
    const visible = new Set(state.visibleKeys);
    return {
      version: version.version,
      isComplete: state.isComplete,
      missingRequired: state.missingRequired,
      selection: state.selection,
      questions: version.questions
        .filter((q) => visible.has(q.key))
        .map((q) => ({
          key: q.key,
          text: q.text,
          helpText: q.helpText,
          answerKind: q.answerKind,
          isRequired: q.isRequired,
          options: q.options.map((o) => ({ key: o.key, label: o.label })),
          answer: answerByKey.has(q.key)
            ? { optionKeys: answerByKey.get(q.key)!.optionKeys, textValue: answerByKey.get(q.key)!.textValue }
            : null,
        })),
    };
  }

  /**
   * Сохраняет ответы и сразу перестраивает Маршрут (§6.2).
   * Ответы проверяются по опубликованной версии анкеты; пустой ответ удаляет сохранённый.
   */
  async saveAnswers(propertyId: string, input: AnswerInput[], actorUserId: string) {
    const version = await this.repo.loadPublished();
    const questions = new Map(version.questions.map((q) => [q.key, q]));

    for (const a of input) {
      const q = questions.get(a.questionKey);
      if (!q) throw new BadRequestException(`Неизвестный вопрос: ${a.questionKey}`);
      const keys = a.optionKeys ?? [];
      if (q.answerKind === 'text' && keys.length) {
        throw new BadRequestException(`Вопрос ${q.key} принимает текст`);
      }
      if (q.answerKind !== 'text') {
        if (a.textValue) throw new BadRequestException(`Вопрос ${q.key} принимает варианты ответа`);
        if (q.answerKind === 'single' && keys.length > 1) {
          throw new BadRequestException(`В вопросе ${q.key} можно выбрать один вариант`);
        }
        const unknown = keys.filter((k) => !q.options.some((o) => o.key === k));
        if (unknown.length) throw new BadRequestException(`Неизвестные варианты в ${q.key}: ${unknown.join(', ')}`);
      }
    }

    await this.prisma.$transaction(async (tx) => {
      for (const a of input) {
        const optionKeys = [...new Set(a.optionKeys ?? [])];
        const textValue = a.textValue?.trim() || null;
        const where = { propertyId_questionKey: { propertyId, questionKey: a.questionKey } };
        if (!optionKeys.length && !textValue) {
          await tx.propertyAnswer.deleteMany({ where: { propertyId, questionKey: a.questionKey } });
          continue;
        }
        const data = { optionKeys, textValue, questionnaireVersionId: version.id, answeredBy: actorUserId };
        await tx.propertyAnswer.upsert({
          where,
          update: { ...data, answeredAt: new Date() },
          create: { propertyId, questionKey: a.questionKey, ...data },
        });
      }
    });

    // Регион и тип помещения кешируются в карточке объекта.
    const { state } = await this.repo.stateFor(propertyId);
    await this.prisma.property.update({
      where: { id: propertyId },
      data: {
        regionCode: state.selection.regionCode,
        kind: state.selection.propertyKind as 'residential' | 'non_residential' | null,
      },
    });

    const route = await this.routes.sync(propertyId, actorUserId);
    return { questionnaire: await this.view(propertyId), route };
  }
}

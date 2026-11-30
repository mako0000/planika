import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { CurrentAuth, type AuthContext } from '../auth/auth.decorators.js';
import { PropertiesService } from '../properties/properties.service.js';
import { QuestionnaireService } from '../questionnaire/questionnaire.service.js';
import { RouteService } from './route.service.js';

const propertyId = z.uuid();
const taskKey = z.string().min(1).max(100);

const saveAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        questionKey: z.string().min(1).max(100),
        optionKeys: z.array(z.string().min(1).max(100)).max(50).optional(),
        textValue: z.string().max(2000).optional(),
      }),
    )
    .min(1)
    .max(200),
});

const setStatusSchema = z.object({ status: z.enum(['not_started', 'in_progress', 'done', 'skipped']) });
const rejectionSchema = z.object({ note: z.string().trim().max(2000).optional() });

/** Анкета и Маршрут объекта. Смотреть — участники объекта, менять — клиент и редакторы. */
@Controller('properties/:propertyId')
export class PropertyRouteController {
  constructor(
    private readonly properties: PropertiesService,
    private readonly questionnaire: QuestionnaireService,
    private readonly routes: RouteService,
  ) {}

  @Get('questionnaire')
  async getQuestionnaire(@CurrentAuth() auth: AuthContext, @Param('propertyId', { schema: propertyId }) id: string) {
    await this.properties.assertAccess(auth, id, 'view');
    return this.questionnaire.view(id);
  }

  @Put('answers')
  async saveAnswers(
    @CurrentAuth() auth: AuthContext,
    @Param('propertyId', { schema: propertyId }) id: string,
    @Body({ schema: saveAnswersSchema }) body: z.infer<typeof saveAnswersSchema>,
  ) {
    await this.properties.assertAccess(auth, id, 'edit');
    return this.questionnaire.saveAnswers(id, body.answers, auth.userId);
  }

  @Get('route')
  async getRoute(@CurrentAuth() auth: AuthContext, @Param('propertyId', { schema: propertyId }) id: string) {
    await this.properties.assertAccess(auth, id, 'view');
    return { route: await this.routes.view(id) };
  }

  @Put('route/tasks/:taskKey/status')
  async setStatus(
    @CurrentAuth() auth: AuthContext,
    @Param('propertyId', { schema: propertyId }) id: string,
    @Param('taskKey', { schema: taskKey }) key: string,
    @Body({ schema: setStatusSchema }) body: z.infer<typeof setStatusSchema>,
  ) {
    await this.properties.assertAccess(auth, id, 'edit');
    await this.routes.setStatus(id, key, body.status, auth.userId);
    return { route: await this.routes.view(id) };
  }

  @Post('route/tasks/:taskKey/rejection')
  @HttpCode(200)
  async reportRejection(
    @CurrentAuth() auth: AuthContext,
    @Param('propertyId', { schema: propertyId }) id: string,
    @Param('taskKey', { schema: taskKey }) key: string,
    @Body({ schema: rejectionSchema }) body: z.infer<typeof rejectionSchema>,
  ) {
    await this.properties.assertAccess(auth, id, 'edit');
    const result = await this.routes.reportRejection(id, key, body.note, auth.userId);
    return { ...result, route: await this.routes.view(id) };
  }
}

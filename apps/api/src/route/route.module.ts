import { Module } from '@nestjs/common';
import { PropertiesModule } from '../properties/properties.module.js';
import { QuestionnaireRepository } from '../questionnaire/questionnaire.repository.js';
import { QuestionnaireService } from '../questionnaire/questionnaire.service.js';
import { PropertyRouteController } from './property-route.controller.js';
import { RouteService } from './route.service.js';

/** Анкета → Алгоритм → Маршрут: ядро согласования (ТЗ §5.3, §6). */
@Module({
  imports: [PropertiesModule],
  controllers: [PropertyRouteController],
  providers: [QuestionnaireRepository, QuestionnaireService, RouteService],
})
export class RouteModule {}

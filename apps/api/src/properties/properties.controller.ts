import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { CurrentAuth, type AuthContext } from '../auth/auth.decorators.js';
import { PropertiesService } from './properties.service.js';

const createPropertySchema = z.object({
  address: z.string().trim().min(5, 'Укажите адрес').max(500),
  title: z.string().trim().max(100).optional(),
});

@Controller('properties')
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return this.properties.listForUser(auth.userId);
  }

  @Post()
  create(
    @CurrentAuth() auth: AuthContext,
    @Body({ schema: createPropertySchema }) body: z.infer<typeof createPropertySchema>,
  ) {
    return this.properties.create(auth.userId, body);
  }

  @Get(':id')
  get(@CurrentAuth() auth: AuthContext, @Param('id', { schema: z.uuid() }) id: string) {
    return this.properties.getForUser(auth, id);
  }
}

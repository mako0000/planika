import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { loadEnv, readConfig } from './config.js';

loadEnv();

const { AppModule } = await import('./app.module.js');
const { setupApp } = await import('./setup-app.js');

const app = await NestFactory.create(AppModule);
setupApp(app);
await app.listen(readConfig().port);

import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { CONFIG, type AppConfig } from './infrastructure/config.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api', { exclude: ['mcp', 'health/live', 'health/ready'] });
  app.disable('x-powered-by');
  app.enableShutdownHooks();

  // Собранный интерфейс отдаёт сам API: один контейнер, один адрес, без CORS
  const web = join(__dirname, '../../web/dist');
  if (existsSync(web)) app.useStaticAssets(web);

  const { PORT } = app.get<AppConfig>(CONFIG);
  await app.listen(PORT);
  new Logger('App').log(`Дашборд: http://localhost:${PORT}, MCP: http://localhost:${PORT}/mcp`);
}

void bootstrap();

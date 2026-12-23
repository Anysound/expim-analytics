import { Global, Module } from '@nestjs/common';
import { AlertService } from './alert.service.js';
import { CONFIG, loadConfig } from './config.js';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({
  providers: [{ provide: CONFIG, useFactory: () => loadConfig() }, PrismaService, AlertService],
  exports: [CONFIG, PrismaService, AlertService],
})
export class InfrastructureModule {}

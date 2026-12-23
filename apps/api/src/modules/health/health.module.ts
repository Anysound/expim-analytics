import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Процесс жив */
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  /** Готов отвечать: база доступна. Качество данных сюда не входит: из-за него перезапуск не поможет. */
  @Get('ready')
  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException('База данных недоступна');
    }
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}

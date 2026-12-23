import { Controller, Get, Module } from '@nestjs/common';
import type { DataQuality } from '@expim/contracts';
import { QualityService } from './quality.service.js';

@Controller('quality')
export class QualityController {
  constructor(private readonly quality: QualityService) {}

  @Get()
  check(): Promise<DataQuality> {
    return this.quality.check();
  }
}

@Module({ controllers: [QualityController], providers: [QualityService], exports: [QualityService] })
export class QualityModule {}

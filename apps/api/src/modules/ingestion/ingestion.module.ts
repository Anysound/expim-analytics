import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { QualityModule } from '../quality/quality.module.js';
import { ImportController } from './import.controller.js';
import { ImportScheduler } from './import.scheduler.js';
import { ImportService } from './import.service.js';
import { DemoOzonSource, DemoWbSource } from './sources/demo/demo.sources.js';
import { MARKETPLACE_SOURCES } from './sources/source.js';

@Module({
  imports: [CatalogModule, QualityModule],
  controllers: [ImportController],
  providers: [
    ImportService,
    ImportScheduler,
    // Настоящие API подключаются здесь
    { provide: MARKETPLACE_SOURCES, useFactory: () => [new DemoOzonSource(), new DemoWbSource()] },
  ],
  exports: [ImportService],
})
export class IngestionModule {}

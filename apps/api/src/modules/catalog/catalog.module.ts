import { Module } from '@nestjs/common';
import { CatalogService } from './catalog.service.js';
import { CATALOG_SOURCE, DemoCatalogSource } from './catalog.source.js';

@Module({
  providers: [CatalogService, { provide: CATALOG_SOURCE, useClass: DemoCatalogSource }],
  exports: [CatalogService],
})
export class CatalogModule {}

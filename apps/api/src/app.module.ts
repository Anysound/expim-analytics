import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { InfrastructureModule } from './infrastructure/infrastructure.module.js';
import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { AssistantModule } from './modules/assistant/assistant.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { IngestionModule } from './modules/ingestion/ingestion.module.js';

@Module({
  imports: [ScheduleModule.forRoot(), InfrastructureModule, IngestionModule, AnalyticsModule, AssistantModule, HealthModule],
})
export class AppModule {}

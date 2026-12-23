import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import { QualityModule } from '../quality/quality.module.js';
import { AnalyticsTools } from './analytics-tools.js';
import { AssistantController } from './assistant.controller.js';
import { AssistantService } from './assistant.service.js';
import { LlmClient } from './llm.client.js';
import { McpController } from './mcp.controller.js';

@Module({
  imports: [AnalyticsModule, QualityModule],
  controllers: [AssistantController, McpController],
  providers: [AssistantService, AnalyticsTools, LlmClient],
})
export class AssistantModule {}

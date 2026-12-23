import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { z } from 'zod';
import type { AssistantAnswer, AssistantStatus } from '@expim/contracts';
import { parseOrBadRequest, periodQuery } from '../../common/period.js';
import { AssistantService } from './assistant.service.js';

const askBody = z.object({ question: z.string().trim().min(3, 'Слишком короткий вопрос').max(1000), period: periodQuery });
const quickBody = z.object({ id: z.enum(['losses', 'restock', 'changes']), period: periodQuery });

@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('status')
  status(): AssistantStatus {
    return this.assistant.status();
  }

  @Post('ask')
  @HttpCode(200)
  ask(@Body() body: unknown): Promise<AssistantAnswer> {
    const { question, period } = parseOrBadRequest(askBody, body);
    return this.assistant.ask(question, period);
  }

  @Post('quick')
  @HttpCode(200)
  quick(@Body() body: unknown): Promise<AssistantAnswer> {
    const { id, period } = parseOrBadRequest(quickBody, body);
    return this.assistant.quick(id, period);
  }
}

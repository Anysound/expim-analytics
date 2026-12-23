import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { CONFIG, type AppConfig } from '../../infrastructure/config.js';

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] | undefined }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface ToolSpec {
  type: 'function';
  function: { name: string; description: string; parameters: unknown };
}

const responseSchema = z.object({
  choices: z.array(z.object({
    message: z.object({
      content: z.string().nullish(),
      tool_calls: z.array(z.object({
        id: z.string(),
        type: z.literal('function').default('function'),
        function: z.object({ name: z.string(), arguments: z.string() }),
      })).nullish(),
    }),
  })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).nullish(),
});

const TIMEOUT_MS = 60_000;
const MAX_ATTEMPTS = 3;

/** Любой OpenAI-совместимый API: OpenAI, DeepSeek, Qwen, OpenRouter, локальный Ollama */
@Injectable()
export class LlmClient {
  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  get model(): string | null {
    return this.config.AI_API_KEY && this.config.AI_MODEL ? this.config.AI_MODEL : null;
  }

  async chat(messages: ChatMessage[], tools: ToolSpec[]) {
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(`${this.config.AI_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.config.AI_API_KEY}` },
        body: JSON.stringify({ model: this.model, messages, ...(tools.length > 0 && { tools }) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) {
        const parsed = responseSchema.parse(await response.json());
        const message = parsed.choices[0]!.message;
        return {
          content: message.content ?? null,
          toolCalls: message.tool_calls ?? [],
          inputTokens: parsed.usage?.prompt_tokens ?? 0,
          outputTokens: parsed.usage?.completion_tokens ?? 0,
        };
      }
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt === MAX_ATTEMPTS) {
        throw new Error(`ИИ-провайдер ответил ${response.status}: ${(await response.text()).slice(0, 300)}`);
      }
      await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
    }
  }
}

import 'dotenv/config';
import { z } from 'zod';

const optional = z.string().trim().transform((v) => v || undefined).optional();
const price = z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().nonnegative().optional());

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().default(3000),
  /** Ставка налога от выручки, проценты */
  TAX_RATE_PCT: z.coerce.number().min(0).max(100).default(6),
  /** Сколько последних дней перечитывать: маркетплейсы правят отчёты задним числом */
  IMPORT_LOOKBACK_DAYS: z.coerce.number().int().min(1).default(14),
  IMPORT_CRON: z.string().default('0 6 * * *'),
  /** Куда сообщать о сбоях: вебхук n8n, Telegram-бота и т.п. */
  ALERT_WEBHOOK_URL: optional,
  AI_BASE_URL: z.url().default('https://api.openai.com/v1'),
  AI_API_KEY: optional,
  AI_MODEL: optional,
  /** Цена за 1 млн токенов, доллары. Нужна только для учёта расходов */
  AI_PRICE_INPUT: price,
  AI_PRICE_OUTPUT: price,
});

export type AppConfig = z.infer<typeof schema>;
export const CONFIG = Symbol('CONFIG');

/** Неверная настройка останавливает запуск сразу, а не всплывает ошибкой в расчётах */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = schema.safeParse(env);
  if (!result.success) {
    const details = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Ошибка в настройках окружения:\n${details}`);
  }
  return result.data;
}

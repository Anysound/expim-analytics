import { Inject, Injectable, Logger } from '@nestjs/common';
import { CONFIG, type AppConfig } from './config.js';

/** Сообщает о сбоях наружу. Ошибка отправки не должна ломать основной процесс. */
@Injectable()
export class AlertService {
  private readonly logger = new Logger(AlertService.name);

  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  async send(event: string, message: string): Promise<void> {
    this.logger.warn(`${event}: ${message}`);
    if (!this.config.ALERT_WEBHOOK_URL) return;
    try {
      const response = await fetch(this.config.ALERT_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event, message, at: new Date().toISOString() }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) this.logger.error(`Вебхук ответил ${response.status}`);
    } catch (error) {
      this.logger.error(`Вебхук недоступен: ${String(error)}`);
    }
  }
}

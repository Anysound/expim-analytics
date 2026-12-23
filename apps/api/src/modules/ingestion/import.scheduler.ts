import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { AlertService } from '../../infrastructure/alert.service.js';
import { CONFIG, type AppConfig } from '../../infrastructure/config.js';
import { QualityService } from '../quality/quality.service.js';
import { ImportService } from './import.service.js';

@Injectable()
export class ImportScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(ImportScheduler.name);

  constructor(
    private readonly imports: ImportService,
    private readonly quality: QualityService,
    private readonly alerts: AlertService,
    private readonly registry: SchedulerRegistry,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.imports.closeInterrupted();
    const job = CronJob.from({
      cronTime: this.config.IMPORT_CRON, timeZone: 'Europe/Moscow', onTick: () => this.refresh(),
    });
    this.registry.addCronJob('daily-import', job);
    job.start();
    // Догоняем пропущенное, не задерживая запуск сервиса
    void this.refresh();
  }

  /** Загрузка и сразу проверка данных: о проблеме узнаём до того, как её увидит собственник */
  async refresh(): Promise<void> {
    try {
      await this.imports.importAll();
      const quality = await this.quality.check();
      const failed = quality.checks.filter((c) => c.status === 'error');
      if (failed.length > 0) {
        await this.alerts.send('quality.failed', failed.map((c) => `${c.title}: ${c.detail}`).join('; '));
      }
    } catch (error) {
      this.logger.error(error);
      await this.alerts.send('import.failed', String(error));
    }
  }
}

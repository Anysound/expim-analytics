import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ImportRunView, Period } from '@expim/contracts';
import { addDays, lastClosedDay, toDate, toIso } from '../../common/period.js';
import { AlertService } from '../../infrastructure/alert.service.js';
import { CONFIG, type AppConfig } from '../../infrastructure/config.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { MARKETPLACE_SOURCES, type MarketplaceSource, type NormalizedReport } from './sources/source.js';

const MAX_ATTEMPTS = 3;
const RETRY_BASE_MS = 1000;

@Injectable()
export class ImportService {
  private readonly logger = new Logger(ImportService.name);
  private running: Promise<ImportRunView[]> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly alerts: AlertService,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(MARKETPLACE_SOURCES) private readonly sources: MarketplaceSource[],
  ) {}

  /** Если загрузка уже идёт, второй вызов дождётся её, а не запустит параллельную */
  importAll(until = lastClosedDay()): Promise<ImportRunView[]> {
    this.running ??= this.runAll(until).finally(() => { this.running = null; });
    return this.running;
  }

  /** Процесс мог упасть посреди загрузки: такие записи закрываем при старте */
  async closeInterrupted(): Promise<void> {
    await this.prisma.importRun.updateMany({
      where: { status: 'RUNNING' },
      data: { status: 'FAILED', finishedAt: new Date(), error: 'Прервано перезапуском сервиса' },
    });
  }

  async history(limit = 20): Promise<ImportRunView[]> {
    const runs = await this.prisma.importRun.findMany({ orderBy: { id: 'desc' }, take: limit });
    return runs.map(toView);
  }

  private async runAll(until: string): Promise<ImportRunView[]> {
    await this.catalog.sync(until);
    const results: ImportRunView[] = [];
    // Площадки независимы: сбой одной не мешает загрузить другую
    for (const source of this.sources) results.push(await this.runSource(source, until));
    return results;
  }

  private async runSource(source: MarketplaceSource, until: string): Promise<ImportRunView> {
    const period = await this.nextPeriod(source, until);
    const run = await this.prisma.importRun.create({
      data: {
        source: source.marketplace, isDemo: source.isDemo,
        periodFrom: toDate(period.from), periodTo: toDate(period.to),
      },
    });

    let lastError = '';
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const report = await source.fetchReport(period);
        const saved = await this.save(source, period, report);
        const done = await this.prisma.importRun.update({
          where: { id: run.id },
          data: {
            ...saved, status: 'SUCCESS', finishedAt: new Date(), attempts: attempt,
            received: report.operations.length, controlTotal: BigInt(report.controlTotal),
          },
        });
        this.logger.log(`${source.marketplace}: получено ${done.received}, новых ${done.inserted}, изменено ${done.updated}`);
        return toView(done);
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        this.logger.warn(`${source.marketplace}: попытка ${attempt} из ${MAX_ATTEMPTS} не удалась: ${lastError}`);
        if (error instanceof ReconciliationError) break; // повтор вернёт те же данные
        if (attempt < MAX_ATTEMPTS) await new Promise((r) => setTimeout(r, RETRY_BASE_MS * 2 ** (attempt - 1)));
      }
    }
    const failed = await this.prisma.importRun.update({
      where: { id: run.id },
      data: { status: 'FAILED', finishedAt: new Date(), attempts: MAX_ATTEMPTS, error: lastError },
    });
    await this.alerts.send('import.failed', `${source.marketplace}: ${lastError}`);
    return toView(failed);
  }

  /** Первый раз берём всю историю, дальше перечитываем последние дни: площадки правят отчёты задним числом */
  private async nextPeriod(source: MarketplaceSource, until: string): Promise<Period> {
    const last = await this.prisma.importRun.findFirst({
      where: { source: source.marketplace, status: 'SUCCESS' },
      orderBy: { periodTo: 'desc' },
    });
    if (!last) return { from: source.historyStart, to: until };
    const from = addDays(toIso(last.periodTo), 1 - this.config.IMPORT_LOOKBACK_DAYS);
    const clamped = from < source.historyStart ? source.historyStart : from;
    return { from: clamped > until ? until : clamped, to: until };
  }

  /**
   * Период заменяется целиком в одной транзакции: новые строки добавляются, изменённые
   * обновляются, исчезнувшие из отчёта удаляются. Если итог журнала не совпал с итогом
   * маркетплейса, всё откатывается: лучше вчерашние верные цифры, чем сегодняшние неверные.
   */
  private save(source: MarketplaceSource, period: Period, report: NormalizedReport) {
    const { operations, stocks } = report;
    const { marketplace } = source;
    return this.prisma.$transaction(async (tx) => {
      // Защита от параллельной загрузки, если запущено несколько экземпляров сервиса
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`import:${marketplace}`}))`;

      const upserted = await tx.$queryRaw<Array<{ inserted: boolean }>>`
        INSERT INTO operations (marketplace, external_id, date, type, quantity, amount, listing_id, listing_external_id)
        SELECT ${marketplace}::"Marketplace", r.external_id, r.date, r.type::"OperationType", r.quantity, r.amount,
               l.id, CASE WHEN l.id IS NULL THEN r.listing_external_id END
        FROM unnest(
          ${operations.map((o) => o.externalId)}::text[], ${operations.map((o) => o.date)}::date[],
          ${operations.map((o) => o.type)}::text[], ${operations.map((o) => o.quantity)}::int[],
          ${operations.map((o) => o.amount)}::int[], ${operations.map((o) => o.listingExternalId)}::text[]
        ) AS r(external_id, date, type, quantity, amount, listing_external_id)
        LEFT JOIN listings l
          ON l.marketplace = ${marketplace}::"Marketplace" AND l.external_id = r.listing_external_id
        ON CONFLICT (marketplace, external_id) DO UPDATE SET
          date = EXCLUDED.date, type = EXCLUDED.type, quantity = EXCLUDED.quantity, amount = EXCLUDED.amount,
          listing_id = EXCLUDED.listing_id, listing_external_id = EXCLUDED.listing_external_id
        WHERE (operations.date, operations.type, operations.quantity, operations.amount,
               operations.listing_id, operations.listing_external_id)
          IS DISTINCT FROM (EXCLUDED.date, EXCLUDED.type, EXCLUDED.quantity, EXCLUDED.amount,
               EXCLUDED.listing_id, EXCLUDED.listing_external_id)
        RETURNING (xmax = 0) AS inserted`;

      await tx.$executeRaw`
        DELETE FROM operations
        WHERE marketplace = ${marketplace}::"Marketplace"
          AND date BETWEEN ${period.from}::date AND ${period.to}::date
          AND external_id <> ALL (${operations.map((o) => o.externalId)}::text[])`;

      const [ledger] = await tx.$queryRaw<Array<{ total: bigint }>>`
        SELECT COALESCE(SUM(amount), 0)::bigint AS total FROM operations
        WHERE marketplace = ${marketplace}::"Marketplace"
          AND date BETWEEN ${period.from}::date AND ${period.to}::date`;
      const total = Number(ledger?.total ?? 0);
      if (total !== report.controlTotal) {
        throw new ReconciliationError(
          `Журнал не сошёлся с отчётом: ${total / 100} против ${report.controlTotal / 100} руб. Данные не записаны`,
        );
      }

      await tx.$executeRaw`
        INSERT INTO stock_snapshots (listing_id, date, quantity)
        SELECT l.id, r.date, r.quantity
        FROM unnest(
          ${stocks.map((s) => s.listingExternalId)}::text[], ${stocks.map((s) => s.date)}::date[],
          ${stocks.map((s) => s.quantity)}::int[]
        ) AS r(external_id, date, quantity)
        JOIN listings l ON l.marketplace = ${marketplace}::"Marketplace" AND l.external_id = r.external_id
        ON CONFLICT (listing_id, date) DO UPDATE SET quantity = EXCLUDED.quantity`;

      const inserted = upserted.filter((row) => row.inserted).length;
      return { inserted, updated: upserted.length - inserted };
    }, { timeout: 120_000, maxWait: 10_000 });
  }
}

export class ReconciliationError extends Error {}

type RunRecord = Awaited<ReturnType<PrismaService['importRun']['findFirstOrThrow']>>;

const toView = (run: RunRecord): ImportRunView => ({
  id: run.id, source: run.source, status: run.status,
  startedAt: run.startedAt.toISOString(), finishedAt: run.finishedAt?.toISOString() ?? null,
  received: run.received, inserted: run.inserted, updated: run.updated,
  attempts: run.attempts, error: run.error,
});

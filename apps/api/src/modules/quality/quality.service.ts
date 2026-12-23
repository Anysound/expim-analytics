import { Injectable } from '@nestjs/common';
import type { CheckStatus, DataQuality, QualityCheck } from '@expim/contracts';
import { addDays, lastClosedDay, ruDate } from '../../common/period.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';

const rub = (kopecks: number): string =>
  `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(kopecks / 100)} ₽`;

/** Проверяет, можно ли верить цифрам на дашборде */
@Injectable()
export class QualityService {
  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<DataQuality> {
    const [last, checks] = await Promise.all([
      this.prisma.importRun.findFirst({ where: { status: 'SUCCESS' }, orderBy: { finishedAt: 'desc' } }),
      Promise.all([
        this.freshness(), this.reconciliation(), this.missingCost(), this.unmatched(), this.stockBalance(),
      ]),
    ]);
    const [range] = await this.prisma.$queryRaw<Array<{ to: string | null }>>`
      SELECT MAX(date)::text AS "to" FROM operations`;
    const status: CheckStatus = checks.some((c) => c.status === 'error') ? 'error'
      : checks.some((c) => c.status === 'warning') ? 'warning' : 'ok';
    return {
      status, checks,
      dataThrough: range?.to ?? null,
      lastImportAt: last?.finishedAt?.toISOString() ?? null,
      isDemo: last?.isDemo ?? false,
    };
  }

  private async freshness(): Promise<QualityCheck> {
    const base = { id: 'freshness', title: 'Свежесть данных' };
    const rows = await this.prisma.$queryRaw<Array<{ source: string; through: string }>>`
      SELECT source, MAX(period_to)::text AS through FROM import_runs WHERE status = 'SUCCESS' GROUP BY source`;
    if (rows.length === 0) return { ...base, status: 'error', detail: 'Успешных загрузок ещё не было' };
    const expected = lastClosedDay();
    const late = rows.filter((r) => r.through < expected);
    if (late.length === 0) return { ...base, status: 'ok', detail: `Все площадки загружены по ${ruDate(expected)}` };
    return {
      ...base,
      // Один день задержки бывает до утренней загрузки
      status: late.some((r) => r.through < addDays(expected, -1)) ? 'error' : 'warning',
      detail: late.map((r) => `${r.source}: данные по ${ruDate(r.through)}, ожидаем по ${ruDate(expected)}`).join('; '),
    };
  }

  /** Журнал сейчас, а не в момент загрузки: поймает и правку данных в обход импорта */
  private async reconciliation(): Promise<QualityCheck> {
    const base = { id: 'reconciliation', title: 'Сверка с отчётами маркетплейсов' };
    const rows = await this.prisma.$queryRaw<Array<{ source: string; expected: bigint; actual: bigint }>>`
      SELECT r.source, r.control_total AS expected,
        (SELECT COALESCE(SUM(o.amount), 0) FROM operations o
          WHERE o.marketplace::text = r.source AND o.date BETWEEN r.period_from AND r.period_to)::bigint AS actual
      FROM (
        SELECT DISTINCT ON (source) * FROM import_runs WHERE status = 'SUCCESS' ORDER BY source, id DESC
      ) r`;
    const wrong = rows.filter((r) => r.expected !== r.actual);
    if (wrong.length > 0) {
      return {
        ...base, status: 'error',
        detail: wrong.map((r) => `${r.source}: расхождение ${rub(Number(r.actual - r.expected))}`).join('; '),
      };
    }
    return rows.length === 0
      ? { ...base, status: 'warning', detail: 'Сверять пока нечего' }
      : { ...base, status: 'ok', detail: 'Суммы к перечислению совпадают до копейки' };
  }

  private async missingCost(): Promise<QualityCheck> {
    const base = { id: 'missing-cost', title: 'Себестоимость' };
    const rows = await this.prisma.$queryRaw<Array<{ sku: string }>>`
      SELECT DISTINCT p.sku FROM operations o
      JOIN listings l ON l.id = o.listing_id JOIN products p ON p.id = l.product_id
      WHERE o.type = 'SALE' AND NOT EXISTS (
        SELECT 1 FROM supplies s WHERE s.product_id = p.id AND s.received_at <= o.date)`;
    return rows.length === 0
      ? { ...base, status: 'ok', detail: 'Известна для всех проданных товаров' }
      : { ...base, status: 'error', detail: `Нет поступлений до продажи, прибыль завышена: ${rows.map((r) => r.sku).join(', ')}` };
  }

  private async unmatched(): Promise<QualityCheck> {
    const base = { id: 'unmatched', title: 'Сопоставление товаров' };
    const rows = await this.prisma.$queryRaw<Array<{ id: string; amount: bigint }>>`
      SELECT marketplace::text || ' ' || listing_external_id AS id, SUM(amount)::bigint AS amount
      FROM operations WHERE listing_external_id IS NOT NULL GROUP BY 1`;
    return rows.length === 0
      ? { ...base, status: 'ok', detail: 'Все товары из отчётов есть в справочнике' }
      : {
          ...base, status: 'warning',
          detail: `Нет в справочнике: ${rows.map((r) => `${r.id} (${rub(Number(r.amount))})`).join(', ')}`,
        };
  }

  /** Поступило - продано + возвращено = остаток */
  private async stockBalance(): Promise<QualityCheck> {
    const base = { id: 'stock-balance', title: 'Товарный баланс' };
    const rows = await this.prisma.$queryRaw<Array<{ sku: string; expected: bigint; actual: bigint }>>`
      SELECT p.sku, COALESCE(s.qty, 0)::bigint - COALESCE(o.qty, 0)::bigint AS expected, COALESCE(st.qty, 0)::bigint AS actual
      FROM products p
      LEFT JOIN (SELECT product_id, SUM(quantity) AS qty FROM supplies GROUP BY 1) s ON s.product_id = p.id
      LEFT JOIN (
        SELECT l.product_id, SUM(CASE o.type WHEN 'SALE' THEN o.quantity WHEN 'RETURN' THEN -o.quantity END) AS qty
        FROM operations o JOIN listings l ON l.id = o.listing_id GROUP BY 1) o ON o.product_id = p.id
      LEFT JOIN (
        SELECT l.product_id, SUM(x.quantity) AS qty
        FROM (SELECT DISTINCT ON (listing_id) listing_id, quantity FROM stock_snapshots ORDER BY listing_id, date DESC) x
        JOIN listings l ON l.id = x.listing_id GROUP BY 1) st ON st.product_id = p.id`;
    const wrong = rows.filter((r) => r.expected !== r.actual);
    return wrong.length === 0
      ? { ...base, status: 'ok', detail: 'Поступления, продажи и остатки сходятся' }
      : {
          ...base, status: 'warning',
          detail: `Остаток не сходится: ${wrong.map((r) => `${r.sku} (по учёту ${r.expected}, на складе ${r.actual})`).join(', ')}`,
        };
  }
}

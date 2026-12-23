import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Marketplace } from '@expim/contracts';
import type { PeriodFilter } from '../../common/period.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import type { Totals } from './domain/unit-economics.js';

export interface ListingInfo {
  id: number;
  marketplace: Marketplace;
  externalId: string;
  stock: number;
  unitCost: number;
  /** Ближайшая поставка в пути */
  incoming: { date: string; quantity: number } | null;
  product: { id: number; sku: string; name: string; category: string; leadTimeDays: number };
}

type TotalsRow = Record<keyof Totals, bigint | number>;

const toTotals = (row: TotalsRow): Totals => ({
  soldQty: Number(row.soldQty), returnedQty: Number(row.returnedQty),
  sales: Number(row.sales), returns: Number(row.returns), commission: Number(row.commission),
  logistics: Number(row.logistics), storage: Number(row.storage),
  advertising: Number(row.advertising), other: Number(row.other), cogs: Number(row.cogs),
});

/** Только суммирование в базе. Формулы показателей - в domain/unit-economics.ts */
@Injectable()
export class AnalyticsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Ключ null - операции без товара */
  async totalsByListing(filter: PeriodFilter): Promise<Map<number | null, Totals>> {
    const rows = await this.aggregate<{ key: number | null }>(Prisma.sql`o.listing_id`, filter);
    return new Map(rows.map((row) => [row.key, toTotals(row)]));
  }

  async totalsByDate(filter: PeriodFilter, productId?: number): Promise<Map<string, Totals>> {
    const rows = await this.aggregate<{ key: string }>(Prisma.sql`o.date::text`, filter, productId);
    return new Map(rows.map((row) => [row.key, toTotals(row)]));
  }

  private aggregate<K>(key: Prisma.Sql, { from, to, marketplace }: PeriodFilter, productId?: number) {
    const sum = (type: string) =>
      Prisma.sql`COALESCE(SUM(o.amount) FILTER (WHERE o.type = ${type}::"OperationType"), 0)::bigint`;
    const qty = (type: string) =>
      Prisma.sql`COALESCE(SUM(o.quantity) FILTER (WHERE o.type = ${type}::"OperationType"), 0)::bigint`;

    return this.prisma.$queryRaw<Array<K & TotalsRow>>`
      SELECT ${key} AS key,
        ${qty('SALE')} AS "soldQty", ${qty('RETURN')} AS "returnedQty",
        ${sum('SALE')} AS sales, ${sum('RETURN')} AS returns, ${sum('COMMISSION')} AS commission,
        ${sum('LOGISTICS')} AS logistics, ${sum('STORAGE')} AS storage,
        ${sum('ADVERTISING')} AS advertising, ${sum('OTHER')} AS other,
        COALESCE(SUM(CASE o.type WHEN 'SALE' THEN o.quantity WHEN 'RETURN' THEN -o.quantity END * c.unit_cost), 0)::float8 AS cogs
      FROM operations o
      LEFT JOIN listings l ON l.id = o.listing_id
      LEFT JOIN product_cost_history c
        ON c.product_id = l.product_id AND o.date >= c.valid_from AND (c.valid_to IS NULL OR o.date < c.valid_to)
      WHERE o.date BETWEEN ${from}::date AND ${to}::date
        ${marketplace ? Prisma.sql`AND o.marketplace = ${marketplace}::"Marketplace"` : Prisma.empty}
        ${productId === undefined ? Prisma.empty : Prisma.sql`AND l.product_id = ${productId}`}
      GROUP BY 1 ORDER BY 1`;
  }

  /** Карточки с последним известным остатком и текущей себестоимостью */
  async listings(marketplace?: Marketplace): Promise<ListingInfo[]> {
    const rows = await this.prisma.$queryRaw<Array<{
      id: number; marketplace: Marketplace; externalId: string; stock: number; unitCost: number;
      productId: number; sku: string; name: string; category: string; leadTimeDays: number;
      incomingDate: string | null; incomingQty: number | null;
    }>>`
      SELECT l.id, l.marketplace::text AS marketplace, l.external_id AS "externalId",
        COALESCE(s.quantity, 0) AS stock, COALESCE(c.unit_cost, 0)::float8 AS "unitCost",
        p.id AS "productId", p.sku, p.name, p.category, p.lead_time_days AS "leadTimeDays",
        i.date AS "incomingDate", i.quantity AS "incomingQty"
      FROM listings l
      JOIN products p ON p.id = l.product_id
      LEFT JOIN LATERAL (
        SELECT quantity FROM stock_snapshots WHERE listing_id = l.id ORDER BY date DESC LIMIT 1
      ) s ON true
      LEFT JOIN LATERAL (
        SELECT expected_at::text AS date, SUM(quantity)::int AS quantity FROM incoming_supplies
        WHERE listing_id = l.id GROUP BY expected_at ORDER BY expected_at LIMIT 1
      ) i ON true
      LEFT JOIN product_cost_history c ON c.product_id = p.id AND c.valid_to IS NULL
      ${marketplace ? Prisma.sql`WHERE l.marketplace = ${marketplace}::"Marketplace"` : Prisma.empty}
      ORDER BY l.id`;
    return rows.map(({ productId, sku, name, category, leadTimeDays, incomingDate, incomingQty, ...listing }) => ({
      ...listing,
      incoming: incomingDate && incomingQty ? { date: incomingDate, quantity: incomingQty } : null, product: { id: productId, sku, name, category, leadTimeDays },
    }));
  }

  async dataRange(): Promise<{ from: string; to: string } | null> {
    const [row] = await this.prisma.$queryRaw<Array<{ from: string | null; to: string | null }>>`
      SELECT MIN(date)::text AS "from", MAX(date)::text AS "to" FROM operations`;
    return row?.from && row.to ? { from: row.from, to: row.to } : null;
  }

  async supplies(productId: number) {
    return this.prisma.supply.findMany({ where: { productId }, orderBy: { receivedAt: 'desc' }, take: 10 });
  }
}

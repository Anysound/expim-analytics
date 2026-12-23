import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  Marketplace, ProductDetails, ProductRow, Signal, Summary, TimePoint, UnitEconomics,
} from '@expim/contracts';
import { addDays, daysBetween, daysIn, type PeriodFilter, previousPeriod, toIso } from '../../common/period.js';
import { CONFIG, type AppConfig } from '../../infrastructure/config.js';
import { AnalyticsRepository, type ListingInfo } from './analytics.repository.js';
import { classifyAbc } from './domain/abc.js';
import { detectSignals, sortSignals } from './domain/signals.js';
import { computeUnitEconomics, daysOfCover, EMPTY_TOTALS, sumTotals, type Totals } from './domain/unit-economics.js';

interface ListingResult {
  listing: ListingInfo;
  totals: Totals;
  metrics: UnitEconomics;
  daysOfCover: number | null;
  signals: Signal[];
}

/** Единая точка доступа к аналитике: её используют HTTP API, ассистент и MCP */
@Injectable()
export class AnalyticsService {
  private readonly taxRate: number;

  constructor(private readonly repository: AnalyticsRepository, @Inject(CONFIG) config: AppConfig) {
    this.taxRate = config.TAX_RATE_PCT / 100;
  }

  async summary(filter: PeriodFilter): Promise<Summary> {
    const previousRange = previousPeriod(filter);
    const range = await this.repository.dataRange();
    const hasPrevious = range !== null && range.from <= previousRange.from;
    const [current, previous, listings] = await Promise.all([
      this.repository.totalsByListing(filter),
      hasPrevious
        ? this.repository.totalsByListing({ ...previousRange, marketplace: filter.marketplace })
        : null,
      this.repository.listings(filter.marketplace),
    ]);
    const unallocated = current.get(null) ?? EMPTY_TOTALS;
    return {
      period: { from: filter.from, to: filter.to },
      previousPeriod: previousRange,
      current: this.compute(sumTotals([...current.values()])),
      previous: previous && this.compute(sumTotals([...previous.values()])),
      unallocated: this.compute(unallocated).profit,
      taxRate: this.taxRate,
      stockValue: listings.reduce((sum, l) => sum + stockValue(l), 0),
    };
  }

  async timeseries(filter: PeriodFilter, productId?: number): Promise<TimePoint[]> {
    const byDate = await this.repository.totalsByDate(filter, productId);
    const points: TimePoint[] = [];
    // День без операций - это ноль на графике, а не пропуск
    for (let date = filter.from; date <= filter.to; date = addDays(date, 1)) {
      const { revenue, profit } = this.compute(byDate.get(date) ?? EMPTY_TOTALS);
      points.push({ date, revenue, profit });
    }
    return points;
  }

  async products(filter: PeriodFilter): Promise<ProductRow[]> {
    const previousRange = previousPeriod(filter);
    const [results, range, previousTotals] = await Promise.all([
      this.listingResults(filter),
      this.repository.dataRange(),
      this.repository.totalsByListing({ ...previousRange, marketplace: filter.marketplace }),
    ]);
    const hasPrevious = range !== null && range.from <= previousRange.from;
    const days = daysIn(filter);

    const rows = [...groupByProduct(results).values()].map((group): Omit<ProductRow, 'abc'> => {
      const { product } = group[0]!.listing;
      const metrics = this.compute(sumTotals(group.map((r) => r.totals)));
      const stock = group.reduce((sum, r) => sum + r.listing.stock, 0);
      return {
        productId: product.id, sku: product.sku, name: product.name, category: product.category,
        metrics, stock,
        previousProfit: hasPrevious
          ? this.compute(sumTotals(group.map((r) => previousTotals.get(r.listing.id) ?? EMPTY_TOTALS))).profit
          : null,
        stockValue: group.reduce((sum, r) => sum + stockValue(r.listing), 0),
        daysOfCover: daysOfCover(stock, metrics.netQty, days),
        signals: [...new Set(sortSignals(group.flatMap((r) => r.signals)).map((s) => s.kind))],
      };
    });
    const abc = classifyAbc(rows.map((r) => ({ id: r.productId, revenue: r.metrics.revenue })));
    return rows
      .map((row) => ({ ...row, abc: abc.get(row.productId) ?? 'C' }))
      .sort((a, b) => b.metrics.profit - a.metrics.profit);
  }

  async product(productId: number, filter: PeriodFilter): Promise<ProductDetails> {
    const results = (await this.listingResults({ from: filter.from, to: filter.to }))
      .filter((r) => r.listing.product.id === productId);
    if (results.length === 0) throw new NotFoundException('Товар не найден');
    const [series, supplies] = await Promise.all([
      this.timeseries({ from: filter.from, to: filter.to }, productId),
      this.repository.supplies(productId),
    ]);
    return {
      product: results[0]!.listing.product,
      period: { from: filter.from, to: filter.to },
      total: this.compute(sumTotals(results.map((r) => r.totals))),
      byMarketplace: results.map((r) => ({
        marketplace: r.listing.marketplace, externalId: r.listing.externalId,
        metrics: r.metrics, stock: r.listing.stock, daysOfCover: r.daysOfCover, incoming: r.listing.incoming,
      })),
      series,
      supplies: supplies.map((s) => ({ date: toIso(s.receivedAt), quantity: s.quantity, unitCost: s.unitCost })),
      signals: sortSignals(results.flatMap((r) => r.signals)),
    };
  }

  async signals(filter: PeriodFilter): Promise<Signal[]> {
    return sortSignals((await this.listingResults(filter)).flatMap((r) => r.signals));
  }

  /** Сигналы считаются по паре "товар + площадка": прибыль на Ozon не должна прятать убыток на WB */
  private async listingResults(filter: PeriodFilter): Promise<ListingResult[]> {
    const [listings, totals, range] = await Promise.all([
      this.repository.listings(filter.marketplace),
      this.repository.totalsByListing(filter),
      this.repository.dataRange(),
    ]);
    const periodDays = daysIn(filter);
    return listings.map((listing) => {
      const listingTotals = totals.get(listing.id) ?? EMPTY_TOTALS;
      const metrics = this.compute(listingTotals);
      const cover = daysOfCover(listing.stock, metrics.netQty, periodDays);
      return {
        listing, totals: listingTotals, metrics, daysOfCover: cover,
        signals: detectSignals({
          productId: listing.product.id, sku: listing.product.sku, productName: listing.product.name,
          marketplace: listing.marketplace as Marketplace, leadTimeDays: listing.product.leadTimeDays,
          metrics, stock: listing.stock, stockValue: stockValue(listing), daysOfCover: cover, periodDays,
          incoming: listing.incoming && range && {
            ...listing.incoming, inDays: Math.max(daysBetween(range.to, listing.incoming.date), 0),
          },
        }),
      };
    });
  }

  private compute(totals: Totals): UnitEconomics {
    return computeUnitEconomics(totals, this.taxRate);
  }
}

const stockValue = (listing: ListingInfo): number => Math.round(listing.stock * listing.unitCost);

function groupByProduct(results: ListingResult[]): Map<number, ListingResult[]> {
  return Map.groupBy(results, (r) => r.listing.product.id);
}

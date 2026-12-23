import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { UnitEconomics } from '@expim/contracts';
import { parseOrBadRequest, periodQuery } from '../../common/period.js';
import { AnalyticsService } from '../analytics/analytics.service.js';
import { QualityService } from '../quality/quality.service.js';

export interface AnalyticsTool<S extends z.ZodObject = z.ZodObject> {
  name: string;
  description: string;
  input: S;
  run(input: z.infer<S>): Promise<unknown>;
}

const tool = <S extends z.ZodObject>(definition: AnalyticsTool<S>): AnalyticsTool =>
  definition as unknown as AnalyticsTool;

const period = {
  from: z.string().describe('Начало периода, ГГГГ-ММ-ДД'),
  to: z.string().describe('Конец периода включительно, ГГГГ-ММ-ДД'),
};
const marketplace = z.enum(['OZON', 'WB']).optional().describe('Площадка. Без неё - обе вместе');

/**
 * Модели отдаём готовые рубли и проценты: ей не нужно ничего пересчитывать, а значит, негде ошибиться.
 */
const rub = (kopecks: number): number => Math.round(kopecks / 100);
const pct = (value: number | null): number | null => (value === null ? null : Math.round(value * 1000) / 10);

const view = (m: UnitEconomics) => ({
  выручка_руб: rub(m.revenue), прибыль_руб: rub(m.profit), маржа_проц: pct(m.margin), roi_проц: pct(m.roi),
  продано_шт: m.soldQty, возвращено_шт: m.returnedQty, доля_возвратов_проц: pct(m.returnRate),
  комиссия_руб: rub(m.commission), логистика_руб: rub(m.logistics), хранение_руб: rub(m.storage),
  реклама_руб: rub(m.advertising), доля_рекламы_проц: pct(m.adShare), прочее_руб: rub(m.other),
  себестоимость_руб: rub(m.cogs), налог_руб: rub(m.tax), прибыль_с_единицы_руб: m.profitPerUnit === null ? null : rub(m.profitPerUnit),
});

/**
 * Инструменты над данными компании. Один набор для ассистента и для внешних агентов через MCP.
 * Только чтение и только готовые расчёты: произвольный SQL модели недоступен.
 */
@Injectable()
export class AnalyticsTools {
  readonly all: AnalyticsTool[];

  constructor(analytics: AnalyticsService, quality: QualityService) {
    this.all = [
      tool({
        name: 'get_summary',
        description: 'Итоги за период и за предыдущий период такой же длины: выручка, расходы, прибыль, маржа, деньги в остатках.',
        input: z.object({ ...period, marketplace }),
        run: async (input) => {
          const s = await analytics.summary(parseOrBadRequest(periodQuery, input));
          return {
            период: s.period, итоги: view(s.current),
            предыдущий_период: s.previousPeriod, итоги_предыдущего: s.previous && view(s.previous),
            не_распределено_по_товарам_руб: rub(s.unallocated), заморожено_в_остатках_руб: rub(s.stockValue),
          };
        },
      }),
      tool({
        name: 'list_products',
        description: 'Товары с показателями за период. Для вопросов "лучшие", "худшие", "по категории".',
        input: z.object({
          ...period, marketplace,
          sort_by: z.enum(['profit', 'revenue', 'margin', 'ad_share', 'stock_value']).default('profit'),
          order: z.enum(['asc', 'desc']).default('desc'),
          category: z.string().optional().describe('Категория: Кухня, Дом, Спорт, Электроника'),
          limit: z.number().int().min(1).max(50).default(10),
        }),
        run: async (input) => {
          const rows = await analytics.products(parseOrBadRequest(periodQuery, input));
          const value = {
            profit: (r: (typeof rows)[number]) => r.metrics.profit,
            revenue: (r: (typeof rows)[number]) => r.metrics.revenue,
            margin: (r: (typeof rows)[number]) => r.metrics.margin ?? -Infinity,
            ad_share: (r: (typeof rows)[number]) => r.metrics.adShare ?? -Infinity,
            stock_value: (r: (typeof rows)[number]) => r.stockValue,
          }[input.sort_by];
          const sign = input.order === 'asc' ? 1 : -1;
          const category = input.category?.toLowerCase();
          const filtered = rows.filter((r) => !category || r.category.toLowerCase() === category);
          return {
            всего_товаров: filtered.length,
            товары: filtered.sort((a, b) => sign * (value(a) - value(b))).slice(0, input.limit).map((r) => ({
              id: r.productId, артикул: r.sku, название: r.name, категория: r.category, класс_abc: r.abc,
              ...view(r.metrics), остаток_шт: r.stock, остаток_руб: rub(r.stockValue),
              остатка_на_дней: r.daysOfCover === null ? null : Math.round(r.daysOfCover),
              прибыль_прошлого_периода_руб: r.previousProfit === null ? null : rub(r.previousProfit),
            })),
          };
        },
      }),
      tool({
        name: 'get_product',
        description: 'Один товар подробно: сравнение Ozon и Wildberries, поступления, сигналы. id берётся из list_products.',
        input: z.object({ ...period, product_id: z.number().int() }),
        run: async ({ product_id, ...input }) => {
          const p = await analytics.product(product_id, parseOrBadRequest(periodQuery, input));
          return {
            товар: p.product, итоги: view(p.total),
            по_площадкам: p.byMarketplace.map((m) => ({
              площадка: m.marketplace, ...view(m.metrics), остаток_шт: m.stock, поставка_в_пути: m.incoming,
              остатка_на_дней: m.daysOfCover === null ? null : Math.round(m.daysOfCover),
            })),
            поступления: p.supplies.map((s) => ({ дата: s.date, количество: s.quantity, цена_руб: rub(s.unitCost) })),
            сигналы: p.signals.map((s) => ({ проблема: s.title, причина: s.reason, действие: s.action })),
          };
        },
      }),
      tool({
        name: 'get_signals',
        description: 'Проблемы, найденные правилами: убытки, дефицит, залежи, дорогая реклама, возвраты. С оценкой в рублях и действием.',
        input: z.object({ ...period, marketplace }),
        run: async (input) =>
          (await analytics.signals(parseOrBadRequest(periodQuery, input))).map((s) => ({
            товар: s.productName, артикул: s.sku, площадка: s.marketplace, проблема: s.title, важность: s.severity,
            причина: s.reason, действие: s.action, оценка_руб: rub(s.impact), что_оценено: s.impactLabel,
          })),
      }),
      tool({
        name: 'get_data_quality',
        description: 'Можно ли верить цифрам: свежесть данных, сверка с маркетплейсами, себестоимость, остатки.',
        input: z.object({}),
        run: () => quality.check(),
      }),
    ];
  }

  /** Ошибку возвращаем текстом: модель может исправить аргументы и попробовать снова */
  async call(name: string, args: unknown): Promise<{ ok: boolean; content: string }> {
    const definition = this.all.find((t) => t.name === name);
    if (!definition) return { ok: false, content: `Нет инструмента ${name}` };
    const parsed = definition.input.safeParse(args);
    if (!parsed.success) return { ok: false, content: `Неверные аргументы: ${z.prettifyError(parsed.error)}` };
    try {
      return { ok: true, content: JSON.stringify(await definition.run(parsed.data)) };
    } catch (error) {
      return { ok: false, content: `Ошибка: ${error instanceof Error ? error.message : String(error)}` };
    }
  }
}

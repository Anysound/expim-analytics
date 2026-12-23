import type { Marketplace } from '@expim/contracts';
import { addDays, toDate } from '../../../../common/period.js';
import { DEMO_PRODUCTS, type DemoChannel, type DemoProduct } from './demo-catalog.js';

/** С этого дня "живёт" демо-компания. Дата постоянная: новый день дописывает историю, а не меняет старую. */
export const DEMO_START = '2026-08-01';

export interface DemoEvent {
  marketplace: Marketplace;
  productIndex: number;
  date: string;
  kind: 'sale' | 'return' | 'storage' | 'ads';
  quantity: number;
  /** Рубли, всегда положительные */
  amount: number;
}

export interface DemoSupply {
  id: string;
  sku: string;
  date: string;
  quantity: number;
  unitCost: number;
}

export interface DemoWorld {
  events: DemoEvent[];
  supplies: DemoSupply[];
  /** Заказано, но к последнему дню ещё не пришло */
  incoming: Array<{ id: string; marketplace: Marketplace; productIndex: number; date: string; quantity: number }>;
  /** Остаток на конец последнего дня: `${площадка}:${номер товара}` */
  stock: Map<string, number>;
}

/** Детерминированный генератор случайных чисел (mulberry32) */
function createRandom(seedText: string): () => number {
  let seed = 2166136261;
  for (const char of seedText) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(mean: number, random: () => number): number {
  const limit = Math.exp(-mean);
  let count = 0;
  for (let p = random(); p > limit; p *= random()) count++;
  return count;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** Спрос: выходные сильнее, к концу года рост, вентилятор осенью продаётся всё хуже */
function demandFactor(date: string, sku: string): number {
  const day = toDate(date);
  const weekend = [0, 6].includes(day.getUTCDay()) ? 1.25 : 0.93;
  const month = day.getUTCMonth();
  const season = [0.95, 0.95, 1, 0.95, 0.9, 0.85, 0.85, 0.9, 0.95, 1.05, 1.25, 1.35][month] ?? 1;
  if (sku === 'FAN-USB') return weekend * (month >= 5 && month <= 7 ? 3 : 0.5);
  return weekend * season;
}

function simulateChannel(
  world: DemoWorld, marketplace: Marketplace, product: DemoProduct,
  productIndex: number, channel: DemoChannel, until: string,
): void {
  const random = createRandom(`${marketplace}:${product.sku}`);
  const incoming = new Map<string, number>([[DEMO_START, channel.firstBatch]]);
  const returnsDue = new Map<string, number>();
  let stock = 0;
  let onOrder = 0;

  for (let date = DEMO_START, day = 0; date <= until; date = addDays(date, 1), day++) {
    const week = Math.floor(day / 7);
    const emit = (kind: DemoEvent['kind'], quantity: number, amount: number) =>
      world.events.push({ marketplace, productIndex, date, kind, quantity, amount: round2(amount) });

    const arrived = incoming.get(date);
    if (arrived) {
      stock += arrived;
      if (day > 0) onOrder -= arrived;
      world.supplies.push({
        id: `PO-${marketplace}-${product.sku}-${date}`, sku: product.sku, date, quantity: arrived,
        // Закупка постепенно дорожает
        unitCost: Math.round(product.cost * (1 + week * 0.004) * (0.98 + random() * 0.04)),
      });
    }

    const returned = returnsDue.get(date) ?? 0;
    for (let i = 0; i < returned; i++) emit('return', 1, channel.price);
    stock += returned;

    const sold = Math.min(stock, poisson(channel.rate * demandFactor(date, product.sku), random));
    for (let i = 0; i < sold; i++) {
      emit('sale', 1, channel.price);
      if (random() < channel.returns) {
        const due = addDays(date, 4 + Math.floor(random() * 9));
        returnsDue.set(due, (returnsDue.get(due) ?? 0) + 1);
      }
    }
    stock -= sold;

    if (sold > 0) emit('ads', 0, sold * channel.price * channel.ads * (0.8 + random() * 0.4));
    if (stock > 0) emit('storage', 0, stock * (0.08 + channel.logistics * 0.0015));

    if (channel.batchDays > 0 && stock + onOrder < channel.rate * channel.reorderAtDays) {
      const quantity = Math.ceil(channel.rate * channel.batchDays);
      const due = addDays(date, product.leadTimeDays);
      incoming.set(due, (incoming.get(due) ?? 0) + quantity);
      onOrder += quantity;
    }
  }
  world.stock.set(`${marketplace}:${productIndex}`, stock);
  for (const [date, quantity] of incoming) {
    if (date > until) {
      world.incoming.push({ id: `PO-${marketplace}-${product.sku}-${date}`, marketplace, productIndex, date, quantity });
    }
  }
}

let cache: { until: string; world: DemoWorld } | undefined;

/**
 * Проживает историю компании день за днём: поступления, продажи, возвраты, остатки.
 * Поэтому товарный баланс сходится, и его можно проверять как на настоящих данных.
 */
export function buildDemoWorld(until: string): DemoWorld {
  if (cache?.until === until) return cache.world;
  const world: DemoWorld = { events: [], supplies: [], incoming: [], stock: new Map() };
  DEMO_PRODUCTS.forEach((product, index) => {
    simulateChannel(world, 'OZON', product, index, product.ozon, until);
    simulateChannel(world, 'WB', product, index, product.wb, until);
  });
  cache = { until, world };
  return world;
}

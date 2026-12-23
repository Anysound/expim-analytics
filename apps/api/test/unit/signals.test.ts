import { describe, expect, it } from 'vitest';
import { detectSignals, type SignalInput } from '../../src/modules/analytics/domain/signals.js';
import { computeUnitEconomics, daysOfCover, EMPTY_TOTALS, type Totals } from '../../src/modules/analytics/domain/unit-economics.js';

const healthy: Partial<Totals> = {
  soldQty: 60, sales: 6_000_000, commission: -900_000, logistics: -400_000, advertising: -300_000, cogs: 2_400_000,
};

function input(totals: Partial<Totals>, stock: number, extra: Partial<SignalInput> = {}): SignalInput {
  const metrics = computeUnitEconomics({ ...EMPTY_TOTALS, ...totals }, 0.06);
  return {
    productId: 1, sku: 'SKU', productName: 'Товар', marketplace: 'OZON', leadTimeDays: 14, metrics,
    stock, stockValue: stock * 40_000, daysOfCover: daysOfCover(stock, metrics.netQty, 30), incoming: null, periodDays: 30, ...extra,
  };
}
const kinds = (i: SignalInput) => detectSignals(i).map((s) => s.kind);

describe('сигналы', () => {
  it('молчат, если всё хорошо', () => {
    expect(kinds(input(healthy, 80))).toEqual([]);
  });

  it('убыток важнее низкой маржи и не дублируется ей', () => {
    const [signal, ...rest] = detectSignals(input({ ...healthy, logistics: -2_500_000 }, 80));
    expect(signal).toMatchObject({ kind: 'LOSS', severity: 'critical', impact: 460_000 });
    expect(rest).toEqual([]);
  });

  it('дефицит: считает, сколько заказать', () => {
    const [signal] = detectSignals(input(healthy, 10)); // 2 шт. в день, запас 5 дней, поставка 14
    expect(signal).toMatchObject({ kind: 'STOCKOUT', severity: 'critical' });
    expect(signal?.action).toContain('78 шт.'); // 2 * (14 + 30) - 10
  });

  it('не просит заказать то, что уже едет', () => {
    const soon = { date: '2026-12-05', quantity: 90, inDays: 5 };
    expect(kinds(input(healthy, 10, { incoming: soon }))).toEqual([]);
    const [late] = detectSignals(input(healthy, 10, { incoming: { ...soon, inDays: 12 } }));
    expect(late?.action).toContain('уже в пути');
    expect(late?.action).not.toContain('Заказать');
  });

  it('не предлагает докупать убыточный товар', () => {
    expect(kinds(input({ ...healthy, logistics: -2_500_000 }, 10))).toEqual(['LOSS']);
  });

  it('залежи видит и без единой продажи', () => {
    expect(kinds(input({}, 100))).toEqual(['OVERSTOCK']);
  });

  it('не делает выводов по нескольким продажам', () => {
    expect(kinds(input({ soldQty: 2, sales: 200_000, advertising: -150_000, cogs: 80_000 }, 5))).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { classifyAbc } from '../../src/modules/analytics/domain/abc.js';
import { computeUnitEconomics, daysOfCover, EMPTY_TOTALS } from '../../src/modules/analytics/domain/unit-economics.js';

describe('юнит-экономика', () => {
  it('считает пример, проверенный вручную', () => {
    // 10 продаж по 1000 ₽, 1 возврат, себестоимость 400 ₽, налог 6%
    const m = computeUnitEconomics({
      soldQty: 10, returnedQty: 1, sales: 1_000_000, returns: -100_000,
      commission: -153_000, logistics: -80_000, storage: -5_000, advertising: -72_000, other: 0,
      cogs: 9 * 40_000,
    }, 0.06);

    expect(m.revenue).toBe(900_000);
    expect(m.payout).toBe(590_000); // 9000 - 1530 - 800 - 50 - 720
    expect(m.tax).toBe(54_000);
    expect(m.profit).toBe(176_000); // 5900 - 3600 - 540
    expect(m.margin).toBeCloseTo(0.19556, 5);
    expect(m.roi).toBeCloseTo(0.48889, 5);
    expect(m.adShare).toBeCloseTo(0.08);
    expect(m.returnRate).toBeCloseTo(0.1);
    expect(m.profitPerUnit).toBe(19_556);
  });

  it('без продаж отдаёт null, а не ноль или NaN', () => {
    const m = computeUnitEconomics({ ...EMPTY_TOTALS, storage: -10_000 }, 0.06);
    expect(m).toMatchObject({ profit: -10_000, margin: null, roi: null, adShare: null, returnRate: null, profitPerUnit: null });
  });

  it('не начисляет отрицательный налог, если возвратов больше, чем продаж', () => {
    expect(computeUnitEconomics({ ...EMPTY_TOTALS, returnedQty: 1, returns: -100_000 }, 0.06).tax).toBe(0);
  });

  it('оценивает запас в днях', () => {
    expect(daysOfCover(60, 30, 30)).toBe(60);
    expect(daysOfCover(0, 0, 30)).toBe(0);
    expect(daysOfCover(60, 0, 30)).toBeNull();
  });
});

describe('ABC', () => {
  it('делит по накопленной выручке', () => {
    const classes = classifyAbc([
      { id: 1, revenue: 70 }, { id: 2, revenue: 15 }, { id: 3, revenue: 11 }, { id: 4, revenue: 4 }, { id: 5, revenue: 0 },
    ]);
    expect(Object.fromEntries(classes)).toEqual({ 1: 'A', 2: 'A', 3: 'B', 4: 'C', 5: 'C' });
  });

  it('единственный крупный товар остаётся в A', () => {
    expect(classifyAbc([{ id: 1, revenue: 95 }, { id: 2, revenue: 5 }]).get(1)).toBe('A');
  });
});

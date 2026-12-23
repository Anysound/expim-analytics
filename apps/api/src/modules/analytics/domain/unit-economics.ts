import type { UnitEconomics } from '@expim/contracts';

/** Суммы из журнала операций. Знаки как в журнале: удержания отрицательные. */
export interface Totals {
  soldQty: number;
  returnedQty: number;
  sales: number;
  returns: number;
  commission: number;
  logistics: number;
  storage: number;
  advertising: number;
  other: number;
  cogs: number;
}

export const EMPTY_TOTALS: Totals = {
  soldQty: 0, returnedQty: 0, sales: 0, returns: 0, commission: 0,
  logistics: 0, storage: 0, advertising: 0, other: 0, cogs: 0,
};

export function sumTotals(items: Totals[]): Totals {
  const result = { ...EMPTY_TOTALS };
  for (const item of items) {
    for (const key of Object.keys(result) as Array<keyof Totals>) result[key] += item[key];
  }
  return result;
}

const ratio = (part: number, whole: number): number | null => (whole > 0 ? part / whole : null);
/** Удержание (минус в журнале) превращаем в расход (плюс). "+ 0" убирает отрицательный ноль. */
const asExpense = (amount: number): number => -amount + 0;

/**
 * Все формулы юнит-экономики. Дашборд, сигналы, ассистент и MCP берут показатели отсюда.
 *
 * выручка        = продажи - возвраты
 * к перечислению = выручка - комиссия - логистика - хранение - реклама - прочее
 * прибыль        = к перечислению - себестоимость - налог
 *
 * Возвращённый товар считаем годным к продаже, поэтому себестоимость берётся за вычетом возвратов.
 */
export function computeUnitEconomics(totals: Totals, taxRate: number): UnitEconomics {
  const revenue = totals.sales + totals.returns;
  const payout =
    revenue + totals.commission + totals.logistics + totals.storage + totals.advertising + totals.other;
  const cogs = Math.round(totals.cogs);
  // Если возвратов больше, чем продаж, налога нет, а не отрицательный налог
  const tax = Math.round(Math.max(revenue, 0) * taxRate);
  const profit = payout - cogs - tax;
  const netQty = totals.soldQty - totals.returnedQty;

  return {
    soldQty: totals.soldQty,
    returnedQty: totals.returnedQty,
    netQty,
    revenue,
    commission: asExpense(totals.commission),
    logistics: asExpense(totals.logistics),
    storage: asExpense(totals.storage),
    advertising: asExpense(totals.advertising),
    other: asExpense(totals.other),
    payout,
    cogs,
    tax,
    profit,
    margin: ratio(profit, revenue),
    roi: ratio(profit, cogs),
    adShare: ratio(asExpense(totals.advertising), revenue),
    returnRate: ratio(totals.returnedQty, totals.soldQty),
    profitPerUnit: netQty > 0 ? Math.round(profit / netQty) : null,
  };
}

/** На сколько дней хватит остатка. null - продаж не было, темп неизвестен. */
export function daysOfCover(stock: number, netQty: number, days: number): number | null {
  if (stock === 0) return 0;
  return netQty > 0 ? stock / (netQty / days) : null;
}

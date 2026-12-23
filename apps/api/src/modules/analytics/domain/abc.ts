import type { AbcClass } from '@expim/contracts';

/**
 * ABC по выручке. Товар попадает в класс A, если до него накоплено меньше 80% выручки:
 * так самый крупный товар всегда в A, даже если он один даёт больше 80%.
 */
export function classifyAbc(items: Array<{ id: number; revenue: number }>): Map<number, AbcClass> {
  const total = items.reduce((sum, item) => sum + Math.max(item.revenue, 0), 0);
  const classes = new Map<number, AbcClass>();
  let accumulated = 0;
  for (const { id, revenue } of [...items].sort((a, b) => b.revenue - a.revenue)) {
    const share = total > 0 ? accumulated / total : 1;
    classes.set(id, revenue <= 0 ? 'C' : share < 0.8 ? 'A' : share < 0.95 ? 'B' : 'C');
    accumulated += Math.max(revenue, 0);
  }
  return classes;
}

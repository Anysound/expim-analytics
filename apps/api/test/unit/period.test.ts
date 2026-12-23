import { describe, expect, it } from 'vitest';
import { daysIn, lastClosedDay, periodQuery, previousPeriod } from '../../src/common/period.js';

describe('периоды', () => {
  it('предыдущий период той же длины и без пересечения', () => {
    const previous = previousPeriod({ from: '2026-03-01', to: '2026-03-31' });
    expect(previous).toEqual({ from: '2026-01-29', to: '2026-02-28' });
    expect(daysIn(previous)).toBe(31);
  });

  it('закрытый день считается по Москве, а не по UTC', () => {
    expect(lastClosedDay(new Date('2026-12-21T20:59:00Z'))).toBe('2026-12-20');
    expect(lastClosedDay(new Date('2026-12-21T21:01:00Z'))).toBe('2026-12-21');
  });

  it.each([
    { from: '2026-02-30', to: '2026-03-01' }, { from: '2026-03-02', to: '2026-03-01' },
    { from: '2020-01-01', to: '2026-01-01' }, { from: '2026-03-01', to: '2026-03-02', marketplace: 'AMAZON' },
  ])('отклоняет неверный период %o', (query) => {
    expect(periodQuery.safeParse(query).success).toBe(false);
  });
});

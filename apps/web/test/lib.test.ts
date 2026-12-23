import { describe, expect, it } from 'vitest';
import type { Summary } from '@expim/contracts';
import { plural, rub, rubShort } from '../src/lib/format.ts';
import { headline } from '../src/lib/headline.ts';
import { readFilters, toQuery } from '../src/lib/period.ts';

const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');
const summary = (profit: number, previous: number | null) =>
  ({ current: { soldQty: 5, profit }, previous: previous === null ? null : { profit: previous } }) as Summary;

describe('формат', () => {
  it('деньги', () => {
    expect(plain(rub(174_503_840))).toBe('1 745 038 ₽');
    expect(plain(rubShort(174_503_840))).toBe('1,75 млн ₽');
    expect(plain(rubShort(6_047_100))).toBe('60 тыс. ₽');
    expect(plain(rub(-10))).toBe('0 ₽');
  });

  it('склонения', () => {
    expect([1, 3, 11, 22].map((n) => plural(n, 'товар', 'товара', 'товаров'))).toEqual(['1 товар', '3 товара', '11 товаров', '22 товара']);
  });
});

describe('главная фраза', () => {
  it.each([
    [summary(110_000_00, 100_000_00), 'Заработали 110 тыс. ₽, на 10% больше, чем в прошлом периоде'],
    [summary(90_000_00, 100_000_00), 'Заработали 90 тыс. ₽, на 10% меньше, чем в прошлом периоде'],
    [summary(-50_000_00, 100_000_00), 'Потеряли 50 тыс. ₽, раньше было 100 тыс. ₽'],
    [summary(50_000_00, null), 'Заработали 50 тыс. ₽'],
  ])('%#', (data, expected) => {
    expect(plain(headline(data))).toBe(expected);
  });
});

describe('фильтры в адресе', () => {
  it('сохраняются и читаются обратно', () => {
    const filters = { from: '2026-12-01', to: '2026-12-10', marketplace: 'WB' } as const;
    expect(readFilters(`?${toQuery(filters)}`, '2026-12-21')).toEqual(filters);
  });

  it('испорченный адрес открывает последние 30 дней', () => {
    expect(readFilters('?from=x&to=2026-12-01&marketplace=AMAZON', '2026-12-21')).toEqual({ from: '2026-11-22', to: '2026-12-21', marketplace: null });
  });
});

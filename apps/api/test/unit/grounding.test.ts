import { describe, expect, it } from 'vitest';
import { findUnverifiedNumbers } from '../../src/modules/assistant/grounding.js';

const data = ['{"прибыль_руб":1745038,"маржа_проц":21.2,"убыток_руб":-34891,"остаток_шт":557}'];

describe('проверка чисел в ответе ИИ', () => {
  it('принимает точные и округлённые значения', () => {
    expect(findUnverifiedNumbers('Прибыль 1 745 038 ₽ (1,7 млн), маржа 21,2%, убыток 34,9 тыс. ₽, 557 шт.', data)).toEqual([]);
  });

  it('находит выдуманное', () => {
    expect(findUnverifiedNumbers('Прибыль 2,3 млн ₽, маржа 35,5%, остаток 600 шт.', data)).toEqual(['2,3 млн', '35,5', '600']);
  });

  it('не цепляется к датам, номерам пунктов и артикулам', () => {
    expect(findUnverifiedNumbers('1. С 2026-11-22 по 21.12.2026 товар SPK-010\n2. Проверить 3 позиции', data)).toEqual([]);
  });
});

/** Числа с группировкой пробелами, дробной частью и необязательным множителем */
const NUMBER = /(?<![\p{L}\d-])(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,](\d+))?(?:\s*(тыс|млн)\.?)?/gu;
const DATE = /\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}(?:\.\d{2,4})?(?=\D|$)(?!\s*(?:%|тыс|млн|₽|руб|дн|шт))/g;
/** Числа до этого порога часто нумеруют пункты или считают товары в списке */
const SMALL_INTEGER = 20;

/**
 * Находит в ответе числа, которых нет в данных инструментов.
 * Учитывает округление: "1,2 млн" подтверждается числом 1 183 402.
 * Это не доказательство правильности ответа, а дешёвый фильтр выдуманных цифр.
 */
export function findUnverifiedNumbers(answer: string, sources: string[]): string[] {
  const known = sources.flatMap((s) => [...s.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0])));
  const unverified = new Set<string>();

  for (const match of answer.replace(DATE, ' ').matchAll(NUMBER)) {
    const [text, integer = '', fraction = '', unit] = match;
    const scale = unit === 'млн' ? 1_000_000 : unit === 'тыс' ? 1000 : 1;
    const value = Number(`${integer.replace(/\s/g, '')}.${fraction || 0}`) * scale;
    if (scale === 1 && !fraction && value <= SMALL_INTEGER) continue;
    // Допуск - половина последнего показанного разряда
    const tolerance = (scale / 10 ** fraction.length) * 0.5 + 1e-6;
    if (!known.some((n) => Math.abs(n - value) <= tolerance)) unverified.add(text.trim());
  }
  return [...unverified];
}

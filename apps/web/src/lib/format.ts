import type { Marketplace } from '@expim/contracts';

const whole = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const short = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
const tenth = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const DASH = 'нет';

/** Копейки в рубли: 1 234 567 ₽ */
export const rub = (kopecks: number): string => `${whole.format(Math.round(kopecks / 100) + 0)}\u00a0₽`;

/** Коротко, для крупных показателей: 1,75 млн ₽, 60 тыс. ₽ */
export function rubShort(kopecks: number): string {
  const value = kopecks / 100;
  const abs = Math.abs(value);
  if (abs >= 999_500) return `${short.format(value / 1_000_000)}\u00a0млн\u00a0₽`;
  if (abs >= 10_000) return `${whole.format(value / 1000)}\u00a0тыс.\u00a0₽`;
  return rub(kopecks);
}

export const axisRub = (kopecks: number): string => (kopecks === 0 ? '0' : `${whole.format(kopecks / 100_000)} тыс.`);
export const count = (value: number): string => whole.format(value);
export const percent = (share: number | null): string => (share === null ? DASH : `${tenth.format(share * 100)}%`);
export const days = (value: number | null): string => (value === null ? 'нет продаж' : `${whole.format(Math.floor(value))} дн.`);

export const MARKETPLACE: Record<Marketplace, string> = { OZON: 'Ozon', WB: 'Wildberries' };

const parse = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
const dayMonth = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const full = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const shortDate = (iso: string): string => dayMonth.format(parse(iso)).replace('.', '');
export const longDate = (iso: string): string => full.format(parse(iso)).replace(/\s?г\.$/, '');
export const dateTime = (iso: string): string =>
  new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' }).format(new Date(iso));

/** plural(3, 'товар', 'товара', 'товаров') */
export function plural(n: number, one: string, few: string, many: string): string {
  const rule = new Intl.PluralRules('ru').select(n);
  return `${count(n)} ${rule === 'one' ? one : rule === 'few' ? few : many}`;
}

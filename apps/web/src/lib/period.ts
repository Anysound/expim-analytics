import type { Marketplace, Period } from '@expim/contracts';

export interface Filters extends Period {
  marketplace: Marketplace | null;
}

export const addDays = (iso: string, days: number): string => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export const lastDays = (dataThrough: string, days: number): Period => ({ from: addDays(dataThrough, 1 - days), to: dataThrough });
export const lengthInDays = ({ from, to }: Period): number => (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Фильтры живут в адресе страницы: ссылку на нужный срез можно переслать */
export function readFilters(search: string, dataThrough: string): Filters {
  const params = new URLSearchParams(search);
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const marketplace = params.get('marketplace');
  const period = ISO.test(from) && ISO.test(to) && from <= to ? { from, to } : lastDays(dataThrough, 30);
  return { ...period, marketplace: marketplace === 'OZON' || marketplace === 'WB' ? marketplace : null };
}

export function toQuery({ from, to, marketplace }: Filters): string {
  return new URLSearchParams({ from, to, ...(marketplace && { marketplace }) }).toString();
}

import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import type { Marketplace, Period } from '@expim/contracts';

const DAY_MS = 86_400_000;
export const MAX_PERIOD_DAYS = 366;

export const toDate = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
export const toIso = (date: Date): string => date.toISOString().slice(0, 10);
/** 2026-12-21 -> 21.12.2026 */
export const ruDate = (iso: string): string => iso.split('-').reverse().join('.');
export const addDays = (iso: string, days: number): string =>
  toIso(new Date(toDate(iso).getTime() + days * DAY_MS));
export const daysBetween = (from: string, to: string): number =>
  Math.round((toDate(to).getTime() - toDate(from).getTime()) / DAY_MS);
/** Число дней в периоде, включая обе границы */
export const daysIn = ({ from, to }: Period): number => daysBetween(from, to) + 1;

/** Предыдущий период той же длины, вплотную к текущему */
export function previousPeriod(period: Period): Period {
  const to = addDays(period.from, -1);
  return { from: addDays(to, 1 - daysIn(period)), to };
}

/** Последний полностью закрытый день по Москве: за сегодня отчёты ещё неполные */
export function lastClosedDay(now = new Date()): string {
  const moscowToday = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(now);
  return addDays(moscowToday, -1);
}

export const isoDate = z.iso.date('Дата должна быть в формате ГГГГ-ММ-ДД');
export const marketplaceSchema = z.enum(['OZON', 'WB']);

export const periodQuery = z
  .object({ from: isoDate, to: isoDate, marketplace: marketplaceSchema.optional() })
  .refine((q) => q.from <= q.to, 'Начало периода позже конца')
  .refine((q) => daysIn(q) <= MAX_PERIOD_DAYS, `Период не больше ${MAX_PERIOD_DAYS} дней`);

export type PeriodFilter = Period & { marketplace?: Marketplace | undefined };

export function parseOrBadRequest<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new BadRequestException(result.error.issues.map((issue) => issue.message).join('; '));
  }
  return result.data;
}

import type { Signal, Summary } from '@expim/contracts';
import { rubShort } from './format.ts';

/** Главный вывод одной фразой. Правила вместо ИИ: фраза всегда совпадает с цифрами под ней. */
export function headline({ current, previous }: Summary): string {
  if (current.soldQty === 0) return 'Продаж за этот период нет';
  const result = current.profit >= 0 ? `Заработали ${rubShort(current.profit)}` : `Потеряли ${rubShort(-current.profit)}`;
  if (!previous) return result;
  if (current.profit < 0 || previous.profit <= 0) return `${result}, раньше было ${rubShort(previous.profit)}`;
  const change = Math.round((current.profit / previous.profit - 1) * 100);
  if (change === 0) return `${result}, как и в прошлом периоде`;
  return `${result}, на ${Math.abs(change)}% ${change > 0 ? 'больше' : 'меньше'}, чем в прошлом периоде`;
}

export function subline(signals: Signal[]): string {
  const total = (kind: Signal['kind']) => signals.filter((s) => s.kind === kind).reduce((sum, s) => sum + s.impact, 0);
  const loss = total('LOSS');
  const frozen = total('OVERSTOCK');
  const parts = [
    loss > 0 && `Убыточные позиции забрали ${rubShort(loss)}.`,
    frozen > 0 && `В залежавшихся остатках заморожено ${rubShort(frozen)}.`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : 'Убыточных позиций и залежавшихся остатков нет.';
}

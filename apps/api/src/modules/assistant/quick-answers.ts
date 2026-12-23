import type { QuickQuestionId, Signal, Summary } from '@expim/contracts';
import { ruDate } from '../../common/period.js';

export const QUICK_QUESTIONS: Array<{ id: QuickQuestionId; text: string }> = [
  { id: 'losses', text: 'Где мы теряем деньги?' },
  { id: 'restock', text: 'Что пора закупить?' },
  { id: 'changes', text: 'Что изменилось с прошлого периода?' },
];

const rub = (kopecks: number): string =>
  `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(kopecks / 100)} ₽`;
const MARKET = { OZON: 'Ozon', WB: 'Wildberries' } as const;
const title = (s: Signal): string => `- ${s.productName}, ${MARKET[s.marketplace]}`;

export function answerLosses(signals: Signal[]): string {
  const losses = signals.filter((s) => s.kind === 'LOSS');
  if (losses.length === 0) return 'Убыточных товаров за период нет.';
  const total = losses.reduce((sum, s) => sum + s.impact, 0);
  return [`Убыток за период: ${rub(total)}. Откуда он берётся:`,
    ...losses.map((s) => `${title(s)}: ${rub(s.impact)}. ${s.reason}.`)].join('\n');
}

export function answerRestock(signals: Signal[]): string {
  const shortages = signals.filter((s) => s.kind === 'STOCKOUT');
  if (shortages.length === 0) return 'Запаса хватает: ни один прибыльный товар не закончится раньше новой поставки.';
  return ['Эти товары закончатся раньше, чем придёт новая партия:', ...shortages.map((s) => `${title(s)}: ${s.reason}. ${s.action}. Иначе потеряем ${rub(s.impact)} прибыли.`)].join('\n');
}

export function answerChanges({ current, previous, previousPeriod }: Summary): string {
  if (!previous) return 'За предыдущий период данных нет, сравнить не с чем.';
  const line = (title: string, now: number, before: number) => {
    const diff = now - before;
    return `- ${title}: ${rub(now)}, ${diff >= 0 ? 'больше' : 'меньше'} на ${rub(Math.abs(diff))}`;
  };
  return [
    `В сравнении с ${ruDate(previousPeriod.from)} - ${ruDate(previousPeriod.to)}:`,
    line('Прибыль', current.profit, previous.profit),
    line('Выручка', current.revenue, previous.revenue),
    line('Реклама', current.advertising, previous.advertising),
    line('Логистика', current.logistics, previous.logistics),
    line('Комиссия', current.commission, previous.commission),
  ].join('\n');
}

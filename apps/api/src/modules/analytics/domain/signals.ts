import type { Marketplace, Signal, SignalKind, SignalSeverity, UnitEconomics } from '@expim/contracts';

/** Пороги в одном месте, чтобы их можно было обсудить с собственником и поменять */
export const THRESHOLDS = {
  lowMargin: 0.1,
  overstockDays: 120,
  adShare: 0.2,
  returnRate: 0.15,
  /** Меньше продаж - случайность, а не закономерность */
  minSoldQty: 20,
  /** Разрыв в пару дней - в пределах погрешности прогноза */
  minStockGapDays: 3,
} as const;

export interface SignalInput {
  productId: number;
  sku: string;
  productName: string;
  marketplace: Marketplace;
  leadTimeDays: number;
  metrics: UnitEconomics;
  stock: number;
  stockValue: number;
  daysOfCover: number | null;
  /** Ближайшая поставка в пути */
  incoming: { date: string; quantity: number; inDays: number } | null;
  periodDays: number;
}

const pct = (value: number): string => `${(value * 100).toFixed(1).replace('.', ',')}%`;

/** Правила без ИИ: одинаковый вход всегда даёт одинаковый ответ, и его можно проверить. */
export function detectSignals(input: SignalInput): Signal[] {
  const { metrics: m, daysOfCover, stock, leadTimeDays, periodDays, incoming } = input;
  const signals: Signal[] = [];
  const add = (
    kind: SignalKind, severity: SignalSeverity, title: string,
    reason: string, action: string, impact: number, impactLabel: string,
  ) => {
    signals.push({
      kind, severity, title, reason, action, impact: Math.round(impact), impactLabel,
      productId: input.productId, sku: input.sku,
      productName: input.productName, marketplace: input.marketplace,
    });
  };

  const enoughSales = m.soldQty >= THRESHOLDS.minSoldQty;
  const share = (amount: number) => (m.revenue > 0 ? pct(amount / m.revenue) : 'больше 100%');

  if (m.profit < 0 && enoughSales) {
    add('LOSS', 'critical', 'Продаём в убыток',
      `${m.margin === null ? 'Возвратов больше, чем продаж' : `Маржа ${pct(m.margin)}`}. Логистика забирает ${share(m.logistics)} выручки, реклама ${share(m.advertising)}`,
      `${mainExpenseAdvice(m)}. Если не поможет, вывести с площадки`,
      -m.profit, 'убыток за период');
  } else if (m.margin !== null && m.margin < THRESHOLDS.lowMargin && enoughSales) {
    add('LOW_MARGIN', 'warning', 'Низкая маржа',
      `Маржа ${pct(m.margin)}, порог ${pct(THRESHOLDS.lowMargin)}`,
      mainExpenseAdvice(m),
      m.revenue * THRESHOLDS.lowMargin - m.profit, 'не хватает до порога за период');
  }

  // Дефицит важен, только если товар зарабатывает: убыточный докупать не нужно
  const daysToSupply = incoming ? incoming.inDays : leadTimeDays;
  const gap = daysOfCover === null ? 0 : daysToSupply - daysOfCover;
  if (daysOfCover !== null && gap >= THRESHOLDS.minStockGapDays && m.profit > 0 && enoughSales) {
    const left = stock === 0 ? 'Остатка нет' : `Остатка на ${Math.floor(daysOfCover)} дн.`;
    add('STOCKOUT', gap > daysToSupply / 2 ? 'critical' : 'warning',
      stock === 0 ? 'Товар закончился' : 'Закончится раньше поставки',
      incoming ? `${left}, а партия придёт через ${incoming.inDays} дн.` : `${left}, заказов в пути нет, поставка идёт ${leadTimeDays} дн.`,
      incoming
        ? `Партия ${incoming.quantity} шт. уже в пути: ускорить её или притормозить рекламу`
        : `Заказать сейчас: ${reorderQty(input)} шт. (запас на срок поставки и ещё 30 дней)`,
      (m.profit / periodDays) * gap, 'прибыли потеряем до новой поставки');
  }

  if (stock > 0 && (daysOfCover === null || daysOfCover > THRESHOLDS.overstockDays)) {
    add('OVERSTOCK', 'warning', 'Залежавшийся остаток',
      daysOfCover === null
        ? 'Продаж за период не было'
        : `Остатка на ${Math.round(daysOfCover)} дн., порог ${THRESHOLDS.overstockDays}`,
      'Не заказывать новую партию, распродать через акцию',
      input.stockValue, 'заморожено в остатке');
  }

  if (m.adShare !== null && m.adShare > THRESHOLDS.adShare && enoughSales) {
    add('HIGH_ADS', 'warning', 'Дорогая реклама',
      `Реклама съедает ${pct(m.adShare)} выручки, порог ${pct(THRESHOLDS.adShare)}`,
      'Отключить слабые кампании, снизить ставки',
      m.advertising - m.revenue * THRESHOLDS.adShare, 'расход сверх порога за период');
  }

  if (m.returnRate !== null && m.returnRate > THRESHOLDS.returnRate && enoughSales) {
    add('HIGH_RETURNS', 'warning', 'Много возвратов',
      `Возвращают ${pct(m.returnRate)}, порог ${pct(THRESHOLDS.returnRate)}`,
      'Разобрать отзывы, проверить описание, фото и партию',
      0, 'оценка требует разбора причин');
  }
  return signals;
}

export function reorderQty({ metrics, stock, leadTimeDays, periodDays }: SignalInput): number {
  return Math.max(Math.ceil((metrics.netQty / periodDays) * (leadTimeDays + 30)) - stock, 0);
}

function mainExpenseAdvice(m: UnitEconomics): string {
  const levers: Array<[number, string]> = [
    [m.advertising, 'Больше всего можно сэкономить на рекламе: снизить ставки'],
    [m.logistics, 'Самый большой управляемый расход - логистика: проверить габариты и склады отгрузки'],
    [m.storage, 'Самый большой управляемый расход - хранение: сократить остаток'],
  ];
  const [amount, advice] = levers.reduce((a, b) => (b[0] > a[0] ? b : a));
  return amount > m.revenue * 0.1 ? advice : 'Поднять цену или снизить закупочную стоимость';
}

const SEVERITY_ORDER: Record<SignalSeverity, number> = { critical: 0, warning: 1 };
export const sortSignals = (signals: Signal[]): Signal[] =>
  [...signals].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.impact - a.impact);

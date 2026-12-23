import type { Summary, UnitEconomics } from '@expim/contracts';
import { percent, rubShort } from '../lib/format.ts';

interface Kpi {
  label: string;
  value: string;
  pick?: (m: UnitEconomics) => number | null;
  /** share - сравниваем в процентных пунктах, money - в процентах */
  unit?: 'share' | 'money';
  growthIsGood?: boolean;
  note?: string;
}

export function Kpis({ summary: { current, previous, stockValue } }: { summary: Summary }) {
  const items: Kpi[] = [
    { label: 'Выручка', value: rubShort(current.revenue), pick: (m) => m.revenue, unit: 'money', growthIsGood: true },
    { label: 'Прибыль', value: rubShort(current.profit), pick: (m) => m.profit, unit: 'money', growthIsGood: true },
    { label: 'Маржа', value: percent(current.margin), pick: (m) => m.margin, unit: 'share', growthIsGood: true },
    { label: 'Доля рекламы', value: percent(current.adShare), pick: (m) => m.adShare, unit: 'share', growthIsGood: false },
    { label: 'Возвраты', value: percent(current.returnRate), pick: (m) => m.returnRate, unit: 'share', growthIsGood: false },
    { label: 'Деньги в остатках', value: rubShort(stockValue), note: 'сейчас, по себестоимости' },
  ];
  return (
    <dl className="kpis">
      {items.map((kpi) => (
        <div key={kpi.label}>
          <dt>{kpi.label}</dt>
          <dd>{kpi.value}</dd>
          <Delta kpi={kpi} current={current} previous={previous} />
        </div>
      ))}
    </dl>
  );
}

function Delta({ kpi, current, previous }: { kpi: Kpi; current: UnitEconomics; previous: UnitEconomics | null }) {
  if (!kpi.pick) return <span className="delta">{kpi.note}</span>;
  const now = kpi.pick(current);
  const before = previous && kpi.pick(previous);
  if (now === null || before === null || (kpi.unit === 'money' && before <= 0)) {
    return <span className="delta">не с чем сравнить</span>;
  }
  const change = kpi.unit === 'share' ? (now - before) * 100 : (now / before - 1) * 100;
  const rounded = Math.round(change * 10) / 10;
  if (rounded === 0) return <span className="delta">без изменений</span>;
  const good = rounded > 0 === kpi.growthIsGood;
  return (
    <span className={`delta ${good ? 'good' : 'bad'}`}>
      {rounded > 0 ? '▲' : '▼'} {Math.abs(rounded).toLocaleString('ru-RU')}{kpi.unit === 'share' ? ' п.п.' : '%'}
      <span className="sr-only">{good ? ', лучше' : ', хуже'}</span>
    </span>
  );
}

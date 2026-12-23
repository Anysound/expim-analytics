import type { Summary } from '@expim/contracts';
import { percent, rub } from '../lib/format.ts';

/** Каскад: от выручки по очереди отнимаем расходы, остаётся прибыль */
export function Breakdown({ summary: { current: m } }: { summary: Summary }) {
  const expenses = [
    { label: 'Себестоимость', amount: m.cogs },
    { label: 'Комиссия площадок', amount: m.commission },
    { label: 'Логистика', amount: m.logistics },
    { label: 'Реклама', amount: m.advertising },
    { label: 'Налог', amount: m.tax },
    { label: 'Хранение', amount: m.storage },
    { label: 'Прочее', amount: m.other },
  ].filter((e) => e.amount !== 0);

  if (m.revenue <= 0) return <p className="muted">Выручки за период нет, раскладывать нечего.</p>;

  // При убытке расходы больше выручки, поэтому шкалу берём по большему
  const scale = Math.max(m.revenue, m.revenue - m.profit);
  let left = m.revenue;
  const rows = [
    { label: 'Выручка', amount: m.revenue, start: 0, kind: 'total' },
    ...expenses.map((e) => {
      left -= e.amount;
      return { ...e, start: Math.min(left, left + e.amount), kind: 'expense' };
    }),
    { label: m.profit >= 0 ? 'Прибыль' : 'Убыток', amount: m.profit, start: Math.min(0, m.profit), kind: 'total' },
  ];
  const min = Math.min(0, ...rows.map((r) => r.start));

  return (
    <table className="breakdown">
      <thead className="sr-only"><tr><th>Статья</th><th>Доля</th><th>Сумма</th><th>Процент от выручки</th></tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label} className={row.kind} title={`${row.label}: ${rub(row.amount)}, ${percent(row.amount / m.revenue)} выручки`}>
            <th scope="row">{row.label}</th>
            <td className="bar-cell">
              <div className="bar" style={{
                left: `${((row.start - min) / (scale - min)) * 100}%`,
                width: `${(Math.abs(row.amount) / (scale - min)) * 100}%`,
              }} />
            </td>
            <td className="num">{rub(row.amount)}</td>
            <td className="num muted">{percent(row.amount / m.revenue)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

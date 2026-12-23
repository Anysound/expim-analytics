import { useEffect, useRef } from 'react';
import type { ProductDetails, UnitEconomics } from '@expim/contracts';
import { useProduct } from '../lib/api.ts';
import { count, days, longDate, MARKETPLACE, percent, rub, shortDate } from '../lib/format.ts';
import type { Filters } from '../lib/period.ts';
import { SignalItem } from './SignalList.tsx';
import { TrendChart } from './TrendChart.tsx';

const ROWS: Array<[string, (m: UnitEconomics) => string, 'strong'?]> = [
  ['Продано, шт.', (m) => count(m.soldQty)],
  ['Возвращено, шт.', (m) => count(m.returnedQty)],
  ['Выручка', (m) => rub(m.revenue), 'strong'],
  ['Себестоимость', (m) => rub(m.cogs)],
  ['Комиссия', (m) => rub(m.commission)],
  ['Логистика', (m) => rub(m.logistics)],
  ['Реклама', (m) => rub(m.advertising)],
  ['Хранение', (m) => rub(m.storage)],
  ['Налог', (m) => rub(m.tax)],
  ['Прибыль', (m) => rub(m.profit), 'strong'],
  ['Прибыль с единицы', (m) => (m.profitPerUnit === null ? 'нет' : rub(m.profitPerUnit))],
  ['Маржа', (m) => percent(m.margin)],
  ['ROI', (m) => percent(m.roi)],
];

export function ProductDialog({ id, filters, onClose }: { id: number; filters: Filters; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Карточка всегда сравнивает обе площадки, даже если на дашборде выбрана одна
  const { data, isError, error } = useProduct(id, { ...filters, marketplace: null });
  useEffect(() => { ref.current?.showModal(); }, []);

  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }} aria-labelledby="product-title">
      <div className="dialog-body">
        <button className="close" onClick={() => ref.current?.close()} aria-label="Закрыть">×</button>
        {data ? <Details data={data} /> : isError ? <p className="error">{error.message}</p> : <div className="skeleton" />}
      </div>
    </dialog>
  );
}

function Details({ data }: { data: ProductDetails }) {
  return (
    <>
      <h2 id="product-title">{data.product.name}</h2>
      <p className="muted">
        {data.product.sku}, {data.product.category}, срок поставки {data.product.leadTimeDays} дн. Период: {longDate(data.period.from)} - {longDate(data.period.to)}
      </p>

      {data.signals.length > 0 && (
        <ul className="signals">
          {data.signals.map((s) => <li key={s.kind + s.marketplace}><SignalItem signal={s} /></li>)}
        </ul>
      )}

      <h3>Сравнение площадок</h3>
      <div className="table-scroll">
        <table className="compare">
          <thead>
            <tr><th />{data.byMarketplace.map((m) => <th key={m.marketplace} className="num" scope="col">{MARKETPLACE[m.marketplace]}</th>)}<th className="num" scope="col">Всего</th></tr>
          </thead>
          <tbody>
            {ROWS.map(([label, render, tone]) => (
              <tr key={label} className={tone}>
                <th scope="row">{label}</th>
                {data.byMarketplace.map((m) => <td key={m.marketplace} className="num">{render(m.metrics)}</td>)}
                <td className="num">{render(data.total)}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">Остаток</th>
              {data.byMarketplace.map((m) => <td key={m.marketplace} className="num">{count(m.stock)} шт., {days(m.daysOfCover)}</td>)}
              <td className="num">{count(data.byMarketplace.reduce((s, m) => s + m.stock, 0))} шт.</td>
            </tr>
            <tr>
              <th scope="row">В пути</th>
              {data.byMarketplace.map((m) => (
                <td key={m.marketplace} className="num">{m.incoming ? `${count(m.incoming.quantity)} шт., ${shortDate(m.incoming.date)}` : 'нет'}</td>
              ))}
              <td />
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Динамика</h3>
      <TrendChart data={data.series} height={220} />

      <h3>Последние поступления</h3>
      <table className="compare">
        <thead><tr><th scope="col">Дата</th><th className="num" scope="col">Количество</th><th className="num" scope="col">Цена за штуку</th></tr></thead>
        <tbody>
          {data.supplies.map((s, i) => (
            <tr key={i}><td>{longDate(s.date)}</td><td className="num">{count(s.quantity)}</td><td className="num">{rub(s.unitCost)}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

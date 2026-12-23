import { useMemo, useState } from 'react';
import type { ProductRow } from '@expim/contracts';
import { count, days, percent, plural, rub } from '../lib/format.ts';
import { SIGNAL_LABEL } from './ui.tsx';

type SortKey = 'name' | 'revenue' | 'profit' | 'margin' | 'roi' | 'adShare' | 'returnRate' | 'stock' | 'cover';

const COLUMNS: Array<{ key: SortKey; label: string; value: (p: ProductRow) => number | string | null; render: (p: ProductRow) => string }> = [
  { key: 'revenue', label: 'Выручка', value: (p) => p.metrics.revenue, render: (p) => rub(p.metrics.revenue) },
  { key: 'profit', label: 'Прибыль', value: (p) => p.metrics.profit, render: (p) => rub(p.metrics.profit) },
  { key: 'margin', label: 'Маржа', value: (p) => p.metrics.margin, render: (p) => percent(p.metrics.margin) },
  { key: 'roi', label: 'ROI', value: (p) => p.metrics.roi, render: (p) => percent(p.metrics.roi) },
  { key: 'adShare', label: 'Реклама', value: (p) => p.metrics.adShare, render: (p) => percent(p.metrics.adShare) },
  { key: 'returnRate', label: 'Возвраты', value: (p) => p.metrics.returnRate, render: (p) => percent(p.metrics.returnRate) },
  { key: 'stock', label: 'Остаток', value: (p) => p.stock, render: (p) => count(p.stock) },
  { key: 'cover', label: 'Хватит на', value: (p) => p.daysOfCover, render: (p) => days(p.daysOfCover) },
];

export function ProductTable({ products, unallocated, onSelect }: {
  products: ProductRow[];
  unallocated: number;
  onSelect: (productId: number) => void;
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'profit', desc: true });

  const categories = useMemo(() => [...new Set(products.map((p) => p.category))].sort(), [products]);
  const rows = useMemo(() => {
    const text = search.trim().toLowerCase();
    const value = COLUMNS.find((c) => c.key === sort.key)?.value ?? ((p: ProductRow) => p.name);
    return products
      .filter((p) => (!text || `${p.name} ${p.sku}`.toLowerCase().includes(text))
        && (!category || p.category === category) && (!onlyProblems || p.signals.length > 0))
      .sort((a, b) => {
        const [x, y] = [value(a), value(b)];
        // Непосчитанное всегда внизу, в какую бы сторону ни сортировали
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        const order = typeof x === 'string' ? x.localeCompare(String(y), 'ru') : x - Number(y);
        return sort.desc ? -order : order;
      });
  }, [products, search, category, onlyProblems, sort]);

  const filtered = rows.length !== products.length;
  const total = rows.reduce((sum, p) => sum + p.metrics.profit, 0);
  const header = (key: SortKey, label: string) => (
    <th key={key} scope="col" className={key === 'name' ? '' : 'num'} aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button onClick={() => setSort({ key, desc: sort.key === key ? !sort.desc : key !== 'name' })}>{label}</button>
    </th>
  );

  return (
    <>
      <div className="table-filters">
        <input type="search" placeholder="Название или артикул" aria-label="Поиск товара" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Категория" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Все категории</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <label><input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} /> Только с проблемами</label>
        <span className="muted">{plural(rows.length, 'товар', 'товара', 'товаров')}, прибыль {rub(total)}</span>
      </div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Таблица товаров">
        <table className="products">
          <thead>
            <tr>
              {header('name', 'Товар')}
              <th scope="col" title="Вклад в выручку: A - первые 80%, B - следующие 15%, C - остальные">ABC</th>
              {COLUMNS.map((c) => header(c.key, c.label))}
              <th scope="col">Сигналы</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.productId}>
                <th scope="row"><button className="link" onClick={() => onSelect(p.productId)}>{p.name}</button><span>{p.sku}</span></th>
                <td>{p.abc}</td>
                {COLUMNS.map((c) => (
                  <td key={c.key} className={`num${c.key === 'profit' && p.metrics.profit < 0 ? ' negative' : ''}`}>{c.render(p)}</td>
                ))}
                <td className="tags">{p.signals.map((s) => <span key={s}>{SIGNAL_LABEL[s]}</span>)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={11} className="muted">Ничего не нашлось. Измените поиск или фильтры.</td></tr>}
            {!filtered && unallocated !== 0 && (
              <tr className="unallocated">
                <th scope="row">Не относится к товарам<span>Подписки и другие общие списания площадок</span></th>
                <td /><td />
                <td className="num">{rub(unallocated)}</td>
                <td colSpan={7} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

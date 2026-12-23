import { useEffect, useState } from 'react';
import type { DataQuality } from '@expim/contracts';
import { Assistant } from './components/Assistant.tsx';
import { Breakdown } from './components/Breakdown.tsx';
import { Header } from './components/Header.tsx';
import { Kpis } from './components/Kpis.tsx';
import { ProductDialog } from './components/ProductDialog.tsx';
import { ProductTable } from './components/ProductTable.tsx';
import { SignalList } from './components/SignalList.tsx';
import { TrendChart } from './components/TrendChart.tsx';
import { Section } from './components/ui.tsx';
import { useProducts, useQuality, useSignals, useSummary, useTimeseries } from './lib/api.ts';
import { longDate } from './lib/format.ts';
import { headline, subline } from './lib/headline.ts';
import { type Filters, readFilters, toQuery } from './lib/period.ts';

export function App() {
  const quality = useQuality();
  if (quality.isError) {
    return <Notice title="Сервер не отвечает" text="Проверьте, что API запущен, и обновите страницу." />;
  }
  if (!quality.data) return <Notice title="Открываем аналитику" text="Проверяем данные." />;
  if (!quality.data.dataThrough) {
    return <Notice title="Загружаем отчёты маркетплейсов" text="Первая загрузка занимает до минуты. Страница откроется сама." />;
  }
  return <Dashboard quality={quality.data} dataThrough={quality.data.dataThrough} />;
}

function Dashboard({ quality, dataThrough }: { quality: DataQuality; dataThrough: string }) {
  const [filters, setFilters] = useState<Filters>(() => readFilters(location.search, dataThrough));
  const [productId, setProductId] = useState<number | null>(null);
  useEffect(() => history.replaceState(null, '', `?${toQuery(filters)}`), [filters]);

  const summary = useSummary(filters);
  const series = useTimeseries(filters);
  const signals = useSignals(filters);
  const products = useProducts(filters);

  return (
    <>
      <Header filters={filters} onChange={setFilters} quality={quality} dataThrough={dataThrough} />
      <main aria-busy={summary.isPlaceholderData}>
        <section className="lead">
          <p className="lead-period">
            {longDate(filters.from)} - {longDate(filters.to)}{quality.isDemo && <span className="demo">Демо-данные</span>}
          </p>
          <h1>{summary.data ? headline(summary.data) : 'Считаем'}</h1>
          <p className="lead-text">{signals.data && subline(signals.data)}</p>
        </section>

        {summary.data && <Kpis summary={summary.data} />}

        <div className="grid grid-charts">
          <Section title="Куда уходит выручка" query={summary}>
            {(data) => <Breakdown summary={data} />}
          </Section>
          <Section title="Выручка и прибыль по дням" query={series}>
            {(data) => <TrendChart data={data} />}
          </Section>
        </div>

        <div className="grid grid-actions">
          <Section title="Требует внимания" query={signals}>
            {(data) => <SignalList signals={data} onSelect={setProductId} />}
          </Section>
          <Assistant filters={filters} />
        </div>

        <Section title="Товары" query={products}>
          {(data) => <ProductTable products={data} unallocated={summary.data?.unallocated ?? 0} onSelect={setProductId} />}
        </Section>

        <footer>
          Прибыль здесь - после себестоимости, расходов маркетплейсов и налога
          {summary.data && ` (${summary.data.taxRate * 100}% от выручки)`}, но до зарплат, аренды и других общих расходов.
        </footer>
      </main>
      {productId !== null && <ProductDialog id={productId} filters={filters} onClose={() => setProductId(null)} />}
    </>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <main className="notice" role="status">
      <h1>{title}</h1>
      <p>{text}</p>
    </main>
  );
}

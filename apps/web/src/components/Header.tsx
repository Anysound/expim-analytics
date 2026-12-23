import type { DataQuality, Marketplace } from '@expim/contracts';
import { useImport } from '../lib/api.ts';
import { dateTime, longDate } from '../lib/format.ts';
import { type Filters, lastDays, lengthInDays } from '../lib/period.ts';
import { Segmented, StatusIcon } from './ui.tsx';

const PRESETS = ['7', '30', '90'] as const;

export function Header({ filters, onChange, quality, dataThrough }: {
  filters: Filters;
  onChange: (filters: Filters) => void;
  quality: DataQuality;
  dataThrough: string;
}) {
  const preset = PRESETS.find((p) => filters.to === dataThrough && lengthInDays(filters) === Number(p)) ?? null;
  const setDate = (key: 'from' | 'to', value: string) => {
    if (!value) return;
    const next = { ...filters, [key]: value };
    // Сдвигаем вторую границу, чтобы период не вывернулся
    if (next.from > next.to) next[key === 'from' ? 'to' : 'from'] = value;
    onChange(next);
  };

  return (
    <header>
      <div className="brand">
        <strong>Экспим</strong> <span>Юнит-экономика</span>
      </div>
      <div className="filters">
        <Segmented<Marketplace | 'ALL'>
          label="Площадка"
          value={filters.marketplace ?? 'ALL'}
          options={[{ value: 'ALL', label: 'Все' }, { value: 'OZON', label: 'Ozon' }, { value: 'WB', label: 'Wildberries' }]}
          onChange={(v) => onChange({ ...filters, marketplace: v === 'ALL' ? null : v })}
        />
        <Segmented
          label="Период"
          value={preset}
          options={PRESETS.map((p) => ({ value: p, label: `${p} дней` }))}
          onChange={(p) => onChange({ ...filters, ...lastDays(dataThrough, Number(p)) })}
        />
        <div className="dates">
          <input type="date" aria-label="Начало периода" value={filters.from} max={dataThrough} onChange={(e) => setDate('from', e.target.value)} />
          <input type="date" aria-label="Конец периода" value={filters.to} max={dataThrough} onChange={(e) => setDate('to', e.target.value)} />
        </div>
      </div>
      <Quality quality={quality} />
    </header>
  );
}

const STATUS_TEXT = { ok: 'Данные проверены', warning: 'Есть замечания', error: 'Данным нельзя верить' };

function Quality({ quality }: { quality: DataQuality }) {
  const refresh = useImport();
  return (
    <div className="quality">
      <button className="quality-button" popoverTarget="quality">
        <StatusIcon status={quality.status} /> {STATUS_TEXT[quality.status]}
      </button>
      <div id="quality" popover="auto">
        <h2>Можно ли верить цифрам</h2>
        <ul>
          {quality.checks.map((check) => (
            <li key={check.id}>
              <StatusIcon status={check.status} />
              <div><b>{check.title}</b><p>{check.detail}</p></div>
            </li>
          ))}
        </ul>
        <p className="muted">
          Данные по {quality.dataThrough && longDate(quality.dataThrough)}.
          {quality.lastImportAt && ` Последняя загрузка: ${dateTime(quality.lastImportAt)} по Москве.`}
          {quality.isDemo && ' Товары и цифры вымышлены.'}
        </p>
        <button className="button" disabled={refresh.isPending} onClick={() => refresh.mutate()}>
          {refresh.isPending ? 'Загружаем' : 'Загрузить сейчас'}
        </button>
        {refresh.isError && <p className="error">Загрузка не удалась: {refresh.error.message}</p>}
        {refresh.data && (
          <p className="muted" role="status">
            {refresh.data.map((r) => `${r.source}: ${r.status === 'SUCCESS' ? `новых ${r.inserted}, изменено ${r.updated}` : `ошибка: ${r.error}`}`).join('. ')}
          </p>
        )}
      </div>
    </div>
  );
}

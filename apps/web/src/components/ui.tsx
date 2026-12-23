import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { SignalKind } from '@expim/contracts';

/** Блок страницы. Сбой одного блока не ломает остальные. */
export function Section<T>({ title, query, children }: {
  title: string;
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {query.data !== undefined ? children(query.data) : query.isError ? (
        <p className="error">
          Не получилось загрузить: {query.error.message}. <button className="link" onClick={() => void query.refetch()}>Повторить</button>
        </p>
      ) : <div className="skeleton" />}
    </section>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T | null;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export const SIGNAL_LABEL: Record<SignalKind, string> = {
  LOSS: 'Убыток', LOW_MARGIN: 'Низкая маржа', STOCKOUT: 'Дефицит',
  OVERSTOCK: 'Залежи', HIGH_ADS: 'Реклама', HIGH_RETURNS: 'Возвраты',
};

/** Цвет статуса всегда вместе со значком разной формы и подписью */
export function StatusIcon({ status }: { status: 'ok' | 'warning' | 'error' | 'critical' }) {
  const shape = {
    ok: <><circle cx="8" cy="8" r="7" /><path d="M4.8 8.2l2.2 2.2 4.2-4.6" className="mark" /></>,
    warning: <><path d="M8 1.4l7 12.8H1z" strokeLinejoin="round" /><path d="M8 6v3.6M8 11.7v.1" className="mark" /></>,
    critical: <><path d="M5 1h6l4 4v6l-4 4H5l-4-4V5z" /><path d="M8 4.4v4.2M8 11.2v.1" className="mark" /></>,
  };
  const kind = status === 'error' ? 'critical' : status;
  return <svg className={`status status-${kind}`} viewBox="0 0 16 16" aria-hidden="true">{shape[kind]}</svg>;
}

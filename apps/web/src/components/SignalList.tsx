import { useState } from 'react';
import type { Signal } from '@expim/contracts';
import { MARKETPLACE, rub } from '../lib/format.ts';
import { StatusIcon } from './ui.tsx';

const VISIBLE = 6;

export function SignalList({ signals, onSelect }: { signals: Signal[]; onSelect: (productId: number) => void }) {
  const [expanded, setExpanded] = useState(false);
  if (signals.length === 0) return <p className="muted">Проблем не нашли: убытков, дефицита и залежей нет.</p>;
  return (
    <>
      <ul className="signals">
        {(expanded ? signals : signals.slice(0, VISIBLE)).map((signal) => (
          <li key={`${signal.kind}-${signal.productId}-${signal.marketplace}`}>
            <SignalItem signal={signal} onSelect={onSelect} />
          </li>
        ))}
      </ul>
      {signals.length > VISIBLE && (
        <button className="link" onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Свернуть' : `Показать все (${signals.length})`}
        </button>
      )}
    </>
  );
}

export function SignalItem({ signal: s, onSelect }: { signal: Signal; onSelect?: (productId: number) => void }) {
  return (
    <article className="signal">
      <StatusIcon status={s.severity} />
      <div>
        <h3>
          {s.title}: {onSelect
            ? <button className="link" onClick={() => onSelect(s.productId)}>{s.productName}</button>
            : MARKETPLACE[s.marketplace]}
          {onSelect && <span className="muted">, {MARKETPLACE[s.marketplace]}</span>}
        </h3>
        <p className="muted">{s.reason}</p>
        <p>{s.action}</p>
      </div>
      {s.impact > 0 && <div className="impact"><b>{rub(s.impact)}</b><span>{s.impactLabel}</span></div>}
    </article>
  );
}

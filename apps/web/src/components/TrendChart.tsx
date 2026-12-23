import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { TimePoint } from '@expim/contracts';
import { axisRub, longDate, rub, shortDate } from '../lib/format.ts';

const SERIES = [
  { key: 'revenue', label: 'Выручка', color: 'var(--series-1)' },
  { key: 'profit', label: 'Прибыль', color: 'var(--series-2)' },
] as const;

export function TrendChart({ data, height = 300 }: { data: TimePoint[]; height?: number }) {
  return (
    <>
      <ul className="legend">
        {SERIES.map((s) => <li key={s.key}><i style={{ background: s.color }} />{s.label}</li>)}
      </ul>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="date" tickFormatter={shortDate} tickLine={false} axisLine={{ stroke: 'var(--line)' }} minTickGap={36} tick={{ fill: 'var(--ink-2)', fontSize: 12 }} />
          <YAxis tickFormatter={axisRub} tickLine={false} axisLine={false} width={70} tick={{ fill: 'var(--ink-2)', fontSize: 12 }} />
          <ReferenceLine y={0} stroke="var(--ink-3)" />
          <Tooltip cursor={{ stroke: 'var(--ink-3)' }} content={({ active, payload, label }) =>
            active && payload?.[0] ? (
              <div className="tooltip">
                <b>{longDate(String(label))}</b>
                {SERIES.map((s) => (
                  <div key={s.key}><i style={{ background: s.color }} />{s.label}<span>{rub((payload[0]!.payload as TimePoint)[s.key])}</span></div>
                ))}
              </div>
            ) : null} />
          {SERIES.map((s) => (
            <Line key={s.key} dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} dot={data.length === 1}
              activeDot={{ r: 5, stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </>
  );
}

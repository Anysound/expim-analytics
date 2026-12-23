import { type FormEvent, useState } from 'react';
import { type Question, useAsk, useAssistantStatus } from '../lib/api.ts';
import type { Filters } from '../lib/period.ts';

const TOOL_LABEL: Record<string, string> = {
  get_summary: 'итоги периода', list_products: 'список товаров', get_product: 'карточка товара',
  get_signals: 'сигналы', get_data_quality: 'качество данных',
};

export function Assistant({ filters }: { filters: Filters }) {
  const status = useAssistantStatus();
  const ask = useAsk(filters);
  const [text, setText] = useState('');
  const enabled = status.data?.enabled ?? false;
  const submit = (question: Question) => { if (!ask.isPending) ask.mutate(question); };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim().length >= 3) submit({ text: text.trim() });
  };

  return (
    <section className="card assistant">
      <h2>Спросить у данных</h2>
      <div className="quick">
        {status.data?.quickQuestions.map((q) => (
          <button key={q.id} className="chip" disabled={ask.isPending} onClick={() => submit({ text: q.text, quickId: q.id })}>{q.text}</button>
        ))}
      </div>

      <div className="answer" aria-live="polite">
        {ask.isPending ? <p className="muted">Собираю данные по вопросу "{ask.variables.text}"</p>
          : ask.isError ? <p className="error">{ask.error.message}</p>
          : ask.data ? (
            <>
              <h3>{ask.variables?.text}</h3>
              <p className="answer-text">{ask.data.text}</p>
              {ask.data.unverifiedNumbers.length > 0 && (
                <p className="warn">Этих чисел нет в данных, проверьте их: {ask.data.unverifiedNumbers.join('; ')}</p>
              )}
              <p className="muted small">
                {ask.data.source === 'rules' ? 'Готовый отчёт по правилам, без ИИ' : [
                  `Ответ ИИ. Источники: ${ask.data.toolsUsed.map((t) => TOOL_LABEL[t] ?? t).join(', ') || 'нет'}`,
                  ask.data.usage && `${(ask.data.usage.latencyMs / 1000).toFixed(1).replace('.', ',')} с`,
                  ask.data.usage?.costUsd != null && `$${ask.data.usage.costUsd.toFixed(4)}`,
                ].filter(Boolean).join(' · ')}
              </p>
            </>
          ) : <p className="muted">Выберите готовый вопрос{enabled && ' или задайте свой'}. Ответ строится по выбранному периоду и площадке.</p>}
      </div>

      {enabled ? (
        <form onSubmit={onSubmit}>
          <input value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} aria-label="Вопрос ассистенту" placeholder="Почему кресло убыточно на Wildberries?" />
          <button className="button" disabled={ask.isPending || text.trim().length < 3}>Спросить</button>
        </form>
      ) : status.data && (
        <p className="muted small">Готовые вопросы работают без ИИ. Чтобы задавать свои, укажите AI_API_KEY и AI_MODEL в файле .env.</p>
      )}
    </section>
  );
}

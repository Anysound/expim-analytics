import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AssistantAnswer, AssistantStatus, DataQuality, ImportRunView, ProductDetails, ProductRow,
  QuickQuestionId, Signal, Summary, TimePoint,
} from '@expim/contracts';
import { type Filters, toQuery } from './period.ts';

async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, body === undefined ? undefined : {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(error?.message ?? `Сервер ответил ${response.status}`);
  }
  return response.json() as Promise<T>;
}

const useAnalytics = <T>(resource: string, filters: Filters) =>
  useQuery({
    queryKey: ['analytics', resource, filters],
    queryFn: () => request<T>(`/analytics/${resource}?${toQuery(filters)}`),
    placeholderData: keepPreviousData,
  });

export const useSummary = (filters: Filters) => useAnalytics<Summary>('summary', filters);
export const useTimeseries = (filters: Filters) => useAnalytics<TimePoint[]>('timeseries', filters);
export const useProducts = (filters: Filters) => useAnalytics<ProductRow[]>('products', filters);
export const useSignals = (filters: Filters) => useAnalytics<Signal[]>('signals', filters);
export const useProduct = (id: number, filters: Filters) => useAnalytics<ProductDetails>(`products/${id}`, filters);

export const useQuality = () =>
  useQuery({
    queryKey: ['quality'],
    queryFn: () => request<DataQuality>('/quality'),
    // При первом запуске ждём окончания загрузки, дальше достаточно раза в минуту
    refetchInterval: (query) => (query.state.data?.dataThrough ? 60_000 : 2000),
  });

export function useImport() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => request<ImportRunView[]>('/imports', {}),
    onSuccess: () => client.invalidateQueries(),
  });
}

export const useAssistantStatus = () =>
  useQuery({ queryKey: ['assistant'], queryFn: () => request<AssistantStatus>('/assistant/status'), staleTime: Infinity });

const periodOf = ({ from, to, marketplace }: Filters) => ({ from, to, ...(marketplace && { marketplace }) });

export type Question = { text: string; quickId?: QuickQuestionId };

export const useAsk = (filters: Filters) =>
  useMutation({
    mutationFn: ({ text, quickId }: Question) =>
      quickId
        ? request<AssistantAnswer>('/assistant/quick', { id: quickId, period: periodOf(filters) })
        : request<AssistantAnswer>('/assistant/ask', { question: text, period: periodOf(filters) }),
  });

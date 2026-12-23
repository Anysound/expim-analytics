/**
 * Контракт между API и интерфейсом. Только типы, без кода.
 * Все деньги - целые копейки. Все доли - числа от 0 до 1. Даты - YYYY-MM-DD.
 * null в показателе означает "посчитать нельзя" (например, маржа при нулевой выручке), а не ноль.
 */
export type Marketplace = 'OZON' | 'WB';

export interface Period {
  from: string;
  to: string;
}

/** Показатели юнит-экономики. Формулы: apps/api/src/modules/analytics/domain/unit-economics.ts */
export interface UnitEconomics {
  soldQty: number;
  returnedQty: number;
  netQty: number;
  /** Продажи минус возвраты */
  revenue: number;
  /** Расходы маркетплейса: положительные числа */
  commission: number;
  logistics: number;
  storage: number;
  advertising: number;
  other: number;
  /** К перечислению от маркетплейса */
  payout: number;
  cogs: number;
  tax: number;
  /** Прибыль до общих расходов компании (зарплаты, аренда и т.п.) */
  profit: number;
  margin: number | null;
  roi: number | null;
  /** Доля рекламных расходов в выручке */
  adShare: number | null;
  returnRate: number | null;
  profitPerUnit: number | null;
}

export interface Summary {
  period: Period;
  previousPeriod: Period;
  current: UnitEconomics;
  /** null, если за прошлый период нет полных данных */
  previous: UnitEconomics | null;
  /** Операции без привязки к товару: входят в итог, но не видны в таблице товаров */
  unallocated: number;
  taxRate: number;
  stockValue: number;
}

export interface TimePoint {
  date: string;
  revenue: number;
  profit: number;
}

export type AbcClass = 'A' | 'B' | 'C';

export interface ProductRow {
  productId: number;
  sku: string;
  name: string;
  category: string;
  metrics: UnitEconomics;
  previousProfit: number | null;
  stock: number;
  stockValue: number;
  /** На сколько дней хватит остатка при текущем темпе продаж */
  daysOfCover: number | null;
  /** Класс по вкладу в выручку: A - первые 80%, B - следующие 15%, C - остальные */
  abc: AbcClass;
  signals: SignalKind[];
}

export interface ProductDetails {
  product: { id: number; sku: string; name: string; category: string; leadTimeDays: number };
  period: Period;
  total: UnitEconomics;
  byMarketplace: Array<{
    marketplace: Marketplace;
    externalId: string;
    metrics: UnitEconomics;
    stock: number;
    daysOfCover: number | null;
    /** Ближайшая поставка в пути */
    incoming: { date: string; quantity: number } | null;
  }>;
  series: TimePoint[];
  supplies: Array<{ date: string; quantity: number; unitCost: number }>;
  signals: Signal[];
}

export type SignalKind = 'LOSS' | 'LOW_MARGIN' | 'STOCKOUT' | 'OVERSTOCK' | 'HIGH_ADS' | 'HIGH_RETURNS';
export type SignalSeverity = 'critical' | 'warning';

export interface Signal {
  kind: SignalKind;
  severity: SignalSeverity;
  productId: number;
  sku: string;
  productName: string;
  marketplace: Marketplace;
  title: string;
  /** Почему сработало: факт и порог */
  reason: string;
  action: string;
  /** Оценка в деньгах; что именно оценено, сказано в impactLabel */
  impact: number;
  impactLabel: string;
}

export type CheckStatus = 'ok' | 'warning' | 'error';

export interface QualityCheck {
  id: string;
  title: string;
  status: CheckStatus;
  detail: string;
}

export interface DataQuality {
  status: CheckStatus;
  dataThrough: string | null;
  lastImportAt: string | null;
  isDemo: boolean;
  checks: QualityCheck[];
}

export interface ImportRunView {
  id: number;
  source: string;
  status: 'RUNNING' | 'SUCCESS' | 'FAILED';
  startedAt: string;
  finishedAt: string | null;
  received: number;
  inserted: number;
  updated: number;
  attempts: number;
  error: string | null;
}

export type QuickQuestionId = 'losses' | 'restock' | 'changes';

export interface AssistantStatus {
  enabled: boolean;
  model: string | null;
  quickQuestions: Array<{ id: QuickQuestionId; text: string }>;
}

export interface AssistantAnswer {
  text: string;
  /** llm - ответ модели, rules - готовый отчёт без ИИ */
  source: 'llm' | 'rules';
  toolsUsed: string[];
  /** Числа из ответа, которых нет в данных инструментов */
  unverifiedNumbers: string[];
  usage: { inputTokens: number; outputTokens: number; costUsd: number | null; latencyMs: number } | null;
}

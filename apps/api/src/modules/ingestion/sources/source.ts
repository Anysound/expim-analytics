import type { Marketplace, Period } from '@expim/contracts';
import type { OperationType } from '@prisma/client';

/** Операция в едином виде. Из этого формата данные попадают в журнал. */
export interface NormalizedOperation {
  /** Постоянный ID: повторная загрузка обновит строку, а не создаст вторую */
  externalId: string;
  date: string;
  type: OperationType;
  quantity: number;
  /** Копейки со знаком: плюс - начислено нам, минус - удержано */
  amount: number;
  /** ID товара на маркетплейсе; null - операция не относится к товару */
  listingExternalId: string | null;
}

export interface NormalizedReport {
  operations: NormalizedOperation[];
  stocks: Array<{ listingExternalId: string; date: string; quantity: number }>;
  /** Итог "к перечислению" по версии маркетплейса, копейки */
  controlTotal: number;
}

/**
 * Граница модуля. Чтобы подключить настоящий API или новую площадку,
 * нужна ещё одна реализация этого интерфейса, остальной код не меняется.
 */
export interface MarketplaceSource {
  readonly marketplace: Marketplace;
  readonly isDemo: boolean;
  /** С какого дня у источника есть история */
  readonly historyStart: string;
  fetchReport(period: Period): Promise<NormalizedReport>;
}

export const MARKETPLACE_SOURCES = Symbol('MARKETPLACE_SOURCES');

export const toKopecks = (rubles: number): number => Math.round(rubles * 100);

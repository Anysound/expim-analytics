import type { Marketplace } from '@expim/contracts';
import { DEMO_PRODUCTS, ozonSku, wbNmId } from '../ingestion/sources/demo/demo-catalog.js';
import { buildDemoWorld } from '../ingestion/sources/demo/demo-world.js';

export interface CatalogItem {
  sku: string;
  name: string;
  category: string;
  leadTimeDays: number;
  listings: Array<{ marketplace: Marketplace; externalId: string }>;
}

export interface SupplyItem {
  externalId: string;
  sku: string;
  receivedAt: string;
  quantity: number;
  /** Копейки */
  unitCost: number;
}

export interface IncomingItem {
  externalId: string;
  marketplace: Marketplace;
  listingExternalId: string;
  expectedAt: string;
  quantity: number;
}

/** Справочник и закупки. Сейчас демо, позже - модуль закупок, 1С или таблица. */
export interface CatalogSource {
  fetch(until: string): Promise<{ products: CatalogItem[]; supplies: SupplyItem[]; incoming: IncomingItem[] }>;
}

export const CATALOG_SOURCE = Symbol('CATALOG_SOURCE');

export class DemoCatalogSource implements CatalogSource {
  async fetch(until: string) {
    const world = buildDemoWorld(until);
    return {
      products: DEMO_PRODUCTS.map(({ sku, name, category, leadTimeDays }, index): CatalogItem => ({
        sku, name, category, leadTimeDays,
        listings: [
          { marketplace: 'OZON', externalId: String(ozonSku(index)) },
          { marketplace: 'WB', externalId: String(wbNmId(index)) },
        ],
      })),
      supplies: world.supplies.map((s): SupplyItem => ({
        externalId: s.id, sku: s.sku, receivedAt: s.date, quantity: s.quantity, unitCost: s.unitCost * 100,
      })),
      incoming: world.incoming.map((s): IncomingItem => ({
        externalId: s.id, marketplace: s.marketplace, expectedAt: s.date, quantity: s.quantity,
        listingExternalId: String((s.marketplace === 'OZON' ? ozonSku : wbNmId)(s.productIndex)),
      })),
    };
  }
}

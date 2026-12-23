import type { OperationType } from '@prisma/client';
import { type NormalizedOperation, toKopecks } from './source.js';

/** Поля приближены к отчёту Ozon Seller API о финансовых операциях. Суммы в рублях со знаком. */
export interface OzonOperation {
  operation_id: number;
  operation_date: string;
  operation_type: string;
  type: 'orders' | 'returns' | 'services' | 'other';
  accruals_for_sale: number;
  sale_commission: number;
  amount: number;
  items: Array<{ sku: number }>;
  services: Array<{ name: string; price: number }>;
}

const SERVICE_TYPES: Array<[RegExp, OperationType]> = [
  [/logistic|delivery|lastmile|returnflow/i, 'LOGISTICS'],
  [/storage/i, 'STORAGE'],
  [/marketing|promotion/i, 'ADVERTISING'],
];

/** Незнакомую услугу относим к прочим расходам: сумма должна сойтись, даже если Ozon добавит новый тип */
const serviceType = (name: string): OperationType =>
  SERVICE_TYPES.find(([pattern]) => pattern.test(name))?.[1] ?? 'OTHER';

export function mapOzonOperation(raw: OzonOperation): NormalizedOperation[] {
  const base = {
    date: raw.operation_date.slice(0, 10),
    listingExternalId: raw.items[0] ? String(raw.items[0].sku) : null,
  };
  const result: NormalizedOperation[] = [];

  if (raw.accruals_for_sale !== 0) {
    result.push({
      ...base,
      externalId: `${raw.operation_id}:sale`,
      type: raw.accruals_for_sale > 0 ? 'SALE' : 'RETURN',
      quantity: raw.items.length,
      amount: toKopecks(raw.accruals_for_sale),
    });
  }
  if (raw.sale_commission !== 0) {
    result.push({
      ...base,
      externalId: `${raw.operation_id}:commission`,
      type: 'COMMISSION', quantity: 0, amount: toKopecks(raw.sale_commission),
    });
  }
  raw.services.forEach((service, index) => {
    result.push({
      ...base,
      externalId: `${raw.operation_id}:service:${index}`,
      type: serviceType(service.name), quantity: 0, amount: toKopecks(service.price),
    });
  });
  return result;
}

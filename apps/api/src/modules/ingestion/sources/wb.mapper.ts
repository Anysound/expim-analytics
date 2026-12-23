import type { OperationType } from '@prisma/client';
import { type NormalizedOperation, toKopecks } from './source.js';

/**
 * Поля приближены к детализации отчёта реализации Wildberries.
 * В отличие от Ozon все суммы положительные, а направление задаёт вид строки.
 */
export interface WbReportRow {
  rrd_id: number;
  rr_dt: string;
  nm_id: number;
  doc_type_name: 'Продажа' | 'Возврат' | '';
  supplier_oper_name: string;
  quantity: number;
  /** Цена продажи */
  retail_amount: number;
  /** К перечислению продавцу: цена за вычетом комиссии */
  ppvz_for_pay: number;
  delivery_rub: number;
  storage_fee: number;
  deduction: number;
  penalty: number;
}

export function mapWbRow(raw: WbReportRow): NormalizedOperation[] {
  const base = { date: raw.rr_dt.slice(0, 10), listingExternalId: raw.nm_id ? String(raw.nm_id) : null };
  const result: NormalizedOperation[] = [];
  const push = (suffix: string, type: OperationType, amount: number, quantity = 0) => {
    if (amount !== 0) result.push({ ...base, externalId: `${raw.rrd_id}:${suffix}`, type, quantity, amount });
  };

  if (raw.doc_type_name) {
    const sign = raw.doc_type_name === 'Продажа' ? 1 : -1;
    const retail = toKopecks(raw.retail_amount);
    push('sale', sign > 0 ? 'SALE' : 'RETURN', sign * retail, raw.quantity);
    // Комиссию WB отдельно не показывает: это разница между ценой и суммой к перечислению
    push('commission', 'COMMISSION', sign * (toKopecks(raw.ppvz_for_pay) - retail));
  }
  push('delivery', 'LOGISTICS', -toKopecks(raw.delivery_rub));
  push('storage', 'STORAGE', -toKopecks(raw.storage_fee));
  push('deduction', /продвижение/i.test(raw.supplier_oper_name) ? 'ADVERTISING' : 'OTHER', -toKopecks(raw.deduction));
  push('penalty', 'OTHER', -toKopecks(raw.penalty));
  return result;
}

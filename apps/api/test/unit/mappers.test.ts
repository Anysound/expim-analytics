import { describe, expect, it } from 'vitest';
import { DemoOzonSource, DemoWbSource, demoOzonOperations } from '../../src/modules/ingestion/sources/demo/demo.sources.js';
import { mapOzonOperation, type OzonOperation } from '../../src/modules/ingestion/sources/ozon.mapper.js';
import { mapWbRow, type WbReportRow } from '../../src/modules/ingestion/sources/wb.mapper.js';

const wb: WbReportRow = {
  rrd_id: 7, rr_dt: '2026-12-01T00:00:00Z', nm_id: 5, doc_type_name: 'Продажа', supplier_oper_name: 'Продажа',
  quantity: 1, retail_amount: 1000, ppvz_for_pay: 805, delivery_rub: 85.5, storage_fee: 0, deduction: 0, penalty: 0,
};
const ozon: OzonOperation = {
  operation_id: 1, operation_date: '2026-12-01 00:00:00', operation_type: 'X', type: 'orders',
  accruals_for_sale: 1000, sale_commission: -170, amount: 744.5, items: [{ sku: 9 }],
  services: [{ name: 'MarketplaceServiceItemDirectFlowLogistic', price: -85.5 }],
};
const brief = (ops: ReturnType<typeof mapWbRow>) => ops.map((o) => [o.type, o.quantity, o.amount]);

describe('приведение отчётов к единому виду', () => {
  it('Ozon и WB с одинаковой экономикой дают одинаковый вид строк', () => {
    expect(brief(mapOzonOperation(ozon))).toEqual([['SALE', 1, 100_000], ['COMMISSION', 0, -17_000], ['LOGISTICS', 0, -8_550]]);
    expect(brief(mapWbRow(wb))).toEqual([['SALE', 1, 100_000], ['COMMISSION', 0, -19_500], ['LOGISTICS', 0, -8_550]]);
  });

  it('возврат WB: деньги назад покупателю, комиссия назад нам', () => {
    expect(brief(mapWbRow({ ...wb, doc_type_name: 'Возврат' }))).toEqual([
      ['RETURN', 1, -100_000], ['COMMISSION', 0, 19_500], ['LOGISTICS', 0, -8_550],
    ]);
  });

  it('незнакомая услуга не теряется, а попадает в прочее', () => {
    const [op] = mapOzonOperation({ ...ozon, accruals_for_sale: 0, sale_commission: 0, services: [{ name: 'NewFee', price: -10 }] });
    expect(op).toMatchObject({ type: 'OTHER', amount: -1000 });
  });
});

describe('демо-данные', () => {
  const period = { from: '2026-10-01', to: '2026-10-31' };

  it.each([new DemoOzonSource(), new DemoWbSource()])('$marketplace: сумма строк равна итогу отчёта', async (source) => {
    const report = await source.fetchReport(period);
    expect(report.operations.length).toBeGreaterThan(1000);
    expect(report.operations.reduce((sum, o) => sum + o.amount, 0)).toBe(report.controlTotal);
    expect(new Set(report.operations.map((o) => o.externalId)).size).toBe(report.operations.length);
  });

  it('новый день не меняет историю', () => {
    const before = demoOzonOperations(period);
    const after = demoOzonOperations({ from: period.from, to: '2026-11-05' }).filter((o) => o.operation_date < '2026-11-01');
    const byId = (ops: OzonOperation[]) => [...ops].sort((a, b) => a.operation_id - b.operation_id);
    expect(byId(after)).toEqual(byId(before));
  });
});

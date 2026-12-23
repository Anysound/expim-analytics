import type { Marketplace, Period } from '@expim/contracts';
import { addDays, toDate } from '../../../../common/period.js';
import { mapOzonOperation, type OzonOperation } from '../ozon.mapper.js';
import { type MarketplaceSource, type NormalizedReport, toKopecks } from '../source.js';
import { mapWbRow, type WbReportRow } from '../wb.mapper.js';
import { DEMO_PRODUCTS, ozonSku, wbNmId } from './demo-catalog.js';
import { DEMO_START, buildDemoWorld, type DemoEvent } from './demo-world.js';

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** События периода с постоянными номерами: номер зависит от дня и порядка внутри дня */
function eventsWithIds(marketplace: Marketplace, period: Period): Array<{ id: number; event: DemoEvent }> {
  const perDay = new Map<string, number>();
  return buildDemoWorld(period.to)
    .events.filter((e) => e.marketplace === marketplace && e.date >= period.from)
    .map((event) => {
      const order = perDay.get(event.date) ?? 0;
      perDay.set(event.date, order + 1);
      const day = (toDate(event.date).getTime() - toDate(DEMO_START).getTime()) / 86_400_000;
      return { id: (day + 1) * 100_000 + order, event };
    });
}

function stocks(marketplace: Marketplace, date: string, externalId: (index: number) => number) {
  const world = buildDemoWorld(date);
  return DEMO_PRODUCTS.map((_, index) => ({
    listingExternalId: String(externalId(index)),
    date,
    quantity: world.stock.get(`${marketplace}:${index}`) ?? 0,
  }));
}

/** Первые числа месяца в периоде: в эти дни списывается подписка */
function monthStarts({ from, to }: Period): string[] {
  const result: string[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) if (date.endsWith('-01')) result.push(date);
  return result;
}

export function demoOzonOperations(period: Period): OzonOperation[] {
  const operations = eventsWithIds('OZON', period).map(({ id, event }): OzonOperation => {
    const channel = DEMO_PRODUCTS[event.productIndex]!.ozon;
    const commission = round2(event.amount * channel.commission);
    const base = {
      operation_id: id,
      operation_date: `${event.date} 00:00:00`,
      items: [{ sku: ozonSku(event.productIndex) }],
      accruals_for_sale: 0,
      sale_commission: 0,
    };
    const service = (name: string, price: number) => [{ name, price: -round2(price) }];
    const draft: Omit<OzonOperation, 'amount'> =
      event.kind === 'sale'
        ? { ...base, type: 'orders', operation_type: 'OperationAgentDeliveredToCustomer',
            accruals_for_sale: event.amount, sale_commission: -commission,
            services: service('MarketplaceServiceItemDirectFlowLogistic', channel.logistics) }
        : event.kind === 'return'
          ? { ...base, type: 'returns', operation_type: 'ClientReturnAgentOperation',
              accruals_for_sale: -event.amount, sale_commission: commission,
              services: service('MarketplaceServiceItemReturnFlowLogistic', channel.logistics * 0.8) }
          : event.kind === 'ads'
            ? { ...base, type: 'services', operation_type: 'OperationMarketplaceMarketing',
                services: service('MarketplaceMarketingActionCost', event.amount) }
            : { ...base, type: 'services', operation_type: 'OperationMarketplaceServiceStorage',
                services: service('OperationMarketplaceServiceStorage', event.amount) };
    return { ...draft, amount: totalOf(draft) };
  });

  for (const date of monthStarts(period)) {
    const draft: Omit<OzonOperation, 'amount'> = {
      operation_id: Number(date.replaceAll('-', '')) * 1000,
      operation_date: `${date} 00:00:00`, operation_type: 'OperationSubscription', type: 'other',
      accruals_for_sale: 0, sale_commission: 0, items: [],
      services: [{ name: 'SellerSubscription', price: -4990 }],
    };
    operations.push({ ...draft, amount: totalOf(draft) });
  }
  return operations;
}

const totalOf = (o: Omit<OzonOperation, 'amount'>): number =>
  round2(o.accruals_for_sale + o.sale_commission + o.services.reduce((sum, s) => sum + s.price, 0));

export function demoWbRows(period: Period): WbReportRow[] {
  return eventsWithIds('WB', period).map(({ id, event }) => {
    const channel = DEMO_PRODUCTS[event.productIndex]!.wb;
    const isTrade = event.kind === 'sale' || event.kind === 'return';
    return {
      rrd_id: id,
      rr_dt: `${event.date}T00:00:00Z`,
      nm_id: wbNmId(event.productIndex),
      doc_type_name: event.kind === 'sale' ? 'Продажа' : event.kind === 'return' ? 'Возврат' : '',
      supplier_oper_name: { sale: 'Продажа', return: 'Возврат', ads: 'WB Продвижение', storage: 'Хранение' }[event.kind],
      quantity: event.quantity,
      retail_amount: isTrade ? event.amount : 0,
      ppvz_for_pay: isTrade ? round2(event.amount * (1 - channel.commission)) : 0,
      delivery_rub: isTrade ? round2(channel.logistics * (event.kind === 'sale' ? 1 : 0.7)) : 0,
      storage_fee: event.kind === 'storage' ? event.amount : 0,
      deduction: event.kind === 'ads' ? event.amount : 0,
      penalty: 0,
    };
  });
}

/**
 * Демо-источники отдают "сырые" отчёты в формате каждой площадки, и они проходят
 * через те же преобразования, что и настоящие. Контрольный итог считается по сырым
 * полям, независимо от преобразования, иначе сверка проверяла бы сама себя.
 */
export class DemoOzonSource implements MarketplaceSource {
  readonly marketplace = 'OZON';
  readonly isDemo = true;
  readonly historyStart = DEMO_START;

  async fetchReport(period: Period): Promise<NormalizedReport> {
    const raw = demoOzonOperations(period);
    return {
      operations: raw.flatMap(mapOzonOperation),
      stocks: stocks('OZON', period.to, ozonSku),
      controlTotal: raw.reduce((sum, o) => sum + toKopecks(o.amount), 0),
    };
  }
}

export class DemoWbSource implements MarketplaceSource {
  readonly marketplace = 'WB';
  readonly isDemo = true;
  readonly historyStart = DEMO_START;

  async fetchReport(period: Period): Promise<NormalizedReport> {
    const raw = demoWbRows(period);
    return {
      operations: raw.flatMap(mapWbRow),
      stocks: stocks('WB', period.to, wbNmId),
      controlTotal: raw.reduce((sum, r) => {
        const pay = r.doc_type_name === 'Возврат' ? -r.ppvz_for_pay : r.ppvz_for_pay;
        return sum + toKopecks(pay - r.delivery_rub - r.storage_fee - r.deduction - r.penalty);
      }, 0),
    };
  }
}

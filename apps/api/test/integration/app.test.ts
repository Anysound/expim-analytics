import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ProductRow, Summary } from '@expim/contracts';
import { AppModule } from '../../src/app.module.js';
import { CONFIG, loadConfig } from '../../src/infrastructure/config.js';
import { PrismaService } from '../../src/infrastructure/prisma.service.js';
import { CATALOG_SOURCE } from '../../src/modules/catalog/catalog.source.js';
import { ImportScheduler } from '../../src/modules/ingestion/import.scheduler.js';
import { ImportService } from '../../src/modules/ingestion/import.service.js';
import { MARKETPLACE_SOURCES, type NormalizedOperation } from '../../src/modules/ingestion/sources/source.js';

const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://expim:expim@localhost:5432/expim_test';
// Тесты очищают таблицы: страховка от случайного запуска на рабочей базе
if (!new URL(DATABASE_URL).pathname.includes('test')) throw new Error('TEST_DATABASE_URL должна указывать на тестовую базу');
const DAY = '2026-12-10';
const op = (id: string, type: NormalizedOperation['type'], amount: number, extra: Partial<NormalizedOperation> = {}): NormalizedOperation =>
  ({ externalId: id, date: DAY, type, amount, quantity: type === 'SALE' || type === 'RETURN' ? 1 : 0, listingExternalId: '100', ...extra });

/** Маленькие данные, которые можно пересчитать на бумаге */
const report = { operations: [] as NormalizedOperation[], controlTotal: null as number | null };
const source = {
  marketplace: 'OZON', isDemo: true, historyStart: '2026-12-01',
  fetchReport: async () => ({
    operations: report.operations,
    stocks: [{ listingExternalId: '100', date: '2026-12-20', quantity: 28 }],
    controlTotal: report.controlTotal ?? report.operations.reduce((s, o) => s + o.amount, 0),
  }),
};
const catalog = {
  fetch: async () => ({
    products: [{ sku: 'A-1', name: 'Чайник', category: 'Кухня', leadTimeDays: 14, listings: [{ marketplace: 'OZON', externalId: '100' }] }],
    supplies: [
      { externalId: 'S1', sku: 'A-1', receivedAt: '2026-12-01', quantity: 10, unitCost: 30_000 },
      { externalId: 'S2', sku: 'A-1', receivedAt: '2026-12-15', quantity: 20, unitCost: 45_000 },
    ],
    incoming: [],
  }),
};

/** Подменный ИИ-провайдер с настоящим HTTP: проверяем протокол, а не свои заглушки */
const llm = { replies: [] as unknown[], requests: [] as Array<{ messages: Array<{ role: string; content: string }>; tools?: unknown[] }> };

describe('приложение целиком', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let imports: ImportService;
  let provider: Server;
  const period = { from: '2026-12-01', to: '2026-12-20' };
  const get = <T>(path: string, query: object = period) =>
    request(app.getHttpServer()).get(path).query(query).expect(200).then((r) => r.body as T);

  beforeAll(async () => {
    provider = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        llm.requests.push(JSON.parse(body));
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ choices: [{ message: llm.replies.shift() }], usage: { prompt_tokens: 1000, completion_tokens: 100 } }));
      });
    }).listen(0);
    const { port } = provider.address() as AddressInfo;

    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CONFIG).useValue({
        ...loadConfig({ DATABASE_URL }), AI_BASE_URL: `http://localhost:${port}`,
        AI_API_KEY: 'test', AI_MODEL: 'test-model', AI_PRICE_INPUT: 1, AI_PRICE_OUTPUT: 10,
      })
      .overrideProvider(MARKETPLACE_SOURCES).useValue([source])
      .overrideProvider(CATALOG_SOURCE).useValue(catalog)
      .overrideProvider(ImportScheduler).useValue({})
      .compile();
    app = module.createNestApplication();
    await app.listen(0);
    prisma = app.get(PrismaService);
    imports = app.get(ImportService);
  });

  afterAll(async () => {
    await app?.close();
    provider?.close();
  });

  beforeEach(async () => {
    await prisma.$executeRaw`TRUNCATE products, listings, supplies, incoming_supplies, operations, stock_snapshots, import_runs, assistant_calls RESTART IDENTITY CASCADE`;
    report.controlTotal = null;
    report.operations = [
      op('1', 'SALE', 100_000), op('1c', 'COMMISSION', -17_000),
      op('2', 'SALE', 100_000, { date: '2026-12-16' }), op('2c', 'COMMISSION', -17_000, { date: '2026-12-16' }),
      op('3', 'OTHER', -5_000, { listingExternalId: null }),
    ];
    llm.replies = [];
    llm.requests = [];
  });

  it('считает прибыль по себестоимости на дату продажи', async () => {
    await imports.importAll('2026-12-20');
    const { current, unallocated } = await get<Summary>('/analytics/summary');
    // До 15.12 единица стоит 300 ₽, после - (10*300 + 20*450) / 30 = 400 ₽
    expect(current.cogs).toBe(70_000);
    // 2000 - 340 - 50 - 700 - 120 (налог 6%)
    expect(current.profit).toBe(79_000);
    expect(unallocated).toBe(-5_000);

    const [product] = await get<ProductRow[]>('/analytics/products');
    // Таблица товаров и общий итог сходятся с учётом нераспределённых расходов
    expect(product!.metrics.profit + unallocated).toBe(current.profit);
    expect(product!.stockValue).toBe(28 * 40_000);
  });

  it('повторная загрузка ничего не меняет', async () => {
    const [first] = await imports.importAll('2026-12-20');
    const [second] = await imports.importAll('2026-12-20');
    expect(first).toMatchObject({ status: 'SUCCESS', inserted: 5, updated: 0 });
    expect(second).toMatchObject({ status: 'SUCCESS', inserted: 0, updated: 0 });
    expect(await prisma.operation.count()).toBe(5);
  });

  it('подхватывает правки задним числом: изменение и удаление', async () => {
    await imports.importAll('2026-12-20');
    report.operations = report.operations.filter((o) => !o.externalId.startsWith('2'))
      .map((o) => (o.externalId === '1c' ? { ...o, amount: -20_000 } : o));
    const [run] = await imports.importAll('2026-12-20');
    expect(run).toMatchObject({ inserted: 0, updated: 1 });
    expect((await get<Summary>('/analytics/summary')).current).toMatchObject({ soldQty: 1, commission: 20_000 });
  });

  it('если отчёт не сошёлся, оставляет прежние данные', async () => {
    await imports.importAll('2026-12-20');
    report.operations = [op('9', 'SALE', 900_000)];
    report.controlTotal = 123;
    const [run] = await imports.importAll('2026-12-20');
    expect(run).toMatchObject({ status: 'FAILED' });
    expect(run!.error).toContain('не сошёлся');
    expect((await get<Summary>('/analytics/summary')).current.revenue).toBe(200_000);
  });

  it('контроль качества видит неизвестный товар и правку в обход загрузки', async () => {
    report.operations.push(op('4', 'SALE', 50_000, { listingExternalId: '777' }));
    await imports.importAll('2026-12-20');
    const status = async () => Object.fromEntries(
      (await get<{ checks: Array<{ id: string; status: string }> }>('/quality')).checks.map((c) => [c.id, c.status]),
    );
    expect(await status()).toMatchObject({ unmatched: 'warning', reconciliation: 'ok', 'stock-balance': 'ok', 'missing-cost': 'ok' });
    // Деньги неизвестного товара не потеряны: они в общем итоге
    expect((await get<Summary>('/analytics/summary')).current.revenue).toBe(250_000);

    await prisma.operation.updateMany({ where: { externalId: '1' }, data: { amount: 1 } });
    expect(await status()).toMatchObject({ reconciliation: 'error' });
  });

  it('неверный запрос получает 400 с понятным текстом', async () => {
    const response = await request(app.getHttpServer()).get('/analytics/summary').query({ from: '2026-12-20', to: '2026-12-01' });
    expect(response.status).toBe(400);
    expect(response.body.message).toBe('Начало периода позже конца');
    await request(app.getHttpServer()).get('/analytics/products/999').query(period).expect(404);
  });

  it('ассистент вызывает инструмент, отвечает по данным и записывает расход', async () => {
    await imports.importAll('2026-12-20');
    llm.replies = [
      { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'get_summary', arguments: JSON.stringify(period) } }] },
      { content: 'Прибыль 790 ₽, а в прошлом году было 5 555 ₽.' },
    ];
    const { body } = await request(app.getHttpServer()).post('/assistant/ask').send({ question: 'Какая прибыль?', period }).expect(200);

    expect(body).toMatchObject({ source: 'llm', toolsUsed: ['get_summary'], unverifiedNumbers: ['5 555'] });
    expect(body.usage).toMatchObject({ inputTokens: 2000, outputTokens: 200, costUsd: 0.004 });
    expect(llm.requests[0]!.tools).toHaveLength(5);
    expect(llm.requests[1]!.messages.at(-1)).toMatchObject({ role: 'tool', content: expect.stringContaining('"прибыль_руб":790') });
    expect(await prisma.assistantCall.findFirst()).toMatchObject({ inputTokens: 2000, unverifiedNumbers: ['5 555'] });
  });

  it('внешний агент получает те же цифры через MCP', async () => {
    await imports.importAll('2026-12-20');
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${await app.getUrl()}/mcp`)));
    expect((await client.listTools()).tools.map((t) => t.name)).toContain('get_signals');
    const result = await client.callTool({ name: 'get_summary', arguments: period });
    expect(JSON.stringify(result.content)).toContain('прибыль_руб\\":790');
    expect((await client.callTool({ name: 'get_summary', arguments: { from: 'вчера', to: 'сегодня' } })).isError).toBe(true);
    await client.close();
  });
});

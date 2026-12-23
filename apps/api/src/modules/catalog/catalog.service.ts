import { Inject, Injectable } from '@nestjs/common';
import { toDate } from '../../common/period.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { CATALOG_SOURCE, type CatalogSource } from './catalog.source.js';

/** Владелец справочника товаров и поступлений */
@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CATALOG_SOURCE) private readonly source: CatalogSource,
  ) {}

  async sync(until: string): Promise<void> {
    const { products, supplies, incoming } = await this.source.fetch(until);
    await this.prisma.$transaction(async (tx) => {
      const ids = new Map<string, number>();
      const listingIds = new Map<string, number>();
      for (const { listings, sku, ...data } of products) {
        const product = await tx.product.upsert({ where: { sku }, create: { sku, ...data }, update: data });
        ids.set(sku, product.id);
        for (const { marketplace, externalId } of listings) {
          const listing = await tx.listing.upsert({
            where: { marketplace_externalId: { marketplace, externalId } },
            create: { marketplace, externalId, productId: product.id },
            update: { productId: product.id },
          });
          listingIds.set(`${marketplace}:${externalId}`, listing.id);
        }
      }
      for (const { externalId, sku, receivedAt, quantity, unitCost } of supplies) {
        const productId = ids.get(sku);
        if (productId === undefined) throw new Error(`Поступление ${externalId}: неизвестный артикул ${sku}`);
        const data = { productId, receivedAt: toDate(receivedAt), quantity, unitCost };
        await tx.supply.upsert({ where: { externalId }, create: { externalId, ...data }, update: data });
      }
      // Заказы в пути - это текущее состояние, а не история: заменяем список целиком
      await tx.incomingSupply.deleteMany();
      await tx.incomingSupply.createMany({
        data: incoming.map(({ externalId, marketplace, listingExternalId, expectedAt, quantity }) => {
          const listingId = listingIds.get(`${marketplace}:${listingExternalId}`);
          if (listingId === undefined) throw new Error(`Заказ ${externalId}: неизвестная карточка ${listingExternalId}`);
          return { externalId, listingId, expectedAt: toDate(expectedAt), quantity };
        }),
      });
    }, { timeout: 60_000 });
  }
}

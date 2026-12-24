import type { Prisma } from '../../../generated/prisma/client';
import type { FavoritesQuery } from '../presentation/favorites-query.dto';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  publicWhere,
  publicSelect,
} from '../../listings/infrastructure/listing.projections';
import { type Participant } from '../../../common/participant';
import { range, pageOf } from '../../../common/pagination';
import { ListingAccess } from '../../listings/infrastructure/listing-access';
import { event } from '../../activity/application/events';
import { type FavoritesPort } from '../application/favorites.repository';

@Injectable()
export class PrismaFavorites extends ListingAccess implements FavoritesPort {
  constructor(db: PrismaService) {
    super(db);
  }

  save(actor: Participant, listingId: string) {
    return this.onListing(listingId, async (tx) => {
      const key = { listingId, seekerId: actor.id };
      await tx.favorite.upsert({
        where: { seekerId_listingId: key },
        create: key,
        update: {},
      });
      return event(actor, listingId, 'FAVORITE_SAVED', { listingId });
    });
  }

  async remove(actor: Participant, listingId: string) {
    await this.db.favorite.deleteMany({
      where: { listingId, seekerId: actor.id },
    });
    return event(actor, listingId, 'FAVORITE_REMOVED', { listingId });
  }

  async favorites(actor: Participant, pagination: FavoritesQuery) {
    const { q, currency, sort, page, limit } = pagination;
    const where = {
      seekerId: actor.id,
      ...(q || currency
        ? {
            listing: {
              ...publicWhere,
              currency,
              ...(q
                ? {
                    OR: [
                      { title: { contains: q } },
                      { description: { contains: q } },
                    ],
                  }
                : {}),
            },
          }
        : {}),
    };
    const orderBy: Prisma.FavoriteOrderByWithRelationInput[] = [
      { createdAt: 'desc' },
      { listingId: 'asc' },
    ];
    if (sort === 'PRICE_ASC' || sort === 'PRICE_DESC')
      orderBy.unshift({
        listing: { price: sort === 'PRICE_ASC' ? 'asc' : 'desc' },
      });
    const [rows, total] = await this.db.$transaction([
      this.db.favorite.findMany({
        where,
        ...range(pagination),
        orderBy,
        select: { listingId: true, createdAt: true },
      }),
      this.db.favorite.count({ where }),
    ]);
    const listings = await this.db.listing.findMany({
      where: { ...publicWhere, id: { in: rows.map((r) => r.listingId) } },
      select: publicSelect,
    });
    const index = new Map(listings.map((l) => [l.id, l]));
    return pageOf(
      rows.map((r) => ({
        ...r,
        available: index.has(r.listingId),
        listing: index.get(r.listingId) ?? null,
      })),
      total,
      { page, limit },
    );
  }
}

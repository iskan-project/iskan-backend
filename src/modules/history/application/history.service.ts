import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  publicWhere,
  publicSelect,
} from '../../listings/infrastructure/listing.projections';
import { validateSearch } from '../../listings/application/listing-search.service';
import type { SearchListingsDto } from '../../listings/presentation/listing.dto';

type Filters = Omit<SearchListingsDto, 'page' | 'limit' | 'sort'>;
type Search = { id: string; filters: Filters; createdAt: Date };
type View = { listingId: string; viewedAt: Date };
type History = { _id: string; searches?: Search[]; views?: View[] };

export function normalizeSearch(input: Filters): Filters {
  const filters = Object.fromEntries(
    Object.entries(input)
      .filter(([, value]) => value != null)
      .map(
        ([key, value]) =>
          [
            key,
            typeof value === 'string'
              ? value.trim().replace(/\s+/gu, ' ')
              : value,
          ] as const,
      )
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  if (!Object.keys(filters).length)
    throw new BadRequestException('A search term or filter is required');
  validateSearch(filters);
  return filters;
}

@Injectable()
export class HistoryService {
  constructor(
    @InjectConnection() private readonly mongo: Connection,
    private readonly db: PrismaService,
  ) {}
  private get history() {
    return this.mongo.collection<History>('user_history');
  }

  // Keep each list bounded and deduplicate in the same atomic MongoDB write.
  private async prepend(
    userId: string,
    field: 'searches' | 'views',
    item: Search | View,
  ) {
    const isSearch = 'filters' in item;
    const key = isSearch ? 'filters' : 'listingId';
    const value = { $literal: isSearch ? item.filters : item.listingId };
    const input = { $ifNull: ['$' + field, []] };
    const pair = ['$$entry.' + key, value];
    const remaining = { $filter: { input, as: 'entry', cond: { $ne: pair } } };
    // Preserve the entry ID when a confirmed search moves back to the top.
    const previous = {
      $first: { $filter: { input, as: 'entry', cond: { $eq: pair } } },
    };
    const first = isSearch
      ? {
          $mergeObjects: [
            { $literal: item },
            previous,
            { createdAt: item.createdAt },
          ],
        }
      : { $literal: item };
    const entries = {
      $slice: [{ $concatArrays: [[first], remaining] }, isSearch ? 20 : 30],
    };
    return this.history.findOneAndUpdate(
      { _id: userId },
      [{ $set: { [field]: entries } }],
      {
        upsert: true,
        returnDocument: 'after',
        projection: { [field]: { $slice: 1 } },
      },
    );
  }

  async saveSearch(userId: string, input: Filters) {
    const item = {
      id: randomUUID(),
      filters: normalizeSearch(input),
      createdAt: new Date(),
    };
    const updated = await this.prepend(userId, 'searches', item);
    return updated?.searches?.[0] ?? item;
  }

  async searches(userId: string) {
    return (
      (
        await this.history.findOne(
          { _id: userId },
          { projection: { searches: 1 } },
        )
      )?.searches ?? []
    );
  }
  async remove(userId: string, id: string) {
    const result = await this.history.updateOne(
      { _id: userId },
      { $pull: { searches: { id } } },
    );
    if (!result.modifiedCount) throw new NotFoundException();
  }
  async clear(userId: string, field: 'views' | 'searches') {
    await this.history.updateOne({ _id: userId }, { $unset: { [field]: 1 } });
  }
  async visit(userId: string, listingId: string) {
    const listing = await this.db.listing.findFirst({
      where: { ...publicWhere, id: listingId },
      select: { id: true },
    });
    if (!listing) throw new NotFoundException();
    const item = { listingId: listing.id, viewedAt: new Date() };
    await this.prepend(userId, 'views', item);
    return item;
  }
  async recent(userId: string) {
    return (
      (
        await this.history.findOne(
          { _id: userId },
          { projection: { views: 1 } },
        )
      )?.views ?? []
    );
  }
  async views(userId: string) {
    const views = await this.recent(userId);
    const cards = await this.db.listing.findMany({
      where: { ...publicWhere, id: { in: views.map((v) => v.listingId) } },
      select: publicSelect,
    });
    const byId = new Map(cards.map((card) => [card.id, card]));
    return views.flatMap((view) => {
      const listing = byId.get(view.listingId);
      return listing ? [{ ...view, listing }] : [];
    });
  }
}

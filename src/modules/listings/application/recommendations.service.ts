import type { PublicListing } from './listing-queries';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { HistoryService } from '../../history/application/history.service';
import {
  publicWhere,
  publicSelect,
} from '../infrastructure/listing.projections';
import { newest } from '../../../common/pagination';

const features = {
  areaId: true,
  listingType: true,
  propertyType: true,
} as const;
const keys = ['areaId', 'listingType', 'propertyType'] as const;
type Interest = Partial<Record<(typeof keys)[number], string>>;
export function preferences(signals: Interest[]) {
  const weights = new Map<string, number>();
  for (const item of signals)
    for (const key of keys) {
      if (!item[key]) continue;
      const label = key + ':' + item[key];
      weights.set(label, (weights.get(label) ?? 0) + 1);
    }
  return weights;
}
@Injectable()
export class RecommendationsService {
  constructor(
    private readonly db: PrismaService,
    private readonly history: HistoryService,
  ) {}
  async recommend(userId: string, limit: number) {
    const [searches, views, saved] = await Promise.all([
      this.history.searches(userId),
      this.history.recent(userId),
      this.db.favorite.findMany({
        where: { seekerId: userId, listing: publicWhere },
        select: { listing: { select: features } },
        orderBy: [{ createdAt: 'desc' }, { listingId: 'asc' }],
        take: 50,
      }),
    ]);
    const seen = views.length
      ? await this.db.listing.findMany({
          where: { ...publicWhere, id: { in: views.map((v) => v.listingId) } },
          select: features,
        })
      : [];
    const weights = preferences([
      ...searches.map((s) => s.filters),
      ...seen,
      ...saved.map((f) => f.listing),
    ]);
    if (!weights.size)
      return this.db.listing.findMany({
        where: publicWhere,
        select: publicSelect,
        orderBy: newest,
        take: limit,
      });
    // Score distinct combinations first, then fetch only the cards needed for this page.
    const groups = await this.db.listing.groupBy({
      by: ['areaId', 'listingType', 'propertyType'],
      where: publicWhere,
    });
    const byScore = new Map<number, typeof groups>();
    for (const group of groups) {
      const score = keys.reduce(
        (sum, key) => sum + (weights.get(key + ':' + group[key]) ?? 0),
        0,
      );
      if (!byScore.has(score)) byScore.set(score, []);
      byScore.get(score)!.push(group);
    }
    const items: PublicListing[] = [];
    for (const score of [...byScore.keys()].sort((a, b) => b - a)) {
      const matches = byScore
        .get(score)!
        .map(({ areaId, listingType, propertyType }) => ({
          areaId,
          listingType,
          propertyType,
        }));
      const cards = await this.db.listing.findMany({
        where: {
          ...publicWhere,
          id: { notIn: items.map((item) => item.id) },
          OR: matches,
        },
        orderBy: newest,
        select: publicSelect,
        take: limit - items.length,
      });
      items.push(...cards);
      if (items.length === limit) break;
    }
    return items;
  }
}

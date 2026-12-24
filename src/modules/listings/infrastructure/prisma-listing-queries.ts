import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  adminSelect,
  ownerSelect,
  publicSelect,
  publicWhere,
} from './listing.projections';
import type {
  ListingSort,
  OwnerListingQuery,
  PageDto,
  SearchListingsDto,
} from '../presentation/listing.dto';
import type {
  PublicListingQueries,
  OwnerListingQueries,
  ReviewQueue,
} from '../application/listing-queries';
const pagination = (query: PageDto) => ({
  skip: (query.page - 1) * query.limit,
  take: query.limit,
});

const pageResult = <T>(items: T[], total: number, query: PageDto) => ({
  items,
  total,
  page: query.page,
  limit: query.limit,
  totalPages: Math.ceil(total / query.limit),
});

const newest: Prisma.ListingOrderByWithRelationInput[] = [
  { createdAt: 'desc' },
  { id: 'asc' },
];

@Injectable()
export class PrismaListingQueries
  implements PublicListingQueries, OwnerListingQueries, ReviewQueue
{
  constructor(private readonly prisma: PrismaService) {}
  async mine(ownerId: string, query: OwnerListingQuery) {
    const where: Prisma.ListingWhereInput = {
      ownerId,
      deletedAt: null,
      status: query.status,
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.listing.findMany({
        where,
        select: ownerSelect,
        orderBy: newest,
        ...pagination(query),
      }),
      this.prisma.listing.count({ where }),
    ]);
    return pageResult(items, total, query);
  }

  async mineById(ownerId: string, id: string) {
    const listing = await this.prisma.listing.findFirst({
      where: { ownerId, id, deletedAt: null },
      select: ownerSelect,
    });
    if (!listing) throw new NotFoundException('Listing not found');
    return listing;
  }

  async search(query: SearchListingsDto) {
    const where: Prisma.ListingWhereInput = {
      ...publicWhere,
      propertyType: query.propertyType,
      ...(query.minRooms ? { rooms: { gte: query.minRooms } } : {}),
      ...(query.minBathrooms ? { bathrooms: { gte: query.minBathrooms } } : {}),
      listingType: query.listingType,
      currency: query.currency,
      areaId: query.areaId,
      ...(query.governorateId
        ? { area: { governorateId: query.governorateId } }
        : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q } },
              { description: { contains: query.q } },
            ],
          }
        : {}),
      ...(query.minPrice !== undefined || query.maxPrice !== undefined
        ? { price: { gte: query.minPrice, lte: query.maxPrice } }
        : {}),
      ...(query.minArea !== undefined || query.maxArea !== undefined
        ? { areaSqm: { gte: query.minArea, lte: query.maxArea } }
        : {}),
    };
    const orders: Record<
      ListingSort,
      Prisma.ListingOrderByWithRelationInput[]
    > = {
      NEWEST: newest,
      PRICE_ASC: [{ price: 'asc' }, ...newest],
      PRICE_DESC: [{ price: 'desc' }, ...newest],
      AREA_ASC: [{ areaSqm: 'asc' }, ...newest],
      AREA_DESC: [{ areaSqm: 'desc' }, ...newest],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.listing.findMany({
        where,
        select: publicSelect,
        orderBy: orders[query.sort],
        ...pagination(query),
      }),
      this.prisma.listing.count({ where }),
    ]);
    return pageResult(items, total, query);
  }

  async publicById(id: string) {
    const listing = await this.prisma.listing.findFirst({
      where: { id, ...publicWhere },
      select: publicSelect,
    });
    if (!listing) throw new NotFoundException('Listing not found');
    return listing;
  }

  async pending(query: PageDto) {
    const where = { status: 'PENDING_REVIEW', deletedAt: null } as const;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.listing.findMany({
        where,
        select: adminSelect,
        orderBy: newest,
        ...pagination(query),
      }),
      this.prisma.listing.count({ where }),
    ]);
    return pageResult(items, total, query);
  }
}

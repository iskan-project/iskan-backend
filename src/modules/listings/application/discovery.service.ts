import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { publicWhere } from '../infrastructure/listing.projections';
import type { MapQuery, SuggestionsQuery } from '../presentation/discovery.dto';

@Injectable()
export class DiscoveryService {
  constructor(private readonly db: PrismaService) {}
  async map({ west, east, south, north, listingType, propertyType }: MapQuery) {
    if (west >= east || south >= north)
      throw new BadRequestException('Invalid map bounds');
    const visible = { ...publicWhere, listingType, propertyType };
    const areas = await this.db.area.findMany({
      where: {
        latitude: { gte: south, lte: north },
        longitude: { gte: west, lte: east },
        listings: { some: visible },
      },
      select: {
        id: true,
        nameAr: true,
        nameEn: true,
        latitude: true,
        longitude: true,
        _count: { select: { listings: { where: visible } } },
      },
      orderBy: { id: 'asc' },
    });
    return areas.map(({ id, _count, ...area }) => ({
      areaId: id,
      ...area,
      count: _count.listings,
    }));
  }

  async suggest({ q, limit }: SuggestionsQuery) {
    const contains = q.replace(/[\\%_]/g, '\\$&');
    const locations = {
      where: { OR: [{ nameAr: { contains } }, { nameEn: { contains } }] },
      select: { id: true, nameAr: true, nameEn: true },
      orderBy: [{ nameAr: 'asc' as const }, { id: 'asc' as const }],
      take: limit,
    };
    const [governorates, areas, listings] = await Promise.all([
      this.db.governorate.findMany(locations),
      this.db.area.findMany(locations),
      this.db.listing.findMany({
        where: { ...publicWhere, title: { contains } },
        select: { id: true, title: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: limit,
      }),
    ]);
    const location =
      (type: string) =>
      ({ id, nameAr, nameEn }: (typeof areas)[number]) => ({
        type,
        id,
        name: /\p{Script=Arabic}/u.test(q) ? nameAr : nameEn,
      });
    const groups = [
      governorates.map(location('GOVERNORATE')),
      areas.map(location('AREA')),
      listings.map(({ id, title }) => ({ type: 'LISTING', id, name: title })),
    ];
    // Interleave categories so a long list of areas cannot hide every listing.
    return Array.from({ length: limit }, (_, i) =>
      groups.flatMap((group) => group.slice(i, i + 1)),
    )
      .flat()
      .slice(0, limit);
  }
}

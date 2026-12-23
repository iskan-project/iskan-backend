import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import type { LocationsRepository } from '../application/locations.repository';
import type { Area, Governorate } from '../domain/location';

@Injectable()
export class PrismaLocationsRepository implements LocationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  listGovernorates(): Promise<Governorate[]> {
    return this.prisma.governorate.findMany({
      select: { id: true, nameAr: true, nameEn: true },
      orderBy: { nameAr: 'asc' },
    });
  }

  async findAreasByGovernorate(governorateId: string): Promise<Area[] | null> {
    const governorate = await this.prisma.governorate.findUnique({
      where: { id: governorateId },
      select: {
        areas: {
          select: {
            id: true,
            governorateId: true,
            nameAr: true,
            nameEn: true,
          },
          orderBy: { nameAr: 'asc' },
        },
      },
    });

    return governorate?.areas ?? null;
  }
}

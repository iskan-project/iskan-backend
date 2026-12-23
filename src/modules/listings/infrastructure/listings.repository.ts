import type { ListingTransactions } from '../application/listing-transactions';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import type { Prisma } from '../../../generated/prisma/client';

@Injectable()
export class ListingsRepository implements ListingTransactions {
  constructor(private readonly prisma: PrismaService) {}
  findImage(publicId: string) {
    return this.prisma.propertyImage.findUnique({
      where: { publicId },
      select: { id: true },
    });
  }

  // Every listing/image/status mutation for one owner uses this same lock.
  // Acquire before reading any listing or counting active listings.
  async forOwner<T>(
    ownerId: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM \`User\` WHERE id = ${ownerId} FOR UPDATE`;
        return action(tx);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async owned(tx: Prisma.TransactionClient, id: string, ownerId: string) {
    const listing = await tx.listing.findFirst({
      where: { id, ownerId, deletedAt: null },
    });
    if (!listing) throw new NotFoundException('Listing not found');
    return listing;
  }

  async forListing<T>(
    id: string,
    action: (tx: Prisma.TransactionClient, ownerId: string) => Promise<T>,
  ): Promise<T> {
    const found = await this.prisma.listing.findFirst({
      where: { id, deletedAt: null },
      select: { ownerId: true },
    });
    if (!found) throw new NotFoundException('Listing not found');
    return this.forOwner(found.ownerId, (tx) => action(tx, found.ownerId));
  }
}

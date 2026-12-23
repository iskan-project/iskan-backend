import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { type Prisma } from '../../../generated/prisma/client';
import { publicWhere } from './listing.projections';
import { type Participant } from '../../../common/participant';

export type Tx = Prisma.TransactionClient;

export async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM User WHERE id = ${id} FOR UPDATE`;
}

export async function available(tx: Tx, id: string) {
  const row = await tx.listing.findFirst({
    where: { id, ...publicWhere },
    select: { ownerId: true, owner: { select: { email: true } } },
  });
  if (!row) throw new NotFoundException();
  return row;
}

export class ListingAccess {
  constructor(protected readonly db: PrismaService) {}
  protected async onListing<T>(
    listingId: string,
    work: (tx: Tx) => Promise<T>,
  ) {
    const row = await available(this.db, listingId);
    return this.db.$transaction(
      async (tx) => {
        await lock(tx, row.ownerId);
        await available(tx, listingId);
        return work(tx);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}

export function scope(actor: Participant) {
  return actor.role === 'OWNER'
    ? { listing: { ownerId: actor.id } }
    : { seekerId: actor.id };
}

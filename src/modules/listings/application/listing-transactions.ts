import type { Listing, Prisma } from '../../../generated/prisma/client';

// A callback runs on one SQL connection while the owner's row is locked.
export abstract class ListingTransactions {
  abstract forOwner<T>(
    ownerId: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T>;
  abstract forListing<T>(
    id: string,
    action: (tx: Prisma.TransactionClient, ownerId: string) => Promise<T>,
  ): Promise<T>;
  abstract owned(
    tx: Prisma.TransactionClient,
    id: string,
    ownerId: string,
  ): Promise<Listing>;
  abstract findImage(publicId: string): Promise<{ id: string } | null>;
}

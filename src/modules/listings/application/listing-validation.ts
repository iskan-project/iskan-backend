import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import type { Prisma, Listing } from '../../../generated/prisma/client';
import {
  ACTIVE_STATUSES,
  specificationError,
  imageCountError,
} from '../domain/listing.rules';
export const invalid = (message: string | null) => {
  if (message) throw new BadRequestException(message);
};

export async function requireActiveOwner(
  tx: Prisma.TransactionClient,
  ownerId: string,
) {
  const owner = await tx.user.findFirst({
    where: {
      id: ownerId,
      role: 'OWNER',
      status: 'ACTIVE',
      emailVerifiedAt: { not: null },
    },
    select: { id: true },
  });
  if (!owner) throw new UnauthorizedException();
}

export async function requireArea(
  tx: Prisma.TransactionClient,
  areaId: string,
) {
  if (
    !(await tx.area.findUnique({ where: { id: areaId }, select: { id: true } }))
  )
    throw new BadRequestException('Area not found');
}

export async function imageCount(tx: Prisma.TransactionClient, id: string) {
  return tx.propertyImage.count({ where: { listingId: id } });
}

export async function activeCount(
  tx: Prisma.TransactionClient,
  ownerId: string,
) {
  return tx.listing.count({
    where: { ownerId, deletedAt: null, status: { in: [...ACTIVE_STATUSES] } },
  });
}

function validateStoredListing(listing: {
  title: string;
  description: string;
  detailedAddress: string;
  price: Prisma.Decimal;
  areaSqm: Prisma.Decimal;
}) {
  if (
    !listing.title.trim() ||
    !listing.description.trim() ||
    !listing.detailedAddress.trim() ||
    !listing.price.gt(0) ||
    !listing.areaSqm.gt(0)
  )
    throw new BadRequestException('Required listing data is invalid');
}

export async function validateForPublication(
  tx: Prisma.TransactionClient,
  listing: Listing,
) {
  validateStoredListing(listing);
  await requireArea(tx, listing.areaId);
  invalid(specificationError(listing, true));
  invalid(imageCountError(await imageCount(tx, listing.id)));
}

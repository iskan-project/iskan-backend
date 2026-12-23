import type { Prisma } from '../../../generated/prisma/client';

const imageSelect = { id: true, url: true, position: true } as const;
export const publicSelect = {
  id: true,
  title: true,
  description: true,
  propertyType: true,
  listingType: true,
  price: true,
  currency: true,
  areaSqm: true,
  rooms: true,
  bathrooms: true,
  floor: true,
  condition: true,
  status: true,
  areaId: true,
  createdAt: true,
  updatedAt: true,
  area: {
    select: {
      id: true,
      nameAr: true,
      nameEn: true,
      governorateId: true,
      governorate: { select: { id: true, nameAr: true, nameEn: true } },
    },
  },
  images: { select: imageSelect, orderBy: { position: 'asc' } },
} as const satisfies Prisma.ListingSelect;

export const ownerSelect = {
  ...publicSelect,
  detailedAddress: true,
  rejectionReason: true,
} as const satisfies Prisma.ListingSelect;

export const adminSelect = {
  ...publicSelect,
  rejectionReason: true,
  ownerId: true,
} as const satisfies Prisma.ListingSelect;

export const publicWhere = {
  status: 'PUBLISHED',
  deletedAt: null,
  owner: { status: 'ACTIVE', emailVerifiedAt: { not: null } },
} as const satisfies Prisma.ListingWhereInput;

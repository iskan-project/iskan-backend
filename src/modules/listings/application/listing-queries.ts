import type { Prisma } from '../../../generated/prisma/client';
import type {
  adminSelect,
  ownerSelect,
  publicSelect,
} from '../infrastructure/listing.projections';
import type {
  OwnerListingQuery,
  PageDto,
  SearchListingsDto,
} from '../presentation/listing.dto';

type Page<T> = {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};
export type PublicListing = Prisma.ListingGetPayload<{
  select: typeof publicSelect;
}>;
type OwnerListing = Prisma.ListingGetPayload<{ select: typeof ownerSelect }>;
type AdminListing = Prisma.ListingGetPayload<{ select: typeof adminSelect }>;

export abstract class PublicListingQueries {
  abstract search(query: SearchListingsDto): Promise<Page<PublicListing>>;
  abstract publicById(id: string): Promise<PublicListing>;
}
export abstract class OwnerListingQueries {
  abstract mine(
    ownerId: string,
    query: OwnerListingQuery,
  ): Promise<Page<OwnerListing>>;
  abstract mineById(ownerId: string, id: string): Promise<OwnerListing>;
}
export abstract class ReviewQueue {
  abstract pending(query: PageDto): Promise<Page<AdminListing>>;
}

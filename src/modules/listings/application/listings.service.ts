import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import {
  ACTIVE_STATUSES,
  EDITABLE_STATUSES,
  imageCountError,
  specificationError,
} from '../domain/listing.rules';
import { ownerSelect } from '../infrastructure/listing.projections';
import type {
  CreateListingDto,
  UpdateListingDto,
  OwnerListingQuery,
} from '../presentation/listing.dto';
import {
  requireActiveOwner,
  requireArea,
  imageCount,
  invalid,
} from './listing-validation';
import { OwnerListingQueries } from './listing-queries';
import { ListingTransactions } from './listing-transactions';
const active = (status: string) => ACTIVE_STATUSES.some((s) => s === status);
const editable = (status: string) =>
  EDITABLE_STATUSES.some((s) => s === status);
type ListingFields = Pick<
  Prisma.ListingUncheckedCreateInput,
  | 'title'
  | 'description'
  | 'propertyType'
  | 'listingType'
  | 'price'
  | 'currency'
  | 'areaSqm'
  | 'areaId'
  | 'detailedAddress'
  | 'rooms'
  | 'bathrooms'
  | 'floor'
  | 'condition'
>;

@Injectable()
export class ListingManagementService {
  constructor(
    private readonly repository: ListingTransactions,
    private readonly queries: OwnerListingQueries,
  ) {}
  mine(ownerId: string, query: OwnerListingQuery) {
    return this.queries.mine(ownerId, query);
  }

  mineById(ownerId: string, id: string) {
    return this.queries.mineById(ownerId, id);
  }

  async create(ownerId: string, data: CreateListingDto) {
    invalid(specificationError(data, false));

    return this.repository.forOwner(ownerId, async (tx) => {
      await requireActiveOwner(tx, ownerId);
      await requireArea(tx, data.areaId);
      return tx.listing.create({
        data: {
          title: data.title,
          description: data.description,
          propertyType: data.propertyType,
          listingType: data.listingType,
          price: data.price,
          currency: data.currency,
          areaSqm: data.areaSqm,
          areaId: data.areaId,
          detailedAddress: data.detailedAddress,
          rooms: data.rooms,
          bathrooms: data.bathrooms,
          floor: data.floor,
          condition: data.condition,
          ownerId,
          status: 'DRAFT',
        },
        select: ownerSelect,
      });
    });
  }

  async update(ownerId: string, id: string, data: UpdateListingDto) {
    const changes = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    ) as Partial<ListingFields>;
    if (Object.keys(changes).length === 0)
      throw new BadRequestException('No listing fields provided');
    return this.repository.forOwner(ownerId, async (tx) => {
      await requireActiveOwner(tx, ownerId);
      const current = await this.repository.owned(tx, id, ownerId);
      if (!editable(current.status))
        throw new ConflictException(
          'Listing cannot be edited in its current state',
        );

      const merged = { ...current, ...changes };
      invalid(specificationError(merged, active(current.status)));
      if (changes.areaId !== undefined) await requireArea(tx, changes.areaId);
      if (active(current.status))
        invalid(imageCountError(await imageCount(tx, id)));

      return tx.listing.update({
        where: { id },
        data: {
          ...changes,
          ...(current.status === 'PUBLISHED'
            ? { status: 'PENDING_REVIEW' }
            : {}),
        },
        select: ownerSelect,
      });
    });
  }

  async remove(ownerId: string, id: string) {
    await this.repository.forOwner(ownerId, async (tx) => {
      await requireActiveOwner(tx, ownerId);
      await this.repository.owned(tx, id, ownerId);
      await tx.listing.update({
        where: { id },
        data: { deletedAt: new Date(), status: 'CLOSED' },
      });
    });
  }
}

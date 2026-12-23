import { ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../../config/environment';
import { activeLimitError } from '../domain/listing.rules';
import { ownerSelect } from '../infrastructure/listing.projections';
import {
  activeCount,
  requireActiveOwner,
  validateForPublication,
} from './listing-validation';
import { ListingTransactions } from './listing-transactions';

@Injectable()
export class ListingStatusService {
  constructor(
    private readonly repository: ListingTransactions,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  async submit(ownerId: string, id: string) {
    return this.repository.forOwner(ownerId, async (tx) => {
      await requireActiveOwner(tx, ownerId);
      const listing = await this.repository.owned(tx, id, ownerId);
      if (listing.status !== 'DRAFT' && listing.status !== 'REJECTED')
        throw new ConflictException(
          'Only draft or rejected listings can be submitted',
        );
      await validateForPublication(tx, listing);
      const error = activeLimitError(await activeCount(tx, ownerId));
      if (error) throw new ConflictException(error);
      return tx.listing.update({
        where: { id },
        data: {
          status:
            Date.now() <
            this.config.get('AUTO_APPROVE_LISTINGS_UNTIL', { infer: true })
              ? 'PUBLISHED'
              : 'PENDING_REVIEW',
          rejectionReason: null,
        },
        select: ownerSelect,
      });
    });
  }

  async close(ownerId: string, id: string) {
    return this.repository.forOwner(ownerId, async (tx) => {
      await requireActiveOwner(tx, ownerId);
      const listing = await this.repository.owned(tx, id, ownerId);
      if (['SOLD', 'RENTED', 'CLOSED'].includes(listing.status))
        throw new ConflictException('Listing is already closed');
      return tx.listing.update({
        where: { id },
        data: { status: 'CLOSED' },
        select: ownerSelect,
      });
    });
  }

  async finish(ownerId: string, id: string, status: 'SOLD' | 'RENTED') {
    return this.repository.forOwner(ownerId, async (tx) => {
      await requireActiveOwner(tx, ownerId);
      const listing = await this.repository.owned(tx, id, ownerId);
      if (
        listing.status !== 'PUBLISHED' ||
        (status === 'SOLD'
          ? listing.listingType !== 'SALE'
          : listing.listingType !== 'RENT')
      )
        throw new ConflictException(
          'Listing is not eligible for this completion state',
        );
      return tx.listing.update({
        where: { id },
        data: { status },
        select: ownerSelect,
      });
    });
  }
}

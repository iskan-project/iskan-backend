import { NotificationsService } from '../../notifications/application/notifications.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuditService } from '../../audit/application/audit.service';
import { MAX_ACTIVE } from '../domain/listing.rules';
import { adminSelect } from '../infrastructure/listing.projections';
import {
  activeCount,
  requireActiveOwner,
  validateForPublication,
} from './listing-validation';
import { ReviewQueue } from './listing-queries';
import type { PageDto } from '../presentation/listing.dto';
import { ListingTransactions } from './listing-transactions';

type Decision =
  | { action: 'APPROVE' | 'BULK_APPROVE' }
  | { action: 'REJECT'; reason: string }
  | { action: 'HIDE' };

@Injectable()
export class ListingModerationService {
  constructor(
    private readonly repository: ListingTransactions,
    private readonly queries: ReviewQueue,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}
  pending(query: PageDto) {
    return this.queries.pending(query);
  }

  approve(adminId: string, id: string) {
    return this.decide(adminId, id, { action: 'APPROVE' });
  }

  reject(adminId: string, id: string, reason: string) {
    return this.decide(adminId, id, { action: 'REJECT', reason });
  }

  hide(adminId: string, id: string) {
    return this.decide(adminId, id, { action: 'HIDE' });
  }

  private async decide(adminId: string, id: string, decision: Decision) {
    const { result, event } = await this.repository.forListing(
      id,
      async (tx, ownerId) => {
        const listing = await this.repository.owned(tx, id, ownerId);
        if (decision.action === 'HIDE') {
          if (listing.status !== 'PUBLISHED')
            throw new ConflictException(
              'Only published listings can be hidden',
            );
        } else if (listing.status !== 'PENDING_REVIEW')
          throw new ConflictException('Listing is not pending review');
        if (
          decision.action === 'APPROVE' ||
          decision.action === 'BULK_APPROVE'
        ) {
          await requireActiveOwner(tx, ownerId);
          await validateForPublication(tx, listing);
          if ((await activeCount(tx, ownerId)) > MAX_ACTIVE)
            throw new ConflictException('Maximum active listings exceeded');
        }
        const data =
          decision.action === 'HIDE'
            ? { status: 'HIDDEN' as const }
            : decision.action === 'REJECT'
              ? {
                  status: 'REJECTED' as const,
                  rejectionReason: decision.reason,
                }
              : { status: 'PUBLISHED' as const, rejectionReason: null };
        const result = await tx.listing.update({
          where: { id },
          data,
          select: adminSelect,
        });
        const event = await this.audit.stage(
          tx,
          adminId,
          id,
          decision.action,
          listing.status,
          result.status,
          decision.action === 'REJECT' ? decision.reason : undefined,
        );
        return { result, event };
      },
    );
    await Promise.all([
      this.audit.deliver(event),
      this.notifications.notify(
        result.ownerId,
        event.id,
        'LISTING_' + result.status,
        id,
      ),
    ]);
    return result;
  }

  async bulkApprove(adminId: string, ids: string[]) {
    const results: { id: string; approved: boolean; reason?: string }[] = [];
    for (const id of ids) {
      try {
        await this.decide(adminId, id, { action: 'BULK_APPROVE' });
        results.push({ id, approved: true });
      } catch (error) {
        if (!(
          error instanceof BadRequestException ||
          error instanceof ConflictException ||
          error instanceof NotFoundException ||
          error instanceof UnauthorizedException
        ))
          throw error;
        results.push({ id, approved: false, reason: error.message });
      }
    }
    return { results };
  }
}

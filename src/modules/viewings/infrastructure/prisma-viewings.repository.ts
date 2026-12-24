import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { type Participant } from '../../../common/participant';
import {
  type PageSpec,
  range,
  newest,
  pageOf,
} from '../../../common/pagination';
import {
  type Tx,
  lock,
  available,
  ListingAccess,
  scope,
} from '../../listings/infrastructure/listing-access';
import { event } from '../../activity/application/events';
import { type Decision, canChange, canReveal } from '../domain/viewing.rules';
import { type ViewingsPort } from '../application/viewings.repository';

async function contacts(tx: Tx, id: string, seekerId: string) {
  const listing = await tx.listing.findUniqueOrThrow({
    where: { id },
    select: { owner: { select: { id: true, email: true } } },
  });
  const seeker = await tx.user.findUniqueOrThrow({
    where: { id: seekerId },
    select: { id: true, email: true },
  });
  return [listing.owner, seeker];
}

const viewing = {
  id: true,
  listingId: true,
  status: true,
  scheduledAt: true,
  createdAt: true,
  respondedAt: true,
  cancelledAt: true,
} as const;

@Injectable()
export class PrismaViewings extends ListingAccess implements ViewingsPort {
  constructor(db: PrismaService) {
    super(db);
  }

  requestViewing(actor: Participant, listingId: string, scheduledAt: Date) {
    return this.onListing(listingId, async (tx) => {
      await lock(tx, actor.id);
      if (!(scheduledAt > new Date()))
        throw new BadRequestException('Choose a future time');
      const key = { listingId, seekerId: actor.id, scheduledAt };
      if (
        await tx.viewingRequest.findFirst({
          where: { ...key, status: { in: ['PENDING', 'ACCEPTED'] } },
        })
      )
        throw new ConflictException('Duplicate appointment');
      const row = await tx.viewingRequest.create({
        data: key,
        select: viewing,
      });
      return event(
        actor,
        row.id,
        'VIEWING_PENDING',
        row,
        await contacts(tx, listingId, actor.id),
      );
    });
  }

  async viewings(actor: Participant, pagination: PageSpec) {
    const where = scope(actor);
    const [items, total] = await this.db.$transaction([
      this.db.viewingRequest.findMany({
        where,
        select: viewing,
        ...range(pagination),
        orderBy: newest,
      }),
      this.db.viewingRequest.count({ where }),
    ]);
    return pageOf(items, total, pagination);
  }

  async detail(actor: Participant, id: string) {
    const row = await this.db.viewingRequest.findFirst({
      where: { id, ...scope(actor) },
      select: {
        ...viewing,
        seekerId: true,
        listing: {
          select: {
            detailedAddress: true,
            status: true,
            deletedAt: true,
            owner: { select: { status: true, emailVerifiedAt: true } },
          },
        },
      },
    });
    if (!row) throw new NotFoundException();
    const { listing, seekerId, ...safe } = row;
    const active =
      listing.status === 'PUBLISHED' &&
      !listing.deletedAt &&
      listing.owner.status === 'ACTIVE' &&
      !!listing.owner.emailVerifiedAt;
    return canReveal(actor, seekerId, row.status, active)
      ? { ...safe, detailedAddress: listing.detailedAddress }
      : safe;
  }

  async decide(actor: Participant, id: string, next: Decision) {
    const where = { id, ...scope(actor) };
    const initial = await this.db.viewingRequest.findFirst({
      where,
      select: { listing: { select: { ownerId: true } }, seekerId: true },
    });
    if (!initial) throw new NotFoundException();
    return this.db.$transaction(
      async (tx) => {
        const { ownerId } = initial.listing;
        await lock(tx, ownerId);
        await lock(tx, initial.seekerId);
        const row = await tx.viewingRequest.findFirst({ where });
        if (!row) throw new NotFoundException();
        const now = new Date();
        if (!canChange(row.status, next, row.scheduledAt, now))
          throw new ConflictException('Appointment no longer eligible');
        if (next === 'ACCEPTED') {
          await available(tx, row.listingId);
          if (
            !(await tx.user.findFirst({
              where: {
                id: row.seekerId,
                status: 'ACTIVE',
                emailVerifiedAt: { not: null },
              },
            }))
          )
            throw new ConflictException();
          const conflict = await tx.viewingRequest.findFirst({
            where: {
              scheduledAt: row.scheduledAt,
              status: 'ACCEPTED',
              OR: [{ seekerId: row.seekerId }, { listing: { ownerId } }],
            },
          });
          if (conflict) throw new ConflictException('Time unavailable');
        }
        const change = await tx.viewingRequest.updateMany({
          where: { id, status: row.status, scheduledAt: { gt: new Date() } },
          data: {
            status: next,
            ...(next === 'CANCELLED'
              ? { cancelledById: actor.id, cancelledAt: now }
              : { respondedAt: now }),
          },
        });
        if (!change.count) throw new ConflictException();
        return event(
          actor,
          id,
          'VIEWING_' + next,
          await tx.viewingRequest.findUniqueOrThrow({
            where: { id },
            select: viewing,
          }),
          await contacts(tx, row.listingId, row.seekerId),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}

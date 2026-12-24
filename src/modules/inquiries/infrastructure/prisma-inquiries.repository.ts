import {
  Injectable,
  ConflictException,
  NotFoundException,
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
  ListingAccess,
  scope,
} from '../../listings/infrastructure/listing-access';
import { event } from '../../activity/application/events';
import { type InquiriesPort } from '../application/inquiries.repository';

const inquiry = {
  id: true,
  listingId: true,
  status: true,
  question: true,
  answer: true,
  createdAt: true,
  answeredAt: true,
} as const;

@Injectable()
export class PrismaInquiries extends ListingAccess implements InquiriesPort {
  constructor(db: PrismaService) {
    super(db);
  }

  ask(actor: Participant, listingId: string, question: string) {
    return this.onListing(listingId, async (tx) => {
      const row = await tx.inquiry.create({
        data: { listingId, seekerId: actor.id, question },
        select: inquiry,
      });
      return event(actor, row.id, 'INQUIRY_CREATED', row);
    });
  }

  async inquiries(actor: Participant, pagination: PageSpec) {
    const where = scope(actor);
    const [items, total] = await this.db.$transaction([
      this.db.inquiry.findMany({
        where,
        select: inquiry,
        ...range(pagination),
        orderBy: newest,
      }),
      this.db.inquiry.count({ where }),
    ]);
    return pageOf(items, total, pagination);
  }

  async answer(actor: Participant, id: string, answer: string) {
    const where = { id, listing: { ownerId: actor.id, deletedAt: null } };
    return this.db.$transaction(async (tx) => {
      const row = await tx.inquiry.findFirst({
        where,
        select: { seeker: { select: { id: true, email: true } } },
      });
      if (!row) throw new NotFoundException();
      const changed = await tx.inquiry.updateMany({
        where: { ...where, status: 'PENDING' },
        data: { status: 'ANSWERED', answer, answeredAt: new Date() },
      });
      if (!changed.count) throw new ConflictException('Already answered');
      return event(
        actor,
        id,
        'INQUIRY_ANSWERED',
        await tx.inquiry.findUniqueOrThrow({ where: { id }, select: inquiry }),
        [row.seeker],
      );
    });
  }
}

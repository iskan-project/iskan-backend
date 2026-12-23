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
import { ListingAccess } from '../../listings/infrastructure/listing-access';
import { event } from '../../activity/application/events';
import { type ReportsPort } from '../application/reports.repository';

const report = {
  id: true,
  listingId: true,
  status: true,
  reason: true,
  createdAt: true,
  reviewedAt: true,
} as const;

const visible = { id: true, title: true } as const;

@Injectable()
export class PrismaReports extends ListingAccess implements ReportsPort {
  constructor(db: PrismaService) {
    super(db);
  }

  fileReport(actor: Participant, listingId: string, reason: string) {
    return this.onListing(listingId, async (tx) => {
      const key = { listingId, seekerId: actor.id };
      if (await tx.report.findFirst({ where: { ...key, status: 'PENDING' } }))
        throw new ConflictException('Report pending');
      const row = await tx.report.create({
        data: { ...key, reason },
        select: report,
      });
      return event(actor, row.id, 'REPORT_CREATED', row);
    });
  }

  async reports(pagination: PageSpec) {
    const [items, total] = await this.db.$transaction([
      this.db.report.findMany({
        select: {
          ...report,
          reviewNote: true,
          reviewedById: true,
          listing: { select: visible },
        },
        ...range(pagination),
        orderBy: newest,
      }),
      this.db.report.count(),
    ]);
    return pageOf(items, total, pagination);
  }

  async review(
    actor: Participant,
    id: string,
    status: 'RESOLVED' | 'DISMISSED',
    reviewNote?: string,
  ) {
    const change = await this.db.report.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        status,
        reviewNote,
        reviewedAt: new Date(),
        reviewedById: actor.id,
      },
    });
    if (!change.count) {
      if (!(await this.db.report.findUnique({ where: { id } })))
        throw new NotFoundException();
      throw new ConflictException('Already reviewed');
    }
    return event(actor, id, 'REPORT_' + status, { id, status });
  }
}

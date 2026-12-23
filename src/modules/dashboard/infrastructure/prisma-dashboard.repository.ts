import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { type Participant } from '../../../common/participant';
import { quota } from '../domain/quota';

import { type DashboardPort } from '../application/dashboard.repository';

function byStatus(
  rows: { status: string; _count: number }[],
): Record<string, number> {
  return Object.fromEntries(rows.map((row) => [row.status, row._count]));
}

@Injectable()
export class PrismaDashboard implements DashboardPort {
  constructor(private readonly db: PrismaService) {}

  async ownerSummary(actor: Participant) {
    const ownerId = actor.id;
    const where = { listing: { ownerId, deletedAt: null } };
    const [listings, inquiries, viewings] = await this.db.$transaction([
      this.db.listing.groupBy({
        by: ['status'],
        where: { ownerId, deletedAt: null },
        _count: true,
      }),
      this.db.inquiry.groupBy({ by: ['status'], where, _count: true }),
      this.db.viewingRequest.groupBy({ by: ['status'], where, _count: true }),
    ]);
    const counts = byStatus(listings);
    return {
      listings: counts,
      ...quota(counts.PUBLISHED ?? 0, counts.PENDING_REVIEW ?? 0),
      inquiries: byStatus(inquiries),
      viewings: byStatus(viewings),
    };
  }

  async systemSummary() {
    const [listings, reports, users] = await this.db.$transaction([
      this.db.listing.groupBy({
        by: ['status'],
        where: { deletedAt: null },
        _count: true,
      }),
      this.db.report.groupBy({ by: ['status'], _count: true }),
      this.db.user.groupBy({ by: ['status'], _count: true }),
    ]);
    const listingCounts = byStatus(listings);
    const reportCounts = byStatus(reports);
    return {
      listings: listingCounts,
      reports: reportCounts,
      users: byStatus(users),
      pendingListings: listingCounts.PENDING_REVIEW ?? 0,
      pendingReports: reportCounts.PENDING ?? 0,
    };
  }
}

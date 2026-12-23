import { Injectable } from '@nestjs/common';
import { type Participant } from '../../../common/participant';
import { type PageSpec } from '../../../common/pagination';
import { Events, publishAfterCommit } from '../../activity/application/events';
import { ReportsPort } from './reports.repository';

@Injectable()
export class ReportsService {
  constructor(
    private readonly store: ReportsPort,
    private readonly events: Events,
  ) {}

  async fileReport(actor: Participant, id: string, reason: string) {
    return publishAfterCommit(
      this.events,
      this.store.fileReport(actor, id, reason),
    );
  }

  reports(pagination: PageSpec) {
    return this.store.reports(pagination);
  }

  async review(
    actor: Participant,
    id: string,
    status: 'RESOLVED' | 'DISMISSED',
    reviewNote?: string,
  ) {
    return publishAfterCommit(
      this.events,
      this.store.review(actor, id, status, reviewNote),
    );
  }
}

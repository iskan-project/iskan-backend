import type { Decision } from '../domain/viewing.rules';
import { Injectable } from '@nestjs/common';
import { type Participant } from '../../../common/participant';
import { type PageSpec } from '../../../common/pagination';
import { Events, publishAfterCommit } from '../../activity/application/events';
import { ViewingsPort } from './viewings.repository';

@Injectable()
export class ViewingsService {
  constructor(
    private readonly store: ViewingsPort,
    private readonly events: Events,
  ) {}

  async requestViewing(actor: Participant, id: string, scheduledAt: Date) {
    return publishAfterCommit(
      this.events,
      this.store.requestViewing(actor, id, scheduledAt),
    );
  }

  viewings(actor: Participant, pagination: PageSpec) {
    return this.store.viewings(actor, pagination);
  }

  detail(actor: Participant, id: string) {
    return this.store.detail(actor, id);
  }

  accept(actor: Participant, id: string) {
    return this.decide(actor, id, 'ACCEPTED');
  }

  reject(actor: Participant, id: string) {
    return this.decide(actor, id, 'REJECTED');
  }

  cancel(actor: Participant, id: string) {
    return this.decide(actor, id, 'CANCELLED');
  }

  private async decide(actor: Participant, id: string, decision: Decision) {
    return publishAfterCommit(
      this.events,
      this.store.decide(actor, id, decision),
    );
  }
}

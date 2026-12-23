import { Injectable } from '@nestjs/common';
import { type Participant } from '../../../common/participant';
import { type PageSpec } from '../../../common/pagination';
import { Events, publishAfterCommit } from '../../activity/application/events';
import { AccountsPort } from './accounts.repository';

@Injectable()
export class AccountsService {
  constructor(
    private readonly store: AccountsPort,
    private readonly events: Events,
  ) {}

  users(pagination: PageSpec) {
    return this.store.users(pagination);
  }

  async setStatus(
    actor: Participant,
    id: string,
    status: 'ACTIVE' | 'SUSPENDED',
  ) {
    return publishAfterCommit(
      this.events,
      this.store.setStatus(actor, id, status),
    );
  }
}

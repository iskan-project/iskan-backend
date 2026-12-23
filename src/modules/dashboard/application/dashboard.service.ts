import { Injectable } from '@nestjs/common';
import { type Participant } from '../../../common/participant';
import { DashboardPort } from './dashboard.repository';

@Injectable()
export class DashboardService {
  constructor(private readonly store: DashboardPort) {}

  ownerSummary(actor: Participant) {
    return this.store.ownerSummary(actor);
  }

  systemSummary() {
    return this.store.systemSummary();
  }
}

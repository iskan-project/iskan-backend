import { type Participant } from '../../../common/participant';
import { type OwnerCounts, type SystemCounts } from './dashboard.results';

export abstract class DashboardPort {
  abstract ownerSummary(actor: Participant): Promise<OwnerCounts>;
  abstract systemSummary(): Promise<SystemCounts>;
}

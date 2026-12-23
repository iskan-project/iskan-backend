import { type Participant } from '../../../common/participant';
import { type PageSpec, type PageResult } from '../../../common/pagination';
import { type Outcome } from '../../activity/application/events';
import {
  type Report,
  type ReviewedReport,
  type DecisionResult,
} from './reports.results';

export abstract class ReportsPort {
  abstract fileReport(
    actor: Participant,
    id: string,
    reason: string,
  ): Promise<Outcome<Report>>;
  abstract reports(pagination: PageSpec): Promise<PageResult<ReviewedReport>>;
  abstract review(
    actor: Participant,
    id: string,
    status: 'RESOLVED' | 'DISMISSED',
    reviewNote?: string,
  ): Promise<Outcome<DecisionResult>>;
}

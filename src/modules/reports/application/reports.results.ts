import { type Saved, type RecordSummary } from '../../../common/records';

export interface Report extends RecordSummary, Saved {
  reason: string;
  reviewedAt: Date | null;
}

export interface ReviewedReport extends Report {
  reviewNote: string | null;
  reviewedById: string | null;
  listing: { id: string; title: string };
}

export type DecisionResult = Pick<Report, 'id' | 'status'>;

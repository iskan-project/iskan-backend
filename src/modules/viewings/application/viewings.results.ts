import { type Saved, type RecordSummary } from '../../../common/records';

export interface Viewing extends RecordSummary, Saved {
  scheduledAt: Date;
  respondedAt: Date | null;
  cancelledAt: Date | null;
}

export interface ViewingDetail extends Viewing {
  detailedAddress?: string;
}

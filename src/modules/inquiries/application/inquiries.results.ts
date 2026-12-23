import { type Saved, type RecordSummary } from '../../../common/records';

export interface Inquiry extends RecordSummary, Saved {
  question: string;
  answer: string | null;
  answeredAt: Date | null;
}

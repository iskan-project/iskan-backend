import { type RecordSummary } from '../../../common/records';

export interface Account extends RecordSummary {
  fullName: string;
  role: string;
}

export interface UserProfile extends Account {
  email: string;
  emailVerifiedAt: Date | null;
}

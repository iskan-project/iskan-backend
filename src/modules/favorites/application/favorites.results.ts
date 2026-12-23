import { type Saved } from '../../../common/records';

export interface Favorite extends Saved {
  createdAt: Date;
  available: boolean;
  listing: { id: string; title: string } | null;
}

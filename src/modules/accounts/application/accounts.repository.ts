import { type Participant } from '../../../common/participant';
import { type PageSpec, type PageResult } from '../../../common/pagination';
import { type Outcome } from '../../activity/application/events';
import { type Account, type UserProfile } from './accounts.results';

export abstract class AccountsPort {
  abstract users(pagination: PageSpec): Promise<PageResult<UserProfile>>;
  abstract setStatus(
    actor: Participant,
    id: string,
    status: 'ACTIVE' | 'SUSPENDED',
  ): Promise<Outcome<Account>>;
}

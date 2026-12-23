import { type Participant } from '../../../common/participant';
import { type PageSpec, type PageResult } from '../../../common/pagination';
import { type Outcome } from '../../activity/application/events';
import { type Decision } from '../domain/viewing.rules';
import { type Viewing, type ViewingDetail } from './viewings.results';

export abstract class ViewingsPort {
  abstract requestViewing(
    actor: Participant,
    id: string,
    scheduledAt: Date,
  ): Promise<Outcome<Viewing>>;
  abstract viewings(
    actor: Participant,
    pagination: PageSpec,
  ): Promise<PageResult<Viewing>>;
  abstract detail(actor: Participant, id: string): Promise<ViewingDetail>;
  abstract decide(
    actor: Participant,
    id: string,
    next: Decision,
  ): Promise<Outcome<Viewing>>;
}

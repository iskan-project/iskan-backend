import { type Participant } from '../../../common/participant';
import { type PageSpec, type PageResult } from '../../../common/pagination';
import { type Outcome } from '../../activity/application/events';
import { type Inquiry } from './inquiries.results';

export abstract class InquiriesPort {
  abstract ask(
    actor: Participant,
    id: string,
    question: string,
  ): Promise<Outcome<Inquiry>>;
  abstract inquiries(
    actor: Participant,
    pagination: PageSpec,
  ): Promise<PageResult<Inquiry>>;
  abstract answer(
    actor: Participant,
    id: string,
    answer: string,
  ): Promise<Outcome<Inquiry>>;
}

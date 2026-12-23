import { Injectable } from '@nestjs/common';
import { type Participant } from '../../../common/participant';
import { type PageSpec } from '../../../common/pagination';
import { Events, publishAfterCommit } from '../../activity/application/events';
import { InquiriesPort } from './inquiries.repository';

@Injectable()
export class InquiriesService {
  constructor(
    private readonly store: InquiriesPort,
    private readonly events: Events,
  ) {}

  async ask(actor: Participant, id: string, question: string) {
    return publishAfterCommit(this.events, this.store.ask(actor, id, question));
  }

  inquiries(actor: Participant, pagination: PageSpec) {
    return this.store.inquiries(actor, pagination);
  }

  async answer(actor: Participant, id: string, answer: string) {
    return publishAfterCommit(
      this.events,
      this.store.answer(actor, id, answer),
    );
  }
}

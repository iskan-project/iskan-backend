import { Injectable } from '@nestjs/common';
import { type Participant } from '../../../common/participant';
import { type PageSpec } from '../../../common/pagination';
import { Events, publishAfterCommit } from '../../activity/application/events';
import { FavoritesPort } from './favorites.repository';

@Injectable()
export class FavoritesService {
  constructor(
    private readonly store: FavoritesPort,
    private readonly events: Events,
  ) {}

  async save(actor: Participant, id: string) {
    return publishAfterCommit(this.events, this.store.save(actor, id));
  }

  async remove(actor: Participant, id: string) {
    return publishAfterCommit(this.events, this.store.remove(actor, id));
  }

  favorites(actor: Participant, pagination: PageSpec) {
    return this.store.favorites(actor, pagination);
  }
}

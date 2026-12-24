import type { FavoritesQuery } from '../presentation/favorites-query.dto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { type Participant } from '../../../common/participant';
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

  favorites(actor: Participant, pagination: FavoritesQuery) {
    if (pagination.sort && pagination.sort !== 'NEWEST' && !pagination.currency)
      throw new BadRequestException('Currency is required for price sorting');
    return this.store.favorites(actor, pagination);
  }
}

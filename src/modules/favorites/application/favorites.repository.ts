import type { FavoritesQuery } from '../presentation/favorites-query.dto';
import { type Participant } from '../../../common/participant';
import { type PageResult } from '../../../common/pagination';
import { type Saved } from '../../../common/records';
import { type Outcome } from '../../activity/application/events';
import { type Favorite } from './favorites.results';

export abstract class FavoritesPort {
  abstract save(actor: Participant, id: string): Promise<Outcome<Saved>>;
  abstract remove(actor: Participant, id: string): Promise<Outcome<Saved>>;
  abstract favorites(
    actor: Participant,
    pagination: FavoritesQuery,
  ): Promise<PageResult<Favorite>>;
}

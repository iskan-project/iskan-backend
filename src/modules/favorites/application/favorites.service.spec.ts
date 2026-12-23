import { describe, expect, it, jest } from '@jest/globals';
import { event, type Events } from '../../activity/application/events';
import { type FavoritesPort } from './favorites.repository';
import { FavoritesService } from './favorites.service';

describe('FavoritesService', () => {
  const seeker = { id: 'user', role: 'SEEKER' } as const;
  function setup() {
    const store = {
      save: jest.fn<FavoritesPort['save']>(),
      remove: jest.fn<FavoritesPort['remove']>(),
      favorites: jest.fn<FavoritesPort['favorites']>(),
    };
    const publish = jest.fn<Events['publish']>().mockResolvedValue(undefined);
    return {
      store,
      publish,
      service: new FavoritesService(store, { publish }),
    };
  }
  it('publishes only after a successful save and returns the listing reference', async () => {
    const { store, publish, service } = setup();
    const saved = event(seeker, 'listing', 'FAVORITE_SAVED', {
      listingId: 'listing',
    });
    let finish!: (value: typeof saved) => void;
    const pending = new Promise<typeof saved>((resolve) => {
      finish = resolve;
    });
    store.save.mockReturnValueOnce(pending);
    const result = service.save(seeker, 'listing');
    expect(publish).not.toHaveBeenCalled();
    finish(saved);
    await expect(result).resolves.toEqual(saved.result);
    expect(store.save).toHaveBeenCalledWith(seeker, 'listing');
    expect(publish).toHaveBeenCalledWith(saved.activity, []);
    expect(publish).toHaveBeenCalledTimes(1);
  });
  it('does not publish an activity when removing a favorite fails', async () => {
    const { store, publish, service } = setup();
    const error = new Error('Transaction failed');
    store.remove.mockRejectedValueOnce(error);
    await expect(service.remove(seeker, 'listing')).rejects.toBe(error);
    expect(publish).not.toHaveBeenCalled();
  });
});

import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../../config/environment';
import { ListingStatusService } from './listing-status.service';
import type { ListingTransactions } from './listing-transactions';

describe('Listing submission', () => {
  const deadline = Date.parse('2030-01-01T00:00:00Z');
  const update = jest.fn();
  const tx = {
    user: { findFirst: jest.fn() },
    area: { findUnique: jest.fn() },
    propertyImage: { count: jest.fn() },
    listing: { count: jest.fn(), update },
  };
  const repository = {
    forOwner: jest.fn(
      (_owner: string, execute: (client: typeof tx) => unknown) => execute(tx),
    ),
    owned: jest.fn(),
    forListing: jest.fn(),
    findImage: jest.fn(),
  };
  const service = new ListingStatusService(
    repository as unknown as ListingTransactions,
    new ConfigService<Environment, true>({
      AUTO_APPROVE_LISTINGS_UNTIL: deadline,
    }),
  );

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(deadline - 1);
    tx.user.findFirst.mockResolvedValue({ id: 'owner' });
    tx.area.findUnique.mockResolvedValue({ id: 'area' });
    tx.propertyImage.count.mockResolvedValue(5);
    tx.listing.count.mockResolvedValue(4);
    repository.owned.mockResolvedValue({
      id: 'listing',
      areaId: 'area',
      propertyType: 'LAND',
      status: 'DRAFT',
      title: 'Land',
      description: 'Description',
      detailedAddress: 'Address',
      price: { gt: () => true },
      areaSqm: { gt: () => true },
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('publishes only before the deadline, without a restart', async () => {
    await service.submit('owner', 'listing');
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: 'PUBLISHED', rejectionReason: null },
      }),
    );
    jest.mocked(Date.now).mockReturnValue(deadline);
    await service.submit('owner', 'second');
    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: { status: 'PENDING_REVIEW', rejectionReason: null },
      }),
    );
  });

  it('still enforces photo and active listing limits', async () => {
    tx.propertyImage.count.mockResolvedValueOnce(4);
    await expect(service.submit('owner', 'listing')).rejects.toThrow('5 to 15');
    tx.listing.count.mockResolvedValueOnce(5);
    await expect(service.submit('owner', 'listing')).rejects.toThrow(
      'five active',
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('cannot publish for an inactive owner', async () => {
    tx.user.findFirst.mockResolvedValueOnce(null);
    await expect(service.submit('owner', 'listing')).rejects.toThrow(
      'Unauthorized',
    );
    expect(update).not.toHaveBeenCalled();
  });
});

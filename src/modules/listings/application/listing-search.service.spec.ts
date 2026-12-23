import { BadRequestException } from '@nestjs/common';
import type { PublicListingQueries } from './listing-queries';
import { ListingSearchService } from './listing-search.service';
import { ListingSort } from '../presentation/listing.dto';

describe('ListingSearchService', () => {
  const search = jest.fn();
  const queries: PublicListingQueries = { search, publicById: jest.fn() };
  const service = new ListingSearchService(queries);
  const page = { page: 1, limit: 10, sort: ListingSort.NEWEST };
  beforeEach(() => {
    search.mockReset();
  });
  it.each([
    { sort: ListingSort.PRICE_DESC },
    { minPrice: 0 },
    { minArea: 30, maxArea: 20 },
  ])('rejects invalid filters before reading storage %j', async (filters) => {
    await expect(
      service.search({ ...page, ...filters }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(search).not.toHaveBeenCalled();
  });
  it('passes a zero price and equal bounds through without widening the query', async () => {
    const query = {
      ...page,
      currency: 'ILS' as const,
      minPrice: 0,
      maxPrice: 0,
    };
    const result = { ...page, total: 0, totalPages: 0, items: [] };
    search.mockResolvedValue(result);
    await expect(service.search(query)).resolves.toBe(result);
    expect(search).toHaveBeenCalledWith(query);
  });
});

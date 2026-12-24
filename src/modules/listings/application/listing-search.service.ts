import { BadRequestException, Injectable } from '@nestjs/common';
import {
  ListingSort,
  type SearchListingsDto,
} from '../presentation/listing.dto';
import { PublicListingQueries } from './listing-queries';

@Injectable()
export class ListingSearchService {
  constructor(private readonly queries: PublicListingQueries) {}
  publicById(id: string) {
    return this.queries.publicById(id);
  }

  async search(query: SearchListingsDto) {
    validateSearch(query);
    return this.queries.search(query);
  }
}

export function validateSearch(query: Partial<SearchListingsDto>) {
  if (
    (query.minPrice !== undefined ||
      query.maxPrice !== undefined ||
      query.sort === ListingSort.PRICE_ASC ||
      query.sort === ListingSort.PRICE_DESC) &&
    !query.currency
  )
    throw new BadRequestException(
      'Currency is required for price filtering or sorting',
    );
  if (
    query.minPrice !== undefined &&
    query.maxPrice !== undefined &&
    query.minPrice > query.maxPrice
  )
    throw new BadRequestException('minPrice must not exceed maxPrice');
  if (
    query.minArea !== undefined &&
    query.maxArea !== undefined &&
    query.minArea > query.maxArea
  )
    throw new BadRequestException('minArea must not exceed maxArea');
}

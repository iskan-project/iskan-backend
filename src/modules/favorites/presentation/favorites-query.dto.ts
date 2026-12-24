import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { SearchListingsDto } from '../../listings/presentation/listing.dto';

const orders = ['NEWEST', 'PRICE_ASC', 'PRICE_DESC'] as const;
export class FavoritesQuery extends PickType(SearchListingsDto, [
  'page',
  'limit',
  'q',
  'currency',
]) {
  @ApiPropertyOptional({ enum: [...orders], default: 'NEWEST' })
  @IsIn(orders)
  sort: (typeof orders)[number] = 'NEWEST';
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type, Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import { ListingType, PropertyType } from '../../../generated/prisma/client';

export class RecommendationsQuery {
  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 50 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 10;
}
export class SuggestionsQuery {
  @ApiProperty({ minLength: 2, maxLength: 100, example: 'غز' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(2, 100)
  q!: string;
  @ApiPropertyOptional({ default: 8, minimum: 1, maximum: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  limit = 8;
}

function coordinate({ value }: { value: unknown }) {
  return typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value)
    ? Number(value)
    : NaN;
}
export class MapQuery {
  @ApiProperty({ example: 34.2 })
  @Transform(coordinate)
  @IsNumber()
  @Min(-180)
  @Max(180)
  west!: number;
  @ApiProperty({ example: 34.6 })
  @Transform(coordinate)
  @IsNumber()
  @Min(-180)
  @Max(180)
  east!: number;
  @ApiProperty({ example: 31.2 })
  @Transform(coordinate)
  @IsNumber()
  @Min(-90)
  @Max(90)
  south!: number;
  @ApiProperty({ example: 31.6 })
  @Transform(coordinate)
  @IsNumber()
  @Min(-90)
  @Max(90)
  north!: number;
  @ApiPropertyOptional({ enum: ListingType })
  @IsOptional()
  @IsEnum(ListingType)
  listingType?: ListingType;
  @ApiPropertyOptional({ enum: PropertyType })
  @IsOptional()
  @IsEnum(PropertyType)
  propertyType?: PropertyType;
}

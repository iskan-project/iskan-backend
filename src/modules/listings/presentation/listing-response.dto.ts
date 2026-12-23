import { ApiProperty } from '@nestjs/swagger';
import {
  Currency,
  ListingStatus,
  ListingType,
  PropertyCondition,
  PropertyType,
} from '../../../generated/prisma/client';

class GovernorateResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() nameAr!: string;
  @ApiProperty() nameEn!: string;
}

class AreaResponse extends GovernorateResponse {
  @ApiProperty({ format: 'uuid' }) governorateId!: string;
  @ApiProperty({ type: GovernorateResponse }) governorate!: GovernorateResponse;
}

export class ImageResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uri' }) url!: string;
  @ApiProperty() position!: number;
}

export class PublicListingResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ enum: PropertyType }) propertyType!: PropertyType;
  @ApiProperty({ enum: ListingType }) listingType!: ListingType;
  @ApiProperty({ type: String, example: '1200.00' }) price!: string;
  @ApiProperty({ enum: Currency }) currency!: Currency;
  @ApiProperty({ type: String, example: '100.00' }) areaSqm!: string;
  @ApiProperty({ type: Number, nullable: true }) rooms!: number | null;
  @ApiProperty({ type: Number, nullable: true }) bathrooms!: number | null;
  @ApiProperty({ type: Number, nullable: true }) floor!: number | null;
  @ApiProperty({ enum: PropertyCondition, nullable: true })
  condition!: PropertyCondition | null;
  @ApiProperty({ enum: ListingStatus }) status!: ListingStatus;
  @ApiProperty({ format: 'uuid' }) areaId!: string;
  @ApiProperty({ type: AreaResponse }) area!: AreaResponse;
  @ApiProperty({
    type: [ImageResponse],
    description: 'Ordered by position; the first image is the main image.',
  })
  images!: ImageResponse[];
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}

export class OwnerListingResponse extends PublicListingResponse {
  @ApiProperty() detailedAddress!: string;
  @ApiProperty({ type: String, nullable: true }) rejectionReason!:
    string | null;
}

export class AdminListingResponse extends PublicListingResponse {
  @ApiProperty({ format: 'uuid' }) ownerId!: string;
  @ApiProperty({ type: String, nullable: true }) rejectionReason!:
    string | null;
}

class PageResponse {
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() totalPages!: number;
}

export class PublicListingPage extends PageResponse {
  @ApiProperty({ type: [PublicListingResponse] })
  items!: PublicListingResponse[];
}
export class OwnerListingPage extends PageResponse {
  @ApiProperty({ type: [OwnerListingResponse] }) items!: OwnerListingResponse[];
}
export class AdminListingPage extends PageResponse {
  @ApiProperty({ type: [AdminListingResponse] }) items!: AdminListingResponse[];
}

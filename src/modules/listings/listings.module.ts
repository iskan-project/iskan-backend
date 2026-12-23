import { AuditModule } from '../audit/audit.module';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../../infrastructure/database/database.module';
import { ListingTransactions } from './application/listing-transactions';
import { ListingsRepository } from './infrastructure/listings.repository';
import { CloudinaryImageStorage } from './infrastructure/cloudinary-image.storage';
import { ImageStorage } from './application/image-storage';
import { PrismaListingQueries } from './infrastructure/prisma-listing-queries';
import { ListingStatusService } from './application/listing-status.service';
import { ListingSearchService } from './application/listing-search.service';
import { ListingModerationService } from './application/listing-moderation.service';
import {
  PublicListingQueries,
  OwnerListingQueries,
  ReviewQueue,
} from './application/listing-queries';
import { ListingManagementService } from './application/listings.service';
import { ListingImagesService } from './application/listing-images.service';
import {
  PublicListingsController,
  OwnerListingsController,
} from './presentation/listings.controller';
import { AdminListingsController } from './presentation/admin-listings.controller';

@Module({
  imports: [AuditModule, AuthModule, DatabaseModule],
  providers: [
    { provide: ListingTransactions, useClass: ListingsRepository },
    ListingManagementService,
    ListingStatusService,
    ListingSearchService,
    ListingModerationService,
    PrismaListingQueries,
    { provide: PublicListingQueries, useExisting: PrismaListingQueries },
    { provide: OwnerListingQueries, useExisting: PrismaListingQueries },
    { provide: ReviewQueue, useExisting: PrismaListingQueries },

    ListingImagesService,
    { provide: ImageStorage, useClass: CloudinaryImageStorage },
  ],
  controllers: [
    OwnerListingsController,
    PublicListingsController,
    AdminListingsController,
  ],
})
export class ListingsModule {}

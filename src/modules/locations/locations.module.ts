import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module';
import { LocationsRepository } from './application/locations.repository';
import { LocationsService } from './application/locations.service';
import { PrismaLocationsRepository } from './infrastructure/prisma-locations.repository';
import { LocationsController } from './presentation/locations.controller';

@Module({
  imports: [DatabaseModule],
  controllers: [LocationsController],
  providers: [
    LocationsService,
    { provide: LocationsRepository, useClass: PrismaLocationsRepository },
  ],
})
export class LocationsModule {}

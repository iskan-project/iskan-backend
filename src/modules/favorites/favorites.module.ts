import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../../infrastructure/database/database.module';
import { ActivityModule } from '../activity/activity.module';
import { RateLimitModule } from '../../common/rate-limit.module';
import { FavoritesPort } from './application/favorites.repository';
import { FavoritesService } from './application/favorites.service';
import { PrismaFavorites } from './infrastructure/prisma-favorites.repository';
import { FavoritesController } from './presentation/favorites.controller';
@Module({
  imports: [AuthModule, DatabaseModule, ActivityModule, RateLimitModule],
  controllers: [FavoritesController],
  providers: [
    FavoritesService,
    { provide: FavoritesPort, useClass: PrismaFavorites },
  ],
})
export class FavoritesModule {}

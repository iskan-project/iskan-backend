import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../../infrastructure/database/database.module';
import { ActivityModule } from '../activity/activity.module';
import { RateLimitModule } from '../../common/rate-limit.module';
import { ViewingsPort } from './application/viewings.repository';
import { ViewingsService } from './application/viewings.service';
import { PrismaViewings } from './infrastructure/prisma-viewings.repository';
import { ViewingsController } from './presentation/viewings.controller';
@Module({
  imports: [AuthModule, DatabaseModule, ActivityModule, RateLimitModule],
  controllers: [ViewingsController],
  providers: [
    ViewingsService,
    { provide: ViewingsPort, useClass: PrismaViewings },
  ],
})
export class ViewingsModule {}

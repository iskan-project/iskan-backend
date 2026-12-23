import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../../infrastructure/database/database.module';
import { ActivityModule } from '../activity/activity.module';
import { RateLimitModule } from '../../common/rate-limit.module';
import { InquiriesPort } from './application/inquiries.repository';
import { InquiriesService } from './application/inquiries.service';
import { PrismaInquiries } from './infrastructure/prisma-inquiries.repository';
import { InquiriesController } from './presentation/inquiries.controller';
@Module({
  imports: [AuthModule, DatabaseModule, ActivityModule, RateLimitModule],
  controllers: [InquiriesController],
  providers: [
    InquiriesService,
    { provide: InquiriesPort, useClass: PrismaInquiries },
  ],
})
export class InquiriesModule {}

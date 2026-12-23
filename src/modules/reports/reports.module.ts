import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../../infrastructure/database/database.module';
import { ActivityModule } from '../activity/activity.module';
import { RateLimitModule } from '../../common/rate-limit.module';
import { ReportsPort } from './application/reports.repository';
import { ReportsService } from './application/reports.service';
import { PrismaReports } from './infrastructure/prisma-reports.repository';
import { ReportsController } from './presentation/reports.controller';
@Module({
  imports: [AuthModule, DatabaseModule, ActivityModule, RateLimitModule],
  controllers: [ReportsController],
  providers: [
    ReportsService,
    { provide: ReportsPort, useClass: PrismaReports },
  ],
})
export class ReportsModule {}

import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../../infrastructure/database/database.module';

import { DashboardPort } from './application/dashboard.repository';
import { DashboardService } from './application/dashboard.service';
import { PrismaDashboard } from './infrastructure/prisma-dashboard.repository';
import { DashboardController } from './presentation/dashboard.controller';
@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [DashboardController],
  providers: [
    DashboardService,
    { provide: DashboardPort, useClass: PrismaDashboard },
  ],
})
export class DashboardModule {}

import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../../infrastructure/database/database.module';
import { ActivityModule } from '../activity/activity.module';
import { RateLimitModule } from '../../common/rate-limit.module';
import { AccountsPort } from './application/accounts.repository';
import { AccountsService } from './application/accounts.service';
import { PrismaAccounts } from './infrastructure/prisma-accounts.repository';
import { AccountsController } from './presentation/accounts.controller';
@Module({
  imports: [AuthModule, DatabaseModule, ActivityModule, RateLimitModule],
  controllers: [AccountsController],
  providers: [
    AccountsService,
    { provide: AccountsPort, useClass: PrismaAccounts },
  ],
})
export class AccountsModule {}

import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { HistoryService } from './application/history.service';
import { HistoryController } from './presentation/history.controller';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [HistoryController],
  providers: [HistoryService],
  exports: [HistoryService],
})
export class HistoryModule {}

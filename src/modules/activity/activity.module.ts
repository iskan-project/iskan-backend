import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { MailModule } from '../../infrastructure/mail/mail.module';
import { Events } from './application/events';
import { ActivityEvents } from './infrastructure/activity-events';
@Module({
  imports: [NotificationsModule, MailModule],
  providers: [{ provide: Events, useClass: ActivityEvents }],
  exports: [Events],
})
export class ActivityModule {}

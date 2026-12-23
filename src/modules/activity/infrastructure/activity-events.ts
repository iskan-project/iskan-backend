import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { type Connection } from 'mongoose';
import { MailService } from '../../../infrastructure/mail/mail.service';
import { type Activity, Events } from '../application/events';

@Injectable()
export class ActivityEvents implements Events {
  private readonly logger = new Logger(ActivityEvents.name);
  constructor(
    @InjectConnection() private readonly mongo: Connection,
    private readonly mail: MailService,
  ) {}
  async publish(activity: Activity, recipients: string[]) {
    const message =
      activity.action === 'INQUIRY_ANSWERED'
        ? 'Your inquiry has an answer.'
        : 'Viewing status: ' + activity.action.replace('VIEWING_', '');
    const deliveries = Array.from(new Set(recipients), async (to) => {
      const ok = await this.mail.send({
        to,
        subject: 'ISKAN update',
        text: message,
        html: '<p>' + message + '</p>',
      });
      if (!ok) throw new Error('Mail unavailable');
    });
    const audit = async () =>
      this.mongo
        .collection('activity_logs')
        .insertOne({ ...activity, createdAt: new Date() });
    const results = await Promise.allSettled([audit(), ...deliveries]);
    results.forEach((r, i) => {
      if (r.status === 'rejected')
        this.logger.warn(
          i === 0 ? 'Activity write failed' : 'Notification failed',
        );
    });
  }
}

import { NotificationsService } from '../../notifications/application/notifications.service';
import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { type Connection } from 'mongoose';
import { MailService } from '../../../infrastructure/mail/mail.service';
import { type Activity, type Recipient, Events } from '../application/events';

@Injectable()
export class ActivityEvents implements Events {
  private readonly logger = new Logger(ActivityEvents.name);
  constructor(
    @InjectConnection() private readonly mongo: Connection,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
  ) {}
  async publish(activity: Activity, recipients: Recipient[]) {
    const message =
      activity.action === 'INQUIRY_ANSWERED'
        ? 'Your inquiry has an answer.'
        : 'Viewing status: ' + activity.action.replace('VIEWING_', '');
    const deliveries = Array.from(
      new Set(recipients.map((r) => r.email)),
      async (to) => {
        const ok = await this.mail.send({
          to,
          subject: 'ISKAN update',
          text: message,
          html: '<p>' + message + '</p>',
        });
        if (!ok) throw new Error('Mail unavailable');
      },
    );
    const audit = async () =>
      this.mongo
        .collection('activity_logs')
        .insertOne({ ...activity, createdAt: new Date() });
    const { action, targetId, actorId } = activity;
    // An inquiry can be answered once and each viewing status is terminal or one-way.
    const alerts = recipients
      .filter((r) => r.id !== actorId)
      .map((r) =>
        this.notifications.notify(
          r.id,
          action + ':' + targetId,
          action,
          targetId,
        ),
      );
    const results = await Promise.allSettled([
      audit(),
      ...deliveries,
      ...alerts,
    ]);
    results.forEach((r, i) => {
      if (r.status === 'rejected')
        this.logger.warn(
          i === 0 ? 'Activity write failed' : 'Notification failed',
        );
    });
  }
}

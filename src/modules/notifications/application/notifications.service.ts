import {
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { pageOf, range, type PageSpec } from '../../../common/pagination';

type Notification = {
  _id: string;
  id: string;
  recipientId: string;
  action: string;
  targetId: string;
  createdAt: Date;
  readAt: Date | null;
  deletedAt: Date | null;
};
@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);
  constructor(@InjectConnection() private readonly mongo: Connection) {}
  private get items() {
    return this.mongo.collection<Notification>('notifications');
  }
  async onModuleInit() {
    await this.items.createIndex({
      recipientId: 1,
      deletedAt: 1,
      createdAt: -1,
      id: 1,
    });
    await this.items.createIndex({ recipientId: 1, id: 1 });
  }
  async notify(
    recipientId: string,
    eventId: string,
    action: string,
    targetId: string,
  ) {
    const _id = recipientId + ':' + eventId;
    try {
      await this.items.updateOne(
        { _id },
        {
          $setOnInsert: {
            id: randomUUID(),
            recipientId,
            action,
            targetId,
            createdAt: new Date(),
            readAt: null,
            deletedAt: null,
          },
        },
        { upsert: true },
      );
    } catch {
      this.logger.warn('In-app notification could not be saved');
    }
  }
  async list(recipientId: string, page: PageSpec) {
    const filter = { recipientId, deletedAt: null };
    const { skip, take } = range(page);
    const [rows, total] = await Promise.all([
      this.items
        .find(filter, {
          projection: {
            _id: 0,
            id: 1,
            action: 1,
            targetId: 1,
            createdAt: 1,
            readAt: 1,
          },
        })
        .sort({ createdAt: -1, id: 1 })
        .skip(skip)
        .limit(take)
        .toArray(),
      this.items.countDocuments(filter),
    ]);
    return pageOf(rows, total, page);
  }
  async unread(recipientId: string) {
    return {
      count: await this.items.countDocuments({
        recipientId,
        readAt: null,
        deletedAt: null,
      }),
    };
  }
  async read(recipientId: string, id?: string) {
    const filter = {
      recipientId,
      deletedAt: null,
      readAt: null,
      ...(id ? { id } : {}),
    };
    const result = await this.items.updateMany(filter, {
      $set: { readAt: new Date() },
    });
    if (
      id &&
      !result.matchedCount &&
      !(await this.items.findOne({ recipientId, id, deletedAt: null }))
    )
      throw new NotFoundException();
    return { updated: result.modifiedCount };
  }
  async remove(recipientId: string, id: string) {
    // Keep the event key so replaying a delivery cannot restore a deleted item.
    const result = await this.items.updateOne(
      { recipientId, id, deletedAt: null },
      { $set: { deletedAt: new Date() } },
    );
    if (!result.matchedCount) throw new NotFoundException();
  }
}

import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Prisma, ListingStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  auditReason,
  type Action,
  type AuditEvent,
} from '../domain/audit-event';
import { AuditRepository } from './audit.repository';

@Injectable()
export class AuditService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuditService.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly repository: AuditRepository,
  ) {}

  stage(
    tx: Prisma.TransactionClient,
    adminId: string,
    listingId: string,
    action: Action,
    previousStatus: ListingStatus,
    newStatus: ListingStatus,
    reason?: string,
  ) {
    return tx.auditOutbox.create({
      data: {
        adminId,
        listingId,
        action,
        previousStatus,
        newStatus,
        reason: auditReason(action, reason),
      },
    });
  }

  // Call only after the SQL transaction resolves. A crash between the
  // Mongo write and SQL acknowledgement simply replays the same _id.
  async deliver(event: AuditEvent): Promise<void> {
    try {
      await this.repository.append(event);
      await this.prisma.auditOutbox.deleteMany({ where: { id: event.id } });
    } catch {
      this.logger.warn('Audit delivery pending. Retrying from the SQL outbox.');
    }
  }

  async retryPending(): Promise<void> {
    try {
      const pending = await this.prisma.auditOutbox.findMany({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 50,
      });
      for (const event of pending) await this.deliver(event);
    } catch {
      this.logger.warn('Audit queue unavailable. Will retry.');
    }
  }

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      if (!this.running) {
        this.running = this.retryPending().finally(() => {
          this.running = undefined;
        });
      }
    }, 30000);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.running;
  }
}

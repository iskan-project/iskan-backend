import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { PrismaService } from '../../infrastructure/database/prisma.service';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectConnection() private readonly mongo: Connection,
  ) {}

  async isReady(): Promise<boolean> {
    const results = await Promise.allSettled([
      this.prisma.auditOutbox.findFirst({ select: { id: true } }),
      this.pingMongo(),
    ]);

    return results.every(({ status }) => status === 'fulfilled');
  }

  private async pingMongo(): Promise<void> {
    if (this.mongo.readyState !== 1 || !this.mongo.db) {
      throw new Error('MongoDB is disconnected');
    }

    await this.mongo.db.command({ ping: 1 }, { timeoutMS: 3500 });
  }
}

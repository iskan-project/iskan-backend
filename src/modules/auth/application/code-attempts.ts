import { Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import type { AuthTokenPurpose } from '../../../generated/prisma/client';
import { TokensRepository } from './tokens.repository';

type Counter = { _id: string; attempts: number; expiresAt: Date };

@Injectable()
export class CodeAttempts implements OnModuleInit {
  constructor(
    private readonly tokens: TokensRepository,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  private get counters() {
    return this.connection.db!.collection<Counter>('authCodeAttempts');
  }

  async onModuleInit() {
    await this.counters.createIndex(
      { expiresAt: 1 },
      { expireAfterSeconds: 0 },
    );
  }

  async reserve(email: string, purpose: AuthTokenPurpose) {
    const record = await this.tokens.current(email, purpose);
    if (!record) return null;
    // Reserve before checking the code, including concurrent requests on other instances.
    const result = await this.counters.findOneAndUpdate(
      { _id: record.id },
      { $inc: { attempts: 1 }, $setOnInsert: { expiresAt: record.expiresAt } },
      { upsert: true, returnDocument: 'after', includeResultMetadata: false },
    );
    return result && result.attempts <= 5 ? record.id : null;
  }
}

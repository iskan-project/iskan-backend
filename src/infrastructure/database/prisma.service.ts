import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import type { Environment } from '../../config/environment';
import { PrismaClient } from '../../generated/prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnApplicationShutdown
{
  constructor(config: ConfigService<Environment, true>) {
    const databaseUrl = new URL(config.get('DATABASE_URL', { infer: true }));
    databaseUrl.searchParams.set('connectTimeout', '3500');
    databaseUrl.searchParams.set('acquireTimeout', '5000');

    super({ adapter: new PrismaMariaDb(databaseUrl.toString()) });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}

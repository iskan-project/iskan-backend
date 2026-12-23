import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import type { Environment } from '../../config/environment';
import { PrismaService } from './prisma.service';

@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) => ({
        uri: config.get('MONGODB_URI', { infer: true }),
        serverSelectionTimeoutMS: 3500,
        retryAttempts: 1,
      }),
    }),
  ],
  providers: [PrismaService],
  exports: [MongooseModule, PrismaService],
})
export class DatabaseModule {}

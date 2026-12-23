import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '../../infrastructure/database/database.module';
import { AuditRepository } from './application/audit.repository';
import { AuditService } from './application/audit.service';
import {
  AUDIT_MODEL,
  auditSchema,
  MongoAuditRepository,
} from './infrastructure/mongo-audit.repository';

@Module({
  imports: [
    DatabaseModule,
    MongooseModule.forFeature([{ name: AUDIT_MODEL, schema: auditSchema }]),
  ],
  providers: [
    AuditService,
    { provide: AuditRepository, useClass: MongoAuditRepository },
  ],
  exports: [AuditService],
})
export class AuditModule {}

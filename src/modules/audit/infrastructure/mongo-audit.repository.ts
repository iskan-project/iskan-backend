import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Schema } from 'mongoose';
import { AuditRepository } from '../application/audit.repository';
import { actions, type AuditEvent } from '../domain/audit-event';

export const AUDIT_MODEL = 'AuditLog';
type AuditDocument = Omit<AuditEvent, 'id'> & { _id: string };

export const auditSchema = new Schema<AuditDocument>(
  {
    _id: { type: String, required: true },
    adminId: { type: String, required: true },
    listingId: { type: String, required: true },
    action: { type: String, enum: [...actions], required: true },
    previousStatus: {
      type: String,
      enum: ['PENDING_REVIEW', 'PUBLISHED'],
      required: true,
    },
    newStatus: {
      type: String,
      enum: ['PUBLISHED', 'REJECTED', 'HIDDEN'],
      required: true,
    },
    reason: { type: String, default: null },
    createdAt: { type: Date, required: true },
  },
  {
    collection: 'audit_logs',
    strict: 'throw',
    versionKey: false,
    bufferCommands: false,
  },
);

auditSchema.index({ listingId: 1, createdAt: -1 });
auditSchema.index({ adminId: 1, createdAt: -1 });

@Injectable()
export class MongoAuditRepository implements AuditRepository {
  constructor(
    @InjectModel(AUDIT_MODEL) private readonly logs: Model<AuditDocument>,
  ) {}

  async append(event: AuditEvent): Promise<void> {
    const {
      id,
      adminId,
      listingId,
      action,
      previousStatus,
      newStatus,
      reason,
      createdAt,
    } = event;
    await this.logs
      .updateOne(
        { _id: id },
        {
          $setOnInsert: {
            adminId,
            listingId,
            action,
            previousStatus,
            newStatus,
            reason,
            createdAt,
          },
        },
        { upsert: true, runValidators: true, writeConcern: { w: 'majority' } },
      )
      .exec();
  }
}

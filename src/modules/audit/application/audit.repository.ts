import type { AuditEvent } from '../domain/audit-event';

export abstract class AuditRepository {
  abstract append(event: AuditEvent): Promise<void>;
}

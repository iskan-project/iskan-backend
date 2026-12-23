import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import { auditReason } from '../domain/audit-event';
import { AuditService } from './audit.service';

describe('Review audit', () => {
  it('retains ordinary rejection notes only for rejections', () => {
    expect(auditReason('REJECT', '  الصور غير واضحة  ')).toBe(
      'الصور غير واضحة',
    );
    expect(auditReason('APPROVE', 'unused')).toBeNull();
  });

  it.each([
    'password: example',
    'Bearer sample',
    '123456',
    'api_key=example',
    'كلمة المرور تجريبية',
    'sample@example.com',
    'abcdefghijklmnopqrstuvwxyz',
  ])('redacts a sensitive note (%#)', (reason) => {
    expect(auditReason('REJECT', reason)).toBe('[REDACTED]');
  });

  it('retains the SQL event during an outage and acknowledges only after retry', async () => {
    const event = {
      id: 'event',
      adminId: 'admin',
      listingId: 'listing',
      action: 'HIDE',
      previousStatus: 'PUBLISHED',
      newStatus: 'HIDDEN',
      reason: null,
      createdAt: new Date(),
    };
    const append = jest
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(undefined);
    const auditOutbox = {
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([event]),
    };
    const service = new AuditService(
      { auditOutbox } as unknown as PrismaService,
      { append },
    );
    await service.deliver(event);
    expect(auditOutbox.deleteMany).not.toHaveBeenCalled();
    await service.retryPending();
    expect(append).toHaveBeenCalledTimes(2);
    expect(append).toHaveBeenLastCalledWith(event);
    expect(auditOutbox.deleteMany).toHaveBeenCalledWith({
      where: { id: event.id },
    });
  });
});

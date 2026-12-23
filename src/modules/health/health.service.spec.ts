import type { Connection } from 'mongoose';
import type { PrismaService } from '../../infrastructure/database/prisma.service';
import { HealthService } from './health.service';

describe(HealthService.name, () => {
  const findFirst = jest.fn<Promise<unknown>, []>();
  const command = jest.fn<Promise<unknown>, []>();
  const mongo = { readyState: 1, db: { command } };
  const health = new HealthService(
    { auditOutbox: { findFirst } } as unknown as PrismaService,
    mongo as unknown as Connection,
  );

  beforeEach(() => {
    findFirst.mockReset().mockResolvedValue(null);
    command.mockReset().mockResolvedValue({ ok: 1 });
    mongo.readyState = 1;
  });

  it('reports readiness when the audit outbox is empty', async () => {
    await expect(health.isReady()).resolves.toBe(true);
    expect(findFirst).toHaveBeenCalledTimes(1);
    expect(findFirst).toHaveBeenCalledWith({ select: { id: true } });
    expect(command).toHaveBeenCalledWith({ ping: 1 }, { timeoutMS: 3500 });
  });

  it('reports readiness when an audit event is pending', async () => {
    findFirst.mockResolvedValue({ id: 'pending-event' });
    await expect(health.isReady()).resolves.toBe(true);
  });

  it('reports a failed MySQL query', async () => {
    findFirst.mockRejectedValue(new Error('unreachable'));
    await expect(health.isReady()).resolves.toBe(false);
  });

  it('reports not ready when the audit outbox migration is missing', async () => {
    findFirst.mockRejectedValue(
      Object.assign(new Error('Table does not exist'), { code: 'P2021' }),
    );
    await expect(health.isReady()).resolves.toBe(false);
  });

  it('reports a rejected MongoDB ping', async () => {
    command.mockRejectedValue(new Error('unreachable'));
    await expect(health.isReady()).resolves.toBe(false);
  });

  it('skips the ping if MongoDB is disconnected', async () => {
    mongo.readyState = 0;
    await expect(health.isReady()).resolves.toBe(false);
    expect(command).not.toHaveBeenCalled();
  });
});

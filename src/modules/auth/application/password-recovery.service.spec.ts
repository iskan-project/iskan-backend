import { PrismaTokensRepository } from '../infrastructure/prisma-tokens.repository';
import { ConfigService } from '@nestjs/config';
import { verify } from 'argon2';
import { randomBytes } from 'node:crypto';
import { validate } from 'class-validator';
import { ResetPasswordDto } from '../presentation/dto/reset-password.dto';
import type { Environment } from '../../../config/environment';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import type { MailService } from '../../../infrastructure/mail/mail.service';
import { CodeAttempts } from './code-attempts';
import { codeDigest } from '../domain/auth-token';
import { PasswordRecoveryService } from './password-recovery.service';

const secret = 'ab'.repeat(32);

describe(PasswordRecoveryService.name, () => {
  const user = { id: 'test-id', email: 'test@example.com' };
  const candidate = { id: 'test-token', userId: user.id };
  const send = jest.fn();
  const authToken = {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn(),
  };
  const tx = {
    $queryRaw: jest.fn(),
    authToken,
    user: { update: jest.fn() },
    userSession: { updateMany: jest.fn() },
  };
  const transaction = jest.fn((run: (client: typeof tx) => unknown) => run(tx));
  const service = new PasswordRecoveryService(
    new PrismaTokensRepository({
      authToken,
      $transaction: transaction,
    } as unknown as PrismaService),
    { send } as unknown as MailService,
    new ConfigService<Environment, true>({
      JWT_ACCESS_SECRET: secret,
      PASSWORD_RESET_TTL_SECONDS: 900,
      PASSWORD_RESET_RESEND_COOLDOWN_SECONDS: 60,
    }),
    { reserve: async () => candidate.id } as unknown as CodeAttempts,
  );
  const generic = {
    message:
      'إذا كان لديك حساب بكلمة مرور، راجع بريدك. إذا سجلت عبر Google، استخدمه للدخول. إذا لم يكن لديك حساب، سجّل أولًا.',
  };
  const password = randomBytes(16).toString('hex');
  const token = '001234';

  beforeEach(() => {
    jest.clearAllMocks();
    authToken.count.mockResolvedValue(0);
    tx.$queryRaw.mockResolvedValue([user]);
    authToken.findFirst.mockResolvedValue(null);
    authToken.findUnique.mockResolvedValue(candidate);
    authToken.updateMany.mockResolvedValue({ count: 1 });
    send.mockResolvedValue(true);
  });
  it('sends a six-digit code and persists only its hash, purpose and lifespan', async () => {
    await expect(service.requestReset(user.email)).resolves.toEqual(generic);
    const data = authToken.create.mock.calls[0][0].data;
    const code = send.mock.calls[0][0].text.match(
      /\b[0-9]{6}\b/,
    )?.[0] as string;
    expect(
      data.tokenHash === codeDigest(secret, data.purpose, data.id, code),
    ).toBe(true);
    expect(JSON.stringify(data).includes(code)).toBe(false);
    expect(data.purpose).toBe('PASSWORD_RESET');
    expect(data.userId).toBe(user.id);
    expect(data.expiresAt.getTime() - data.createdAt.getTime()).toBe(600000);
    expect(tx.$queryRaw.mock.calls[0][0].join(' ')).toContain(
      "status = 'ACTIVE' AND emailVerifiedAt IS NOT NULL",
    );
    expect(tx.$queryRaw.mock.calls[0][0].join(' ')).toContain(
      'passwordHash IS NOT NULL FOR UPDATE',
    );
  });
  it('returns the same response when no account qualifies for a reset', async () => {
    tx.$queryRaw.mockResolvedValue([]);
    await expect(service.requestReset(user.email)).resolves.toEqual(generic);
    expect(send).not.toHaveBeenCalled();
    expect(authToken.create).not.toHaveBeenCalled();
  });
  it('uses the same response during cooldown and keeps the previous token', async () => {
    authToken.findFirst.mockResolvedValue({ id: 'recent' });
    const start = Date.now();
    await expect(service.requestReset(user.email)).resolves.toEqual(generic);
    const boundary =
      authToken.findFirst.mock.calls[0][0].where.createdAt.gt.getTime();
    expect(boundary).toBeGreaterThanOrEqual(start - 60000);
    expect(boundary).toBeLessThanOrEqual(Date.now() - 60000);
    expect(authToken.updateMany).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
  it('keeps the generic response even when SMTP rejects delivery', async () => {
    send.mockResolvedValue(false);
    await expect(service.requestReset(user.email)).resolves.toEqual(generic);
    expect(authToken.create).toHaveBeenCalledTimes(1);
  });
  it('changes only the password, revokes sessions, retires sibling tokens and notifies after the transaction', async () => {
    await expect(
      service.reset(user.email, token, password),
    ).resolves.toBeUndefined();
    expect(transaction).toHaveBeenCalledTimes(1);
    const update = tx.user.update.mock.calls[0][0];
    expect(Object.keys(update.data)).toEqual(['passwordHash']);
    expect(await verify(update.data.passwordHash, password)).toBe(true);
    expect(authToken.updateMany.mock.calls[0][0].where).toMatchObject({
      id: candidate.id,
      purpose: 'PASSWORD_RESET',
      usedAt: null,
      tokenHash: codeDigest(secret, 'PASSWORD_RESET', candidate.id, token),
      expiresAt: { gt: expect.any(Date) },
    });
    expect(authToken.updateMany.mock.calls[1][0].where).toEqual({
      userId: user.id,
      purpose: 'PASSWORD_RESET',
      usedAt: null,
    });
    expect(tx.userSession.updateMany).toHaveBeenCalledWith({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(send.mock.invocationCallOrder[0]).toBeGreaterThan(
      tx.userSession.updateMany.mock.invocationCallOrder[0],
    );
    expect(JSON.stringify(send.mock.calls[0]).includes(password)).toBe(false);
  });
  it('rejects a reset code with no matching unused, unexpired token', async () => {
    authToken.findUnique.mockResolvedValue(null);
    await expect(
      service.reset(user.email, token, password),
    ).rejects.toMatchObject({
      status: 400,
    });
    expect(authToken.findUnique.mock.calls[0][0].where).toMatchObject({
      tokenHash: codeDigest(secret, 'PASSWORD_RESET', candidate.id, token),
      purpose: 'PASSWORD_RESET',
      usedAt: null,
      expiresAt: { gt: expect.any(Date) },
    });
    expect(transaction).not.toHaveBeenCalled();
  });
  it.each([7, 129])(
    'rejects a new password of %i characters',
    async (length) => {
      const dto = Object.assign(new ResetPasswordDto(), {
        email: user.email,
        token,
        newPassword: 'x'.repeat(length),
      });
      const errors = await validate(dto, {
        validationError: { target: false, value: false },
      });
      expect(errors.map((error) => error.property)).toEqual(['newPassword']);
      expect(JSON.stringify(errors).includes(token)).toBe(false);
    },
  );

  it('stops when a concurrent transaction already consumed the token', async () => {
    authToken.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.reset(user.email, token, password),
    ).rejects.toMatchObject({
      status: 400,
    });
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.userSession.updateMany).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});

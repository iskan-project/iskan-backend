import { TokensRepository } from './tokens.repository';
import { PrismaTokensRepository } from '../infrastructure/prisma-tokens.repository';
import { CodeAttempts } from './code-attempts';
import { codeDigest } from '../domain/auth-token';
import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { MailService } from '../../../infrastructure/mail/mail.service';
import { EmailVerificationService } from './email-verification.service';

const secret = 'ab'.repeat(32);

describe('EmailVerificationService', () => {
  const email = 'test@example.com';
  const generic = {
    message: 'If eligible, you will receive a verification email',
  };
  const user = { id: 'user', email };
  const candidate = { id: 'row', userId: user.id };
  const send = jest.fn();
  const tokens = {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    count: jest.fn(),
    updateMany: jest.fn(),
    create: jest.fn(),
  };
  const tx = {
    authToken: tokens,
    user: { updateMany: jest.fn() },
    $queryRaw: jest.fn(),
  };
  let service: EmailVerificationService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        { provide: CodeAttempts, useValue: { reserve: async () => 'test-id' } },
        { provide: TokensRepository, useClass: PrismaTokensRepository },

        EmailVerificationService,
        {
          provide: PrismaService,
          useValue: {
            authToken: tokens,
            $transaction: (fn: (client: typeof tx) => unknown) => fn(tx),
          },
        },
        {
          provide: ConfigService,
          useValue: new ConfigService({
            JWT_ACCESS_SECRET: secret,
            EMAIL_VERIFICATION_TTL_SECONDS: 120,
            EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS: 15,
          }),
        },
        { provide: MailService, useValue: { send } },
      ],
    }).compile();
    service = module.get(EmailVerificationService);
    tx.user.updateMany.mockResolvedValue({ count: 1 });
    tokens.count.mockResolvedValue(0);
    tx.$queryRaw.mockResolvedValue([user]);
    tokens.findUnique.mockResolvedValue(candidate);
    tokens.updateMany.mockResolvedValue({ count: 1 });
  });

  it('generates independent six-digit codes and stores only a keyed digest with the configured TTL', () => {
    const start = new Date();
    const { token, record } = service.issue(start);
    expect(/^[0-9]{6}$/.test(token)).toBe(true);
    expect(service.issue().record.id).not.toBe(record.id);
    expect(record).toEqual({
      purpose: 'EMAIL_VERIFICATION',
      id: expect.any(String),
      tokenHash: codeDigest(secret, record.purpose, record.id, token),
      createdAt: start,
      expiresAt: new Date(start.getTime() + 120000),
    });
  });

  it('claims the right purpose, user and unused token before committing verification', async () => {
    const { token } = service.issue();
    await expect(service.verify(email, token)).resolves.toEqual({
      message: 'Email verified successfully',
    });
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: user.id, status: 'ACTIVE', emailVerifiedAt: null },
      data: { emailVerifiedAt: expect.any(Date) },
    });
    expect(tokens.updateMany).toHaveBeenCalledWith({
      where: {
        ...candidate,
        tokenHash: codeDigest(secret, 'EMAIL_VERIFICATION', 'test-id', token),
        purpose: 'EMAIL_VERIFICATION',
        usedAt: null,
        expiresAt: { gt: expect.any(Date) },
      },
      data: { usedAt: expect.any(Date) },
    });
  });

  it('leaves the account unchanged when no unused code matches', async () => {
    tokens.findUnique.mockResolvedValue(null);
    await expect(service.verify(email, '000000')).rejects.toMatchObject({
      status: 400,
      message: 'Invalid or expired verification code',
    });
    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tokens.findUnique.mock.calls[0][0].where.usedAt).toBeNull();
    expect(tokens.updateMany).not.toHaveBeenCalled();
  });

  it('aborts the transaction when the code expires before the claim', async () => {
    tokens.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.verify(email, service.issue().token)).rejects.toThrow(
      'Invalid or expired verification code',
    );
    expect(
      tokens.updateMany.mock.calls[0][0].where.expiresAt.gt,
    ).toBeInstanceOf(Date);
  });

  it('refuses inactive or verified accounts', async () => {
    tx.user.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.verify(email, service.issue().token)).rejects.toThrow(
      BadRequestException,
    );
    expect(tokens.updateMany).not.toHaveBeenCalled();
  });

  it('retires only verification codes and sends a fresh one to the stored address', async () => {
    await expect(service.resend(email)).resolves.toEqual(generic);
    expect(tokens.updateMany.mock.calls[0][0].where).toEqual({
      userId: user.id,
      purpose: 'EMAIL_VERIFICATION',
      usedAt: null,
    });
    expect(tokens.create.mock.calls[0][0].data.userId).toBe(user.id);
    const message = send.mock.calls[0][0];
    expect(message.to).toBe(email);
    expect(message.text.includes('تنتهي صلاحية')).toBe(true);
    expect(message.html.includes('ISKAN')).toBe(true);
  });

  it('enforces the configured cooldown without a different response', async () => {
    tokens.findFirst.mockResolvedValue({ id: 'recent' });
    const start = Date.now();
    await expect(service.resend(email)).resolves.toEqual(generic);
    const boundary =
      tokens.findFirst.mock.calls[0][0].where.createdAt.gt.getTime();
    expect(boundary).toBeGreaterThanOrEqual(start - 15000);
    expect(boundary).toBeLessThanOrEqual(Date.now() - 15000);
    expect(tokens.create).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('skips delivery when no account needs verification', async () => {
    tx.$queryRaw.mockResolvedValue([]);
    await expect(service.resend(email)).resolves.toEqual(generic);
    expect(tokens.create).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});

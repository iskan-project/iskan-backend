import { AccountsRepository } from './accounts.repository';
import { PrismaAccountsRepository } from '../infrastructure/prisma-accounts.repository';
import { TokensRepository } from './tokens.repository';
import { PrismaTokensRepository } from '../infrastructure/prisma-tokens.repository';
import { CodeAttempts } from './code-attempts';
import { codeDigest } from '../domain/auth-token';
import { ConfigService } from '@nestjs/config';
import { MailService } from '../../../infrastructure/mail/mail.service';
import { EmailVerificationService } from './email-verification.service';
import { Test } from '@nestjs/testing';
import { describe, beforeEach, expect, it, jest } from '@jest/globals';
import { ConflictException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { Prisma } from '../../../generated/prisma/client';
import { RegisterDto } from '../presentation/dto/register.dto';

const secret = 'ab'.repeat(32);

describe('AuthService', () => {
  let service: AuthService;

  const dto: RegisterDto = {
    fullName: 'Ahmed Ali',
    email: 'ahmed@example.com',
    password: 'IskanTestPassword2026',
    role: 'SEEKER',
  };

  const user = {
    id: 'test-user-id',
    fullName: dto.fullName,
    email: dto.email,
    role: dto.role,
    status: 'ACTIVE',
    emailVerifiedAt: null,
    createdAt: new Date(),
  };

  type CreateArgs = {
    data: {
      fullName: string;
      email: string;
      passwordHash: string;
      role: string;
      authTokens: {
        create: {
          id: string;
          tokenHash: string;
          purpose: string;
          expiresAt: Date;
        };
      };
    };
    select: Record<string, boolean>;
  };

  const create = jest.fn<(args: CreateArgs) => Promise<typeof user>>();

  const send = jest.fn<MailService['send']>();
  beforeEach(async () => {
    send.mockReset().mockResolvedValue(true);
    create.mockReset().mockResolvedValue(user);

    const module = await Test.createTestingModule({
      providers: [
        { provide: CodeAttempts, useValue: { reserve: async () => 'test-id' } },
        { provide: AccountsRepository, useClass: PrismaAccountsRepository },
        { provide: TokensRepository, useClass: PrismaTokensRepository },

        AuthService,
        EmailVerificationService,
        { provide: MailService, useValue: { send } },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) =>
              key === 'JWT_ACCESS_SECRET'
                ? secret
                : key.endsWith('TTL_SECONDS')
                  ? 86400
                  : 60,
          },
        },
        {
          provide: PrismaService,
          useValue: {
            user: { create },
          },
        },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  it('stores the password hash and emails the verification code', async () => {
    const result = await service.register(dto);

    expect(create).toHaveBeenCalledTimes(1);
    expect(result).toEqual(user);
    expect(send).toHaveBeenCalledTimes(1);
    const message = send.mock.calls[0][0];
    const code = message.text.match(/\b[0-9]{6}\b/)?.[0];
    if (!code) throw new Error('Missing verification code');
    expect(message.to).toBe(user.email);
    expect(message.html.includes(code)).toBe(true);
    const record = create.mock.calls[0][0].data.authTokens.create;
    expect(record.purpose).toBe('EMAIL_VERIFICATION');
    expect(record.tokenHash).toBe(
      codeDigest(secret, 'EMAIL_VERIFICATION', record.id, code),
    );
    expect(JSON.stringify(record).includes(code)).toBe(false);
    expect(JSON.stringify(result).includes(code)).toBe(false);
    expect(result).not.toHaveProperty('authTokens');

    const { data, select } = create.mock.calls[0][0];
    expect(await argon2.verify(data.passwordHash, dto.password)).toBe(true);
    expect(select).not.toHaveProperty('passwordHash');
    expect(result).not.toHaveProperty('passwordHash');
    expect(result).not.toHaveProperty('password');
  });

  it('keeps a single unverified account when delivery fails', async () => {
    send.mockResolvedValueOnce(false);
    await expect(service.register(dto)).resolves.toEqual(user);
    expect(create).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('rejects duplicate emails without sending a code', async () => {
    create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '7.10.1',
      }),
    );

    await expect(service.register(dto)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(send).not.toHaveBeenCalled();
  });
});

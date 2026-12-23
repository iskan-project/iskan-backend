import { PrismaAccountsRepository } from '../infrastructure/prisma-accounts.repository';
import { GoogleLoginService } from './google-login.service';
import type { SessionService } from './session.service';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import type { GoogleIdentityVerifier } from '../infrastructure/google-identity.verifier';
import { Prisma, Role } from '../../../generated/prisma/client';
import type { PublicRole } from '../presentation/dto/google-login.dto';

describe(GoogleLoginService.name, () => {
  const account = { id: 'fixture', googleId: 'sub-123' };
  const identity = {
    subject: account.googleId,
    email: 'test@gmail.com',
    fullName: 'Test User',
  };
  const db = { findUnique: jest.fn(), create: jest.fn() };
  const verify = jest.fn();
  const createSession = jest.fn();
  const service = new GoogleLoginService(
    new PrismaAccountsRepository({ user: db } as unknown as PrismaService),
    { verify } as unknown as GoogleIdentityVerifier,
    { createSession } as unknown as SessionService,
  );
  beforeEach(() => {
    jest.resetAllMocks();
    db.findUnique.mockResolvedValue(null);
    db.create.mockResolvedValue(account);
    verify.mockResolvedValue(identity);
    createSession.mockResolvedValue({ tokenType: 'Bearer' });
  });
  it.each([Role.OWNER, Role.SEEKER])(
    'creates a passwordless verified %s and issues a session',
    async (role) => {
      await expect(
        service.login({ idToken: 'fixture', role }),
      ).resolves.toEqual({ tokenType: 'Bearer' });
      expect(db.create).toHaveBeenCalledWith({
        data: {
          googleId: identity.subject,
          email: identity.email,
          fullName: identity.fullName,
          role,
          emailVerifiedAt: expect.any(Date),
        },
        select: { id: true, googleId: true },
      });
      expect(createSession).toHaveBeenCalledWith(account.id, {
        googleId: identity.subject,
      });
    },
  );
  it('uses the same account and ignores requested role changes', async () => {
    db.findUnique.mockResolvedValue(account);
    await service.login({ idToken: 'fixture', role: Role.OWNER });
    await service.login({ idToken: 'fixture' });
    expect(db.create).not.toHaveBeenCalled();
    expect(createSession).toHaveBeenCalledTimes(2);
  });
  it.each([undefined, Role.ADMIN as PublicRole])(
    'rejects registration without an allowed role (%#)',
    async (role) => {
      await expect(
        service.login({ idToken: 'fixture', role }),
      ).rejects.toMatchObject({ status: 400 });
      expect(db.create).not.toHaveBeenCalled();
    },
  );
  it('rejects linking by matching email', async () => {
    db.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'local' });
    await expect(
      service.login({ idToken: 'fixture', role: Role.OWNER }),
    ).rejects.toMatchObject({ status: 401 });
    expect(db.create).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });
  it('recovers a concurrent creation only by finding the same subject', async () => {
    db.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: '7.10.1',
      }),
    );
    db.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(account);
    await expect(
      service.login({ idToken: 'fixture', role: Role.SEEKER }),
    ).resolves.toEqual({ tokenType: 'Bearer' });
  });
  it('rejects a case-folded subject returned by MySQL', async () => {
    db.findUnique.mockResolvedValue({
      ...account,
      googleId: account.googleId.toUpperCase(),
    });
    await expect(service.login({ idToken: 'fixture' })).rejects.toMatchObject({
      status: 401,
    });
    expect(createSession).not.toHaveBeenCalled();
  });
});

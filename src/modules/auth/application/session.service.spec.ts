import { PrismaSessionsRepository } from '../infrastructure/prisma-sessions.repository';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Environment } from '../../../config/environment';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import { hashPassword } from '../domain/password';
import { SessionService } from './session.service';

describe('SessionService', () => {
  const jwt = new JwtService({ secret: randomBytes(32) });
  const config = new ConfigService<Environment, true>({
    JWT_ACCESS_TTL_SECONDS: 900,
    REFRESH_TOKEN_TTL_SECONDS: 604800,
  });
  const user = {
    id: randomUUID(),
    email: 'member@example.com',
    fullName: 'Test User',
    role: 'SEEKER',
    status: 'ACTIVE',
    emailVerifiedAt: new Date(),
    createdAt: new Date(),
  };
  const account = { findUnique: jest.fn() };
  const sessions = {
    create: jest.fn(),
    findUnique: jest.fn(),
    updateMany: jest.fn(),
  };
  const lock = jest.fn();
  const lockedUser = jest.fn();
  const tx = {
    $queryRaw: lock,
    user: { findUnique: lockedUser },
    userSession: sessions,
  };
  const service = new SessionService(
    new PrismaSessionsRepository({
      user: account,
      userSession: sessions,
      $transaction: (run: (client: typeof tx) => unknown) => run(tx),
    } as unknown as PrismaService),
    jwt,
    config,
  );
  const credentials = {
    email: ' MEMBER@EXAMPLE.COM ',
    password: randomBytes(20).toString('hex'),
  };
  const refresh = randomBytes(32).toString('base64url');
  const hash = (value: string) =>
    createHash('sha256').update(value).digest('hex');
  const session = {
    id: randomUUID(),
    userId: user.id,
    expiresAt: new Date(Date.now() + 3600000),
  };
  const signed = (
    options: JwtSignOptions = {},
    claims: Record<string, unknown> = {},
  ) =>
    jwt.sign(
      { sub: user.id, sid: session.id, ...claims },
      {
        algorithm: 'HS256',
        issuer: 'iskan-backend',
        audience: 'iskan-api',
        expiresIn: 900,
        ...options,
      },
    );
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await hashPassword(credentials.password);
  });
  beforeEach(() => {
    jest.resetAllMocks();
    account.findUnique.mockResolvedValue({ ...user, passwordHash });
    const { id, fullName, email, role } = user;
    lockedUser.mockResolvedValue({ id, fullName, email, role });
    sessions.findUnique.mockResolvedValue(session);
    sessions.updateMany.mockResolvedValue({ count: 1 });
  });

  it('checks Argon2id, normalizes the email and creates one session without storing the refresh token', async () => {
    const start = Date.now();
    const result = await service.login(credentials);
    expect(account.findUnique.mock.calls[0][0].where.email).toBe(user.email);
    expect(sessions.create).toHaveBeenCalledTimes(1);
    const { data } = sessions.create.mock.calls[0][0];
    expect(data.userId).toBe(user.id);
    expect(lock).toHaveBeenCalledTimes(1);
    expect(lockedUser.mock.calls[0][0].where).toMatchObject({
      id: user.id,
      passwordHash,
    });
    expect(data.expiresAt.getTime()).toBeGreaterThanOrEqual(start + 604800000);
    expect(data.expiresAt.getTime()).toBeLessThanOrEqual(
      Date.now() + 604800000,
    );
    expect(/^[A-Za-z0-9_-]{43}$/.test(result.refreshToken)).toBe(true);
    expect(data.tokenHash === hash(result.refreshToken)).toBe(true);
    expect(JSON.stringify(data).includes(result.refreshToken)).toBe(false);
    expect(Object.keys(result.user).sort()).toEqual([
      'email',
      'fullName',
      'id',
      'role',
    ]);
    expect(result.tokenType).toBe('Bearer');
    expect(result.expiresIn).toBe(900);
    const claims = jwt.verify(result.accessToken, {
      algorithms: ['HS256'],
      audience: 'iskan-api',
      issuer: 'iskan-backend',
    });
    expect(claims.sub).toBe(user.id);
    expect(claims.sid).toBe(data.id);
    expect(claims.exp - claims.iat).toBe(900);
    expect(Object.keys(claims).sort()).toEqual([
      'aud',
      'exp',
      'iat',
      'iss',
      'jti',
      'sid',
      'sub',
    ]);
    expect(JSON.stringify(result).includes(passwordHash)).toBe(false);
  });

  it.each([
    'wrong password',
    'missing',
    'suspended',
    'unverified',
    'passwordless',
  ])('uses the same rejection for %s', async (kind) => {
    const row = { ...user, passwordHash };
    if (kind === 'missing') account.findUnique.mockResolvedValue(null);
    if (kind === 'suspended')
      account.findUnique.mockResolvedValue({ ...row, status: 'SUSPENDED' });
    if (kind === 'unverified')
      account.findUnique.mockResolvedValue({ ...row, emailVerifiedAt: null });
    if (kind === 'passwordless')
      account.findUnique.mockResolvedValue({
        ...row,
        passwordHash: null,
        googleId: 'fixture',
      });
    await expect(
      service.login({
        ...credentials,
        password:
          kind === 'wrong password' ? 'incorrect' : credentials.password,
      }),
    ).rejects.toThrow('Invalid email or password');
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('rejects a password that was changed before the session lock', async () => {
    lockedUser.mockResolvedValue(null);
    await expect(service.login(credentials)).rejects.toThrow(
      'Invalid email or password',
    );
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('replaces only the matching hash and preserves the original expiry', async () => {
    const result = await service.refresh(refresh);
    const { data, where } = sessions.updateMany.mock.calls[0][0];
    expect(where.id).toBe(session.id);
    expect(where.tokenHash === hash(refresh)).toBe(true);
    expect(where.revokedAt).toBeNull();
    expect(where.expiresAt.gt).toBeInstanceOf(Date);
    expect(where.user).toEqual({
      status: 'ACTIVE',
      emailVerifiedAt: { not: null },
    });
    expect(Object.keys(data)).toEqual(['tokenHash']);
    expect(data.tokenHash === hash(result.refreshToken)).toBe(true);
    expect(result.refreshToken !== refresh).toBe(true);
    expect(Object.keys(result).sort()).toEqual([
      'accessToken',
      'expiresIn',
      'refreshToken',
      'tokenType',
    ]);
  });

  it('caps the JWT at the session deadline', async () => {
    sessions.findUnique.mockResolvedValue({
      ...session,
      expiresAt: new Date(Date.now() + 30000),
    });
    expect((await service.refresh(refresh)).expiresIn).toBeLessThanOrEqual(30);
  });

  it('rejects an unknown refresh token', async () => {
    sessions.findUnique.mockResolvedValue(null);
    await expect(service.refresh(refresh)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(sessions.updateMany).not.toHaveBeenCalled();
  });

  it('rejects an expired session before issuing a new pair', async () => {
    sessions.findUnique.mockResolvedValue({
      ...session,
      expiresAt: new Date(0),
    });
    await expect(service.refresh(refresh)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(sessions.updateMany).not.toHaveBeenCalled();
  });

  it('refuses a token revoked or rotated between the read and the write', async () => {
    sessions.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.refresh(refresh)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(sessions.findUnique.mock.calls[0][0].where.revokedAt).toBeNull();
  });

  it('revokes by digest only and silently accepts a repeat', async () => {
    sessions.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    await expect(service.logout(refresh)).resolves.toBeUndefined();
    await expect(service.logout(refresh)).resolves.toBeUndefined();
    expect(sessions.updateMany.mock.calls[0][0].where).toEqual({
      tokenHash: hash(refresh),
      revokedAt: null,
    });
    expect(sessions.updateMany.mock.calls[0][0].data.revokedAt).toBeInstanceOf(
      Date,
    );
  });

  it('loads an active session bound to both subject and session ID, using the database role', async () => {
    sessions.findUnique.mockResolvedValue({ user });
    const result = await service.authenticate(signed({}, { role: 'ADMIN' }));
    expect(result.role).toBe('SEEKER');
    const { where, select } = sessions.findUnique.mock.calls[0][0];
    expect(where).toMatchObject({
      id: session.id,
      userId: user.id,
      revokedAt: null,
      expiresAt: { gt: expect.any(Date) },
      user: { status: 'ACTIVE', emailVerifiedAt: { not: null } },
    });
    expect(Object.keys(select.user.select).sort()).toEqual([
      'avatarUrl',
      'createdAt',
      'email',
      'emailVerifiedAt',
      'fullName',
      'id',
      'role',
      'status',
    ]);
  });

  it.each([
    ['issuer', () => signed({ issuer: 'different' })],
    ['audience', () => signed({ audience: 'different' })],
    ['expiration', () => signed({ expiresIn: -5 })],
    ['algorithm', () => signed({ algorithm: 'HS384' })],
    [
      'signature',
      () =>
        new JwtService({ secret: randomBytes(32) }).sign(
          { sub: user.id, sid: session.id },
          { issuer: 'iskan-backend', audience: 'iskan-api', expiresIn: 900 },
        ),
    ],
    [
      'missing expiry',
      () =>
        jwt.sign(
          { sub: user.id, sid: session.id },
          { issuer: 'iskan-backend', audience: 'iskan-api' },
        ),
    ],
    ['missing session ID', () => signed({}, { sid: undefined })],
    ['invalid subject', () => signed({}, { sub: 42 })],
  ] as const)(
    'rejects invalid JWT %s before querying MySQL',
    async (_label, makeToken) => {
      await expect(service.authenticate(makeToken())).rejects.toThrow(
        UnauthorizedException,
      );
      expect(sessions.findUnique).not.toHaveBeenCalled();
    },
  );

  it('rejects a valid JWT after session revocation', async () => {
    sessions.findUnique.mockResolvedValue(null);
    await expect(service.authenticate(signed())).rejects.toThrow(
      UnauthorizedException,
    );
  });
});

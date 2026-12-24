import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { configureHttp } from '../src/infrastructure/http/configure-http';
import {
  messages,
  removeTestMail,
  requireLocalMailpit,
  verificationMail,
} from './mailpit';

type Pair = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: string;
};
const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');

describe('Login and sessions', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let email: string;
  let userId: string | undefined;
  const password = randomBytes(20).toString('hex');
  const post = (route: string) =>
    request(app.getHttpServer()).post('/api/auth/' + route);
  const login = (pass = password) =>
    post('login').send({
      email: '  ' + email.toUpperCase() + '  ',
      password: pass,
    });
  const refresh = (refreshToken: string) =>
    post('refresh').send({ refreshToken });
  const logout = (refreshToken: string) =>
    post('logout').send({ refreshToken });
  const me = (accessToken: string) =>
    request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', 'Bearer ' + accessToken);
  const denied = { statusCode: 401, message: 'Unauthorized' };
  const rejected = { statusCode: 401, message: 'Invalid email or password' };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureHttp(app, true);
    await app.init();
    await requireLocalMailpit(app.get(ConfigService));
    prisma = app.get(PrismaService);
  }, 20000);

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    userId = undefined;
    email = 'e2e-' + randomUUID() + '@example.com';
  });

  async function register(verify = true) {
    expect(await prisma.user.count({ where: { email } })).toBe(0);
    expect(await messages(email)).toHaveLength(0);
    const registered = await post('register')
      .send({ fullName: 'Test User', role: 'SEEKER', email, password })
      .expect(201);
    userId = registered.body.id;
    if (!userId) throw new Error('Missing test account ID');
    const { token } = await verificationMail(email);
    if (verify) await post('verify-email').send({ email, token }).expect(200);
    return token;
  }

  afterEach(async () => {
    const id = userId;
    if (!id) return;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.userSession.deleteMany({ where: { userId: id } });
        await tx.authToken.deleteMany({ where: { userId: id } });
        await tx.user.delete({ where: { id, email } });
      });
    } finally {
      await removeTestMail(email);
    }
  });

  it('rejects missing and invalid access credentials consistently', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401, denied);
    await me('invalid').expect(401, denied);
  });

  it('validates input and rejects client-supplied roles', async () => {
    await post('login').send({ email, password, role: 'ADMIN' }).expect(400);
    await refresh('invalid').expect(400);
    await logout('').expect(400);
    await refresh(randomBytes(32).toString('base64url')).expect(401, denied);
  });

  it('rejects unverified users, wrong passwords and suspended users with the same response', async () => {
    const token = await register(false);
    await login().expect(401, rejected);
    await post('verify-email').send({ email, token }).expect(200);
    await login('wrong').expect(401, rejected);
    await prisma.user.update({
      where: { email },
      data: { status: 'SUSPENDED' },
    });
    await login().expect(401, rejected);
    expect(await prisma.userSession.count({ where: { userId } })).toBe(0);
  });

  it('registers, verifies, logs in, rotates once and revokes via idempotent logout', async () => {
    await register();
    const response = await login().expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const pair: Pair = response.body;
    expect(Object.keys(response.body).sort()).toEqual([
      'accessToken',
      'expiresIn',
      'refreshToken',
      'tokenType',
      'user',
    ]);
    expect(response.body.user).toEqual({
      id: userId,
      email,
      fullName: 'Test User',
      role: 'SEEKER',
    });
    expect(pair.tokenType).toBe('Bearer');
    expect(pair.expiresIn).toBe(
      app.get(ConfigService).get('JWT_ACCESS_TTL_SECONDS'),
    );
    const original = await prisma.userSession.findUniqueOrThrow({
      where: { tokenHash: digest(pair.refreshToken) },
    });
    expect(original.userId).toBe(userId);
    expect(original.revokedAt).toBeNull();
    expect(JSON.stringify(original).includes(pair.refreshToken)).toBe(false);
    const profile = await me(pair.accessToken).expect(200);
    expect(profile.body).toEqual({
      ...response.body.user,
      avatarUrl: null,
      status: 'ACTIVE',
      createdAt: expect.any(String),
      emailVerifiedAt: expect.any(String),
    });
    const rotated = await refresh(pair.refreshToken).expect(200);
    const next: Pair = rotated.body;
    expect(Object.keys(next).sort()).toEqual([
      'accessToken',
      'expiresIn',
      'refreshToken',
      'tokenType',
    ]);
    expect(
      pair.accessToken !== next.accessToken &&
        pair.refreshToken !== next.refreshToken,
    ).toBe(true);
    await refresh(pair.refreshToken).expect(401, denied);
    const updated = await prisma.userSession.findUniqueOrThrow({
      where: { id: original.id },
    });
    expect(updated.tokenHash === digest(next.refreshToken)).toBe(true);
    expect(updated.expiresAt).toEqual(original.expiresAt);
    await me(next.accessToken).expect(200);
    await logout(next.refreshToken).expect(204);
    await logout(next.refreshToken).expect(204);
    await refresh(next.refreshToken).expect(401, denied);
    await me(pair.accessToken).expect(401, denied);
    await me(next.accessToken).expect(401, denied);
    expect(
      await prisma.userSession.count({
        where: { id: original.id, revokedAt: { not: null } },
      }),
    ).toBe(1);
  });

  it('allows exactly one of three concurrent rotations and accepts only the winner', async () => {
    await register();
    const { body: pair } = await login().expect(200);
    const results = await Promise.all(
      [1, 2, 3].map(() => refresh(pair.refreshToken)),
    );
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      200, 401, 401,
    ]);
    const winner = results.find((r) => r.status === 200)?.body as Pair;
    await refresh(pair.refreshToken).expect(401, denied);
    await me(winner.accessToken).expect(200);
    await refresh(winner.refreshToken).expect(200);
    expect(await prisma.userSession.count({ where: { userId } })).toBe(1);
  });

  it('leaves a second independent session usable after logout', async () => {
    await register();
    const first = await login().expect(200);
    const second = await login().expect(200);
    expect(await prisma.userSession.count({ where: { userId } })).toBe(2);
    await logout(first.body.refreshToken).expect(204);
    await me(first.body.accessToken).expect(401, denied);
    await me(second.body.accessToken).expect(200);
    await refresh(second.body.refreshToken).expect(200);
  });

  it('rejects expired JWTs and checks the current account and session on every protected request', async () => {
    await register();
    const { body: pair } = await login().expect(200);
    const future = Date.now() + (pair.expiresIn + 1) * 1000;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(future);
    try {
      await me(pair.accessToken).expect(401, denied);
    } finally {
      clock.mockRestore();
    }
    await me(pair.accessToken).expect(200);
    await prisma.user.update({
      where: { email },
      data: { status: 'SUSPENDED' },
    });
    await me(pair.accessToken).expect(401, denied);
    await refresh(pair.refreshToken).expect(401, denied);
    await prisma.user.update({
      where: { email },
      data: { status: 'ACTIVE', emailVerifiedAt: null },
    });
    await me(pair.accessToken).expect(401, denied);
    await refresh(pair.refreshToken).expect(401, denied);
    await prisma.user.update({
      where: { email },
      data: { emailVerifiedAt: new Date() },
    });
    await prisma.userSession.update({
      where: { tokenHash: digest(pair.refreshToken) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await me(pair.accessToken).expect(401, denied);
    await refresh(pair.refreshToken).expect(401, denied);
  });
});

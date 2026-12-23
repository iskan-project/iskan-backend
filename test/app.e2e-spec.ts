import { ConfigService } from '@nestjs/config';
import { EmailVerificationService } from '../src/modules/auth/application/email-verification.service';
import { MailService } from '../src/infrastructure/mail/mail.service';
import {
  messages,
  removeTestMail,
  requireLocalMailpit,
  verificationMail,
} from './mailpit';
import { codeDigest } from '../src/modules/auth/domain/auth-token';
import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AppModule } from '../src/app.module';
import { configureHttp } from '../src/infrastructure/http/configure-http';
import { PrismaService } from '../src/infrastructure/database/prisma.service';

describe('ISKAN Backend', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureHttp(app, true);

    await app.init();
    await requireLocalMailpit(app.get(ConfigService));
  });

  afterAll(async () => {
    await app?.close();
  });

  it.each(['google/check', 'forgot-password'])(
    'returns 404 for GET /api/auth/%s',
    async (path) => {
      await request(app.getHttpServer())
        .get('/api/auth/' + path)
        .expect(404);
    },
  );

  it('documents public routes and protected operations', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);
    const { paths, components } = body;
    expect(paths).toMatchObject({
      '/api/auth/register': {
        post: {
          responses: { 201: expect.any(Object), 409: expect.any(Object) },
        },
      },
      '/api/auth/verify-email': {
        post: {
          responses: { 200: expect.any(Object), 400: expect.any(Object) },
        },
      },
      '/api/auth/resend-verification': {
        post: {
          responses: { 200: expect.any(Object), 429: expect.any(Object) },
        },
      },
      '/api/locations/governorates': { get: expect.any(Object) },
      '/api/locations/governorates/{governorateId}/areas': {
        get: {
          responses: { 200: expect.any(Object), 404: expect.any(Object) },
        },
      },
      '/api/listings': { get: expect.any(Object) },
      '/api/owner/listings': { post: { security: [{ bearer: [] }] } },
      '/api/admin/listings/bulk-approve': {
        post: { security: [{ bearer: [] }] },
      },
    });
    expect(components.securitySchemes.bearer.scheme).toBe('bearer');
    expect(paths['/api/auth/me'].get.security).toContainEqual({ bearer: [] });
    for (const name of [
      'login',
      'refresh',
      'logout',
      'google',
      'forgot-password',
      'reset-password',
    ]) {
      const operation = paths['/api/auth/' + name].post;
      expect(operation.requestBody).toBeDefined();
      expect(operation.responses['400']).toBeDefined();
      expect(JSON.stringify(operation.responses)).not.toMatch(
        /passwordHash|tokenHash|JWT_ACCESS_SECRET/,
      );
    }
    for (const name of ['google', 'forgot-password', 'reset-password']) {
      expect(paths['/api/auth/' + name].post.responses['429']).toBeDefined();
    }
    const { schemas } = components;
    for (const schema of [schemas.VerifyEmailDto, schemas.ResetPasswordDto]) {
      expect(schema.required).toEqual(
        expect.arrayContaining(['email', 'token']),
      );
      expect(schema.properties.token.pattern).toBe('^[0-9]{6}$');
    }
    expect(schemas.ResetPasswordDto.properties.newPassword.minLength).toBe(8);
    expect(schemas.RegisterDto.properties.password.minLength).toBe(8);
  });

  it('rejects wrong types and extra fields on registration', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        fullName: 42,
        email: 'test@example.com',
        password: 'Test2026',
        role: 'SEEKER',
        unexpected: true,
      })
      .expect(400);
    expect(response.body).toEqual({
      statusCode: 400,
      message: expect.arrayContaining([
        'property unexpected should not exist',
        'fullName must be a string',
      ]),
    });
  });

  it('returns a JSON error for a missing route', async () => {
    await request(app.getHttpServer()).get('/api/missing').expect(404, {
      statusCode: 404,
      message: 'Cannot GET /api/missing',
    });
  });

  describe('Locations - public catalog', () => {
    it('lists the five Gaza Strip governorates with both names', async () => {
      const prisma = app.get(PrismaService);
      const expected = await prisma.governorate.findMany({
        select: { id: true, nameAr: true, nameEn: true },
        orderBy: { nameAr: 'asc' },
      });

      expect(expected.map(({ nameEn }) => nameEn)).toEqual(
        expect.arrayContaining([
          'North Gaza',
          'Gaza',
          'Deir Al-Balah',
          'Khan Yunis',
          'Rafah',
        ]),
      );
      expect(expected).toHaveLength(5);

      await request(app.getHttpServer())
        .get('/api/locations/governorates')
        .expect(200, expected);
    });

    it('returns only the areas of each requested governorate', async () => {
      const prisma = app.get(PrismaService);
      const governorates = await prisma.governorate.findMany({
        select: { id: true },
      });

      expect(governorates).toHaveLength(5);

      for (const { id } of governorates) {
        const expected = await prisma.area.findMany({
          where: { governorateId: id },
          select: { id: true, governorateId: true, nameAr: true, nameEn: true },
          orderBy: { nameAr: 'asc' },
        });
        expect(expected.length).toBeGreaterThan(0);

        await request(app.getHttpServer())
          .get(`/api/locations/governorates/${id}/areas`)
          .expect(200, expected);
      }
    });

    it('returns 400 for a malformed governorate ID', async () => {
      await request(app.getHttpServer())
        .get('/api/locations/governorates/not-a-uuid/areas')
        .expect(400);
    });

    it('returns 404 for a nonexistent governorate', async () => {
      await request(app.getHttpServer())
        .get(`/api/locations/governorates/${randomUUID()}/areas`)
        .expect(404, { statusCode: 404, message: 'Governorate not found' });
    });
  });

  describe('Authentication - registration and email verification', () => {
    let email: string;

    const password = 'Test2026';

    let isolated = false;
    beforeEach(async () => {
      isolated = false;
      email = `e2e-${randomUUID()}@example.com`;
      expect(
        await app.get(PrismaService).user.count({ where: { email } }),
      ).toBe(0);
      expect(await messages(email)).toHaveLength(0);
      isolated = true;
    });

    afterEach(async () => {
      if (!isolated) return;
      const prisma = app.get(PrismaService);
      try {
        await prisma.$transaction(async (tx) => {
          const user = await tx.user.findUnique({
            where: { email },
            select: { id: true },
          });
          if (!user) return;
          await tx.authToken.deleteMany({ where: { userId: user.id } });
          await tx.user.delete({ where: { id: user.id, email } });
        });
      } finally {
        await removeTestMail(email);
      }
    });

    it('registers a new seeker', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          fullName: 'Test User',
          email,
          password,
          role: 'SEEKER',
        })
        .expect(201);

      expect(response.body).toMatchObject({
        fullName: 'Test User',
        email,
        role: 'SEEKER',
        status: 'ACTIVE',
        emailVerifiedAt: null,
      });

      expect(response.body).not.toHaveProperty('password');
      expect(response.body).not.toHaveProperty('passwordHash');

      const prisma = app.get(PrismaService);

      const user = await prisma.user.findUniqueOrThrow({
        where: { email },
      });

      expect(user.passwordHash).not.toBe(password);

      if (!user.passwordHash) {
        throw new Error('Password hash is missing');
      }

      expect(await argon2.verify(user.passwordHash, password)).toBe(true);
    });

    it('rejects duplicate emails', async () => {
      const payload = {
        fullName: 'Test User',
        email,
        password,
        role: 'OWNER',
      };

      await request(app.getHttpServer())
        .post('/api/auth/register')
        .send(payload)
        .expect(201);

      await request(app.getHttpServer())
        .post('/api/auth/register')
        .send(payload)
        .expect(409);
    });

    it.each([
      ['admin role', { role: 'ADMIN' }],
      ['short password', { password: '1234567' }],
      ['invalid email', { email: 'invalid-email' }],
    ] as const)(
      'rejects registration with invalid input (%s)',
      async (_, fields) => {
        await request(app.getHttpServer())
          .post('/api/auth/register')
          .send({
            fullName: 'Test User',
            email,
            password,
            role: 'SEEKER',
            ...fields,
          })
          .expect(400);
      },
    );

    const register = () =>
      request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ fullName: 'Test User', email, password, role: 'OWNER' })
        .expect(201);
    const verify = (token: string) =>
      request(app.getHttpServer())
        .post('/api/auth/verify-email')
        .send({ email, token });
    const resend = (address = email) =>
      request(app.getHttpServer())
        .post('/api/auth/resend-verification')
        .send({ email: address });
    const generic = {
      message: 'If eligible, you will receive a verification email',
    };
    const invalid = {
      statusCode: 400,
      message: 'Invalid or expired verification code',
    };
    const getUser = () =>
      app.get(PrismaService).user.findUniqueOrThrow({
        where: { email },
        select: { emailVerifiedAt: true, id: true, authTokens: true },
      });
    const allowResend = async () => {
      const { id } = await getUser();
      const seconds = app
        .get(ConfigService)
        .getOrThrow<number>('EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS');
      await app.get(PrismaService).authToken.updateMany({
        where: { userId: id, purpose: 'EMAIL_VERIFICATION' },
        data: { createdAt: new Date(Date.now() - (seconds + 5) * 1000) },
      });
    };
    const digest = (id: string, token: string) =>
      codeDigest(
        app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET'),
        'EMAIL_VERIFICATION',
        id,
        token,
      );

    it('receives a multipart message, stores only its digest, verifies once and ignores verified resends', async () => {
      const registration = await register();
      const { token } = await verificationMail(email);
      const before = await getUser();
      expect(before.emailVerifiedAt).toBeNull();
      expect(before.authTokens).toHaveLength(1);
      const row = before.authTokens[0];
      expect(row.tokenHash === digest(row.id, token)).toBe(true);
      expect(row.purpose).toBe('EMAIL_VERIFICATION');
      expect(row.usedAt).toBeNull();
      const ttl = app
        .get(ConfigService)
        .getOrThrow<number>('EMAIL_VERIFICATION_TTL_SECONDS');
      expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBe(
        Math.min(ttl, 600) * 1000,
      );
      expect(JSON.stringify(before).includes(token)).toBe(false);
      expect(
        [token, row.tokenHash, 'password', 'authTokens'].some((x) =>
          registration.text.includes(x),
        ),
      ).toBe(false);
      await verify(token).expect(200, {
        message: 'Email verified successfully',
      });
      const after = await getUser();
      expect(after.emailVerifiedAt).toBeInstanceOf(Date);
      expect(after.authTokens[0].usedAt).toBeInstanceOf(Date);
      await verify(token).expect(400, invalid);
      await allowResend();
      await resend().expect(200, generic);
      expect((await getUser()).authTokens).toHaveLength(1);
      expect(await messages(email)).toHaveLength(1);
    });

    it('rejects unknown codes and invalid input without reflecting sensitive values', async () => {
      const check = jest.spyOn(app.get(EmailVerificationService), 'verify');
      try {
        await verify('000000').expect(400, invalid);
        expect(check).toHaveBeenCalledWith(email, '000000');
      } finally {
        check.mockRestore();
      }
      const response = await verify('invalid-code').expect(400);
      expect(response.text.includes('invalid-code')).toBe(false);
      await request(app.getHttpServer())
        .post('/api/auth/verify-email')
        .send({ token: '000000' })
        .expect(400);
      await resend('invalid-email').expect(400);
    });

    it('rolls back verification on an expired token', async () => {
      await register();
      const { token } = await verificationMail(email);
      await app.get(PrismaService).authToken.update({
        where: { id: (await getUser()).authTokens[0].id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await verify(token).expect(400, invalid);
      const user = await getUser();
      expect(user.emailVerifiedAt).toBeNull();
      expect(user.authTokens[0].usedAt).toBeNull();
    });

    it('consumes a token exactly once under simultaneous requests', async () => {
      await register();
      const { token } = await verificationMail(email);
      const results = await Promise.all([
        verify(token),
        verify(token),
        verify(token),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 400, 400,
      ]);
      const user = await getUser();
      expect(user.emailVerifiedAt).toBeInstanceOf(Date);
      expect(user.authTokens.filter((t) => t.usedAt)).toHaveLength(1);
    });

    it('issues one replacement under concurrent resends and invalidates only verification tokens', async () => {
      await register();
      const old = await verificationMail(email);
      await resend().expect(200, generic);
      expect((await getUser()).authTokens).toHaveLength(1);
      const resetCode = old.token === '000000' ? '000001' : '000000';
      const { id } = await getUser();
      await app.get(PrismaService).authToken.create({
        data: {
          tokenHash: randomBytes(32).toString('hex'),
          userId: id,
          purpose: 'PASSWORD_RESET',
          expiresAt: new Date(Date.now() + 60000),
        },
      });
      await verify(resetCode).expect(400, invalid);
      await allowResend();
      await Promise.all(
        [1, 2, 3].map(() =>
          resend('  ' + email.toUpperCase() + '  ').expect(200, generic),
        ),
      );
      const next = await verificationMail(email, old.id);
      expect(old.token === next.token).toBe(false);
      expect(await messages(email)).toHaveLength(2);
      const { authTokens } = await getUser();
      expect(authTokens).toHaveLength(3);
      expect(
        authTokens.find((t) => t.purpose === 'PASSWORD_RESET')?.usedAt,
      ).toBeNull();
      expect(
        authTokens.find((t) => t.tokenHash === digest(t.id, old.token))?.usedAt,
      ).toBeInstanceOf(Date);
      await verify(old.token).expect(400, invalid);
      await verify(next.token).expect(200);
    });

    it('counts signup in the hourly limit and frees a slot after an hour', async () => {
      await register();
      const { id } = await getUser();
      const tokens = app.get(PrismaService).authToken;
      // Exercise persistence and delivery independently of the shared HTTP IP quota.
      const service = app.get(EmailVerificationService);
      const ids = [(await verificationMail(email)).id];
      for (let i = 0; i < 2; i++) {
        await allowResend();
        await expect(service.resend(email)).resolves.toEqual(generic);
        ids.push((await verificationMail(email, ...ids)).id);
      }
      await allowResend();
      await expect(service.resend(email)).resolves.toEqual(generic);
      const { authTokens } = await getUser();
      expect(authTokens).toHaveLength(3);
      await tokens.update({
        where: { id: authTokens.find((row) => row.usedAt !== null)!.id },
        data: { createdAt: new Date(Date.now() - 3601000) },
      });
      await expect(service.resend(email)).resolves.toEqual(generic);
      await verificationMail(email, ...ids);
      expect(await tokens.count({ where: { userId: id } })).toBe(4);
    });

    it('does not reveal nonexistent addresses', async () => {
      await resend().expect(200, generic);
      expect(await messages(email)).toHaveLength(0);
      expect(
        await app.get(PrismaService).user.count({ where: { email } }),
      ).toBe(0);
    });

    it('keeps suspended accounts unverified', async () => {
      await register();
      const { token } = await verificationMail(email);
      await app
        .get(PrismaService)
        .user.update({ where: { email }, data: { status: 'SUSPENDED' } });
      await verify(token).expect(400, invalid);
      expect((await getUser()).emailVerifiedAt).toBeNull();
    });

    it('supports recovery after failed delivery without creating a second account', async () => {
      const mail = jest
        .spyOn(app.get(MailService), 'send')
        .mockResolvedValueOnce(false);
      try {
        await register();
      } finally {
        mail.mockRestore();
      }
      expect(await messages(email)).toHaveLength(0);
      expect((await getUser()).emailVerifiedAt).toBeNull();
      await allowResend();
      await resend().expect(200, generic);
      const { token } = await verificationMail(email);
      await verify(token).expect(200);
      expect(
        await app.get(PrismaService).user.count({ where: { email } }),
      ).toBe(1);
    });

    it('limits repeated resend requests by IP even for missing accounts', async () => {
      for (let i = 0; i < 11; i++) {
        const result = await resend();
        if (result.status === 429) return;
        expect(result.status).toBe(200);
      }
      throw new Error('Expected a resend rate limit');
    });
  });
});

import { ConfigService } from '@nestjs/config';
import {
  Controller,
  Get,
  type INestApplication,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types';
import request from 'supertest';
import { randomBytes, randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { configureHttp } from '../src/infrastructure/http/configure-http';
import { Role } from '../src/generated/prisma/client';
import { codeDigest } from '../src/modules/auth/domain/auth-token';
import { AuthModule } from '../src/modules/auth/auth.module';
import { GoogleIdentityVerifier } from '../src/modules/auth/infrastructure/google-identity.verifier';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { Roles } from '../src/common/decorators/roles.decorator';
import { RolesGuard } from '../src/common/guards/roles.guard';
import {
  messages,
  removeTestMail,
  requireLocalMailpit,
  verificationMail,
} from './mailpit';

@Controller('test-owner')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.OWNER)
class OwnerOnlyFixture {
  @Get()
  read() {
    return { allowed: true };
  }
}

jest.setTimeout(20000);

describe('Password recovery, roles and Google login', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let localEmail: string;
  let googleEmail: string;
  let googleSubject: string;
  let verifiedGoogleEmail: string;
  let isolated = false;
  const password = randomBytes(20).toString('hex');
  const nextPassword = randomBytes(4).toString('hex');
  const verifyGoogle = jest.fn();
  const post = (suffix: string) =>
    request(app.getHttpServer()).post('/api/auth/' + suffix);
  const me = (access: string) =>
    request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', 'Bearer ' + access);
  const login = (secret = password) =>
    post('login').send({ email: localEmail, password: secret });
  const forgot = (email = localEmail) =>
    post('forgot-password').send({ email });
  const reset = (token: string, newPassword = nextPassword) =>
    post('reset-password').send({ email: localEmail, token, newPassword });
  const google = (role?: Role) =>
    post('google').send({ idToken: 'header.payload.signature', role });
  const generic = {
    message:
      'إذا كان لديك حساب بكلمة مرور، راجع بريدك. إذا سجلت عبر Google، استخدمه للدخول. إذا لم يكن لديك حساب، سجّل أولًا.',
  };
  const invalid = {
    statusCode: 400,
    message: 'Invalid or expired password reset token',
  };

  // Give each scenario its own rate-limit counters without changing API limits.
  beforeEach(async () => {
    isolated = false;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, AuthModule],
      controllers: [OwnerOnlyFixture],
    })
      .overrideProvider(GoogleIdentityVerifier)
      .useValue({ verify: verifyGoogle })
      .compile();
    app = moduleRef.createNestApplication();
    configureHttp(app, true);
    await app.init();
    await requireLocalMailpit(app.get(ConfigService));
    prisma = app.get(PrismaService);
  }, 20000);
  beforeEach(async () => {
    const id = randomUUID();
    localEmail = 'e2e-' + id + '@example.com';
    googleEmail = 'e2e-' + id + '@gmail.com';
    googleSubject = 'test-' + id;
    verifiedGoogleEmail = googleEmail;
    verifyGoogle.mockReset().mockImplementation(async () => ({
      subject: googleSubject,
      email: verifiedGoogleEmail,
      fullName: 'Trusted Name',
    }));
    expect(
      await prisma.user.count({
        where: {
          OR: [
            { email: { in: [localEmail, googleEmail] } },
            { googleId: googleSubject },
          ],
        },
      }),
    ).toBe(0);
    expect(await messages(localEmail)).toHaveLength(0);
    isolated = true;
  });
  afterEach(async () => {
    if (!isolated) return;
    const users = await prisma.user.findMany({
      where: {
        OR: [
          { email: localEmail, googleId: null },
          { email: googleEmail, googleId: googleSubject },
        ],
      },
      select: { id: true },
    });
    try {
      for (const { id } of users) {
        await prisma.$transaction(async (tx) => {
          await tx.userSession.deleteMany({ where: { userId: id } });
          await tx.authToken.deleteMany({ where: { userId: id } });
          await tx.user.delete({ where: { id } });
        });
      }
    } finally {
      await removeTestMail(localEmail);
    }
  });

  afterEach(async () => {
    await app?.close();
  });

  async function register() {
    const created = await post('register')
      .send({
        fullName: 'Local User',
        email: localEmail,
        password,
        role: 'SEEKER',
      })
      .expect(201);
    const verification = await verificationMail(localEmail);
    await post('verify-email')
      .send({ email: localEmail, token: verification.token })
      .expect(200);
    return { id: created.body.id as string, verification };
  }

  it('delivers a reset code and atomically consumes it once while revoking every session', async () => {
    const { id, verification } = await register();
    const first = await login().expect(200);
    const second = await login().expect(200);
    const responses = await Promise.all(
      [1, 2, 3].map(() =>
        forgot(' ' + localEmail.toUpperCase() + ' ').expect(200, generic),
      ),
    );
    expect(
      responses.every((r) => r.headers['cache-control'] === 'no-store'),
    ).toBe(true);
    const recovery = await verificationMail(localEmail, verification.id);
    expect(await messages(localEmail)).toHaveLength(2);
    const receipt = await prisma.authToken.findFirstOrThrow({
      where: { userId: id, purpose: 'PASSWORD_RESET' },
    });
    const secret = app
      .get(ConfigService)
      .getOrThrow<string>('JWT_ACCESS_SECRET');
    expect(
      receipt.tokenHash ===
        codeDigest(secret, receipt.purpose, receipt.id, recovery.token),
    ).toBe(true);
    expect(receipt.purpose).toBe('PASSWORD_RESET');
    expect(receipt.expiresAt.getTime() - receipt.createdAt.getTime()).toBe(
      600000,
    );
    expect(responses.some((r) => r.text.includes(recovery.token))).toBe(false);

    const sibling = await prisma.authToken.create({
      data: {
        tokenHash: randomBytes(32).toString('hex'),
        createdAt: new Date(Date.now() - 10000),
        userId: id,
        purpose: 'PASSWORD_RESET',
        expiresAt: new Date(Date.now() + 60000),
      },
    });
    const separate = await prisma.authToken.create({
      data: {
        tokenHash: randomBytes(32).toString('hex'),
        createdAt: new Date(Date.now() - 10000),
        userId: id,
        purpose: 'EMAIL_VERIFICATION',
        expiresAt: new Date(Date.now() + 60000),
      },
    });
    await post('verify-email')
      .send({ email: localEmail, token: recovery.token })
      .expect(400);
    const wrong = recovery.token === '000000' ? '000001' : '000000';
    await reset(wrong).expect(400, invalid);
    await reset(recovery.token, 'short').expect(400);

    const [resets, competingRefresh] = await Promise.all([
      Promise.all([1, 2, 3].map(() => reset(recovery.token))),
      post('refresh').send({ refreshToken: second.body.refreshToken }),
    ]);
    expect([200, 401]).toContain(competingRefresh.status);
    if (competingRefresh.status === 200) {
      await me(competingRefresh.body.accessToken).expect(401);
      await post('refresh')
        .send({ refreshToken: competingRefresh.body.refreshToken })
        .expect(401);
    }
    expect(resets.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      204, 400, 400,
    ]);
    expect(resets.find((r) => r.status === 204)?.text).toBe('');
    await reset(recovery.token).expect(400, invalid);
    const rows = await prisma.authToken.findMany({
      where: { id: { in: [receipt.id, sibling.id, separate.id] } },
    });
    expect(rows.find((row) => row.id === receipt.id)?.usedAt).toBeInstanceOf(
      Date,
    );
    expect(rows.find((row) => row.id === sibling.id)?.usedAt).toBeInstanceOf(
      Date,
    );
    expect(rows.find((row) => row.id === separate.id)?.usedAt).toBeNull();
    expect(
      await prisma.userSession.count({
        where: { userId: id, revokedAt: { not: null } },
      }),
    ).toBe(2);
    for (const session of [first, second]) {
      await me(session.body.accessToken).expect(401);
      await post('refresh')
        .send({ refreshToken: session.body.refreshToken })
        .expect(401);
    }
    await login().expect(401);
    await login(nextPassword).expect(200);
    const notification = (await messages(localEmail)).find(
      (m) => m.ID !== verification.id && m.ID !== recovery.id,
    );
    expect(notification).toBeDefined();
    const email = await (
      await fetch('http://127.0.0.1:8025/api/v1/message/' + notification?.ID)
    ).json();
    expect(email.Subject).toContain('تم تغيير كلمة المرور');
    expect(
      email.Text.includes(nextPassword) || email.HTML.includes(nextPassword),
    ).toBe(false);
  });

  it('limits reset codes after cooldown without invalidating the last code', async () => {
    const { id, verification } = await register();
    const where = { userId: id, purpose: 'PASSWORD_RESET' as const };
    const past = new Date(Date.now() - 120000);
    await prisma.authToken.createMany({
      data: [1, 2].map(() => ({
        ...where,
        tokenHash: randomBytes(32).toString('hex'),
        createdAt: past,
        expiresAt: new Date(Date.now() + 60000),
        usedAt: past,
      })),
    });
    await forgot().expect(200, generic);
    const latest = await verificationMail(localEmail, verification.id);
    await prisma.authToken.updateMany({ where, data: { createdAt: past } });
    await forgot(localEmail.toUpperCase()).expect(200, generic);
    expect(await prisma.authToken.count({ where })).toBe(3);
    expect(await messages(localEmail)).toHaveLength(2);
    await reset(latest.token).expect(204);
  });

  it('rejects unknown and expired reset tokens and gives unknown email the generic response', async () => {
    await forgot().expect(200, generic);
    expect(await messages(localEmail)).toHaveLength(0);
    const { id } = await register();
    await reset('000000').expect(400, invalid);
    const token = '001234';
    const recordId = randomUUID();
    const secret = app
      .get(ConfigService)
      .getOrThrow<string>('JWT_ACCESS_SECRET');
    await prisma.authToken.create({
      data: {
        id: recordId,
        tokenHash: codeDigest(secret, 'PASSWORD_RESET', recordId, token),
        purpose: 'PASSWORD_RESET',
        userId: id,
        expiresAt: new Date(0),
      },
    });
    await reset(token).expect(400, invalid);
    await login().expect(200);
  });

  it('uses a mocked trusted Google identity and restricts roles to the database value', async () => {
    await google().expect(400);
    await google(Role.ADMIN).expect(400);
    const results = await Promise.all([google(Role.OWNER), google(Role.OWNER)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    const first = results[0];
    expect(first.headers['cache-control']).toBe('no-store');
    expect(first.body.user).toMatchObject({
      fullName: 'Trusted Name',
      email: googleEmail,
      role: 'OWNER',
    });
    expect(Object.keys(first.body.user).sort()).toEqual([
      'email',
      'fullName',
      'id',
      'role',
    ]);
    const records = await prisma.user.findMany({
      where: { googleId: googleSubject },
    });
    expect(records).toHaveLength(1);
    expect(records[0].passwordHash).toBeNull();
    expect(records[0].emailVerifiedAt).toBeInstanceOf(Date);
    const again = await google(Role.SEEKER).expect(200);
    expect(again.body.user).toEqual(first.body.user);
    await google().expect(200);
    const ownerRoute = () =>
      request(app.getHttpServer()).get('/api/test-owner');
    await ownerRoute().expect(401);
    await ownerRoute()
      .set('Authorization', 'Bearer ' + first.body.accessToken)
      .expect(200, { allowed: true });
    await register();
    const seeker = await login().expect(200);
    await ownerRoute()
      .set('Authorization', 'Bearer ' + seeker.body.accessToken)
      .expect(403);
    await forgot(googleEmail).expect(200, generic);
    expect(
      await prisma.authToken.count({
        where: { userId: records[0].id, purpose: 'PASSWORD_RESET' },
      }),
    ).toBe(0);
    await prisma.user.update({
      where: { id: records[0].id },
      data: { status: 'SUSPENDED' },
    });
    await google().expect(401);
  });

  it('preserves a seeker and its sessions across a Google outage and repeated logins', async () => {
    const first = await google(Role.SEEKER).expect(200);
    const id = first.body.user.id as string;
    const sessionCount = () =>
      prisma.userSession.count({ where: { userId: id } });
    verifyGoogle.mockRejectedValueOnce(
      new ServiceUnavailableException('private upstream details'),
    );
    await google(Role.OWNER).expect(503, {
      statusCode: 503,
      message: 'Service unavailable',
    });
    expect(await sessionCount()).toBe(1);

    for (const role of [Role.OWNER, Role.SEEKER]) {
      const repeat = await google(role).expect(200);
      expect(repeat.body.user).toMatchObject({ id, role: Role.SEEKER });
      const profile = await me(repeat.body.accessToken).expect(200);
      expect(profile.body).toMatchObject({
        id,
        role: Role.SEEKER,
        status: 'ACTIVE',
        emailVerifiedAt: expect.any(String),
      });
    }
    await me(first.body.accessToken).expect(200);
    expect(await sessionCount()).toBe(3);
    const accounts = await prisma.user.findMany({
      where: { googleId: googleSubject },
      select: { id: true, role: true },
    });
    expect(accounts).toEqual([{ id, role: Role.SEEKER }]);
  });

  it('rejects automatic linking to an existing password account', async () => {
    const { id } = await register();
    verifiedGoogleEmail = localEmail;
    await google(Role.SEEKER).expect(401);
    const local = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(local.googleId).toBeNull();
    expect(local.role).toBe('SEEKER');
  });

  it('limits each code to five checks and preserves the account password', async () => {
    const { verification } = await register();
    await forgot().expect(200, generic);
    const { token } = await verificationMail(localEmail, verification.id);
    const wrong = token === '000000' ? '000001' : '000000';
    await Promise.all(
      Array.from({ length: 5 }, () => reset(wrong).expect(400, invalid)),
    );
    await reset(token).expect(400, invalid);
    await login().expect(200);
  });
});

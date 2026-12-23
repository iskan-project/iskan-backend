import { Test } from '@nestjs/testing';
import { type INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { randomUUID, randomBytes } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureHttp } from '../src/infrastructure/http/configure-http';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { MailService } from '../src/infrastructure/mail/mail.service';
import { SessionService } from '../src/modules/auth/application/session.service';
import { hashPassword } from '../src/modules/auth/domain/password';
describe('Listing interactions and account management', () => {
  let secondSeeker: string;
  let app: INestApplication<App>, db: PrismaService, mongo: Connection;
  let owner: string,
    other: string,
    seeker: string,
    admin: string,
    listing: string,
    seekerId: string;
  const users: string[] = [];
  const send = jest.fn().mockResolvedValue(false);
  function api(
    token: string,
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
  ) {
    return request(app.getHttpServer())
      [method]('/api/' + path)
      .set('Authorization', 'Bearer ' + token);
  }
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({ send })
      .compile();
    app = moduleRef.createNestApplication();
    const config = app.get(ConfigService);
    for (const key of ['DATABASE_URL', 'MONGODB_URI']) {
      if (
        !['localhost', '127.0.0.1', '[::1]'].includes(
          new URL(config.getOrThrow<string>(key)).hostname,
        )
      )
        throw new Error('Local fixtures only');
    }
    configureHttp(app, true);
    await app.init();
    db = app.get(PrismaService);
    mongo = app.get<Connection>(getConnectionToken());
    const passwordHash = await hashPassword(randomBytes(32));
    async function account(role: 'OWNER' | 'SEEKER' | 'ADMIN') {
      const id = randomUUID();
      await db.user.create({
        data: {
          id,
          fullName: 'Fixture',
          role,
          passwordHash,
          email: id + '@example.com',
          emailVerifiedAt: new Date(),
        },
      });
      users.push(id);
      return (await app.get(SessionService).createSession(id, { passwordHash }))
        .accessToken;
    }
    owner = await account('OWNER');
    other = await account('OWNER');
    seeker = await account('SEEKER');
    seekerId = users[2];
    admin = await account('ADMIN');
    secondSeeker = await account('SEEKER');
    const area = await db.area.findFirstOrThrow();
    listing = (
      await db.listing.create({
        data: {
          title: 'Fixture',
          description: 'Test',
          ownerId: users[0],
          areaId: area.id,
          areaSqm: 50,
          price: 700,
          currency: 'USD',
          listingType: 'RENT',
          propertyType: 'APARTMENT',
          status: 'PUBLISHED',
          detailedAddress: 'private fixture',
        },
      })
    ).id;
  }, 30000);
  afterAll(async () => {
    try {
      if (!users.length) return;
      const where = { seekerId: { in: users } };
      await db.favorite.deleteMany({ where });
      await db.inquiry.deleteMany({ where });
      await db.viewingRequest.deleteMany({ where });
      await db.report.deleteMany({ where });
      await db.listing.deleteMany({ where: { ownerId: { in: users } } });
      await db.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.user.deleteMany({ where: { id: { in: users } } });
      await mongo
        .collection('activity_logs')
        .deleteMany({ actorId: { $in: users } });
    } finally {
      await app?.close();
    }
  });
  it('keeps favorites private and masks unavailable inventory', async () => {
    const path = 'favorites/' + listing;
    await api(owner, 'put', path).expect(403);
    await api(seeker, 'put', path).expect(200);
    await api(seeker, 'put', path).expect(200);
    const result = await api(seeker, 'get', 'favorites').expect(200);
    expect(result.body.total).toBe(1);
    expect(result.text).not.toContain('private fixture');
    await db.listing.update({
      where: { id: listing },
      data: { status: 'HIDDEN' },
    });
    try {
      expect(
        (await api(seeker, 'get', 'favorites')).body.items[0],
      ).toMatchObject({ available: false, listing: null });
    } finally {
      await db.listing.update({
        where: { id: listing },
        data: { status: 'PUBLISHED' },
      });
    }
    await api(seeker, 'delete', path).expect(200);
  });
  it('commits only one reply even when delivery fails', async () => {
    const q = await api(seeker, 'post', 'listings/' + listing + '/inquiries')
      .send({ question: 'Availability?' })
      .expect(201);
    const answer = (token: string) =>
      api(token, 'patch', 'inquiries/' + q.body.id + '/answer').send({
        answer: 'Yes',
      });
    await answer(other).expect(404);
    const replies = await Promise.all([answer(owner), answer(owner)]);
    expect(replies.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      200, 409,
    ]);
    expect((await api(seeker, 'get', 'inquiries')).body.items[0].answer).toBe(
      'Yes',
    );
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: seekerId + '@example.com' }),
    );
  });
  it('discloses the address only during authorized acceptance', async () => {
    const create = (date: number) =>
      api(seeker, 'post', 'listings/' + listing + '/viewings').send({
        scheduledAt: new Date(date).toISOString(),
      });
    await create(0).expect(400);
    const at = Date.now() + 3600000;
    const v = await create(at).expect(201);
    await create(at).expect(409);
    const path = 'viewings/' + v.body.id;
    expect((await api(seeker, 'get', path)).text).not.toContain(
      'private fixture',
    );
    await api(other, 'patch', path + '/accept').expect(404);
    await api(seeker, 'patch', path + '/accept').expect(403);
    await api(owner, 'patch', path + '/accept').expect(200);
    expect((await api(seeker, 'get', path)).body.detailedAddress).toBe(
      'private fixture',
    );
    await api(seeker, 'patch', path + '/cancel').expect(200);
    expect((await api(seeker, 'get', path)).text).not.toContain(
      'private fixture',
    );
    await api(owner, 'patch', path + '/reject').expect(409);
  });
  it('scopes reports and dashboards', async () => {
    const r = await api(seeker, 'post', 'listings/' + listing + '/reports')
      .send({ reason: 'Wrong details' })
      .expect(201);
    await api(owner, 'get', 'admin/reports').expect(403);
    const review = () =>
      api(admin, 'patch', 'admin/reports/' + r.body.id).send({
        status: 'RESOLVED',
      });
    await review().expect(200);
    await review().expect(409);
    expect(
      (await api(owner, 'get', 'owner/dashboard').expect(200)).body.remaining,
    ).toBe(4);
    await api(admin, 'get', 'admin/dashboard').expect(200);
  });
  it('serializes competing acceptances and isolates seekers', async () => {
    const scheduledAt = new Date(Date.now() + 7200000).toISOString();
    const create = (token: string) =>
      api(token, 'post', 'listings/' + listing + '/viewings')
        .send({ scheduledAt })
        .expect(201);
    const first = await create(seeker);
    const second = await create(secondSeeker);
    const paths = [first, second].map((r) => 'viewings/' + r.body.id);
    const attempts = await Promise.all(
      paths.map((path) => api(owner, 'patch', path + '/accept')),
    );
    expect(attempts.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      200, 409,
    ]);
    const winner = attempts.findIndex((r) => r.status === 200);
    await api(
      winner === 0 ? secondSeeker : seeker,
      'get',
      paths[winner],
    ).expect(404);
    await api(owner, 'patch', paths[1 - winner] + '/reject').expect(200);
    await api(owner, 'patch', paths[winner] + '/cancel').expect(200);
  });
  it('validates access, input and private collections', async () => {
    await request(app.getHttpServer()).get('/api/favorites').expect(401);
    await api(seeker, 'post', 'listings/' + listing + '/inquiries')
      .send({ question: '   ' })
      .expect(400);
    await api(seeker, 'post', 'listings/' + listing + '/viewings')
      .send({ scheduledAt: '2031-01-01T10:00:00' })
      .expect(400);
    await api(seeker, 'get', 'inquiries?limit=101').expect(400);
    await api(seeker, 'get', 'viewings').expect(200);
    await api(owner, 'get', 'inquiries').expect(200);
    await api(admin, 'get', 'admin/reports').expect(200);
    await api(admin, 'patch', 'admin/users/' + users[3] + '/status')
      .send({ status: 'SUSPENDED' })
      .expect(409);
  });
  it('revokes suspended sessions permanently', async () => {
    const path = 'admin/users/' + users[1] + '/status';
    await api(admin, 'patch', path).send({ status: 'SUSPENDED' }).expect(200);
    await api(admin, 'patch', path).send({ status: 'ACTIVE' }).expect(200);
    await api(other, 'get', 'owner/dashboard').expect(401);
    expect((await api(admin, 'get', 'admin/users')).text).not.toContain(
      'passwordHash',
    );
  });
});

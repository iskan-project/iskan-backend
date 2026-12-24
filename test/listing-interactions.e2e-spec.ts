import { NotificationsService } from '../src/modules/notifications/application/notifications.service';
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
      await mongo
        .collection<{ _id: string }>('user_history')
        .deleteMany({ _id: { $in: users } });
      await mongo
        .collection('notifications')
        .deleteMany({ recipientId: { $in: users } });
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
  it('keeps one notification per event and recipient even after deletion', async () => {
    const inbox = app.get(NotificationsService);
    const notify = (event: string) =>
      inbox.notify(seekerId, event, 'LISTING_PUBLISHED', listing);
    await Promise.all([notify('first'), notify('first')]);
    await notify('second');
    const count = () => api(seeker, 'get', 'notifications/unread-count');
    await count().expect(200, { count: 2 });
    const page = await api(seeker, 'get', 'notifications?limit=1').expect(200);
    expect(page.body).toMatchObject({ total: 2, totalPages: 2 });
    expect(page.text).not.toContain(seekerId);
    const item = 'notifications/' + page.body.items[0].id;
    await api(secondSeeker, 'delete', item).expect(404);
    await api(secondSeeker, 'patch', item + '/read').expect(404);
    await api(seeker, 'patch', item + '/read').expect(200, { updated: 1 });
    await api(seeker, 'patch', item + '/read').expect(200, { updated: 0 });
    await count().expect(200, { count: 1 });
    await api(seeker, 'patch', 'notifications/read-all').expect(200, {
      updated: 1,
    });
    await count().expect(200, { count: 0 });
    await api(seeker, 'delete', item).expect(204);
    await notify('first');
    await notify('second');
    expect((await api(seeker, 'get', 'notifications')).body.total).toBe(1);
  });

  it('normalizes confirmed searches, distinguishes currencies and isolates history', async () => {
    const path = 'search/history';
    await request(app.getHttpServer())
      .get('/api/' + path)
      .expect(401);
    await api(seeker, 'post', path).send({}).expect(400);
    await api(seeker, 'post', path).send({ minPrice: 10 }).expect(400);
    const initial = await api(seeker, 'post', path)
      .send({ q: '  Gaza   City ', currency: 'USD' })
      .expect(201);
    const filters = { currency: 'USD', q: 'Gaza City' };
    const repeated = await api(seeker, 'post', path).send(filters).expect(201);
    expect(repeated.body.id).toBe(initial.body.id);
    await api(seeker, 'post', path)
      .send({ ...filters, currency: 'ILS' })
      .expect(201);
    await api(secondSeeker, 'post', path).send(filters).expect(201);
    expect((await api(seeker, 'get', path)).body).toMatchObject([
      { filters: { currency: 'ILS' } },
      { filters },
    ]);
    const entry = path + '/' + repeated.body.id;
    await api(secondSeeker, 'delete', entry).expect(404);
    await api(seeker, 'delete', entry).expect(204);
    expect((await api(seeker, 'get', path)).body).toHaveLength(1);
    await api(seeker, 'delete', path).expect(204);
    await api(seeker, 'get', path).expect(200, []);
    expect((await api(secondSeeker, 'get', path)).body).toHaveLength(1);
    await api(secondSeeker, 'delete', path).expect(204);
  });

  it('keeps only the latest twenty searches and treats Mongo expressions as text', async () => {
    const path = 'search/history';
    for (let n = 0; n < 21; n++) {
      await api(seeker, 'post', path)
        .send({ q: '$area' + n })
        .expect(201);
    }
    const rows = await api(seeker, 'get', path).expect(200);
    expect(rows.body).toHaveLength(20);
    expect(rows.body[0].filters.q).toBe('$area20');
    expect(rows.body[19].filters.q).toBe('$area1');
    await api(seeker, 'delete', path).expect(204);
  });

  it('orders available favorites, personalizes results and removes hidden cards from history', async () => {
    const first = await db.listing.findUniqueOrThrow({
      where: { id: listing },
    });
    const second = await db.listing.create({
      data: {
        title: 'Another Fixture',
        ownerId: first.ownerId,
        areaId: first.areaId,
        areaSqm: 80,
        price: 900,
        currency: 'USD',
        description: 'Another',
        propertyType: 'APARTMENT',
        listingType: 'SALE',
        status: 'PUBLISHED',
        detailedAddress: 'private fixture',
        createdAt: new Date(first.createdAt.getTime() + 1000),
      },
    });
    const history = 'history/views';
    const visit = (listingId: string) =>
      api(seeker, 'post', history).send({ listingId });
    const recommended = 'listings/recommended?limit=2';
    try {
      expect(
        (await api(seeker, 'get', recommended).expect(200)).body[0].id,
      ).toBe(second.id);
      await api(seeker, 'post', 'search/history')
        .send({
          areaId: first.areaId,
          listingType: 'RENT',
          propertyType: 'APARTMENT',
        })
        .expect(201);
      expect(
        (await api(seeker, 'get', recommended).expect(200)).body,
      ).toMatchObject([{ id: listing }, { id: second.id }]);
      for (const id of [listing, second.id]) {
        await api(seeker, 'put', 'favorites/' + id).expect(200);
        await visit(id).expect(201);
      }
      await visit(listing).expect(201);
      await api(secondSeeker, 'post', history)
        .send({ listingId: listing })
        .expect(201);
      const views = await api(seeker, 'get', history).expect(200);
      expect(views.body).toMatchObject([
        { listingId: listing },
        { listingId: second.id },
      ]);
      expect(views.text).not.toContain('private fixture');
      await api(seeker, 'get', 'favorites?sort=PRICE_ASC').expect(400);
      const saved = (order: string) =>
        api(
          seeker,
          'get',
          'favorites?q=Fixture&currency=USD&sort=PRICE_' + order,
        );
      expect((await saved('ASC').expect(200)).body).toMatchObject({
        total: 2,
        items: [{ listingId: listing }, { listingId: second.id }],
      });
      expect((await saved('DESC').expect(200)).body.items[0].listingId).toBe(
        second.id,
      );
      await db.listing.update({
        where: { id: second.id },
        data: { status: 'HIDDEN' },
      });
      await visit(second.id).expect(404);
      expect((await api(seeker, 'get', history)).body).toMatchObject([
        { listingId: listing },
      ]);
      expect((await saved('DESC')).body.total).toBe(1);
      expect((await api(seeker, 'get', recommended)).text).not.toContain(
        second.id,
      );
      await api(seeker, 'delete', history).expect(204);
      await api(seeker, 'get', history).expect(200, []);
      expect((await api(secondSeeker, 'get', history)).body).toHaveLength(1);
    } finally {
      await api(seeker, 'delete', 'search/history');
      await api(secondSeeker, 'delete', history);
      await db.favorite.deleteMany({ where: { seekerId } });
      await db.listing.delete({ where: { id: second.id } });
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
    expect(
      (await api(seeker, 'get', 'notifications')).body.items,
    ).toContainEqual(
      expect.objectContaining({
        action: 'INQUIRY_ANSWERED',
        targetId: q.body.id,
      }),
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
    const alerts = await api(seeker, 'get', 'notifications').expect(200);
    expect(alerts.body.items).toContainEqual(
      expect.objectContaining({
        action: 'VIEWING_ACCEPTED',
        targetId: v.body.id,
      }),
    );
    expect(alerts.text).not.toContain('private fixture');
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

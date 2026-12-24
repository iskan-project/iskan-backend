import { getConnectionToken } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { AuditService } from '../src/modules/audit/application/audit.service';
import { AuditRepository } from '../src/modules/audit/application/audit.repository';
import {
  ServiceUnavailableException,
  type INestApplication,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import type { Environment } from '../src/config/environment';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { configureHttp } from '../src/infrastructure/http/configure-http';
import { Role, type ListingStatus } from '../src/generated/prisma/client';
import { SessionService } from '../src/modules/auth/application/session.service';
import { hashPassword } from '../src/modules/auth/domain/password';
import { ImageStorage } from '../src/modules/listings/application/image-storage';

describe('Listings, images, review and public search', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let areaId: string;
  let governorateId: string;
  const users: string[] = [];
  let ownerId: string;
  let ownerToken: string;
  let otherToken: string;
  let seekerToken: string;
  let adminId: string;
  let mongo: Connection;
  let adminToken: string;
  let unverifiedToken: string;
  let title: string;

  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFv0AAAAASUVORK5CYII=',
    'base64',
  );
  const upload = jest.fn(
    async (_buffer: Buffer, _mime: string, publicId: string) => ({
      publicId,
      url:
        'https://res.cloudinary.com/fixture/image/upload/' + publicId + '.png',
    }),
  );
  const destroy = jest
    .fn<Promise<void>, [string]>()
    .mockResolvedValue(undefined);

  const owner = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path = '',
    token = ownerToken,
  ) =>
    request(app.getHttpServer())
      [method]('/api/owner/listings' + path)
      .set('Authorization', 'Bearer ' + token);
  const admin = (method: 'get' | 'post', path: string, token = adminToken) =>
    request(app.getHttpServer())
      [method]('/api/admin/listings' + path)
      .set('Authorization', 'Bearer ' + token);
  const publicGet = (path = '') =>
    request(app.getHttpServer()).get('/api/listings' + path);

  const draftData = () => ({
    title,
    description: 'An apartment test fixture',
    propertyType: 'APARTMENT' as const,
    listingType: 'SALE' as const,
    price: 1500,
    currency: 'ILS' as const,
    areaSqm: 100,
    rooms: 3,
    bathrooms: 2,
    floor: 0,
    condition: 'NEW' as const,
    detailedAddress: 'Private address test fixture',
    areaId,
  });

  async function draft() {
    const result = await owner('post').send(draftData()).expect(201);
    return (result.body as { id: string }).id;
  }

  async function fixture(
    status: ListingStatus,
    count: number,
    overrides: {
      listingType?: 'SALE' | 'RENT';
      price?: number;
      currency?: 'USD' | 'ILS';
      areaSqm?: number;
      rooms?: number | null;
      bathrooms?: number | null;
      areaId?: string;
      propertyType?: 'LAND';
    } = {},
  ) {
    const result = await prisma.listing.create({
      data: { ...draftData(), ...overrides, ownerId, status },
    });
    if (count)
      await prisma.propertyImage.createMany({
        data: Array.from({ length: count }, (_, i) => ({
          listingId: result.id,
          position: i + 1,
          publicId: 'fixture/' + randomUUID(),
          url:
            'https://res.cloudinary.com/fixture/image/upload/' +
            randomUUID() +
            '.png',
        })),
      });
    return result.id;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ImageStorage)
      .useValue({ upload, destroy })
      .compile();
    app = moduleRef.createNestApplication();
    configureHttp(app, true);
    await app.init();
    const config = app.get<ConfigService<Environment, true>>(ConfigService);
    const host = new URL(config.get('DATABASE_URL', { infer: true })).hostname;
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host))
      throw new Error(
        'Listing integration fixtures require a local SQL database',
      );
    const mongoHost = new URL(config.get('MONGODB_URI', { infer: true }))
      .hostname;
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(mongoHost))
      throw new Error('Audit fixtures require local MongoDB');
    mongo = app.get<Connection>(getConnectionToken());
    prisma = app.get(PrismaService);
    const area = await prisma.area.findFirstOrThrow();
    areaId = area.id;
    governorateId = area.governorateId;
    const passwordHash = await hashPassword(randomBytes(32));
    async function account(role: Role) {
      const id = randomUUID();
      await prisma.user.create({
        data: {
          id,
          fullName: 'E2E listing fixture',
          email: 'e2e-' + id + '@example.com',
          role,
          passwordHash,
          emailVerifiedAt: new Date(),
        },
      });
      users.push(id);
      const session = await app
        .get(SessionService)
        .createSession(id, { passwordHash });
      return { id, token: session.accessToken };
    }
    const main = await account(Role.OWNER);
    ownerId = main.id;
    ownerToken = main.token;
    otherToken = (await account(Role.OWNER)).token;
    seekerToken = (await account(Role.SEEKER)).token;
    const reviewer = await account(Role.ADMIN);
    adminToken = reviewer.token;
    adminId = reviewer.id;
    const pending = await account(Role.OWNER);
    unverifiedToken = pending.token;
    await prisma.user.update({
      where: { id: pending.id },
      data: { emailVerifiedAt: null },
    });
  }, 20000);

  beforeEach(() => {
    title = 'Listing-' + randomUUID();
    upload.mockClear();
    destroy.mockClear();
  });

  afterEach(async () => {
    if (!prisma || !users.length) return;
    jest.restoreAllMocks();
    if (adminId) {
      await mongo
        .collection('notifications')
        .deleteMany({ recipientId: { $in: users } });
      await mongo.collection('audit_logs').deleteMany({ adminId });
      await prisma.auditOutbox.deleteMany({ where: { adminId } });
    }
    await prisma.propertyImage.deleteMany({
      where: { listing: { ownerId: { in: users } } },
    });
    await prisma.listing.deleteMany({ where: { ownerId: { in: users } } });
  });

  afterAll(async () => {
    if (prisma && users.length) {
      await prisma.userSession.deleteMany({ where: { userId: { in: users } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    }
    await app?.close();
  });

  it('updates only the current account name and rejects extra fields', async () => {
    const profile = (method: 'get' | 'patch', token = seekerToken) =>
      request(app.getHttpServer())
        [method]('/api/auth/me')
        .set('Authorization', 'Bearer ' + token);
    await profile('patch').send({ fullName: '    ' }).expect(400);
    for (const field of ['email', 'role', 'status', 'id', 'avatarUrl']) {
      await profile('patch')
        .send({ fullName: 'Test name', [field]: 'ADMIN' })
        .expect(400);
    }
    await profile('patch').send({ fullName: '  أحمد   علي  ' }).expect(200);
    expect((await profile('get')).body).toMatchObject({
      fullName: 'أحمد علي',
      role: 'SEEKER',
    });
    expect((await profile('get', ownerToken)).body.fullName).toBe(
      'E2E listing fixture',
    );
  });

  it('replaces the avatar only after saving and keeps storage identifiers private', async () => {
    const path = '/api/auth/me/avatar';
    const avatar = (buffer = png) =>
      request(app.getHttpServer())
        .post(path)
        .set('Authorization', 'Bearer ' + ownerToken)
        .attach('file', buffer, {
          filename: 'photo.png',
          contentType: 'image/png',
        });
    await avatar(Buffer.from('invalid file content')).expect(400);
    await avatar(Buffer.alloc(5 * 1024 * 1024 + 1)).expect(413);
    expect(upload).not.toHaveBeenCalled();
    const first = await avatar().expect(200);
    expect(first.body).not.toHaveProperty('avatarPublicId');
    const oldId = upload.mock.calls[0][2];
    upload.mockRejectedValueOnce(new ServiceUnavailableException());
    await avatar().expect(503);
    expect(destroy).toHaveBeenCalledWith(upload.mock.calls[1][2]);
    expect(destroy).not.toHaveBeenCalledWith(oldId);
    const profile = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', 'Bearer ' + ownerToken)
      .expect(200);
    expect(profile.body.avatarUrl).toBe(first.body.avatarUrl);
    const next = await avatar().expect(200);
    expect(next.body.avatarUrl).not.toBe(first.body.avatarUrl);
    expect(destroy).toHaveBeenCalledWith(oldId);
    const deleted = await request(app.getHttpServer())
      .delete(path)
      .set('Authorization', 'Bearer ' + ownerToken)
      .expect(200);
    expect(deleted.body.avatarUrl).toBeNull();
    expect(destroy).toHaveBeenCalledWith(upload.mock.calls[2][2]);
  });

  it('filters rooms and bathrooms before counting and paging', async () => {
    const match = await fixture('PUBLISHED', 0);
    await fixture('PUBLISHED', 0, { rooms: 2 });
    await fixture('PUBLISHED', 0, { bathrooms: 1 });
    await fixture('PUBLISHED', 0, {
      propertyType: 'LAND',
      rooms: null,
      bathrooms: null,
    });
    const page = await publicGet(
      '?q=' + title + '&minRooms=3&minBathrooms=2&limit=1',
    ).expect(200);
    expect(page.body).toMatchObject({
      total: 1,
      totalPages: 1,
      items: [{ id: match }],
    });
    for (const query of ['minRooms=1.5', 'minBathrooms=-1', 'minRooms=0']) {
      await publicGet('?' + query).expect(400);
    }
  });

  it('returns Arabic and English suggestions without hidden titles', async () => {
    const visible = await fixture('PUBLISHED', 0);
    await fixture('HIDDEN', 0);
    const find = (q: string) =>
      request(app.getHttpServer()).get('/api/search/suggestions').query({ q });
    await find('غ').expect(400);
    for (const q of ['غزة', 'Gaza']) {
      const result = await find(q).expect(200);
      expect(result.body).toContainEqual(
        expect.objectContaining({ type: 'AREA', name: q }),
      );
    }
    await find(title).expect(200, [
      { id: visible, name: title, type: 'LISTING' },
    ]);
  });

  it('counts public listings at area centers and keeps unmapped listings searchable', async () => {
    const mapped = await prisma.area.findFirstOrThrow({
      where: { nameEn: 'Gaza' },
    });
    const unknown = await prisma.area.findFirstOrThrow({
      where: { latitude: null, longitude: null },
    });
    const sale = await fixture('PUBLISHED', 0, { areaId: mapped.id });
    await fixture('PUBLISHED', 0, { areaId: mapped.id, listingType: 'RENT' });
    await fixture('HIDDEN', 0, { areaId: mapped.id });
    const other = await fixture('PUBLISHED', 0, { areaId: unknown.id });
    const bounds = '/map?west=34.2&east=34.6&south=31.2&north=31.6';
    await publicGet('/map?west=35&east=34&south=31&north=32').expect(400);
    await publicGet('/map?west=34&east=35&south=32&north=31').expect(400);
    for (const type of ['SALE', 'RENT']) {
      const result = await publicGet(bounds + '&listingType=' + type).expect(
        200,
      );
      expect(result.body).toContainEqual(
        expect.objectContaining({
          areaId: mapped.id,
          count: 1,
          latitude: mapped.latitude,
          longitude: mapped.longitude,
        }),
      );
      expect(result.text).not.toContain(unknown.id);
      expect(result.text).not.toContain(sale);
      expect(result.text).not.toContain('detailedAddress');
    }
    expect((await publicGet('?q=' + title)).body.items).toContainEqual(
      expect.objectContaining({ id: other }),
    );
  });
  it('scopes the owner index by account and status and excludes deleted listings', async () => {
    const id = await draft();
    await fixture('PUBLISHED', 5);
    const page = await owner('get', '?status=DRAFT&limit=1').expect(200);
    expect(page.body).toMatchObject({
      total: 1,
      items: [{ id, status: 'DRAFT' }],
    });
    const other = await owner('get', '', otherToken).expect(200);
    expect(other.body).toMatchObject({ total: 0, items: [] });
    await owner('delete', '/' + id).expect(204);
    const remaining = await owner('get', '?status=DRAFT').expect(200);
    expect(remaining.body).toMatchObject({ total: 0, items: [] });
  });

  it('validates owner filters, public identifiers and empty pages', async () => {
    await owner('get', '?status=UNKNOWN').expect(400);
    await owner('get', '?limit=0').expect(400);
    await publicGet('/invalid-id').expect(400);
    await publicGet('/' + randomUUID()).expect(404);
    await fixture('PUBLISHED', 5);
    const page = await publicGet('?q=' + title + '&page=2&limit=1').expect(200);
    expect(page.body).toMatchObject({
      items: [],
      page: 2,
      total: 1,
      totalPages: 1,
    });
  });

  it('completes a rental exactly once and removes it from public results', async () => {
    const id = await fixture('PUBLISHED', 5, { listingType: 'RENT' });
    await publicGet('/' + id).expect(200);
    await owner('post', '/' + id + '/sold').expect(409);
    const result = await owner('post', '/' + id + '/rented').expect(200);
    expect(result.body).toMatchObject({ id, status: 'RENTED' });
    await publicGet('/' + id).expect(404);
    await owner('post', '/' + id + '/rented').expect(409);
    await owner('post', '/' + id + '/close').expect(409);
    const page = await owner('get', '?status=RENTED').expect(200);
    expect(page.body).toMatchObject({ total: 1, items: [{ id }] });
  });

  it('keeps a sale public after an invalid rental transition until closed', async () => {
    const id = await fixture('PUBLISHED', 5);
    await owner('post', '/' + id + '/rented').expect(409);
    await publicGet('/' + id).expect(200);
    await owner('post', '/' + id + '/close').expect(200);
    await owner('post', '/' + id + '/sold').expect(409);
    await publicGet('/' + id).expect(404);
    const result = await owner('get', '/' + id).expect(200);
    expect(result.body).toMatchObject({ id, status: 'CLOSED' });
  });

  it('keeps drafts unchanged when moderation or completion is premature', async () => {
    const id = await draft();
    await admin('post', '/' + id + '/approve').expect(409);
    await admin('post', '/' + id + '/hide').expect(409);
    await owner('post', '/' + id + '/sold').expect(409);
    const result = await owner('get', '/' + id).expect(200);
    expect(result.body).toMatchObject({ id, status: 'DRAFT' });
  });

  it('requires verified OWNER and forbids cross-owner access', async () => {
    await request(app.getHttpServer())
      .post('/api/owner/listings')
      .send(draftData())
      .expect(401);
    await owner('post', '', seekerToken).send(draftData()).expect(403);
    await owner('post', '', unverifiedToken).send(draftData()).expect(401);
    const id = await draft();
    await owner('get', '/' + id, otherToken).expect(404);
    await owner('patch', '/' + id, otherToken)
      .send({ title: 'Unauthorized' })
      .expect(404);
    await owner('post', '/' + id + '/images', otherToken)
      .attach('file', png, { filename: 'a.png', contentType: 'image/png' })
      .expect(404);
    expect(upload).not.toHaveBeenCalled();
    await admin('post', '/' + id + '/approve', ownerToken).expect(403);
  });

  it('creates drafts, validates data and excludes drafts from public responses', async () => {
    await owner('post')
      .send({ ...draftData(), price: 0 })
      .expect(400);
    await owner('post')
      .send({ ...draftData(), propertyType: 'LAND' })
      .expect(400);
    await owner('post')
      .send({ ...draftData(), areaId: randomUUID() })
      .expect(400);
    await owner('post')
      .send({ ...draftData(), status: 'PUBLISHED' })
      .expect(400);
    const id = await draft();
    const result = await owner('get', '/' + id).expect(200);
    expect(result.body).toMatchObject({
      status: 'DRAFT',
      detailedAddress: draftData().detailedAddress,
    });
    await owner('patch', '/' + id)
      .send({ title: null })
      .expect(400);
    await publicGet('/' + id).expect(404);
    await publicGet('?q=' + title).expect(200, {
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
    await owner('post', '/' + id + '/submit').expect(400);
  });

  it('uploads images, handles provider failure, changes cover and enforces count', async () => {
    const id = await draft();
    await owner('post', '/' + id + '/images')
      .attach('file', Buffer.from('fake image bytes'), {
        filename: 'a.png',
        contentType: 'image/png',
      })
      .expect(400);
    expect(upload).not.toHaveBeenCalled();
    upload.mockRejectedValueOnce(
      new ServiceUnavailableException('Fixture provider failure'),
    );
    await owner('post', '/' + id + '/images')
      .attach('file', png, { filename: 'a.png', contentType: 'image/png' })
      .expect(503);
    expect(await prisma.propertyImage.count({ where: { listingId: id } })).toBe(
      0,
    );
    const images: string[] = [];
    for (let i = 0; i < 5; i++) {
      const response = await owner('post', '/' + id + '/images')
        .attach('file', png, { filename: 'a.png', contentType: 'image/png' })
        .expect(201);
      images.push((response.body as { id: string }).id);
    }
    const main = images[4];
    const result = await owner(
      'patch',
      '/' + id + '/images/' + main + '/main',
    ).expect(200);
    expect(result.body).toMatchObject({
      images: [
        { id: main },
        ...Array.from({ length: 4 }, () => expect.any(Object)),
      ],
    });
    await owner('delete', '/' + id + '/images/' + images[0]).expect(204);
    expect(destroy).toHaveBeenCalled();
    await owner('post', '/' + id + '/submit').expect(400);
    const full = await fixture('DRAFT', 15);
    await owner('post', '/' + full + '/images')
      .attach('file', png, { filename: 'a.png', contentType: 'image/png' })
      .expect(409);
  });

  it('implements rejection, resubmission, publication, re-review and soft deletion', async () => {
    const id = await fixture('DRAFT', 5);
    await owner('post', '/' + id + '/submit').expect(200);
    const pending = await admin('get', '/pending').expect(200);
    expect(pending.body).toMatchObject({
      items: expect.arrayContaining([expect.objectContaining({ id })]),
    });
    await publicGet('/' + id).expect(404);
    await admin('post', '/' + id + '/reject')
      .send({ reason: 'Improve description' })
      .expect(200);
    const rejected = await owner('get', '/' + id).expect(200);
    expect(rejected.body).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'Improve description',
    });
    await owner('patch', '/' + id)
      .send({ description: 'Improved description' })
      .expect(200);
    await owner('post', '/' + id + '/submit').expect(200);
    await admin('post', '/' + id + '/approve').expect(200);
    const inbox = await request(app.getHttpServer())
      .get('/api/notifications')
      .set('Authorization', 'Bearer ' + ownerToken)
      .expect(200);
    expect(inbox.body.items).toContainEqual(
      expect.objectContaining({ action: 'LISTING_PUBLISHED', targetId: id }),
    );
    const detail = await publicGet('/' + id).expect(200);
    expect(detail.body).toMatchObject({
      status: 'PUBLISHED',
      images: expect.any(Array),
      area: { governorateId },
    });
    expect(detail.body).not.toHaveProperty('detailedAddress');
    expect(detail.body).not.toHaveProperty('ownerId');
    expect(detail.body).not.toHaveProperty('rejectionReason');
    await owner('patch', '/' + id)
      .send({ title: title + ' revised' })
      .expect(200);
    await publicGet('/' + id).expect(404);
    expect(
      await prisma.listing.findUnique({
        where: { id },
        select: { status: true },
      }),
    ).toEqual({ status: 'PENDING_REVIEW' });
    await owner('delete', '/' + id).expect(204);
    expect(
      await prisma.listing.findUnique({
        where: { id },
        select: { deletedAt: true },
      }),
    ).toMatchObject({ deletedAt: expect.any(Date) });
    await owner('get', '/' + id).expect(404);
    await admin('post', '/' + id + '/approve').expect(404);
  });

  it('enforces the five-active limit under simultaneous submission', async () => {
    for (let i = 0; i < 4; i++) await fixture('PENDING_REVIEW', 5);
    const ids = [await fixture('DRAFT', 5), await fixture('DRAFT', 5)];
    const results = await Promise.all(
      ids.map((id) => owner('post', '/' + id + '/submit')),
    );
    expect(
      results.map((result) => result.status).sort((a, b) => a - b),
    ).toEqual([200, 409]);
    expect(
      await prisma.listing.count({
        where: { ownerId, status: 'PENDING_REVIEW' },
      }),
    ).toBe(5);
    const accepted = ids[results.findIndex((result) => result.status === 200)];
    const refused = ids[results.findIndex((result) => result.status === 409)];
    await owner('post', '/' + accepted + '/close').expect(200);
    await owner('post', '/' + refused + '/submit').expect(200);
  });

  it('bulk approval checks eligibility independently and supports admin hiding', async () => {
    const eligible = await fixture('PENDING_REVIEW', 5);
    const invalid = await fixture('PENDING_REVIEW', 4);
    const result = await admin('post', '/bulk-approve')
      .send({ ids: [eligible, invalid] })
      .expect(200);
    expect(result.body).toMatchObject({
      results: [
        { id: eligible, approved: true },
        { id: invalid, approved: false },
      ],
    });
    await publicGet('/' + eligible).expect(200);
    await publicGet('/' + invalid).expect(404);
    await admin('post', '/' + eligible + '/hide').expect(200);
    const rows = await mongo
      .collection('audit_logs')
      .find({ adminId })
      .toArray();
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          listingId: eligible,
          action: 'BULK_APPROVE',
          previousStatus: 'PENDING_REVIEW',
          newStatus: 'PUBLISHED',
          reason: null,
        }),
        expect.objectContaining({
          listingId: eligible,
          action: 'HIDE',
          previousStatus: 'PUBLISHED',
          newStatus: 'HIDDEN',
        }),
      ]),
    );
    await publicGet('/' + eligible).expect(404);
  });

  it('filters location, currency, type, price and area with pagination and no private fields', async () => {
    const first = await fixture('PUBLISHED', 5, { price: 1000 });
    const second = await fixture('PUBLISHED', 5, { price: 2000 });
    await fixture('PUBLISHED', 5, { price: 1700, currency: 'USD' });
    await fixture('DRAFT', 5, { price: 1100 });
    const query =
      '?q=' +
      title +
      '&governorateId=' +
      governorateId +
      '&areaId=' +
      areaId +
      '&currency=ILS&minPrice=900&maxPrice=2100&propertyType=APARTMENT&listingType=SALE&minArea=90&maxArea=110&sort=PRICE_ASC&limit=1';
    const a = await publicGet(query).expect(200);
    expect(a.body).toMatchObject({
      total: 2,
      page: 1,
      totalPages: 2,
      items: [{ id: first }],
    });
    const b = await publicGet(query + '&page=2').expect(200);
    expect(b.body).toMatchObject({ items: [{ id: second }] });
    expect(JSON.stringify(a.body)).not.toContain('detailedAddress');
    expect(JSON.stringify(a.body)).not.toContain('ownerId');
    await publicGet('?minPrice=10').expect(400);
    await publicGet('?currency=ILS&minPrice=100&maxPrice=20').expect(400);
    await publicGet('?minArea=100&maxArea=10').expect(400);
    await publicGet('?page=0').expect(400);
    await owner('post', '/' + first + '/sold').expect(200);
    await publicGet('/' + first).expect(404);
  });

  it('protects the minimum photo count and returns published image edits to review', async () => {
    const id = await fixture('PUBLISHED', 5);
    const images = await prisma.propertyImage.findMany({
      where: { listingId: id },
      orderBy: { position: 'asc' },
    });
    await owner('delete', '/' + id + '/images/' + images[0].id).expect(409);
    await publicGet('/' + id).expect(200);
    await owner('patch', '/' + id + '/images/' + images[1].id + '/main').expect(
      200,
    );
    await publicGet('/' + id).expect(404);
    const result = await owner('get', '/' + id).expect(200);
    expect(result.body).toMatchObject({
      status: 'PENDING_REVIEW',
      images: [
        { id: images[1].id },
        ...Array.from({ length: 4 }, () => expect.any(Object)),
      ],
    });
  });

  it('audits exactly one successful concurrent approval and ignores unauthorized attempts', async () => {
    const id = await fixture('PENDING_REVIEW', 5);
    const path = '/' + id + '/approve';
    await admin('post', path, ownerToken).expect(403);
    const responses = await Promise.all([
      admin('post', path),
      admin('post', path),
    ]);
    expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      200, 409,
    ]);
    const logs = await mongo
      .collection('audit_logs')
      .find({ listingId: id })
      .toArray();
    expect(logs).toEqual([
      {
        _id: expect.any(String),
        adminId,
        listingId: id,
        action: 'APPROVE',
        previousStatus: 'PENDING_REVIEW',
        newStatus: 'PUBLISHED',
        reason: null,
        createdAt: expect.any(Date),
      },
    ]);
  });

  it('replays a committed rejection after a lost Mongo acknowledgement without duplicates', async () => {
    const id = await fixture('PENDING_REVIEW', 5);
    const repo = app.get(AuditRepository);
    const append = repo.append.bind(repo);
    jest.spyOn(repo, 'append').mockImplementationOnce(async (event) => {
      await append(event);
      throw new Error('Acknowledgement lost');
    });
    await admin('post', '/' + id + '/reject')
      .send({ reason: 'Improve photos' })
      .expect(200);
    const queued = await prisma.auditOutbox.findFirstOrThrow({
      where: { adminId, listingId: id },
    });
    const service = app.get(AuditService);
    await service.deliver(queued);
    expect(await prisma.auditOutbox.count({ where: { id: queued.id } })).toBe(
      0,
    );
    expect(
      await mongo.collection('audit_logs').find({ listingId: id }).toArray(),
    ).toEqual([
      {
        _id: queued.id,
        adminId,
        listingId: id,
        action: 'REJECT',
        reason: 'Improve photos',
        previousStatus: 'PENDING_REVIEW',
        newStatus: 'REJECTED',
        createdAt: queued.createdAt,
      },
    ]);
  });

  it('rolls back a decision when the SQL event cannot be staged', async () => {
    const id = await fixture('PENDING_REVIEW', 5);
    jest.spyOn(app.get(AuditService), 'stage').mockImplementationOnce(() => {
      throw new ServiceUnavailableException();
    });
    await admin('post', '/' + id + '/approve').expect(503);
    expect(
      await prisma.listing.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ status: 'PENDING_REVIEW' });
    expect(
      await mongo.collection('audit_logs').countDocuments({ listingId: id }),
    ).toBe(0);
  });
});

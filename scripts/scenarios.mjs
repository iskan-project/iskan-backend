// Runs only in the disposable GitHub Actions compose project after smoke.
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { PrismaService } from '../dist/infrastructure/database/prisma.service.js';
import { ConfigService } from '@nestjs/config';
import { hashPassword } from '../dist/modules/auth/domain/password.js';
import { createConnection } from 'mongoose';
process.loadEnvFile();
const env = process.env;
function check(value, label) {
  if (!value) throw new Error('Scenario failed: ' + label);
}
check(
  env.GITHUB_ACTIONS === 'true' &&
    /^iskan_ci_\d+_\d+$/.test(env.COMPOSE_PROJECT_NAME) &&
    [env.MONGODB_URI, env.DATABASE_URL].every(
      (url) => new URL(url).hostname === '127.0.0.1',
    ) &&
    env.SMTP_HOST === '127.0.0.1' &&
    env.SMTP_PORT === '1025' &&
    (env.MAIL_PROVIDER || 'smtp') === 'smtp' &&
    !env.SMOKE_BASE_URL,
  'local CI only',
);
const db = new PrismaService(new ConfigService(env));
const mongo = await createConnection(env.MONGODB_URI).asPromise();
const routes = new Set();
let calls = 0;
async function call(method, path, user, body, expected = 200) {
  const form = body instanceof FormData;
  const response = await fetch('http://127.0.0.1:3000/api/' + path, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    headers: {
      ...(user ? { Authorization: 'Bearer ' + user.accessToken } : {}),
      ...(body && !form ? { 'Content-Type': 'application/json' } : {}),
    },
    body: form ? body : JSON.stringify(body),
  });
  const route =
    method + ' ' + path.split('?')[0].replace(/[a-f0-9-]{36}/g, ':id');
  check(
    response.status === expected,
    route + ' expected ' + expected + ' got ' + response.status,
  );
  calls++;
  routes.add(route);
  console.log('HTTP', calls, route, response.status);
  return response.status === 204 ? null : response.json();
}
const get = (path, user, status) => call('GET', path, user, undefined, status);
const post = (path, user, body, status) =>
  call('POST', path, user, body, status);
const patch = (path, user, body, status) =>
  call('PATCH', path, user, body, status);
const email = () => randomUUID() + '@example.com';
const password = () => randomBytes(24).toString('hex');
async function mail(to, pattern) {
  for (let n = 0; n < 20; n++) {
    const root = 'http://127.0.0.1:8025/api/v1/';
    const { messages } = await (
      await fetch(root + 'search?query=' + encodeURIComponent('to:' + to))
    ).json();
    for (const m of messages) {
      if (m.To[0]?.Address !== to) continue;
      const msg = await (await fetch(root + 'message/' + m.ID)).json();
      if (pattern.test(msg.Text)) return msg.Text;
    }
    await pause(150);
  }
  throw new Error('Expected Mailpit notification missing: ' + pattern.source);
}
const login = (data, status) => post('auth/login', null, data, status);
async function register(role, full = false) {
  const credentials = { email: email(), password: password() };
  const payload = { ...credentials, fullName: 'Scenario User', role };
  const row = await post('auth/register', null, payload, 201);
  check(
    row.role === role && !row.passwordHash && !row.password,
    'safe registration',
  );
  if (full) {
    await login(credentials, 401);
    await post('auth/register', null, payload, 409);
    await post('auth/resend-verification', null, { email: credentials.email });
  }
  const token = (await mail(credentials.email, /رمز تأكيد البريد الإلكتروني/)).match(
    /\b[0-9]{6}\b/,
  )[0];
  await post('auth/verify-email', null, { email: credentials.email, token });
  if (full) await post('auth/verify-email', null, { email: credentials.email, token }, 400);
  return { ...(await login(credentials)), ...credentials, id: row.id };
}
try {
  await get('health/live');
  await get('health/ready');
  const gov = await get('locations/governorates');
  check(gov.length === 5, 'governorates');
  const [area] = await get('locations/governorates/' + gov[0].id + '/areas');
  const owner = await register('OWNER'),
    seeker = await register('SEEKER', true),
    other = await register('SEEKER'),
    secondOwner = await register('OWNER');
  const credentials = { email: email(), password: password() };
  const adminRow = await db.user.create({
    data: {
      email: credentials.email,
      passwordHash: await hashPassword(credentials.password),
      role: 'ADMIN',
      emailVerifiedAt: new Date(),
      fullName: 'Scenario Admin',
    },
  });
  const admin = await login(credentials);
  check((await get('auth/me', seeker)).id === seeker.id, 'profile');
  await post('auth/google', null, {}, 400);
  const address = 'Private ' + randomUUID();
  const own = 'owner/listings',
    manage = 'admin/listings';
  const payload = {
    title: 'Scenario apartment',
    description: 'An apartment for sale',
    propertyType: 'APARTMENT',
    listingType: 'SALE',
    price: 2300,
    currency: 'USD',
    areaSqm: 90,
    rooms: 3,
    bathrooms: 1,
    floor: 2,
    condition: 'NEW',
    detailedAddress: address,
    areaId: area.id,
  };
  async function draft(type = 'SALE') {
    const { id } = await post(
      own,
      owner,
      { ...payload, listingType: type },
      201,
    );
    return { id, o: own + '/' + id, a: manage + '/' + id, p: 'listings/' + id };
  }
  // No external Cloudinary writes. Seed image metadata for the review lifecycle.
  async function pictures(id) {
    await db.propertyImage.createMany({
      data: Array.from({ length: 5 }, (_, i) => ({
        listingId: id,
        position: i + 1,
        publicId: randomUUID(),
        url: 'https://example.com/image.jpg',
      })),
    });
  }
  const x = await draft();
  await get(x.p, null, 404);
  await get(x.o, secondOwner, 404);
  await post(x.o + '/submit', owner, undefined, 400);
  const form = new FormData();
  form.append('file', new Blob(['invalid'], { type: 'image/png' }), 'bad.png');
  await post(x.o + '/images', owner, form, 400);
  await pictures(x.id);
  const image = (await get(x.o, owner)).images[1];
  await patch(x.o + '/images/' + image.id + '/main', owner);
  await post(x.o + '/submit', owner);
  await call('DELETE', x.o + '/images/' + image.id, owner, undefined, 409);
  await get(manage + '/pending', admin);
  await post(x.a + '/approve', owner, undefined, 403);
  await post(x.a + '/reject', admin, { reason: 'Correct description' });
  check(
    (await get(x.o, owner)).rejectionReason === 'Correct description',
    'rejection',
  );
  await patch(x.o, owner, { description: 'Updated description' });
  await post(x.o + '/submit', owner);
  await post(x.a + '/approve', admin);
  const detail = await get(x.p);
  check(
    !detail.detailedAddress &&
      !detail.ownerId &&
      detail.images[0].id === image.id,
    'public privacy and image order',
  );
  check(
    (await get('listings?areaId=' + area.id + '&currency=USD')).items.some(
      (i) => i.id === x.id,
    ),
    'catalog',
  );
  await get(own, owner);
  const saved = 'favorites/' + x.id;
  await call('PUT', saved, seeker);
  await call('PUT', saved, seeker);
  check((await get('favorites', seeker)).total === 1, 'unique favorite');
  const q = await post(
    x.p + '/inquiries',
    seeker,
    { question: 'Available?' },
    201,
  );
  const reply = 'inquiries/' + q.id + '/answer';
  await patch(reply, secondOwner, { answer: 'No' }, 404);
  await patch(reply, owner, { answer: 'Yes' });
  await patch(reply, owner, { answer: 'Again' }, 409);
  check(
    (await get('inquiries', seeker)).items[0].answer === 'Yes' &&
      (await get('inquiries', other)).total === 0,
    'private answers',
  );
  await mail(seeker.email, /has an answer/);
  const schedule = (user, time, status = 201) =>
    post(
      x.p + '/viewings',
      user,
      { scheduledAt: new Date(time).toISOString() },
      status,
    );
  await schedule(seeker, 0, 400);
  const time = Date.now() + 86400000;
  const v = 'viewings/' + (await schedule(seeker, time)).id;
  const w = 'viewings/' + (await schedule(other, time)).id;
  await schedule(seeker, time, 409);
  check(!('detailedAddress' in (await get(v, seeker))), 'pending privacy');
  await patch(v + '/accept', secondOwner, undefined, 404);
  await patch(v + '/accept', owner);
  await patch(w + '/accept', owner, undefined, 409);
  await patch(w + '/reject', owner);
  check((await get(v, seeker)).detailedAddress === address, 'accepted address');
  await get(v, other, 404);
  await get('viewings', owner);
  await patch(v + '/cancel', seeker);
  check(!('detailedAddress' in (await get(v, seeker))), 'cancelled privacy');
  for (const recipient of [owner.email, seeker.email])
    await mail(recipient, /Viewing status: CANCELLED/);
  const report = await post(
    x.p + '/reports',
    seeker,
    { reason: 'Incorrect details' },
    201,
  );
  await post(x.p + '/reports', seeker, { reason: 'Incorrect details' }, 409);
  await get('admin/reports', seeker, 403);
  await get('admin/reports', admin);
  check(
    (await get('admin/dashboard', admin)).pendingReports >= 1,
    'admin counts',
  );
  await patch('admin/reports/' + report.id, admin, { status: 'RESOLVED' });
  await patch(
    'admin/reports/' + report.id,
    admin,
    { status: 'DISMISSED' },
    409,
  );
  await post(x.a + '/hide', admin);
  check(
    (await get('favorites', seeker)).items[0].listing === null,
    'hidden favorite',
  );
  await call('DELETE', saved, seeker);
  await get(x.p, null, 404);
  const batch = [];
  for (let i = 0; i < 6; i++) {
    const item = await draft(i === 1 ? 'RENT' : 'SALE');
    await pictures(item.id);
    await post(item.o + '/submit', owner, undefined, i === 5 ? 409 : 200);
    batch.push(item);
  }
  check((await get('owner/dashboard', owner)).remaining === 0, 'owner quota');
  await post(manage + '/bulk-approve', admin, {
    ids: batch.slice(0, 5).map((i) => i.id),
  });
  for (const item of batch.slice(0, 5)) await get(item.p);
  await post(batch[0].o + '/sold', owner);
  await post(batch[1].o + '/rented', owner);
  await post(batch[2].o + '/close', owner);
  await patch(batch[3].o, owner, { price: 3000 });
  await get(batch[3].p, null, 404);
  await call('DELETE', batch[5].o, owner, undefined, 204);
  check(
    !!(await db.listing.findUniqueOrThrow({ where: { id: batch[5].id } }))
      .deletedAt,
    'soft deletion',
  );
  await get('admin/users', admin);
  const status = 'admin/users/' + owner.id + '/status';
  await patch(status, admin, { status: 'SUSPENDED' });
  await get('auth/me', owner, 401);
  await get(batch[4].p, null, 404);
  await patch(status, admin, { status: 'ACTIVE' });
  await get('auth/me', owner, 401);
  await get(batch[4].p);
  check(
    (await mongo
      .collection('activity_logs')
      .countDocuments({ actorId: adminRow.id, action: 'USER_SUSPENDED' })) ===
      1,
    'activity',
  );
  check(
    (await mongo
      .collection('audit_logs')
      .countDocuments({ adminId: adminRow.id, listingId: x.id })) >= 3,
    'audit',
  );
  const rotated = await post('auth/refresh', null, {
    refreshToken: other.refreshToken,
  });
  await post('auth/logout', null, { refreshToken: rotated.refreshToken }, 204);
  await get('auth/me', rotated, 401);
  await post('auth/forgot-password', null, { email: seeker.email });
  const reset = (await mail(seeker.email, /رمز استعادة كلمة المرور/)).match(
    /\b[0-9]{6}\b/,
  )[0];
  const newPassword = password();
  await post('auth/reset-password', null, { email: seeker.email, token: reset, newPassword }, 204);
  await post('auth/reset-password', null, { email: seeker.email, token: reset, newPassword }, 400);
  await get('auth/me', seeker, 401);
  await login({ email: seeker.email, password: seeker.password }, 401);
  await login({ email: seeker.email, password: newPassword });
  console.log(
    'Scenario complete',
    calls,
    'HTTP checks',
    routes.size,
    'distinct routes',
  );
} finally {
  await mongo.close();
  await db.$disconnect();
}

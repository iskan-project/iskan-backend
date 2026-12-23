import { setTimeout as wait } from 'node:timers/promises';
import type { ConfigService } from '@nestjs/config';

const base = 'http://127.0.0.1:8025';
type Summary = { ID: string; To: { Address: string }[] };

async function api(path: string, options?: RequestInit) {
  const response = await fetch(base + path, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok)
    throw new Error('Mailpit request failed: ' + response.status);
  return response;
}

export async function requireLocalMailpit(config: ConfigService) {
  if (
    process.env.NODE_ENV !== 'test' ||
    config.get('MAIL_PROVIDER') !== 'smtp' ||
    config.get('SMTP_HOST') !== '127.0.0.1' ||
    config.get('SMTP_PORT') !== 1025 ||
    config.get('SMTP_SECURE') ||
    config.get('SMTP_USER') ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(
      new URL(config.getOrThrow('DATABASE_URL')).hostname,
    )
  ) {
    throw new Error('E2E requires local MySQL and Mailpit on 127.0.0.1:1025');
  }
  await api('/readyz');
}

export async function messages(email: string) {
  const response = await api(
    '/api/v1/search?query=' + encodeURIComponent('to:' + email),
  );
  const result: { messages: Summary[] } = await response.json();
  return result.messages.filter(
    (m) => m.To.length === 1 && m.To[0].Address === email,
  );
}

export async function verificationMail(email: string, ...previousIds: string[]) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const found = (await messages(email)).find((m) => !previousIds.includes(m.ID));
    if (found) {
      const response = await api(
        '/api/v1/message/' + encodeURIComponent(found.ID),
      );
      const message: { Text: string; HTML: string; Subject: string } =
        await response.json();
      const token = message.Text.match(/\b[0-9]{6}\b/)?.[0];
      if (
        !token ||
        !message.Subject.includes('ISKAN') ||
        !message.HTML.includes(token) ||
        !message.Text.includes('تنتهي صلاحية') ||
        !message.HTML.includes('dir="ltr"') ||
        !message.HTML.includes('بتوقيت غزة')
      )
        throw new Error('Invalid verification email');
      return { id: found.ID, token };
    }
    await wait(100);
  }
  throw new Error('No verification email received in Mailpit');
}

export async function removeTestMail(email: string) {
  if (!/^e2e-[a-f0-9-]{36}@example\.com$/.test(email))
    throw new Error('Invalid cleanup scope');
  const ids = (await messages(email)).map((m) => m.ID);
  // Mailpit treats an empty delete request as a purge.
  if (!ids.length) return;
  if (ids.some((id) => !id)) throw new Error('Missing Mailpit ID');
  await api('/api/v1/messages', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ IDs: ids }),
  });
  if ((await messages(email)).length)
    throw new Error('Test message cleanup failed');
}

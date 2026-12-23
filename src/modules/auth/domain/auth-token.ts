import { createHmac, randomInt, randomUUID } from 'node:crypto';
import type { AuthTokenPurpose } from '../../../generated/prisma/client';

export const maxCodeLifetime = 10 * 60 * 1000;

export function codeDigest(
  secret: string,
  purpose: AuthTokenPurpose,
  id: string,
  code: string,
) {
  return createHmac('sha256', Buffer.from(secret, 'hex'))
    .update(['iskan:email-code:v1', purpose, id, code].join(':'))
    .digest('hex');
}

export function createAuthToken(
  secret: string,
  purpose: AuthTokenPurpose,
  ttlMs: number,
  createdAt = new Date(),
) {
  const id = randomUUID();
  const token = String(randomInt(1000000)).padStart(6, '0');
  const tokenHash = codeDigest(secret, purpose, id, token);
  const expiresAt = new Date(
    createdAt.getTime() + Math.min(ttlMs, maxCodeLifetime),
  );
  return {
    token,
    record: { id, purpose, tokenHash, createdAt, expiresAt },
  };
}

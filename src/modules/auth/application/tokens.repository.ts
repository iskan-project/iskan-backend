import type { AuthTokenPurpose } from '../../../generated/prisma/client';
import type { createAuthToken } from '../domain/auth-token';
export type IssueCode = (now: Date) => ReturnType<typeof createAuthToken>;
export type Candidate = { id: string; userId: string };
type Delivery = { email: string; next: ReturnType<IssueCode> } | undefined;
export abstract class TokensRepository {
  abstract current(
    email: string,
    purpose: AuthTokenPurpose,
  ): Promise<{ id: string; expiresAt: Date } | null>;
  abstract resend(
    email: string,
    cooldown: number,
    issue: IssueCode,
  ): Promise<Delivery>;
  abstract verify(hash: string): Promise<void>;
  abstract requestReset(
    email: string,
    cooldown: number,
    issue: IssueCode,
  ): Promise<Delivery>;
  abstract findReset(hash: string): Promise<Candidate | null>;
  abstract reset(
    candidate: Candidate,
    hash: string,
    passwordHash: string,
  ): Promise<string>;
}

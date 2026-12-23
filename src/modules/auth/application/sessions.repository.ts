import type { User } from '../../../generated/prisma/client';
import type { AccountProfile } from './accounts.repository';
export type Identity = { passwordHash: string } | { googleId: string };
export type ActiveSession = { id: string; userId: string; expiresAt: Date };
type LoginAccount = Pick<
  User,
  'id' | 'emailVerifiedAt' | 'status' | 'passwordHash'
>;
type Member = Pick<User, 'id' | 'role' | 'email' | 'fullName'>;
export type NewSession<T> = {
  id: string;
  expiresAt: Date;
  tokenHash: string;
  tokens: T;
};
export abstract class SessionsRepository {
  abstract credentials(email: string): Promise<LoginAccount | null>;
  abstract start<T>(
    id: string,
    identity: Identity,
    issue: () => NewSession<T>,
  ): Promise<{ user: Member; tokens: T } | null>;
  abstract active(tokenHash: string): Promise<ActiveSession | null>;
  abstract rotate<T>(
    session: ActiveSession,
    tokenHash: string,
    issue: () => { tokens: T; hash: string },
  ): Promise<T | null>;
  abstract revoke(tokenHash: string): Promise<void>;
  abstract profile(
    sid: string,
    sub: string,
  ): Promise<{ user: AccountProfile } | null>;
}

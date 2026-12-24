import type { User } from '../../../generated/prisma/client';
import type { createAuthToken } from '../domain/auth-token';
import type { PublicRole } from '../presentation/dto/google-login.dto';
import type { GoogleIdentity } from '../infrastructure/google-identity.verifier';

export type AccountProfile = Pick<
  User,
  | 'id'
  | 'email'
  | 'fullName'
  | 'role'
  | 'status'
  | 'emailVerifiedAt'
  | 'createdAt'
> & { avatarUrl?: string | null };
export type Registration = {
  fullName: string;
  email: string;
  role: PublicRole;
  passwordHash: string;
  verification: ReturnType<typeof createAuthToken>['record'];
};
type GoogleAccount = Pick<User, 'id' | 'googleId'>;

export abstract class AccountsRepository {
  abstract register(input: Registration): Promise<AccountProfile | null>;
  abstract bySubject(subject: string): Promise<GoogleAccount | null>;
  abstract emailExists(email: string): Promise<boolean>;
  abstract createGoogle(
    identity: GoogleIdentity,
    role: PublicRole,
  ): Promise<GoogleAccount | null>;
}

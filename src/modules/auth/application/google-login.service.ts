import { BadRequestException, Injectable } from '@nestjs/common';
import { AccountsRepository } from './accounts.repository';
import {
  GoogleLoginDto,
  publicRoles,
} from '../presentation/dto/google-login.dto';
import {
  GoogleIdentityVerifier,
  invalidGoogleIdentity,
} from '../infrastructure/google-identity.verifier';
import { SessionService } from './session.service';

@Injectable()
export class GoogleLoginService {
  constructor(
    private readonly accounts: AccountsRepository,
    private readonly identities: GoogleIdentityVerifier,
    private readonly sessions: SessionService,
  ) {}

  async login({ idToken, role }: GoogleLoginDto) {
    const identity = await this.identities.verify(idToken);
    const bySubject = () => this.accounts.bySubject(identity.subject);
    let account = await bySubject();
    if (!account) {
      if (await this.accounts.emailExists(identity.email)) {
        account = await bySubject();
      } else {
        if (!role || !publicRoles.includes(role))
          throw new BadRequestException(
            'Choose OWNER or SEEKER for a new Google account',
          );
        // A concurrent registration can win the unique constraint. Only the same subject may sign in.
        account =
          (await this.accounts.createGoogle(identity, role)) ??
          (await bySubject());
      }
      if (!account) throw invalidGoogleIdentity();
    }
    // MySQL collation can compare identifiers case-insensitively. A subject must match exactly.
    if (account.googleId !== identity.subject) throw invalidGoogleIdentity();
    return this.sessions.createSession(account.id, {
      googleId: identity.subject,
    });
  }
}

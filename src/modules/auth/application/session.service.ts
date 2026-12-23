import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { verify } from 'argon2';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { isUUID } from 'class-validator';
import type { Environment } from '../../../config/environment';
import { UserStatus } from '../../../generated/prisma/client';
import type { AccountProfile } from './accounts.repository';
import { SessionsRepository, type Identity } from './sessions.repository';
import type { LoginDto } from '../presentation/dto/login.dto';
import { hashPassword } from '../domain/password';

const issuer = 'iskan-backend';
const audience = 'iskan-api';
const algorithm = 'HS256';
export type AuthenticatedUser = AccountProfile;
const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const invalidLogin = () =>
  new UnauthorizedException('Invalid email or password');

@Injectable()
export class SessionService {
  private readonly accessSeconds: number;
  private readonly sessionSeconds: number;
  // Spend the same Argon2id work for an unknown address or a passwordless account.
  private readonly dummyHash = hashPassword(randomBytes(32));

  constructor(
    private readonly sessions: SessionsRepository,
    private readonly jwt: JwtService,
    config: ConfigService<Environment, true>,
  ) {
    this.accessSeconds = config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
    this.sessionSeconds = config.get('REFRESH_TOKEN_TTL_SECONDS', {
      infer: true,
    });
  }

  async login({ email, password }: LoginDto) {
    const account = await this.sessions.credentials(email.trim().toLowerCase());
    const fallback = await this.dummyHash;
    const matches = await verify(account?.passwordHash ?? fallback, password);
    if (
      !matches ||
      !account?.passwordHash ||
      account.status !== UserStatus.ACTIVE ||
      !account.emailVerifiedAt
    ) {
      throw invalidLogin();
    }

    return this.createSession(
      account.id,
      { passwordHash: account.passwordHash },
      invalidLogin,
    );
  }

  async createSession(
    id: string,
    identity: Identity,
    invalid = () => new UnauthorizedException(),
  ) {
    const result = await this.sessions.start(id, identity, () => {
      const sid = randomUUID();
      const expiresAt = new Date(Date.now() + this.sessionSeconds * 1000);
      const tokens = this.issue(id, sid, expiresAt);
      return {
        id: sid,
        expiresAt,
        tokenHash: digest(tokens.refreshToken),
        tokens,
      };
    });
    if (!result) throw invalid();
    return { ...result.tokens, user: result.user };
  }

  async refresh(refreshToken: string) {
    const tokenHash = digest(refreshToken);
    const session = await this.sessions.active(tokenHash);
    if (!session) throw new UnauthorizedException();
    const next = await this.sessions.rotate(session, tokenHash, () => {
      const tokens = this.issue(session.userId, session.id, session.expiresAt);
      return { hash: digest(tokens.refreshToken), tokens };
    });
    if (!next) throw new UnauthorizedException();
    return next;
  }

  async logout(refreshToken: string) {
    await this.sessions.revoke(digest(refreshToken));
  }

  async authenticate(token: string): Promise<AuthenticatedUser> {
    let claims: Record<string, unknown>;
    try {
      claims = this.jwt.verify<Record<string, unknown>>(token, {
        algorithms: [algorithm],
        issuer,
        audience,
        ignoreExpiration: false,
      });
    } catch {
      throw new UnauthorizedException();
    }
    const { sub, sid, exp } = claims;
    if (
      typeof sub !== 'string' ||
      !isUUID(sub) ||
      typeof sid !== 'string' ||
      !isUUID(sid) ||
      typeof exp !== 'number' ||
      !Number.isSafeInteger(exp)
    )
      throw new UnauthorizedException();

    const session = await this.sessions.profile(sid, sub);
    if (
      !session ||
      session.user.status !== UserStatus.ACTIVE ||
      !session.user.emailVerifiedAt
    ) {
      throw new UnauthorizedException();
    }
    return session.user;
  }

  private issue(sub: string, sid: string, expiresAt: Date) {
    const now = Math.floor(Date.now() / 1000);
    const expiresIn = Math.min(
      this.accessSeconds,
      Math.floor(expiresAt.getTime() / 1000) - now,
    );
    if (expiresIn < 1) throw new UnauthorizedException();
    const accessToken = this.jwt.sign(
      { sub, sid, iat: now },
      {
        algorithm,
        issuer,
        audience,
        expiresIn,
        jwtid: randomUUID(),
      },
    );
    return {
      accessToken,
      refreshToken: randomBytes(32).toString('base64url'),
      tokenType: 'Bearer',
      expiresIn,
    };
  }
}

import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isEmail } from 'class-validator';
import { gaxios, OAuth2Client, type TokenPayload } from 'google-auth-library';
import type { Environment } from '../../../config/environment';

export interface GoogleIdentity {
  subject: string;
  email: string;
  fullName: string;
}
export const invalidGoogleIdentity = () =>
  new UnauthorizedException('Google sign-in could not be completed');

@Injectable()
export class GoogleIdentityVerifier {
  private readonly logger = new Logger(GoogleIdentityVerifier.name);
  private readonly client = new OAuth2Client();

  constructor(private readonly config: ConfigService<Environment, true>) {}

  async verify(idToken: string): Promise<GoogleIdentity> {
    if (!this.config.get('GOOGLE_LOGIN_ENABLED', { infer: true })) {
      throw new ServiceUnavailableException();
    }
    const audience = this.config.get('GOOGLE_CLIENT_ID', { infer: true });
    let payload: TokenPayload | undefined;
    try {
      const ticket = await this.client.verifyIdToken({ idToken, audience });
      payload = ticket.getPayload();
    } catch (error) {
      // The SDK fetches public signing keys over HTTP and verifies the token locally.
      // Never log the upstream error, which can contain the supplied token.
      if (error instanceof gaxios.GaxiosError) {
        this.logger.warn('Google signing certificates unavailable');
        throw new ServiceUnavailableException();
      }
      throw invalidGoogleIdentity();
    }

    if (
      !payload ||
      payload.aud !== audience ||
      !['accounts.google.com', 'https://accounts.google.com'].includes(
        payload.iss,
      ) ||
      !Number.isSafeInteger(payload.exp) ||
      payload.exp <= Math.floor(Date.now() / 1000) ||
      typeof payload.sub !== 'string' ||
      !/^[\x21-\x7E]{1,191}$/.test(payload.sub) ||
      payload.email_verified !== true ||
      typeof payload.email !== 'string'
    ) {
      throw invalidGoogleIdentity();
    }

    const email = payload.email.trim().toLowerCase();
    const domain = email.slice(email.lastIndexOf('@') + 1);
    if (
      email.length > 191 ||
      !isEmail(email) ||
      (domain !== 'gmail.com' && payload.hd?.toLowerCase() !== domain)
    ) {
      throw invalidGoogleIdentity();
    }

    const name = Array.from(payload.name?.trim() ?? '')
      .slice(0, 100)
      .join('');
    return {
      subject: payload.sub,
      email,
      fullName: name || email.split('@')[0].slice(0, 100),
    };
  }
}

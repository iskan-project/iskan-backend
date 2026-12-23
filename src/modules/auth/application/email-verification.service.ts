import { codeEmail } from './code-email';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CodeAttempts } from './code-attempts';
import { createAuthToken, codeDigest } from '../domain/auth-token';
import type { Environment } from '../../../config/environment';
import { AuthTokenPurpose } from '../../../generated/prisma/client';
import { TokensRepository } from './tokens.repository';
import { MailService } from '../../../infrastructure/mail/mail.service';

const purpose = AuthTokenPurpose.EMAIL_VERIFICATION;
@Injectable()
export class EmailVerificationService {
  private readonly ttl: number;
  private readonly cooldown: number;

  private readonly secret: string;

  constructor(
    private readonly tokens: TokensRepository,
    private readonly mail: MailService,
    config: ConfigService<Environment, true>,
    private readonly attempts: CodeAttempts,
  ) {
    this.secret = config.get('JWT_ACCESS_SECRET', { infer: true });
    this.ttl =
      config.get('EMAIL_VERIFICATION_TTL_SECONDS', { infer: true }) * 1000;
    this.cooldown =
      config.get('EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS', {
        infer: true,
      }) * 1000;
  }

  issue(createdAt = new Date()) {
    return createAuthToken(this.secret, purpose, this.ttl, createdAt);
  }

  async deliver(
    to: string,
    { token, record }: { token: string; record: { expiresAt: Date } },
  ) {
    await this.mail.send(codeEmail(to, 'verify', token, record.expiresAt));
  }

  async verify(email: string, token: string) {
    const id = await this.attempts.reserve(email, purpose);
    if (!id)
      throw new BadRequestException('Invalid or expired verification code');
    const hash = codeDigest(this.secret, purpose, id, token);
    await this.tokens.verify(hash);
    return { message: 'Email verified successfully' };
  }

  async resend(email: string) {
    const delivery = await this.tokens.resend(email, this.cooldown, (now) =>
      this.issue(now),
    );
    // Keep SMTP latency out of this public response. MailService handles delivery errors.
    if (delivery) void this.deliver(delivery.email, delivery.next);
    return { message: 'If eligible, you will receive a verification email' };
  }
}

import { codeEmail } from './code-email';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../../config/environment';
import { AuthTokenPurpose } from '../../../generated/prisma/client';
import { TokensRepository } from './tokens.repository';
import { MailService } from '../../../infrastructure/mail/mail.service';
import { CodeAttempts } from './code-attempts';
import { createAuthToken, codeDigest } from '../domain/auth-token';
import { hashPassword } from '../domain/password';

const purpose = AuthTokenPurpose.PASSWORD_RESET;
const invalid = () =>
  new BadRequestException('Invalid or expired password reset token');

@Injectable()
export class PasswordRecoveryService {
  private readonly ttlMs: number;
  private readonly cooldownMs: number;

  private readonly secret: string;

  constructor(
    private readonly tokens: TokensRepository,
    private readonly mail: MailService,
    config: ConfigService<Environment, true>,
    private readonly attempts: CodeAttempts,
  ) {
    this.secret = config.get('JWT_ACCESS_SECRET', { infer: true });
    this.ttlMs =
      config.get('PASSWORD_RESET_TTL_SECONDS', { infer: true }) * 1000;
    this.cooldownMs =
      config.get('PASSWORD_RESET_RESEND_COOLDOWN_SECONDS', { infer: true }) *
      1000;
  }

  async requestReset(email: string) {
    const delivery = await this.tokens.requestReset(
      email,
      this.cooldownMs,
      (now) => createAuthToken(this.secret, purpose, this.ttlMs, now),
    );
    if (delivery) {
      const { token, record } = delivery.next;
      void this.mail.send(
        codeEmail(delivery.email, 'reset', token, record.expiresAt),
      );
    }

    return {
      message:
        'إذا كان لديك حساب بكلمة مرور، راجع بريدك. إذا سجلت عبر Google، استخدمه للدخول. إذا لم يكن لديك حساب، سجّل أولًا.',
    };
  }

  async reset(
    email: string,
    token: string,
    newPassword: string,
  ): Promise<void> {
    const id = await this.attempts.reserve(email, purpose);
    if (!id) throw invalid();
    const hash = codeDigest(this.secret, purpose, id, token);
    const candidate = await this.tokens.findReset(hash);
    if (!candidate) throw invalid();

    // Derive the hash before locking database rows, then check expiry again under the lock.
    const passwordHash = await hashPassword(newPassword);
    const to = await this.tokens.reset(candidate, hash, passwordHash);
    const text =
      'تم تغيير كلمة مرور حسابك في إسكان وإنهاء الجلسات السابقة. إذا لم تغيّرها بنفسك، تواصل مع الدعم فورًا.';
    await this.mail.send({
      to,
      subject: 'ISKAN | تم تغيير كلمة المرور',
      text,
      html: '<div lang="ar" dir="rtl"><h1>ISKAN</h1><p>' + text + '</p></div>',
    });
  }
}

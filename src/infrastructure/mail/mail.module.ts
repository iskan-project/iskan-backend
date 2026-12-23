import { Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { MAIL_PROVIDER, type MailProvider } from './mail-provider';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../config/environment';
import { createBrevoProvider } from './brevo.provider';
import { createSmtpProvider } from './smtp.provider';

export function createMailProvider(
  config: ConfigService<Environment, true>,
): MailProvider {
  const from = config.get('MAIL_FROM', { infer: true });
  return config.get('MAIL_PROVIDER', { infer: true }) === 'brevo'
    ? createBrevoProvider(
        from,
        config.getOrThrow('BREVO_API_KEY', { infer: true }),
      )
    : createSmtpProvider(config, from);
}
@Module({
  providers: [
    {
      provide: MAIL_PROVIDER,
      inject: [ConfigService],
      useFactory: createMailProvider,
    },
    MailService,
  ],
  exports: [MailService],
})
export class MailModule {}

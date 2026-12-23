import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import type { Environment } from '../../config/environment';
import type { MailProvider } from './mail-provider';

export function createSmtpProvider(
  config: ConfigService<Environment, true>,
  from: string,
): MailProvider {
  const logger = new Logger('SmtpProvider');
  const user = config.get('SMTP_USER', { infer: true });
  const transport = createTransport({
    host: config.get('SMTP_HOST', { infer: true }),
    port: config.get('SMTP_PORT', { infer: true }),
    secure: config.get('SMTP_SECURE', { infer: true }),
    auth: user
      ? { user, pass: config.getOrThrow('SMTP_PASSWORD', { infer: true }) }
      : undefined,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false,
    debug: false,
  });

  return {
    async send({ to, subject, text, html }) {
      try {
        await transport.sendMail({
          from,
          to: { address: to, name: '' },
          subject,
          text,
          html,
        });
        return true;
      } catch {
        logger.warn('SMTP delivery failed.');
        return false;
      }
    },
    close: () => transport.close(),
  };
}

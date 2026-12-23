import { Logger } from '@nestjs/common';
import type { MailProvider } from './mail-provider';

const endpoint = 'https://api.brevo.com/v3/smtp/email';
const timeoutMs = 5000;

export function createBrevoProvider(
  from: string,
  apiKey: string,
): MailProvider {
  const logger = new Logger('BrevoProvider');
  const namedSender = /^([^<>]+) <([^<>]+)>$/.exec(from);
  const sender = namedSender
    ? { name: namedSender[1].trim(), email: namedSender[2] }
    : { email: from };

  return {
    async send({ to, subject, text, html }) {
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'api-key': apiKey,
          },
          body: JSON.stringify({
            sender,
            to: [{ email: to }],
            subject,
            // Use one inline body type per Brevo request.
            ...(html ? { htmlContent: html } : { textContent: text }),
          }),
        });
        void response.body?.cancel().catch(() => undefined);
        if (response.status === 201) return true;
        logger.warn(`Brevo delivery failed (HTTP ${response.status}).`);
      } catch {
        // A timeout can occur after Brevo accepts the message. Never retry here.
        logger.warn('Brevo delivery failed (network or timeout).');
      }
      return false;
    },
  };
}

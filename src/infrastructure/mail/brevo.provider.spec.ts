import { createMailProvider } from './mail.module';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import type { Environment } from '../../config/environment';
import { MailService } from './mail.service';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

describe('Brevo mail delivery', () => {
  const message = {
    to: 'recipient@example.org',
    subject: 'Verify your email',
    text: 'private verification code',
    html: '<p>private verification code</p>',
  };
  const apiKey = 'fixture-key';
  const service = new MailService(
    createMailProvider(
      new ConfigService<Environment, true>({
        MAIL_PROVIDER: 'brevo',
        BREVO_API_KEY: apiKey,
        MAIL_FROM: 'ISKAN <verified@example.org>',
      }),
    ),
  );
  const fetchMock = () => jest.spyOn(globalThis, 'fetch');

  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['HTML', message.html, { htmlContent: message.html }],
    ['plain text', '', { textContent: message.text }],
  ])(
    'accepts HTTP 201 for %s and uses only one HTTPS request',
    async (_format, html, content) => {
      const request = fetchMock().mockResolvedValueOnce(
        new Response('{}', { status: 201 }),
      );
      await expect(service.send({ ...message, html })).resolves.toBe(true);
      expect(createTransport).not.toHaveBeenCalled();
      expect(request).toHaveBeenCalledTimes(1);
      const [url, options] = request.mock.calls[0];
      expect(url).toBe('https://api.brevo.com/v3/smtp/email');
      expect(options).toMatchObject({
        method: 'POST',
        redirect: 'error',
        headers: { 'api-key': apiKey, 'content-type': 'application/json' },
      });
      if (typeof options?.body !== 'string')
        throw new Error('Expected a JSON body');
      expect(JSON.parse(options.body)).toEqual({
        sender: { email: 'verified@example.org', name: 'ISKAN' },
        to: [{ email: message.to }],
        subject: message.subject,
        ...content,
      });
    },
  );

  it.each([400, 401, 403, 429, 503])(
    'handles HTTP %i without logging the body or retrying',
    async (status) => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => {});
      const request = fetchMock().mockResolvedValueOnce(
        new Response(apiKey + message.text, { status }),
      );
      await expect(service.send(message)).resolves.toBe(false);
      expect(request).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls).toEqual([
        [`Brevo delivery failed (HTTP ${status}).`],
      ]);
    },
  );

  it('bounds the request and handles a network timeout without logging the error or retrying', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const controller = new AbortController();
    const timeout = jest
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(controller.signal);
    const request = fetchMock().mockImplementationOnce(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener(
            'abort',
            () => reject(new Error(apiKey + message.text)),
            { once: true },
          );
        }),
    );
    const delivery = service.send(message);
    controller.abort();
    await expect(delivery).resolves.toBe(false);
    expect(timeout).toHaveBeenCalledWith(5000);
    expect(request).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls).toEqual([
      ['Brevo delivery failed (network or timeout).'],
    ]);
  });
});

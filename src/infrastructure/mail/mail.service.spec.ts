import { createMailProvider } from './mail.module';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import type { Environment } from '../../config/environment';
import { MailService } from './mail.service';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

describe('MailService', () => {
  const config = new ConfigService<Environment, true>({
    MAIL_FROM: 'ISKAN <no-reply@iskan.example>',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: 1025,
    SMTP_SECURE: false,
    SMTP_USER: '',
    SMTP_PASSWORD: '',
  });
  const message = {
    to: 'test@example.com',
    subject: 'ISKAN',
    text: 'plain',
    html: '<p>plain</p>',
  };
  const sendMail = jest.fn();
  const close = jest.fn();
  let service: MailService;

  beforeEach(() => {
    jest.clearAllMocks();
    (createTransport as jest.Mock).mockReturnValue({ sendMail, close });
    service = new MailService(createMailProvider(config));
  });

  afterEach(() => jest.restoreAllMocks());

  it('closes cleanly when the provider has no close method', () => {
    const mail = new MailService({ send: jest.fn() });
    expect(() => mail.onApplicationShutdown()).not.toThrow();
  });

  it('uses one local transport for both text and HTML messages', async () => {
    await expect(service.send(message)).resolves.toBe(true);
    await service.send(message);
    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: '127.0.0.1',
        port: 1025,
        secure: false,
        auth: undefined,
        debug: false,
        logger: false,
      }),
    );
    expect(sendMail).toHaveBeenCalledWith({
      ...message,
      from: config.get('MAIL_FROM'),
      to: { address: message.to, name: '' },
    });
    service.onApplicationShutdown();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('uses credentials for a configured TLS provider', () => {
    const secure = new MailService(
      createMailProvider(
        new ConfigService({
          SMTP_HOST: 'smtp.example.org',
          SMTP_PORT: 465,
          SMTP_SECURE: true,
          SMTP_USER: 'fixture',
          SMTP_PASSWORD: 'test-value',
          MAIL_FROM: config.get('MAIL_FROM'),
        }),
      ),
    );
    expect(createTransport).toHaveBeenLastCalledWith(
      expect.objectContaining({
        secure: true,
        auth: { user: 'fixture', pass: 'test-value' },
      }),
    );
    secure.onApplicationShutdown();
  });

  it.each(['ECONNREFUSED', 'EENVELOPE'])(
    'handles %s without logging provider data',
    async (code) => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      sendMail.mockRejectedValueOnce(
        Object.assign(new Error('sensitive provider details'), { code }),
      );
      await expect(service.send(message)).resolves.toBe(false);
      expect(warn.mock.calls).toEqual([['SMTP delivery failed.']]);
    },
  );
});

import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  gaxios,
  OAuth2Client,
  LoginTicket,
  type TokenPayload,
} from 'google-auth-library';
import { GoogleIdentityVerifier } from './google-identity.verifier';
import type { Environment } from '../../../config/environment';

describe(GoogleIdentityVerifier.name, () => {
  const clientId = '123-fixture.apps.googleusercontent.com';
  const make = (enabled: boolean) =>
    new GoogleIdentityVerifier(
      new ConfigService<Environment, true>({
        GOOGLE_LOGIN_ENABLED: enabled,
        GOOGLE_CLIENT_ID: clientId,
      }),
    );
  const verify = jest.spyOn(
    OAuth2Client.prototype,
    'verifyIdToken',
  ) as unknown as jest.SpyInstance<Promise<LoginTicket>>;
  const claims: TokenPayload = {
    iss: 'https://accounts.google.com',
    aud: clientId,
    sub: 'subject-123',
    email: 'TEST@gmail.com',
    email_verified: true,
    name: 'Test User',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 600,
  };
  const ticket = (override: Partial<TokenPayload> = {}) =>
    new LoginTicket(undefined, { ...claims, ...override });

  beforeEach(() => {
    verify.mockReset().mockResolvedValue(ticket());
  });
  afterAll(() => {
    verify.mockRestore();
  });

  it('hands off cryptographic verification to the official verifier with the expected audience', async () => {
    await expect(make(true).verify('dummy-token')).resolves.toEqual({
      subject: 'subject-123',
      email: 'test@gmail.com',
      fullName: 'Test User',
    });
    expect(verify).toHaveBeenCalledWith({
      idToken: 'dummy-token',
      audience: clientId,
    });
  });
  it('accepts a verified Workspace identity when the hosted domain matches', async () => {
    verify.mockResolvedValue(
      ticket({ hd: 'company.example', email: 'test@company.example' }),
    );
    await expect(make(true).verify('dummy-token')).resolves.toMatchObject({
      email: 'test@company.example',
    });
  });
  it.each([
    ['audience', { aud: 'other' }],
    ['issuer', { iss: 'other' }],
    ['expiry', { exp: 1 }],
    ['subject', { sub: '' }],
    ['unverified email', { email_verified: false }],
    ['third-party email', { email: 'test@example.com' }],
    [
      'mismatched hosted domain',
      { email: 'test@example.com', hd: 'different.example' },
    ],
  ] as const)('rejects a bad %s', async (_name, override) => {
    verify.mockResolvedValue(ticket(override));
    await expect(make(true).verify('dummy-token')).rejects.toThrow(
      'Google sign-in could not be completed',
    );
  });
  it('sanitizes verification errors', async () => {
    verify.mockRejectedValue(new Error('dummy-token'));
    await expect(make(true).verify('dummy-token')).rejects.toMatchObject({
      status: 401,
      message: 'Google sign-in could not be completed',
    });
  });
  it('reports a certificate transport failure as unavailable and verifies the next attempt', async () => {
    const verifier = make(true);
    const failure = new gaxios.GaxiosError(
      'private upstream details',
      {
        url: new URL('https://www.googleapis.com/oauth2/v1/certs'),
        headers: new Headers(),
      },
      undefined,
      Object.assign(new Error('connect'), { code: 'ECONNREFUSED' }),
    );
    verify.mockRejectedValueOnce(failure);
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    try {
      await expect(verifier.verify('first-attempt')).rejects.toMatchObject({
        status: 503,
        message: 'Service Unavailable',
      });
      expect(warn.mock.calls).toEqual([
        ['Google signing certificates unavailable'],
      ]);
    } finally {
      warn.mockRestore();
    }
    await expect(verifier.verify('second-attempt')).resolves.toMatchObject({
      subject: claims.sub,
    });
    expect(verify).toHaveBeenCalledTimes(2);
    expect(verify).toHaveBeenLastCalledWith({
      idToken: 'second-attempt',
      audience: clientId,
    });
  });
  it('rejects a disabled integration before performing verification', async () => {
    await expect(make(false).verify('dummy-token')).rejects.toMatchObject({
      status: 503,
    });
    expect(verify).not.toHaveBeenCalled();
  });
});

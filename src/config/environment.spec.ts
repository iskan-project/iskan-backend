import { randomBytes } from 'node:crypto';
import { validateEnvironment } from './environment';

const databaseSettings = {
  JWT_ACCESS_SECRET: randomBytes(32).toString('hex'),
  DATABASE_URL: 'mysql://127.0.0.1:3306/iskan',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/iskan',
};

describe('validateEnvironment', () => {
  it('defaults to a loopback API and enables Swagger in development', () => {
    expect(validateEnvironment(databaseSettings)).toEqual({
      ...databaseSettings,
      CLOUDINARY_CLOUD_NAME: '',
      CLOUDINARY_API_KEY: '',
      CLOUDINARY_API_SECRET: '',
      GOOGLE_LOGIN_ENABLED: false,
      GOOGLE_CLIENT_ID: '',
      PASSWORD_RESET_TTL_SECONDS: 600,
      PASSWORD_RESET_RESEND_COOLDOWN_SECONDS: 60,
      JWT_ACCESS_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_SECONDS: 604800,
      MAIL_PROVIDER: 'smtp',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: 1025,
      SMTP_SECURE: false,
      SMTP_USER: '',
      SMTP_PASSWORD: '',
      MAIL_FROM: 'ISKAN <no-reply@iskan.example>',
      EMAIL_VERIFICATION_TTL_SECONDS: 600,
      EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS: 60,
      HOST: '127.0.0.1',
      PORT: 3000,
      SWAGGER_ENABLED: true,
      AUTO_APPROVE_LISTINGS_UNTIL: 0,
    });
  });

  it('reads the absolute UTC deadline for automatic publication', () => {
    const deadline = '2030-01-01T10:30:00Z';
    const config = validateEnvironment({
      ...databaseSettings,
      AUTO_APPROVE_LISTINGS_UNTIL: deadline,
    });
    expect(config.AUTO_APPROVE_LISTINGS_UNTIL).toBe(Date.parse(deadline));
  });

  it.each(['true', '2030-02-30T10:30:00Z', '2030-01-01T10:30:00'])(
    'rejects invalid approval deadline %s',
    (value) => {
      expect(() =>
        validateEnvironment({
          ...databaseSettings,
          AUTO_APPROVE_LISTINGS_UNTIL: value,
        }),
      ).toThrow('AUTO_APPROVE_LISTINGS_UNTIL');
    },
  );

  it('accepts configured Cloudinary and rejects partial settings', () => {
    expect(() =>
      validateEnvironment({
        ...databaseSettings,
        CLOUDINARY_CLOUD_NAME: 'fixture',
      }),
    ).toThrow('Cloudinary');
    expect(
      validateEnvironment({
        ...databaseSettings,
        CLOUDINARY_CLOUD_NAME: 'fixture',
        CLOUDINARY_API_KEY: '12345',
        CLOUDINARY_API_SECRET: 'fixture-secret',
      }).CLOUDINARY_CLOUD_NAME,
    ).toBe('fixture');
  });

  it.each([
    undefined,
    '',
    'short',
    '__JWT_ACCESS_SECRET__',
    'a'.repeat(64),
    'z'.repeat(64),
  ])('rejects missing or invalid JWT signing material (case %#)', (value) => {
    expect(() =>
      validateEnvironment({ ...databaseSettings, JWT_ACCESS_SECRET: value }),
    ).toThrow(
      new Error('JWT_ACCESS_SECRET must be 32 random bytes encoded as hex'),
    );
  });

  it.each([
    'JWT_ACCESS_TTL_SECONDS',
    'REFRESH_TOKEN_TTL_SECONDS',
    'PASSWORD_RESET_TTL_SECONDS',
    'PASSWORD_RESET_RESEND_COOLDOWN_SECONDS',
  ] as const)('requires positive whole seconds for %s', (key) => {
    for (const value of ['0', '1.5', '-5', 'infinite', '2147483648']) {
      expect(() =>
        validateEnvironment({ ...databaseSettings, [key]: value }),
      ).toThrow(key);
    }
    expect(
      validateEnvironment({ ...databaseSettings, [key]: '120' })[key],
    ).toBe(120);
  });

  it('requires a configured OAuth client ID to enable Google', () => {
    const input = { ...databaseSettings, GOOGLE_LOGIN_ENABLED: 'true' };
    expect(() => validateEnvironment(input)).toThrow('GOOGLE_CLIENT_ID');
    expect(() =>
      validateEnvironment({ ...input, GOOGLE_CLIENT_ID: 'wrong' }),
    ).toThrow('GOOGLE_CLIENT_ID');
    expect(
      validateEnvironment({
        ...input,
        GOOGLE_CLIENT_ID: '123-fixture.apps.googleusercontent.com',
      }).GOOGLE_LOGIN_ENABLED,
    ).toBe(true);
    expect(() =>
      validateEnvironment({ ...databaseSettings, GOOGLE_LOGIN_ENABLED: 'yes' }),
    ).toThrow('GOOGLE_LOGIN_ENABLED');
  });

  it('disables Swagger by default in production', () => {
    expect(
      validateEnvironment({
        ...databaseSettings,
        NODE_ENV: 'production',
        SMTP_HOST: 'smtp.example.org',
        SMTP_PORT: '465',
        SMTP_SECURE: 'true',
        SMTP_USER: 'test',
        SMTP_PASSWORD: 'fixture',
      }).SWAGGER_ENABLED,
    ).toBe(false);
  });

  it.each([
    ['SMTP_HOST', 'https://bad'],
    ['SMTP_HOST', 'external.example.com'],
    ['SMTP_PORT', '65536'],
    ['SMTP_SECURE', 'yes'],
    ['SMTP_USER', 'unpaired'],
    ['SMTP_PASSWORD', 'unpaired'],
    ['MAIL_FROM', 'mail@example.org\r\nBcc: x@example.com'],
    ['MAIL_FROM', 'not-an-address'],
    ['EMAIL_VERIFICATION_TTL_SECONDS', '0'],
    ['EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS', '1.2'],
  ])('rejects invalid %s', (key, value) => {
    expect(() =>
      validateEnvironment({ ...databaseSettings, [key]: value }),
    ).toThrow(key);
  });

  it.each(['production', 'staging'])(
    'rejects local SMTP defaults in %s',
    (NODE_ENV) => {
      expect(() =>
        validateEnvironment({ ...databaseSettings, NODE_ENV }),
      ).toThrow('SMTP_SECURE');
    },
  );

  it('rejects plaintext production SMTP even with credentials', () => {
    expect(() =>
      validateEnvironment({
        ...databaseSettings,
        NODE_ENV: 'production',
        SMTP_USER: 'test',
        SMTP_PASSWORD: 'fixture',
        SMTP_SECURE: 'false',
      }),
    ).toThrow('SMTP_SECURE');
  });

  const brevo = {
    ...databaseSettings,
    NODE_ENV: 'production',
    MAIL_PROVIDER: 'brevo',
    BREVO_API_KEY: 'fixture-key',
    MAIL_FROM: 'ISKAN <verified@example.org>',
  };

  it('accepts production Brevo without requiring or validating SMTP settings', () => {
    const result = validateEnvironment({ ...brevo, SMTP_PORT: 'invalid' });
    expect(result.MAIL_PROVIDER).toBe('brevo');
    expect(result.SMTP_PORT).toBeUndefined();
  });

  it.each([undefined, '', 'invalid key', 'bad\r\nvalue'])(
    'rejects invalid or missing Brevo credentials without echoing them (%#)',
    (BREVO_API_KEY) => {
      expect(() => validateEnvironment({ ...brevo, BREVO_API_KEY })).toThrow(
        /^BREVO_API_KEY must be set to a valid API key$/,
      );
    },
  );

  it.each([undefined, 'bad', 'first@example.org, second@example.org'])(
    'requires a valid, explicit sender with Brevo (%#)',
    (MAIL_FROM) => {
      expect(() => validateEnvironment({ ...brevo, MAIL_FROM })).toThrow(
        'MAIL_FROM',
      );
    },
  );

  it('rejects unsupported mail providers', () => {
    expect(() =>
      validateEnvironment({ ...brevo, MAIL_PROVIDER: 'sendmail' }),
    ).toThrow('MAIL_PROVIDER');
  });

  it.each(['', '?ssl=false', '?ssl=true&ssl=false'])(
    'requires TLS on a TiDB Cloud endpoint (%#)',
    (query) => {
      expect(() =>
        validateEnvironment({
          ...databaseSettings,
          DATABASE_URL: `mysql://cluster.example.tidbcloud.com:4000/iskan${query}`,
        }),
      ).toThrow('DATABASE_URL must specify ssl=true');
    },
  );

  it('accepts TLS configuration for a TiDB Cloud endpoint', () => {
    expect(() =>
      validateEnvironment({
        ...databaseSettings,
        DATABASE_URL:
          'mysql://cluster.example.tidbcloud.com:4000/iskan?ssl=true',
      }),
    ).not.toThrow();
  });

  it('rejects an invalid port', () => {
    expect(() =>
      validateEnvironment({ ...databaseSettings, PORT: '65536' }),
    ).toThrow('PORT');
  });

  it('rejects a PostgreSQL URL after the MySQL migration', () => {
    expect(() =>
      validateEnvironment({
        ...databaseSettings,
        DATABASE_URL: 'postgresql://127.0.0.1/iskan',
      }),
    ).toThrow(
      'DATABASE_URL must be a valid connection URL with a database name',
    );
  });

  it('reports a bad MongoDB URL without echoing it', () => {
    const error =
      'MONGODB_URI must be a valid connection URL with a database name';

    expect(() =>
      validateEnvironment({
        ...databaseSettings,
        MONGODB_URI: 'http://host/db',
      }),
    ).toThrow(new Error(error));
  });
});

import { isEmail, isFQDN, isIP } from 'class-validator';

export interface Environment {
  CLOUDINARY_CLOUD_NAME: string;
  CLOUDINARY_API_KEY: string;
  CLOUDINARY_API_SECRET: string;
  PASSWORD_RESET_TTL_SECONDS: number;
  PASSWORD_RESET_RESEND_COOLDOWN_SECONDS: number;
  GOOGLE_LOGIN_ENABLED: boolean;
  GOOGLE_CLIENT_ID: string;
  JWT_ACCESS_SECRET: string;
  JWT_ACCESS_TTL_SECONDS: number;
  REFRESH_TOKEN_TTL_SECONDS: number;
  MAIL_PROVIDER: 'smtp' | 'brevo';
  BREVO_API_KEY?: string;
  SMTP_HOST?: string;
  SMTP_PORT?: number;
  SMTP_SECURE?: boolean;
  SMTP_USER?: string;
  SMTP_PASSWORD?: string;
  MAIL_FROM: string;
  EMAIL_VERIFICATION_TTL_SECONDS: number;
  EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS: number;
  DATABASE_URL: string;
  MONGODB_URI: string;
  HOST: string;
  PORT: number;
  SWAGGER_ENABLED: boolean;
  AUTO_APPROVE_LISTINGS_UNTIL: number;
}

function databaseUrl(value: unknown, key: string, protocols: string[]): string {
  if (typeof value === 'string') {
    try {
      const url = new URL(value);
      if (
        protocols.includes(url.protocol) &&
        url.hostname &&
        url.pathname.length > 1
      ) {
        return value;
      }
    } catch {
      // Keep credentials and connection strings out of configuration errors.
    }
  }

  throw new Error(`${key} must be a valid connection URL with a database name`);
}

function integer(value: unknown, key: string, max: number): number {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    !/^[1-9]\d*$/.test(String(value)) ||
    Number(value) > max
  ) {
    throw new Error(key + ' must be a positive integer up to ' + max);
  }
  return Number(value);
}

function smtpSettings(input: Record<string, unknown>) {
  const host = input.SMTP_HOST ?? '127.0.0.1';
  const port = integer(input.SMTP_PORT ?? 1025, 'SMTP_PORT', 65535);
  const secure = input.SMTP_SECURE ?? 'false';
  const user = input.SMTP_USER ?? '';
  const password = input.SMTP_PASSWORD ?? '';
  const mode = input.NODE_ENV ?? 'development';
  const local = mode === 'development' || mode === 'test';

  if (
    typeof host !== 'string' ||
    !(host === 'localhost' || isIP(host) || isFQDN(host))
  ) {
    throw new Error('SMTP_HOST must be a hostname or IP address');
  }
  if (secure !== 'true' && secure !== 'false') {
    throw new Error('SMTP_SECURE must be true or false');
  }
  if (
    typeof user !== 'string' ||
    typeof password !== 'string' ||
    user.trim() !== user ||
    /[\r\n]/.test(user + password) ||
    Boolean(user) !== Boolean(password) ||
    (password && !password.trim())
  ) {
    throw new Error('SMTP_USER and SMTP_PASSWORD must be supplied together');
  }
  if (!local && (!user || secure !== 'true')) {
    throw new Error(
      'Authenticated SMTP with SMTP_SECURE=true is required outside development and test',
    );
  }
  if (local && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
    throw new Error(
      'SMTP_HOST must point to local Mailpit in development and test',
    );
  }
  return {
    SMTP_HOST: host,
    SMTP_PORT: port,
    SMTP_SECURE: secure === 'true',
    SMTP_USER: user,
    SMTP_PASSWORD: password,
  };
}

function mailSettings(input: Record<string, unknown>) {
  const provider = input.MAIL_PROVIDER ?? 'smtp';
  if (provider !== 'smtp' && provider !== 'brevo') {
    throw new Error('MAIL_PROVIDER must be smtp or brevo');
  }
  const from =
    input.MAIL_FROM ??
    (provider === 'smtp' ? 'ISKAN <no-reply@iskan.example>' : undefined);
  if (
    typeof from !== 'string' ||
    /[\r\n,;]/.test(from) ||
    !isEmail(from.match(/^[^<>]+ <([^<>]+)>$/)?.[1] ?? from)
  ) {
    throw new Error('MAIL_FROM must be a single sender address');
  }
  let transport: Partial<Environment>;
  if (provider === 'brevo') {
    const apiKey = input.BREVO_API_KEY;
    if (typeof apiKey !== 'string' || !/^[!-~]+$/.test(apiKey)) {
      throw new Error('BREVO_API_KEY must be set to a valid API key');
    }
    transport = { BREVO_API_KEY: apiKey };
  } else {
    transport = smtpSettings(input);
  }
  return {
    ...transport,
    MAIL_PROVIDER: provider,
    MAIL_FROM: from,
    EMAIL_VERIFICATION_TTL_SECONDS: integer(
      input.EMAIL_VERIFICATION_TTL_SECONDS ?? 600,
      'EMAIL_VERIFICATION_TTL_SECONDS',
      2147483647,
    ),
    EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS: integer(
      input.EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS ?? 60,
      'EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS',
      2147483647,
    ),
  } as const;
}

function cloudinarySettings(input: Record<string, unknown>) {
  const cloud = input.CLOUDINARY_CLOUD_NAME ?? '';
  const key = input.CLOUDINARY_API_KEY ?? '';
  const secret = input.CLOUDINARY_API_SECRET ?? '';
  if (
    typeof cloud !== 'string' ||
    typeof key !== 'string' ||
    typeof secret !== 'string' ||
    ((cloud || key || secret) &&
      (!/^[a-zA-Z0-9_-]+$/.test(cloud) ||
        !/^[0-9]+$/.test(key) ||
        !/^[!-~]+$/.test(secret)))
  ) {
    throw new Error(
      'Cloudinary requires a valid CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET together',
    );
  }
  return {
    CLOUDINARY_CLOUD_NAME: cloud,
    CLOUDINARY_API_KEY: key,
    CLOUDINARY_API_SECRET: secret,
  };
}

function approvalDeadline(value: unknown): number {
  if (value === undefined || value === '') return 0;
  if (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)
  ) {
    const date = new Date(value);
    if (
      Number.isFinite(date.getTime()) &&
      date.toISOString() === value.replace('Z', '.000Z')
    ) {
      return date.getTime();
    }
  }
  throw new Error(
    'AUTO_APPROVE_LISTINGS_UNTIL must be a UTC timestamp (YYYY-MM-DDTHH:mm:ssZ)',
  );
}

export function validateEnvironment(
  input: Record<string, unknown>,
): Environment {
  const port = Number(input.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535');
  }

  const host = input.HOST ?? '127.0.0.1';
  if (typeof host !== 'string' || host.trim().length === 0) {
    throw new Error('HOST must be a non-empty hostname or address');
  }

  const swagger =
    input.SWAGGER_ENABLED ??
    (input.NODE_ENV !== 'production' ? 'true' : 'false');
  if (swagger !== 'true' && swagger !== 'false') {
    throw new Error('SWAGGER_ENABLED must be true or false');
  }

  const secret = input.JWT_ACCESS_SECRET;
  if (
    typeof secret !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(secret) ||
    /^(.+)\1+$/i.test(secret)
  ) {
    throw new Error('JWT_ACCESS_SECRET must be 32 random bytes encoded as hex');
  }

  const googleEnabled = input.GOOGLE_LOGIN_ENABLED ?? 'false';
  const googleClientId = input.GOOGLE_CLIENT_ID ?? '';
  if (googleEnabled !== 'false' && googleEnabled !== 'true') {
    throw new Error('GOOGLE_LOGIN_ENABLED must be true or false');
  }
  if (
    typeof googleClientId !== 'string' ||
    ((googleEnabled === 'true' || googleClientId !== '') &&
      !/^[0-9]+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(
        googleClientId,
      ))
  ) {
    throw new Error(
      'GOOGLE_CLIENT_ID must be a valid OAuth client ID when configured',
    );
  }

  const mysql = databaseUrl(input.DATABASE_URL, 'DATABASE_URL', ['mysql:']);
  const mysqlUrl = new URL(mysql);
  if (
    mysqlUrl.hostname
      .toLowerCase()
      .replace(/\.$/, '')
      .endsWith('.tidbcloud.com') &&
    mysqlUrl.searchParams.getAll('ssl').join(',') !== 'true'
  ) {
    throw new Error('DATABASE_URL must specify ssl=true for TiDB Cloud');
  }

  return {
    ...cloudinarySettings(input),
    GOOGLE_LOGIN_ENABLED: googleEnabled === 'true',
    GOOGLE_CLIENT_ID: googleClientId,
    PASSWORD_RESET_TTL_SECONDS: integer(
      input.PASSWORD_RESET_TTL_SECONDS ?? 600,
      'PASSWORD_RESET_TTL_SECONDS',
      2147483647,
    ),
    PASSWORD_RESET_RESEND_COOLDOWN_SECONDS: integer(
      input.PASSWORD_RESET_RESEND_COOLDOWN_SECONDS ?? 60,
      'PASSWORD_RESET_RESEND_COOLDOWN_SECONDS',
      2147483647,
    ),
    JWT_ACCESS_SECRET: secret,
    JWT_ACCESS_TTL_SECONDS: integer(
      input.JWT_ACCESS_TTL_SECONDS ?? 900,
      'JWT_ACCESS_TTL_SECONDS',
      2147483647,
    ),
    REFRESH_TOKEN_TTL_SECONDS: integer(
      input.REFRESH_TOKEN_TTL_SECONDS ?? 604800,
      'REFRESH_TOKEN_TTL_SECONDS',
      2147483647,
    ),
    ...mailSettings(input),
    DATABASE_URL: mysql,
    MONGODB_URI: databaseUrl(input.MONGODB_URI, 'MONGODB_URI', [
      'mongodb:',
      'mongodb+srv:',
    ]),
    HOST: host,
    PORT: port,
    SWAGGER_ENABLED: swagger === 'true',
    AUTO_APPROVE_LISTINGS_UNTIL: approvalDeadline(
      input.AUTO_APPROVE_LISTINGS_UNTIL,
    ),
  };
}

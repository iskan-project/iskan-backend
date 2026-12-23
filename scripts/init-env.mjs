import { randomBytes } from 'node:crypto';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';

const target = new URL('../.env', import.meta.url);
const example = await readFile(
  new URL('../.env.example', import.meta.url),
  'utf8',
);
const contents = example
  .replaceAll('__JWT_ACCESS_SECRET__', randomBytes(32).toString('hex'))
  .replaceAll('__MYSQL_PASSWORD__', randomBytes(24).toString('hex'))
  .replaceAll('__MYSQL_ROOT_PASSWORD__', randomBytes(24).toString('hex'))
  .replaceAll('__MONGO_PASSWORD__', randomBytes(24).toString('hex'));

try {
  await writeFile(target, contents, { flag: 'wx', mode: 0o600 });
  console.log(
    'Created .env with local database passwords and a JWT signing key.',
  );
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  // Upgrade existing developer files without rewriting any current settings.
  const original = await readFile(target, 'utf8');
  const existing = parseEnv(original);
  const defaults = parseEnv(contents);
  const additions = [
    'JWT_ACCESS_SECRET',
    'JWT_ACCESS_TTL_SECONDS',
    'REFRESH_TOKEN_TTL_SECONDS',
    'PASSWORD_RESET_TTL_SECONDS',
    'PASSWORD_RESET_RESEND_COOLDOWN_SECONDS',
    'GOOGLE_LOGIN_ENABLED',
    'GOOGLE_CLIENT_ID',
    'CLOUDINARY_CLOUD_NAME',
    'CLOUDINARY_API_KEY',
    'CLOUDINARY_API_SECRET',
  ]
    .filter((key) => !Object.hasOwn(existing, key))
    .map((key) => key + '=' + defaults[key]);
  if (additions.length) {
    await appendFile(target, '\n' + additions.join('\n') + '\n');
    console.log('Added missing authentication settings to .env.');
  } else {
    console.log('Using existing .env.');
  }
}

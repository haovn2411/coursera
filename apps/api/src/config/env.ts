import { trustedProxyAddresses } from './trusted-proxy';

export function validateEnv(env: NodeJS.ProcessEnv): void {
  trustedProxyAddresses(env.TRUSTED_PROXY_IPS);
  for (const key of [
    'DATABASE_URL',
    'JWT_SECRET',
    'APP_ORIGIN',
    'S3_ENDPOINT',
    'S3_PUBLIC_ENDPOINT',
    'S3_BUCKET',
    'S3_ACCESS_KEY',
    'S3_SECRET_KEY',
  ]) {
    if (!env[key]?.trim()) throw new Error(`Missing ${key}`);
  }
  if (env.JWT_SECRET!.length < 32) throw new Error('JWT_SECRET must have at least 32 characters');
  for (const key of ['APP_ORIGIN', 'S3_ENDPOINT', 'S3_PUBLIC_ENDPOINT']) {
    let url: URL;
    try {
      url = new URL(env[key]!);
    } catch {
      throw new Error(`Invalid ${key}`);
    }
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      (key === 'APP_ORIGIN' && url.origin !== env[key])
    )
      throw new Error(`Invalid ${key}`);
  }
  let db: URL;
  try {
    db = new URL(env.DATABASE_URL!);
  } catch {
    throw new Error('Invalid DATABASE_URL');
  }
  if (!['postgres:', 'postgresql:'].includes(db.protocol)) throw new Error('Invalid DATABASE_URL');
  for (const key of [
    'MAX_VIDEO_BYTES',
    'MAX_USER_STORAGE_BYTES',
    'MAX_COURSE_VIDEOS',
    'AUTH_RATE_LIMIT',
    'PORT',
  ]) {
    if (
      env[key] !== undefined &&
      (!Number.isSafeInteger(Number(env[key])) || Number(env[key]) <= 0)
    )
      throw new Error(`Invalid ${key}`);
  }
  if (env.COOKIE_SECURE !== undefined && !['true', 'false'].includes(env.COOKIE_SECURE))
    throw new Error('Invalid COOKIE_SECURE');
}

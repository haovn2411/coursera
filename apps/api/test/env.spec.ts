import { validateEnv } from '../src/config/env';
const valid = () => ({
  DATABASE_URL: 'postgresql://user:password@localhost:5432/db',
  JWT_SECRET: 'a'.repeat(32),
  APP_ORIGIN: 'http://localhost:3000',
  S3_ENDPOINT: 'http://storage:8333',
  S3_PUBLIC_ENDPOINT: 'http://localhost:9000',
  S3_BUCKET: 'courses',
  S3_ACCESS_KEY: 'key',
  S3_SECRET_KEY: 'secret',
});
describe('startup environment validation', () => {
  it('accepts complete local configuration', () =>
    expect(() => validateEnv(valid())).not.toThrow());
  it('accepts workload credentials when both custom S3 keys are absent', () => {
    const env: NodeJS.ProcessEnv = valid();
    delete env.S3_ACCESS_KEY;
    delete env.S3_SECRET_KEY;
    expect(() => validateEnv(env)).not.toThrow();
  });
  it.each(['S3_ACCESS_KEY', 'S3_SECRET_KEY'])('rejects a blank custom %s', (key) => {
    expect(() => validateEnv({ ...valid(), [key]: ' ' })).toThrow(key);
  });
  it('rejects a custom session token without custom keys', () => {
    const env: NodeJS.ProcessEnv = { ...valid(), S3_SESSION_TOKEN: 'temporary-token' };
    delete env.S3_ACCESS_KEY;
    delete env.S3_SECRET_KEY;
    expect(() => validateEnv(env)).toThrow('S3_SESSION_TOKEN');
  });
  it.each([
    'DATABASE_URL',
    'JWT_SECRET',
    'APP_ORIGIN',
    'S3_ENDPOINT',
    'S3_PUBLIC_ENDPOINT',
    'S3_BUCKET',
    'S3_ACCESS_KEY',
    'S3_SECRET_KEY',
  ])('refuses missing %s before starting HTTP', (key) => {
    const env: NodeJS.ProcessEnv = valid();
    delete env[key];
    expect(() => validateEnv(env)).toThrow(key);
  });
  it('rejects short signing keys, non-http S3 endpoints and Origin paths', () => {
    expect(() => validateEnv({ ...valid(), JWT_SECRET: 'short' })).toThrow('JWT_SECRET');
    expect(() => validateEnv({ ...valid(), S3_PUBLIC_ENDPOINT: 'javascript:alert(1)' })).toThrow(
      'S3_PUBLIC_ENDPOINT',
    );
    expect(() => validateEnv({ ...valid(), APP_ORIGIN: 'http://localhost:3000/path' })).toThrow(
      'APP_ORIGIN',
    );
  });
  it.each(['true', 'loopback', '*', '127.0.0.0/8', '127.0.0.1,', 'not-an-ip'])(
    'rejects unsafe proxy allowlist %s',
    (value) =>
      expect(() => validateEnv({ ...valid(), TRUSTED_PROXY_IPS: value })).toThrow(
        'TRUSTED_PROXY_IPS',
      ),
  );
  it('accepts explicit frontend IPs without trusting entire network ranges', () =>
    expect(() => validateEnv({ ...valid(), TRUSTED_PROXY_IPS: '127.0.0.1, ::1' })).not.toThrow());
  it.each(['0', '-1', 'NaN', '1.5'])('rejects invalid quota %s', (value) =>
    expect(() => validateEnv({ ...valid(), MAX_VIDEO_BYTES: value })).toThrow('MAX_VIDEO_BYTES'),
  );
});

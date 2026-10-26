// One process, so the test runner can wait for Nest's actual shutdown rather than a wrapper exit.
Object.assign(process.env, {
  DATABASE_URL: 'postgresql://courses_test:test-only-password@localhost:55432/courses_test',
  JWT_SECRET: 'test-only-jwt-secret-at-least-32-characters',
  APP_ORIGIN: 'http://localhost:3000',
  COOKIE_SECURE: 'false',
  JOBS_ENABLED: 'false',
  AUTH_RATE_LIMIT: process.env.E2E_AUTH_RATE_LIMIT ?? '1000',
  PORT: '4000',
  TRUSTED_PROXY_IPS: '127.0.0.1,::1',
  S3_ENDPOINT: 'http://localhost:59000',
  S3_PUBLIC_ENDPOINT: 'http://localhost:59000',
  S3_ACCESS_KEY: 'courses-test',
  S3_SECRET_KEY: 'test-only-storage-password',
  S3_BUCKET: 'courses-test',
  S3_REGION: 'us-east-1',
});
require('../apps/api/dist/main.js');

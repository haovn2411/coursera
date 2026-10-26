process.env.DATABASE_URL ??=
  'postgresql://courses_test:test-only-password@localhost:55432/courses_test';
process.env.JWT_SECRET ??= 'test-only-jwt-secret-at-least-32-characters';
process.env.APP_ORIGIN ??= 'http://localhost:3000';
process.env.S3_ENDPOINT ??= 'http://localhost:59000';
process.env.S3_PUBLIC_ENDPOINT ??= 'http://localhost:59000';
process.env.S3_ACCESS_KEY ??= 'courses-test';
process.env.S3_SECRET_KEY ??= 'test-only-storage-password';
process.env.S3_BUCKET ??= 'courses-test';
process.env.S3_REGION ??= 'us-east-1';
process.env.AUTH_RATE_LIMIT ??= '1000';
process.env.JOBS_ENABLED = 'false';

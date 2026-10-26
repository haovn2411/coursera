'use strict';

// One-shot LOCAL MinIO setup, using the API workspace's installed SDK.
// MinIO CORS is configured at server level in Compose, not via bucket APIs.
const {
  S3Client,
  HeadBucketCommand,
  CreateBucketCommand,
  DeleteBucketPolicyCommand,
} = require('@aws-sdk/client-s3');

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function main() {
  const endpoint = required('S3_ENDPOINT');
  const Bucket = required('S3_BUCKET');
  const origin = required('APP_ORIGIN');
  if (new URL(origin).origin !== origin || origin === 'null') {
    throw new Error('APP_ORIGIN must be one exact HTTP(S) origin without a trailing slash');
  }
  if (!['http:', 'https:'].includes(new URL(origin).protocol)) {
    throw new Error('APP_ORIGIN must use HTTP(S)');
  }
  const client = new S3Client({
    endpoint,
    region: required('S3_REGION'),
    credentials: {
      accessKeyId: required('S3_ACCESS_KEY'),
      secretAccessKey: required('S3_SECRET_KEY'),
    },
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    maxAttempts: 3,
    requestHandler: { connectionTimeout: 5000, requestTimeout: 15000 },
  });

  try {
    // The health listener may bind before the object layer is ready. Retry only
    // readiness failures; wrong credentials must fail, never look like success.
    for (let attempt = 1; ; attempt += 1) {
      try {
        await client.send(new HeadBucketCommand({ Bucket }));
        break;
      } catch (error) {
        if (error.$metadata?.httpStatusCode === 404) {
          try {
            await client.send(new CreateBucketCommand({ Bucket }));
            break;
          } catch (createError) {
            if (createError.name === 'BucketAlreadyOwnedByYou') break;
            error = createError;
          }
        }
        const status = error.$metadata?.httpStatusCode;
        if (attempt >= 30 || (status && status < 500 && status !== 429)) throw error;
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }

    // MinIO creates private buckets by default; private ACL calls are no-ops.
    // Reconcile THIS local bucket by removing any anonymous-access policy.
    try {
      await client.send(new DeleteBucketPolicyCommand({ Bucket }));
    } catch (error) {
      if (error.name !== 'NoSuchBucketPolicy') throw error;
    }
    const anonymous = await fetch(`${endpoint.replace(/\/$/, '')}/${encodeURIComponent(Bucket)}`, {
      method: 'HEAD',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (anonymous.status !== 403) {
      throw new Error(
        `Expected anonymous bucket access to be denied (403), received ${anonymous.status}`,
      );
    }
    const preflight = await fetch(`${endpoint.replace(/\/$/, '')}/${encodeURIComponent(Bucket)}`, {
      method: 'OPTIONS',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    });
    const methods = (preflight.headers.get('access-control-allow-methods') || '')
      .split(',')
      .map((value) => value.trim().toUpperCase());
    const headers = (preflight.headers.get('access-control-allow-headers') || '')
      .split(',')
      .map((value) => value.trim().toLowerCase());
    if (
      !preflight.ok ||
      preflight.headers.get('access-control-allow-origin') !== origin ||
      !methods.includes('POST') ||
      (!headers.includes('content-type') && !headers.includes('*'))
    ) {
      throw new Error('MinIO CORS must allow APP_ORIGIN and browser POST with Content-Type');
    }
    console.log(`Private bucket ${Bucket} configured; browser origin: ${origin}`);
  } finally {
    client.destroy();
  }
}

main().catch((error) => {
  console.error(`Bucket initialization failed: ${error.name}: ${error.message}`);
  process.exitCode = 1;
});

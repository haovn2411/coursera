const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const path = require('node:path');

const run = promisify(execFile);
const origin = 'http://localhost:3000';

async function fixture(t, corsOrigin = origin, corsHeaders = {}) {
  const state = { exists: false, publicPolicy: true };
  // External-service double: exercises the real bootstrap process and AWS SDK,
  // not a real MinIO server. Private ACL is a no-op; bucket CORS returns 501.
  const server = createServer((req, res) => {
    req.resume();
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.replace(/\/$/, '') !== '/courses-test') {
      res.writeHead(404);
      return res.end();
    }
    if (req.method === 'OPTIONS') {
      if (
        req.headers.origin !== origin ||
        req.headers['access-control-request-method'] !== 'POST' ||
        req.headers['access-control-request-headers'] !== 'content-type'
      ) {
        res.writeHead(400);
        return res.end();
      }
      res.writeHead(204, {
        'Access-Control-Allow-Origin': corsOrigin,
        'Access-Control-Allow-Methods': 'GET, HEAD, POST',
        'Access-Control-Allow-Headers': 'Content-Type, Range',
        ...corsHeaders,
      });
      return res.end();
    }
    if (!req.headers.authorization) {
      res.writeHead(state.publicPolicy ? 200 : 403);
      return res.end();
    }
    if (url.searchParams.has('acl') && req.headers['x-amz-acl'] === 'private') {
      res.writeHead(200);
      return res.end();
    }
    if (url.searchParams.has('acl') || url.searchParams.has('cors')) {
      res.writeHead(501, { 'Content-Type': 'application/xml' });
      return res.end(
        '<Error><Code>NotImplemented</Code><Message>Unsupported bucket API</Message></Error>',
      );
    }
    if (req.method === 'HEAD') {
      res.writeHead(state.exists ? 200 : 404);
      return res.end();
    }
    if (req.method === 'PUT' && !url.searchParams.has('policy')) {
      state.exists = true;
      res.writeHead(200);
      return res.end();
    }
    if (req.method === 'DELETE' && url.searchParams.has('policy')) {
      state.publicPolicy = false;
      res.writeHead(204);
      return res.end();
    }
    res.writeHead(400);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(
    () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  );
  return {
    state,
    execute: () =>
      run(process.execPath, ['infra/init-bucket.cjs'], {
        cwd: path.join(__dirname, '..'),
        timeout: 15000,
        env: {
          ...process.env,
          S3_ENDPOINT: `http://127.0.0.1:${server.address().port}`,
          S3_BUCKET: 'courses-test',
          S3_REGION: 'us-east-1',
          S3_ACCESS_KEY: 'courses-test',
          S3_SECRET_KEY: 'test-only-storage-password',
          APP_ORIGIN: origin,
        },
      }),
  };
}

test('bootstrap creates a private bucket without the unsupported bucket CORS API', async (t) => {
  const service = await fixture(t);
  const result = await service.execute();
  assert.equal(service.state.exists, true);
  assert.equal(service.state.publicPolicy, false);
  assert.match(result.stdout, /Private bucket courses-test configured/);
});

for (const [label, corsOrigin, headers] of [
  ['does not match the frontend origin', '*', {}],
  ['omits the upload method', origin, { 'Access-Control-Allow-Methods': 'GET, HEAD' }],
  ['omits the upload content-type header', origin, { 'Access-Control-Allow-Headers': 'Range' }],
]) {
  test(`bootstrap refuses readiness when storage CORS ${label}`, async (t) => {
    const service = await fixture(t, corsOrigin, headers);
    await assert.rejects(service.execute(), (error) => {
      assert.equal(error.code, 1);
      assert.match(error.stderr, /CORS/);
      return true;
    });
  });
}

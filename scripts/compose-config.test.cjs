const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.join(__dirname, '..');
function config(overrides = {}) {
  return JSON.parse(
    execFileSync('docker', ['compose', '-f', 'compose.yaml', 'config', '--format', 'json'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, MINIO_IMAGE: 'open-courses-minio:config-test-only', ...overrides },
    }),
  );
}
test('Compose refuses an unspecified MinIO image instead of silently selecting a mirror or obsolete release', () => {
  for (const file of ['compose.yaml', 'compose.test.yaml']) {
    const result = spawnSync('docker', ['compose', '-f', file, 'config', '--quiet'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, MINIO_IMAGE: '' },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /MINIO_IMAGE/);
  }
});
test('both stacks can build MinIO locally without a pre-existing MinIO image', () => {
  for (const file of ['compose.yaml', 'compose.test.yaml']) {
    const result = JSON.parse(
      execFileSync('docker', ['compose', '-f', file, 'config', '--format', 'json'], {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, MINIO_IMAGE: 'open-courses-minio:local' },
      }),
    );
    assert.equal(result.services.storage.build?.context, root);
    assert.equal(result.services.storage.build?.dockerfile, 'infra/minio/Dockerfile');
  }
});
for (const [label, subnet, ip] of [
  ['default network', '172.30.226.0/24', '172.30.226.10'],
  ['custom network', '172.30.227.0/24', '172.30.227.10'],
]) {
  test(`API trusts only the configured frontend address on ${label}`, () => {
    const result = config({ APP_NETWORK_SUBNET: subnet, WEB_PROXY_IP: ip });
    assert.equal(result.services.api.environment.TRUSTED_PROXY_IPS, ip);
    assert.equal(result.services.web.networks.default.ipv4_address, ip);
    assert.equal(result.networks.default.ipam.config[0].subnet, subnet);
    assert.equal(result.services.api.ports[0].host_ip, '127.0.0.1');
  });
}
test('application and test data stay separate and MinIO ports stay loopback-only', () => {
  const result = config();
  assert.ok(
    result.services.postgres.volumes.some(
      (volume) => path.normalize(volume.source) === path.join(root, 'data', 'postgres'),
    ),
  );
  assert.ok(
    result.services.storage.volumes.some(
      (volume) => path.normalize(volume.source) === path.join(root, 'data', 'storage'),
    ),
  );
  assert.deepEqual(
    result.services.storage.ports.map((port) => [port.host_ip, port.target]),
    [
      ['127.0.0.1', 9000],
      ['127.0.0.1', 9001],
    ],
  );
  const testConfig = JSON.parse(
    execFileSync('docker', ['compose', '-f', 'compose.test.yaml', 'config', '--format', 'json'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, MINIO_IMAGE: 'open-courses-minio:config-test-only' },
    }),
  );
  assert.ok(testConfig.services.postgres.tmpfs.includes('/var/lib/postgresql/data'));
  assert.ok(testConfig.services.storage.tmpfs.includes('/data'));
  assert.deepEqual(
    testConfig.services.storage.ports.map((port) => [port.host_ip, port.published, port.target]),
    [['127.0.0.1', '59000', 9000]],
  );
  assert.equal(testConfig.services.storage.volumes, undefined);
});
test('MinIO and both SDK consumers share credentials, region and the internal API endpoint', () => {
  const result = config({
    S3_ACCESS_KEY: 'custom-local-user',
    S3_SECRET_KEY: 'custom-local-password',
    S3_REGION: 'eu-west-1',
    APP_ORIGIN: 'http://localhost:3100',
    S3_PUBLIC_ENDPOINT: 'http://localhost:9100',
    S3_PORT: '9100',
    MINIO_CONSOLE_PORT: '9101',
  });
  const storage = result.services.storage;
  assert.deepEqual(storage.command, [
    'server',
    '/data',
    '--address',
    ':9000',
    '--console-address',
    ':9001',
  ]);
  assert.equal(storage.environment.MINIO_ROOT_USER, 'custom-local-user');
  assert.equal(storage.environment.MINIO_ROOT_PASSWORD, 'custom-local-password');
  assert.equal(storage.environment.MINIO_REGION_NAME, 'eu-west-1');
  assert.equal(storage.environment.MINIO_API_CORS_ALLOW_ORIGIN, 'http://localhost:3100');
  assert.deepEqual(
    storage.ports.map((port) => port.published),
    ['9100', '9101'],
  );
  for (const name of ['api', 'init-bucket']) {
    assert.equal(result.services[name].environment.S3_ENDPOINT, 'http://storage:9000');
    assert.equal(result.services[name].environment.S3_PUBLIC_ENDPOINT, 'http://localhost:9100');
    assert.equal(result.services[name].environment.S3_ACCESS_KEY, 'custom-local-user');
    assert.equal(result.services[name].environment.S3_SECRET_KEY, 'custom-local-password');
    assert.equal(result.services[name].environment.S3_REGION, 'eu-west-1');
  }
  assert.equal(result.services['init-bucket'].depends_on.storage.condition, 'service_healthy');
  assert.equal(
    result.services.api.depends_on['init-bucket'].condition,
    'service_completed_successfully',
  );
});
test('isolated MinIO credentials match the test bucket initializer', () => {
  const result = JSON.parse(
    execFileSync('docker', ['compose', '-f', 'compose.test.yaml', 'config', '--format', 'json'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, MINIO_IMAGE: 'open-courses-minio:config-test-only' },
    }),
  );
  assert.equal(result.services.storage.environment.MINIO_ROOT_USER, 'courses-test');
  assert.equal(
    result.services.storage.environment.MINIO_ROOT_PASSWORD,
    'test-only-storage-password',
  );
  assert.equal(
    result.services.storage.environment.MINIO_API_CORS_ALLOW_ORIGIN,
    'http://localhost:3000',
  );
  assert.equal(result.services['init-bucket'].environment.S3_ENDPOINT, 'http://storage:9000');
  assert.equal(
    result.services['init-bucket'].environment.S3_ACCESS_KEY,
    result.services.storage.environment.MINIO_ROOT_USER,
  );
  assert.equal(
    result.services['init-bucket'].environment.S3_SECRET_KEY,
    result.services.storage.environment.MINIO_ROOT_PASSWORD,
  );
});

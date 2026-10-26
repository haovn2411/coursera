const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

function config(name) {
  return JSON.parse(
    execFileSync(
      process.execPath,
      [
        require.resolve('tsx/cli'),
        '-e',
        `import config from './${name}'; console.log(JSON.stringify(config));`,
      ],
      {
        cwd: path.join(__dirname, '..'),
        encoding: 'utf8',
        env: { ...process.env, E2E_BASE_URL: '' },
      },
    ),
  );
}
test('proxy acceptance launches one API and one web server, both with the isolated low limit', () => {
  const result = config('playwright.proxy.config.ts');
  assert.equal(result.webServer.length, 2);
  assert.equal(new Set(result.webServer.map((server) => server.url)).size, 2);
  for (const server of result.webServer) assert.equal(server.env.E2E_AUTH_RATE_LIMIT, '2');
  assert.equal(result.testMatch, '**/proxy.spec.ts');
  assert.deepEqual(result.testIgnore, []);
});
test('normal browser acceptance excludes low-limit proxy tests', () => {
  const result = config('playwright.config.ts');
  assert.equal(result.webServer.length, 2);
  assert.equal(result.testIgnore, '**/proxy.spec.ts');
});

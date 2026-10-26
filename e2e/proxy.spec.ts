import { test, expect } from '@playwright/test';
import { request } from 'node:http';

// Distinct real socket peers exercise the production Next launcher and actual Nest guard.
// Run with playwright.proxy.config.ts, which starts an isolated API with limit=2.
function login(
  port: number,
  localAddress: string,
  headers: Record<string, string> = {},
): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: '127.0.0.1',
        port,
        localAddress,
        path: '/api/auth/login',
        method: 'POST',
        headers: {
          host: `localhost:${port}`,
          origin: 'http://localhost:3000',
          'content-type': 'application/json',
          ...headers,
        },
      },
      (response) => {
        response.resume();
        response.on('end', () => resolve(response.statusCode!));
      },
    );
    req.setTimeout(10000, () => req.destroy(new Error('Login response timed out')));
    req.on('error', reject);
    req.end(
      JSON.stringify({
        email: 'nonexistent-proxy-fixture@example.test',
        password: 'test-password-123',
      }),
    );
  });
}

test('the Next ingress isolates client limits and overwrites forged forwarding headers', async () => {
  expect(await login(3000, '127.0.0.2')).toBe(401);
  expect(
    await login(3000, '127.0.0.2', {
      'x-forwarded-for': '203.0.113.1, 203.0.113.2',
      forwarded: 'for=203.0.113.3;proto=https',
      'x-real-ip': '203.0.113.4',
    }),
  ).toBe(401);
  expect(await login(3000, '127.0.0.2', { 'x-forwarded-for': '2001:db8::1234' })).toBe(429);
  expect(await login(3000, '127.0.0.3', { 'x-forwarded-for': 'malformed' })).toBe(401);
});

test('an untrusted direct API caller cannot rotate its bucket with forwarding headers', async () => {
  expect(await login(4000, '127.0.0.4', { 'x-forwarded-for': '203.0.113.10' })).toBe(401);
  expect(await login(4000, '127.0.0.4', { 'x-forwarded-for': '203.0.113.20' })).toBe(401);
  expect(await login(4000, '127.0.0.4', { 'x-forwarded-for': '203.0.113.30' })).toBe(429);
});

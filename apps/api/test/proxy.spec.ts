import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { request } from 'node:http';
import { AddressInfo } from 'node:net';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { configureApp } from '../src/bootstrap';

// Real HTTP sockets and the actual auth throttler; only account persistence is doubled.
describe('explicit frontend proxy trust', () => {
  let app: INestApplication;
  const originalLimit = process.env.AUTH_RATE_LIMIT;
  const originalProxy = process.env.TRUSTED_PROXY_IPS;
  async function start(trusted?: string) {
    process.env.AUTH_RATE_LIMIT = '2';
    if (trusted === undefined) delete process.env.TRUSTED_PROXY_IPS;
    else process.env.TRUSTED_PROXY_IPS = trusted;
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AuthService)
      .useValue({ login: async () => ({ accessToken: 'test-only', user: { id: 'test-user' } }) })
      .compile();
    app = configureApp(module.createNestApplication({ bodyParser: false }));
    await app.listen(0, '127.0.0.1');
  }
  function login(forwarded: string, localAddress = '127.0.0.1'): Promise<number> {
    const { port } = app.getHttpServer().address() as AddressInfo;
    return new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port,
          localAddress,
          path: '/api/auth/login',
          method: 'POST',
          headers: {
            origin: process.env.APP_ORIGIN!,
            'content-type': 'application/json',
            'x-forwarded-for': forwarded,
          },
        },
        (response) => {
          response.resume();
          response.on('end', () => resolve(response.statusCode!));
        },
      );
      req.on('error', reject);
      req.end(JSON.stringify({ email: 'person@example.test', password: 'test-password-123' }));
    });
  }
  afterEach(async () => {
    await app?.close();
    if (originalLimit === undefined) delete process.env.AUTH_RATE_LIMIT;
    else process.env.AUTH_RATE_LIMIT = originalLimit;
    if (originalProxy === undefined) delete process.env.TRUSTED_PROXY_IPS;
    else process.env.TRUSTED_PROXY_IPS = originalProxy;
  });
  it('gives distinct client addresses separate limits behind the explicitly trusted frontend', async () => {
    await start('127.0.0.1');
    expect(await login('203.0.113.10')).toBe(200);
    expect(await login('203.0.113.10')).toBe(200);
    expect(await login('203.0.113.10')).toBe(429);
    expect(await login('203.0.113.20')).toBe(200);
  });
  it('ignores forged forwarding headers when proxy trust is not configured', async () => {
    await start();
    expect(await login('203.0.113.10')).toBe(200);
    expect(await login('203.0.113.20')).toBe(200);
    expect(await login('203.0.113.30')).toBe(429);
  });
  it('does not trust direct callers outside the frontend address allowlist', async () => {
    await start('127.0.0.1');
    expect(await login('203.0.113.10', '127.0.0.2')).toBe(200);
    expect(await login('203.0.113.20', '127.0.0.2')).toBe(200);
    expect(await login('203.0.113.30', '127.0.0.2')).toBe(429);
  });
  it('trusts only the immediate hop, including mapped IPv4 and configured IPv6 peers', async () => {
    await start('127.0.0.1,::1');
    const trust = app.getHttpAdapter().getInstance().get('trust proxy');
    expect(typeof trust).toBe('function');
    expect(trust('::ffff:127.0.0.1', 0)).toBe(true);
    expect(trust('::1', 0)).toBe(true);
    expect(trust('127.0.0.1', 1)).toBe(false);
    expect(trust('127.0.0.2', 0)).toBe(false);
  });
});

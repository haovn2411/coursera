import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { account, clean, origin, testApp } from './helpers/app';

describe('account and cookie authentication', () => {
  let app: INestApplication;
  const db = new PrismaClient();
  beforeAll(async () => {
    app = await testApp();
  });
  beforeEach(async () => {
    await clean(db);
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });
  const signup = (body: object) =>
    request(app.getHttpServer()).post('/api/auth/register').set('Origin', origin).send(body);
  it('registers a normalized unique email without exposing the password hash', async () => {
    const body = { name: '  An  ', email: '  An@Example.Test  ', password: 'a'.repeat(10) };
    const response = await signup(body);
    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: expect.any(String), name: 'An', email: 'an@example.test' });
    expect(response.headers['set-cookie'][0]).toMatch(/HttpOnly/);
    expect(response.headers['set-cookie'][0]).toMatch(/SameSite=Lax/);
    expect(response.headers['set-cookie'][0]).toMatch(/Max-Age=900/);
    const saved = await db.user.findUniqueOrThrow({ where: { email: 'an@example.test' } });
    expect(saved.passwordHash).not.toBe(body.password);
    expect((await signup(body)).status).toBe(409);
  });
  it('allows only one concurrent signup for the same normalized email', async () => {
    const input = { name: 'An', email: 'race@example.test', password: 'a'.repeat(10) };
    const responses = await Promise.all([
      signup(input),
      signup({ ...input, email: 'RACE@example.test' }),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
  });
  it.each([9, 129])('rejects a password of %i characters', async (length) => {
    expect(
      (await signup({ name: 'An', email: 'an@example.test', password: 'a'.repeat(length) })).status,
    ).toBe(400);
  });
  it('rejects unrecognized fields and empty names', async () => {
    expect(
      (await signup({ name: '  ', email: 'an@example.test', password: '0123456789' })).status,
    ).toBe(400);
    expect(
      (
        await signup({
          name: 'An',
          email: 'an@example.test',
          password: '0123456789',
          ownerId: 'anything',
        })
      ).status,
    ).toBe(400);
  });
  it('logs in with normalized email and returns one generic error for wrong credentials', async () => {
    const user = await account(app);
    const login = (email: string, password: string) =>
      request(app.getHttpServer())
        .post('/api/auth/login')
        .set('Origin', origin)
        .send({ email, password });
    const success = await login(user.email.toUpperCase(), 'secure-password-123');
    expect(success.status).toBe(200);
    expect(success.body).toEqual(user.user);
    const wrongPassword = await login(user.email, 'wrong-password');
    const wrongEmail = await login('absent@example.test', 'wrong-password');
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body).toEqual(wrongEmail.body);
  });
  it('returns the account only for a valid non-expired cookie, never a query token', async () => {
    const user = await account(app);
    expect(
      (await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', user.cookie)).body,
    ).toEqual(user.user);
    expect((await request(app.getHttpServer()).get('/api/auth/me')).status).toBe(401);
    expect(
      (await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', 'access_token=broken'))
        .status,
    ).toBe(401);
    const token = new JwtService().sign(
      { sub: user.user.id },
      { secret: process.env.JWT_SECRET, expiresIn: -1 },
    );
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/auth/me')
          .set('Cookie', `access_token=${token}`)
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/auth/me')
          .query({ token: user.cookie.split('=')[1] })
      ).status,
    ).toBe(401);
  });
  it('rejects mutations from another origin or without an Origin', async () => {
    for (const source of ['', 'https://attacker.example']) {
      expect(
        (
          await request(app.getHttpServer())
            .post('/api/auth/login')
            .set('Origin', source)
            .send({ email: 'a@example.test', password: '0123456789' })
        ).status,
      ).toBe(403);
    }
  });
  it('clears exactly the authentication cookie on logout', async () => {
    const user = await account(app);
    const response = await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Origin', origin)
      .set('Cookie', user.cookie);
    expect(response.status).toBe(200);
    expect(response.headers['set-cookie'][0]).toMatch(/access_token=;/);
    expect(response.headers['set-cookie'][0]).toMatch(/Path=\//);
    expect(response.headers['set-cookie'][0]).toMatch(/HttpOnly/);
  });
  it('rate limits repeated authentication attempts', async () => {
    process.env.AUTH_RATE_LIMIT = '2';
    const limited = await testApp();
    try {
      const login = () =>
        request(limited.getHttpServer())
          .post('/api/auth/login')
          .set('Origin', origin)
          .send({ email: 'a@example.test', password: '0123456789' });
      await login();
      await login();
      expect((await login()).status).toBe(429);
    } finally {
      process.env.AUTH_RATE_LIMIT = '1000';
      await limited.close();
    }
  });
});

import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../src/app.module';

describe('health HTTP boundaries', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  it('keeps liveness independent of external services', async () => {
    const response = await request(app.getHttpServer()).get('/api/health/live');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
  it('reports ready only with the current migrated database', async () => {
    const response = await request(app.getHttpServer()).get('/api/health/ready');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
  it('reports unavailable rather than ready when database cannot be reached', async () => {
    const old = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://nobody:no@127.0.0.1:1/missing?connect_timeout=1';
    const isolated = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const broken = isolated.createNestApplication();
    broken.setGlobalPrefix('api');
    await broken.init();
    try {
      expect((await request(broken.getHttpServer()).get('/api/health/ready')).status).toBe(503);
    } finally {
      process.env.DATABASE_URL = old;
      await broken.close();
    }
  });
  it('rejects a reachable database with no migrated application tables', async () => {
    const db = new PrismaClient();
    await db.$executeRawUnsafe('CREATE SCHEMA IF NOT EXISTS unmigrated_test');
    const old = process.env.DATABASE_URL;
    process.env.DATABASE_URL = old + '?schema=unmigrated_test';
    const isolated = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const broken = isolated.createNestApplication();
    broken.setGlobalPrefix('api');
    await broken.init();
    try {
      expect((await request(broken.getHttpServer()).get('/api/health/ready')).status).toBe(503);
    } finally {
      process.env.DATABASE_URL = old;
      await broken.close();
      await db.$disconnect();
    }
  });
});

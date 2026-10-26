import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { configureApp } from '../../src/bootstrap';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../../src/app.module';

export const origin = 'http://localhost:3000';
export async function testApp(): Promise<INestApplication> {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = configureApp(module.createNestApplication({ bodyParser: false }));
  await app.init();
  return app;
}
export async function clean(db: PrismaClient) {
  if (!process.env.DATABASE_URL?.includes('/courses_test'))
    throw new Error('Refusing to clear non-test database');
  await db.video.deleteMany();
  await db.course.deleteMany();
  await db.user.deleteMany();
  await db.storageDeletionJob.deleteMany();
}
export async function account(app: INestApplication) {
  const email = `${randomUUID()}@example.test`;
  const response = await request(app.getHttpServer())
    .post('/api/auth/register')
    .set('Origin', origin)
    .send({ name: 'Người học', email, password: 'secure-password-123' });
  if (response.status !== 201)
    throw new Error(`Signup fixture failed ${response.status}: ${JSON.stringify(response.body)}`);
  return {
    user: response.body as { id: string; name: string; email: string },
    cookie: response.headers['set-cookie'][0].split(';')[0],
    email,
  };
}

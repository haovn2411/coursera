import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { StorageService } from '../src/storage/storage.service';
import { MemoryStorage } from './helpers/storage';
import { account, clean, origin } from './helpers/app';

describe('video upload and access policy with real PostgreSQL', () => {
  const db = new PrismaClient();
  const storage = new MemoryStorage();
  let app: INestApplication;
  let owner: Awaited<ReturnType<typeof account>>, other: Awaited<ReturnType<typeof account>>;
  let courseId: string;
  const intent = (
    input: object = { title: 'Bài học', contentType: 'video/mp4', sizeBytes: 10 },
    cookie?: string,
  ) =>
    request(app.getHttpServer())
      .post(`/api/courses/${courseId}/videos/upload-intent`)
      .set('Origin', origin)
      .set('Cookie', cookie ?? owner.cookie)
      .send(input);
  const complete = (id: string, cookie?: string) =>
    request(app.getHttpServer())
      .post(`/api/videos/${id}/complete`)
      .set('Origin', origin)
      .set('Cookie', cookie ?? owner.cookie);
  const playback = (id: string, cookie?: string) => {
    const req = request(app.getHttpServer()).get(`/api/videos/${id}/playback`);
    return cookie ? req.set('Cookie', cookie) : req;
  };
  async function ready(title = 'Bài học') {
    const upload = await intent({ title, contentType: 'video/mp4', sizeBytes: 10 });
    if (upload.status !== 201) throw new Error(`intent failed ${upload.status}`);
    storage.objects.set(upload.body.upload.fields.key, { contentType: 'video/mp4', sizeBytes: 10 });
    expect((await complete(upload.body.videoId)).status).toBe(200);
    return upload.body;
  }
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StorageService)
      .useValue(storage)
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
  });
  beforeEach(async () => {
    await clean(db);
    storage.objects.clear();
    storage.unavailable = false;
    owner = await account(app);
    other = await account(app);
    courseId = (await db.course.create({ data: { ownerId: owner.user.id, title: 'Video course' } }))
      .id;
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });
  it('reserves an owner-only upload with a random staging key and validates MIME and size', async () => {
    expect((await intent(undefined, other.cookie)).status).toBe(404);
    for (const input of [
      { title: 'Bài', contentType: 'text/html', sizeBytes: 10 },
      { title: 'Bài', contentType: 'video/mp4', sizeBytes: 1073741825 },
      { title: 'Bài', contentType: 'video/webm', sizeBytes: 0 },
      { title: '  ', contentType: 'video/webm', sizeBytes: 1 },
    ])
      expect((await intent(input)).status).toBe(400);
    const upload = await intent();
    expect(upload.status).toBe(201);
    expect(upload.body.upload.expiresIn).toBe(600);
    expect(upload.body.upload.fields.key).toMatch(/^staging\/[a-f0-9-]+$/);
    expect((await db.video.findUniqueOrThrow({ where: { id: upload.body.videoId } })).status).toBe(
      'PENDING',
    );
    expect((await playback(upload.body.videoId, owner.cookie)).status).toBe(404);
  });
  it('does not complete a missing/mismatched upload and completes a valid one idempotently', async () => {
    const upload = (await intent()).body;
    expect((await complete(upload.videoId)).status).toBe(409);
    storage.objects.set(upload.upload.fields.key, { contentType: 'video/mp4', sizeBytes: 9 });
    expect((await complete(upload.videoId)).status).toBe(409);
    storage.objects.set(upload.upload.fields.key, { contentType: 'text/html', sizeBytes: 10 });
    expect((await complete(upload.videoId)).status).toBe(409);
    storage.objects.set(upload.upload.fields.key, { contentType: 'video/mp4', sizeBytes: 10 });
    expect((await complete(upload.videoId, other.cookie)).status).toBe(404);
    expect((await complete(upload.videoId)).body.status).toBe('READY');
    expect((await complete(upload.videoId)).body.status).toBe('READY');
    const final = await db.video.findUniqueOrThrow({ where: { id: upload.videoId } });
    expect(final.objectKey).not.toBe(upload.upload.fields.key);
    storage.objects.set(upload.upload.fields.key, { contentType: 'text/html', sizeBytes: 999 });
    expect(storage.objects.get(final.objectKey)).toEqual({
      contentType: 'video/mp4',
      sizeBytes: 10,
    });
  });
  it('permits free public playback only after publication, never another owners draft', async () => {
    const upload = await ready();
    expect((await playback(upload.videoId)).status).toBe(404);
    expect((await playback(upload.videoId, other.cookie)).status).toBe(404);
    expect((await playback(upload.videoId, owner.cookie)).body.expiresIn).toBe(900);
    await request(app.getHttpServer())
      .post(`/api/courses/${courseId}/publish`)
      .set('Origin', origin)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect((await playback(upload.videoId)).body.url).toContain('signed=yes');
  });
  it('keeps concurrent quota reservations and positions atomic, counting PENDING files', async () => {
    process.env.MAX_USER_STORAGE_BYTES = '15';
    try {
      const responses = await Promise.all([intent(), intent()]);
      expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await db.video.count()).toBe(1);
    } finally {
      delete process.env.MAX_USER_STORAGE_BYTES;
    }
    process.env.MAX_COURSE_VIDEOS = '2';
    try {
      const responses = await Promise.all([intent(), intent()]);
      expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
      const videos = await db.video.findMany({ orderBy: { position: 'asc' } });
      expect(videos.map((v) => v.position)).toEqual([0, 1]);
    } finally {
      delete process.env.MAX_COURSE_VIDEOS;
    }
  });
  it('reorders exactly all ready lessons and keeps pending positions unique', async () => {
    const first = await ready('Một'),
      second = await ready('Hai');
    await intent();
    const reorder = (ids: string[], cookie = owner.cookie) =>
      request(app.getHttpServer())
        .put(`/api/courses/${courseId}/video-order`)
        .set('Origin', origin)
        .set('Cookie', cookie)
        .send({ videoIds: ids });
    expect((await reorder([second.videoId])).status).toBe(400);
    expect((await reorder([second.videoId, second.videoId])).status).toBe(400);
    expect((await reorder([second.videoId, first.videoId], other.cookie)).status).toBe(404);
    expect((await reorder([second.videoId, first.videoId])).status).toBe(200);
    const videos = await db.video.findMany({ where: { courseId }, orderBy: { position: 'asc' } });
    expect(videos.slice(0, 2).map((v) => v.id)).toEqual([second.videoId, first.videoId]);
    expect(new Set(videos.map((v) => v.position)).size).toBe(3);
  });
  it('queues idempotent object deletion and blocks deleting the last published lesson', async () => {
    const upload = await ready();
    await db.course.update({ where: { id: courseId }, data: { status: 'PUBLISHED' } });
    const remove = (cookie = owner.cookie) =>
      request(app.getHttpServer())
        .delete(`/api/videos/${upload.videoId}`)
        .set('Origin', origin)
        .set('Cookie', cookie);
    expect((await remove(other.cookie)).status).toBe(404);
    expect((await remove()).status).toBe(409);
    await db.course.update({ where: { id: courseId }, data: { status: 'DRAFT' } });
    expect((await remove()).status).toBe(204);
    expect((await remove()).status).toBe(204);
    expect((await playback(upload.videoId, owner.cookie)).status).toBe(404);
    expect(await db.storageDeletionJob.count()).toBeGreaterThanOrEqual(1);
  });
  it('deletes a course and transactionally schedules every object for cleanup', async () => {
    await ready();
    await intent();
    expect(
      (
        await request(app.getHttpServer())
          .delete(`/api/courses/${courseId}`)
          .set('Origin', origin)
          .set('Cookie', other.cookie)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app.getHttpServer())
          .delete(`/api/courses/${courseId}`)
          .set('Origin', origin)
          .set('Cookie', owner.cookie)
      ).status,
    ).toBe(204);
    expect(await db.course.count()).toBe(0);
    expect(await db.video.count()).toBe(0);
    expect(await db.storageDeletionJob.count()).toBeGreaterThanOrEqual(2);
  });
});

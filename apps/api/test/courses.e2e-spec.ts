import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { account, clean, origin, testApp } from './helpers/app';

describe('courses and owner dashboard', () => {
  const db = new PrismaClient();
  let app: INestApplication;
  let owner: Awaited<ReturnType<typeof account>>;
  let other: Awaited<ReturnType<typeof account>>;
  const create = (
    cookie: string,
    data = { title: ' NestJS căn bản ', description: 'Học miễn phí' },
  ) =>
    request(app.getHttpServer())
      .post('/api/courses')
      .set('Origin', origin)
      .set('Cookie', cookie)
      .send(data);
  beforeAll(async () => {
    app = await testApp();
  });
  beforeEach(async () => {
    await clean(db);
    owner = await account(app);
    other = await account(app);
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });
  it('creates a draft visible only to its owner, never in the public catalog', async () => {
    const created = await create(owner.cookie);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      title: 'NestJS căn bản',
      status: 'DRAFT',
      ownerId: owner.user.id,
    });
    const id = created.body.id;
    expect((await request(app.getHttpServer()).get(`/api/courses/${id}`)).status).toBe(404);
    expect(
      (await request(app.getHttpServer()).get(`/api/courses/${id}`).set('Cookie', other.cookie))
        .status,
    ).toBe(404);
    expect(
      (await request(app.getHttpServer()).get(`/api/courses/${id}`).set('Cookie', owner.cookie))
        .status,
    ).toBe(200);
    expect((await request(app.getHttpServer()).get('/api/courses')).body).toMatchObject({
      items: [],
      total: 0,
      page: 1,
    });
  });
  it('enforces ownership on edit, publish, unpublish and delete', async () => {
    const id = (await create(owner.cookie)).body.id;
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/courses')
          .set('Origin', origin)
          .send({ title: 'No' })
      ).status,
    ).toBe(401);
    for (const action of ['publish', 'unpublish']) {
      expect(
        (
          await request(app.getHttpServer())
            .post(`/api/courses/${id}/${action}`)
            .set('Origin', origin)
            .set('Cookie', other.cookie)
        ).status,
      ).toBe(404);
    }
    expect(
      (
        await request(app.getHttpServer())
          .patch(`/api/courses/${id}`)
          .set('Origin', origin)
          .set('Cookie', other.cookie)
          .send({ title: 'Stolen' })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app.getHttpServer())
          .delete(`/api/courses/${id}`)
          .set('Origin', origin)
          .set('Cookie', other.cookie)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app.getHttpServer())
          .patch(`/api/courses/${id}`)
          .set('Origin', origin)
          .set('Cookie', owner.cookie)
          .send({ title: 'Đã cập nhật' })
      ).body.title,
    ).toBe('Đã cập nhật');
  });
  it('validates UUID, nonempty title, field ownership and pagination limits', async () => {
    expect((await create(owner.cookie, { title: '   ', description: '' })).status).toBe(400);
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/courses')
          .set('Origin', origin)
          .set('Cookie', owner.cookie)
          .send({ title: 'Name', ownerId: other.user.id })
      ).status,
    ).toBe(400);
    expect((await request(app.getHttpServer()).get('/api/courses/not-an-id')).status).toBe(400);
    for (const query of ['page=0', 'limit=51', 'page=abc', 'query=' + 'x'.repeat(201)]) {
      expect((await request(app.getHttpServer()).get('/api/courses?' + query)).status).toBe(400);
    }
  });
  it.each(['title', 'description'])(
    'rejects null %s on patch without changing saved metadata',
    async (field) => {
      const course = (await create(owner.cookie)).body;
      const response = await request(app.getHttpServer())
        .patch(`/api/courses/${course.id}`)
        .set('Origin', origin)
        .set('Cookie', owner.cookie)
        .send({ [field]: null });
      expect(response.status).toBe(400);
      const saved = await db.course.findUniqueOrThrow({ where: { id: course.id } });
      expect(saved.title).toBe(course.title);
      expect(saved.description).toBe(course.description);
      expect(
        (
          await request(app.getHttpServer())
            .patch(`/api/courses/${course.id}`)
            .set('Origin', origin)
            .set('Cookie', owner.cookie)
            .send({})
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app.getHttpServer())
            .patch(`/api/courses/${course.id}`)
            .set('Origin', origin)
            .set('Cookie', owner.cookie)
            .send({ description: '' })
        ).status,
      ).toBe(200);
    },
  );
  it('requires a READY video for publishing and hides content again after unpublish', async () => {
    const id = (await create(owner.cookie)).body.id;
    const publish = () =>
      request(app.getHttpServer())
        .post(`/api/courses/${id}/publish`)
        .set('Origin', origin)
        .set('Cookie', owner.cookie);
    expect((await publish()).status).toBe(409);
    const video = await db.video.create({
      data: {
        courseId: id,
        title: 'Bài một',
        position: 0,
        objectKey: 'private-key',
        contentType: 'video/mp4',
        sizeBytes: 10,
        status: 'READY',
      },
    });
    await db.video.create({
      data: {
        courseId: id,
        title: 'Đang tải',
        position: 1,
        objectKey: 'pending-key',
        contentType: 'video/mp4',
        sizeBytes: 10,
      },
    });
    expect((await publish()).body.status).toBe('PUBLISHED');
    const detail = await request(app.getHttpServer()).get(`/api/courses/${id}`);
    expect(detail.body.videos).toHaveLength(1);
    expect(detail.body.videos[0].id).toBe(video.id);
    expect(JSON.stringify(detail.body)).not.toContain('private-key');
    expect(JSON.stringify(detail.body)).not.toContain('passwordHash');
    const list = await request(app.getHttpServer()).get('/api/courses?query=căn%20bản&limit=1');
    expect(list.body.total).toBe(1);
    expect(list.body.items[0]._count.videos).toBe(1);
    expect((await request(app.getHttpServer()).get('/api/courses?page=99')).body.items).toEqual([]);
    expect(
      (
        await request(app.getHttpServer())
          .post(`/api/courses/${id}/unpublish`)
          .set('Origin', origin)
          .set('Cookie', owner.cookie)
      ).body.status,
    ).toBe('DRAFT');
    expect((await request(app.getHttpServer()).get(`/api/courses/${id}`)).status).toBe(404);
  });
  it('counts only the signed-in owners content with ready videos, including empty state', async () => {
    expect((await request(app.getHttpServer()).get('/api/dashboard')).status).toBe(401);
    expect(
      (await request(app.getHttpServer()).get('/api/dashboard').set('Cookie', owner.cookie)).body,
    ).toEqual({ courseCount: 0, publishedCourseCount: 0, videoCount: 0 });
    const id = (await create(owner.cookie)).body.id;
    await create(other.cookie);
    await db.video.create({
      data: {
        courseId: id,
        title: 'Bài',
        position: 0,
        objectKey: 'one',
        sizeBytes: 10,
        contentType: 'video/webm',
        status: 'READY',
      },
    });
    await db.video.create({
      data: {
        courseId: id,
        title: 'Đang tải',
        position: 1,
        objectKey: 'two',
        sizeBytes: 10,
        contentType: 'video/webm',
      },
    });
    await db.course.update({ where: { id }, data: { status: 'PUBLISHED' } });
    expect(
      (await request(app.getHttpServer()).get('/api/dashboard').set('Cookie', owner.cookie)).body,
    ).toEqual({ courseCount: 1, publishedCourseCount: 1, videoCount: 1 });
    const mine = await request(app.getHttpServer())
      .get('/api/dashboard/courses')
      .set('Cookie', owner.cookie);
    expect(mine.body.items.map((c: { id: string }) => c.id)).toEqual([id]);
  });
});

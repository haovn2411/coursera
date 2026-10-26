import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { StorageCleanupService } from '../src/jobs/storage-cleanup.service';
import { PrismaService } from '../src/database/prisma.service';
import { StorageService } from '../src/storage/storage.service';
import { MemoryStorage } from './helpers/storage';
import { clean } from './helpers/app';

describe('durable cleanup and stale uploads', () => {
  const db = new PrismaClient();
  const storage = new MemoryStorage();
  const worker = () =>
    new StorageCleanupService(db as PrismaService, storage as unknown as StorageService);
  beforeEach(async () => {
    await clean(db);
    storage.objects.clear();
    storage.unavailable = false;
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  it('retains a failed deletion across worker restart and retries it later', async () => {
    const now = new Date();
    storage.objects.set('videos/one', { sizeBytes: 10, contentType: 'video/mp4' });
    const job = await db.storageDeletionJob.create({
      data: { objectKey: 'videos/one', nextAttemptAt: now },
    });
    storage.unavailable = true;
    expect(await worker().runBatch(now)).toEqual({ processed: 0, failed: 1 });
    const failed = await db.storageDeletionJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(failed.attempts).toBe(1);
    expect(failed.nextAttemptAt.getTime()).toBeGreaterThan(now.getTime());
    storage.unavailable = false;
    expect(await worker().runBatch(new Date(now.getTime() + 3600_000))).toEqual({
      processed: 1,
      failed: 0,
    });
    expect(await db.storageDeletionJob.count()).toBe(0);
    expect(storage.objects.has('videos/one')).toBe(false);
  });
  it('does not double-claim a job across concurrent workers or consume a future lease', async () => {
    const now = new Date();
    await db.storageDeletionJob.create({
      data: { objectKey: 'absent', nextAttemptAt: new Date(now.getTime() - 1000) },
    });
    const results = await Promise.all([worker().runBatch(now), worker().runBatch(now)]);
    expect(results.reduce((sum, r) => sum + r.processed, 0)).toBe(1);
    await db.storageDeletionJob.create({
      data: {
        objectKey: 'leased',
        leaseUntil: new Date(now.getTime() + 60000),
        leaseToken: randomUUID(),
      },
    });
    expect(await worker().runBatch(now)).toEqual({ processed: 0, failed: 0 });
    expect(await db.storageDeletionJob.count()).toBe(1);
  });
  it('expires only pending uploads older than 24 hours, releasing quota and cleaning both keys', async () => {
    const now = new Date();
    const user = await db.user.create({
      data: { name: 'An', email: 'an@example.test', passwordHash: 'unused' },
    });
    const course = await db.course.create({ data: { title: 'Course', ownerId: user.id } });
    const expired = await db.video.create({
      data: {
        courseId: course.id,
        title: 'Old',
        position: 0,
        contentType: 'video/mp4',
        sizeBytes: 10,
        objectKey: 'staging/old',
        createdAt: new Date(now.getTime() - 25 * 3600_000),
      },
    });
    const fresh = await db.video.create({
      data: {
        courseId: course.id,
        title: 'New',
        position: 1,
        contentType: 'video/mp4',
        sizeBytes: 10,
        objectKey: 'staging/new',
        createdAt: now,
      },
    });
    const ready = await db.video.create({
      data: {
        courseId: course.id,
        title: 'Ready',
        position: 2,
        contentType: 'video/mp4',
        sizeBytes: 10,
        objectKey: 'videos/ready',
        status: 'READY',
        createdAt: new Date(now.getTime() - 48 * 3600_000),
      },
    });
    storage.objects.set('staging/old', { sizeBytes: 10, contentType: 'video/mp4' });
    storage.objects.set(`videos/${expired.id}`, { sizeBytes: 10, contentType: 'video/mp4' });
    await worker().runBatch(new Date(now.getTime() + 1000));
    expect(await db.video.findUnique({ where: { id: expired.id } })).toBeNull();
    expect(await db.video.findMany({ select: { id: true }, orderBy: { position: 'asc' } })).toEqual(
      [{ id: fresh.id }, { id: ready.id }],
    );
    expect(storage.objects.has('staging/old')).toBe(false);
    expect(storage.objects.has(`videos/${expired.id}`)).toBe(false);
  });
});

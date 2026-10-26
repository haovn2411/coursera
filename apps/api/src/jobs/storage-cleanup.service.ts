import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { StorageDeletionJob } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';
import { StorageService } from '../storage/storage.service';
import { ownedCourse } from '../courses/ownership';
import { queueVideoDeletion } from './deletion';
@Injectable()
export class StorageCleanupService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly logger = new Logger(StorageCleanupService.name);
  constructor(
    protected readonly db: PrismaService,
    protected readonly storage: StorageService,
  ) {}
  onModuleInit() {
    if (process.env.JOBS_ENABLED === 'false') return;
    this.timer = setInterval(() => {
      if (this.running) return;
      this.running = true;
      this.runBatch(new Date())
        .catch(() => this.logger.error('Storage cleanup failed; will retry'))
        .finally(() => {
          this.running = false;
        });
    }, 30000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  async runBatch(now: Date): Promise<{ processed: number; failed: number }> {
    const cutoff = new Date(now.getTime() - 24 * 3600_000);
    const stale = await this.db.video.findMany({
      where: { status: 'PENDING', createdAt: { lt: cutoff } },
      select: { id: true, courseId: true, course: { select: { ownerId: true } } },
      take: 20,
    });
    for (const item of stale) {
      await this.db.$transaction(async (tx) => {
        if (!(await tx.course.findUnique({ where: { id: item.courseId } }))) return;
        await ownedCourse(tx, item.course.ownerId, item.courseId);
        const video = await tx.video.findFirst({
          where: { id: item.id, status: 'PENDING', createdAt: { lt: cutoff } },
        });
        if (!video) return;
        await queueVideoDeletion(tx, video);
        await tx.video.delete({ where: { id: video.id } });
      });
    }
    const leaseToken = randomUUID();
    const leaseUntil = new Date(now.getTime() + 120000);
    const jobs = await this.db.$queryRaw<StorageDeletionJob[]>`
      UPDATE "StorageDeletionJob" SET "leaseUntil" = ${leaseUntil}, "leaseToken" = ${leaseToken}
      WHERE id IN (SELECT id FROM "StorageDeletionJob"
        WHERE "nextAttemptAt" <= ${now} AND ("leaseUntil" IS NULL OR "leaseUntil" <= ${now})
        ORDER BY "nextAttemptAt" LIMIT 20 FOR UPDATE SKIP LOCKED)
      RETURNING *`;
    let processed = 0,
      failed = 0;
    for (const job of jobs) {
      try {
        await this.storage.delete(job.objectKey);
        const result = await this.db.storageDeletionJob.deleteMany({
          where: { id: job.id, leaseToken },
        });
        processed += result.count;
      } catch {
        failed++;
        const delay = Math.min(3600_000, 1000 * 2 ** Math.min(job.attempts + 1, 12));
        await this.db.storageDeletionJob.updateMany({
          where: { id: job.id, leaseToken },
          data: {
            attempts: { increment: 1 },
            nextAttemptAt: new Date(now.getTime() + delay),
            leaseUntil: null,
            leaseToken: null,
          },
        });
      }
    }
    return { processed, failed };
  }
}

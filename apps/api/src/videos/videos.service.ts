import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';
import { ownedCourse } from '../courses/ownership';
import { StorageService } from '../storage/storage.service';
import { queueDeletion, queueVideoDeletion } from '../jobs/deletion';
import { UploadIntentDto } from './dto';
const summary = { id: true, title: true, position: true, status: true };
@Injectable()
export class VideosService {
  constructor(
    private readonly db: PrismaService,
    private readonly storage: StorageService,
  ) {}
  async createIntent(ownerId: string, courseId: string, input: UploadIntentDto) {
    if (input.sizeBytes > Number(process.env.MAX_VIDEO_BYTES ?? 1073741824))
      throw new BadRequestException('Video vượt giới hạn dung lượng');
    return this.db.$transaction(
      async (tx) => {
        await ownedCourse(tx, ownerId, courseId);
        const count = await tx.video.count({ where: { courseId } });
        const total = await tx.video.aggregate({
          where: { course: { ownerId } },
          _sum: { sizeBytes: true },
        });
        if (
          count >= Number(process.env.MAX_COURSE_VIDEOS ?? 100) ||
          (total._sum.sizeBytes ?? 0n) + BigInt(input.sizeBytes) >
            BigInt(process.env.MAX_USER_STORAGE_BYTES ?? 10737418240)
        )
          throw new ConflictException('Đã đạt giới hạn video hoặc dung lượng tài khoản');
        const max = await tx.video.aggregate({ where: { courseId }, _max: { position: true } });
        const key = `staging/${randomUUID()}`;
        const video = await tx.video.create({
          data: {
            courseId,
            title: input.title,
            contentType: input.contentType,
            sizeBytes: input.sizeBytes,
            position: (max._max.position ?? -1) + 1,
            objectKey: key,
          },
        });
        const upload = await this.storage.createUpload({
          key,
          contentType: input.contentType,
          sizeBytes: input.sizeBytes,
        });
        return { videoId: video.id, upload };
      },
      { timeout: 30000 },
    );
  }
  async complete(ownerId: string, id: string) {
    const original = await this.db.video.findUnique({ where: { id } });
    if (!original) throw new NotFoundException();
    return this.db.$transaction(
      async (tx) => {
        await ownedCourse(tx, ownerId, original.courseId);
        const video = await tx.video.findUnique({ where: { id } });
        if (!video) throw new NotFoundException();
        if (video.status === 'READY')
          return tx.video.findUniqueOrThrow({ where: { id }, select: summary });
        if (video.createdAt.getTime() < Date.now() - 24 * 3600_000)
          throw new ConflictException('Upload đã hết hạn');
        const info = await this.storage.head(video.objectKey);
        if (
          !info ||
          info.sizeBytes !== Number(video.sizeBytes) ||
          info.contentType !== video.contentType
        )
          throw new ConflictException('File chưa có hoặc không khớp thông tin upload');
        const finalKey = `videos/${id}`;
        await this.storage.copy(video.objectKey, finalKey);
        const final = await this.storage.head(finalKey);
        if (
          !final ||
          final.sizeBytes !== Number(video.sizeBytes) ||
          final.contentType !== video.contentType
        )
          throw new ConflictException('Không thể xác minh video hoàn tất');
        await queueDeletion(
          tx,
          video.objectKey,
          new Date(video.createdAt.getTime() + 24 * 3600_000),
        );
        return tx.video.update({
          where: { id },
          data: { status: 'READY', objectKey: finalKey },
          select: summary,
        });
      },
      { timeout: 30000 },
    );
  }
  async playback(id: string, actorId?: string) {
    const video = await this.db.video.findUnique({ where: { id }, include: { course: true } });
    if (
      !video ||
      video.status !== 'READY' ||
      (video.course.status !== 'PUBLISHED' && video.course.ownerId !== actorId)
    )
      throw new NotFoundException();
    return this.storage.playback(video.objectKey);
  }
  async reorder(ownerId: string, courseId: string, ids: string[]) {
    await this.db.$transaction(async (tx) => {
      await ownedCourse(tx, ownerId, courseId);
      const all = await tx.video.findMany({ where: { courseId }, orderBy: { position: 'asc' } });
      const ready = all.filter((v) => v.status === 'READY');
      if (
        ready.length !== ids.length ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !ready.some((v) => v.id === id))
      )
        throw new BadRequestException(
          'Danh sách phải chứa đủ và chỉ các video hoàn tất của khóa học',
        );
      const ordered = [...ids, ...all.filter((v) => v.status === 'PENDING').map((v) => v.id)];
      for (let i = 0; i < all.length; i++)
        await tx.video.update({ where: { id: all[i].id }, data: { position: -i - 1 } });
      for (let i = 0; i < ordered.length; i++)
        await tx.video.update({ where: { id: ordered[i] }, data: { position: i } });
    });
    return { ok: true };
  }
  async remove(ownerId: string, id: string) {
    const original = await this.db.video.findUnique({ where: { id } });
    if (!original) return;
    await this.db.$transaction(async (tx) => {
      const course = await ownedCourse(tx, ownerId, original.courseId);
      const video = await tx.video.findUnique({ where: { id } });
      if (!video) return;
      if (
        video.status === 'READY' &&
        course.status === 'PUBLISHED' &&
        (await tx.video.count({ where: { courseId: course.id, status: 'READY' } })) <= 1
      )
        throw new ConflictException('Hãy gỡ xuất bản trước khi xóa video cuối cùng');
      await queueVideoDeletion(tx, video);
      await tx.video.delete({ where: { id } });
    });
  }
}

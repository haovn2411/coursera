import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CourseInputDto, ListDto, UpdateCourseDto } from './dto';
import { ownedCourse } from './ownership';
import { queueVideoDeletion } from '../jobs/deletion';
const summary = {
  owner: { select: { id: true, name: true } },
  _count: { select: { videos: { where: { status: 'READY' as const } } } },
};
const videoSelect = { id: true, title: true, position: true, status: true };
@Injectable()
export class CoursesService {
  constructor(private readonly db: PrismaService) {}
  async list(input: ListDto, ownerId?: string) {
    const where: Prisma.CourseWhereInput = {
      ...(ownerId ? { ownerId } : { status: 'PUBLISHED' }),
      ...(input.query?.trim()
        ? { title: { contains: input.query.trim(), mode: 'insensitive' } }
        : {}),
    };
    const [items, total] = await this.db.$transaction([
      this.db.course.findMany({
        where,
        include: summary,
        skip: (input.page - 1) * input.limit,
        take: input.limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.db.course.count({ where }),
    ]);
    return { items, total, page: input.page, limit: input.limit };
  }
  async get(id: string, actorId?: string) {
    const course = await this.db.course.findUnique({ where: { id } });
    if (!course || (course.status !== 'PUBLISHED' && course.ownerId !== actorId))
      throw new NotFoundException('Không tìm thấy khóa học');
    return this.db.course.findUniqueOrThrow({
      where: { id },
      include: {
        ...summary,
        videos: {
          where: course.ownerId === actorId ? {} : { status: 'READY' },
          select: videoSelect,
          orderBy: { position: 'asc' },
        },
      },
    });
  }
  async create(ownerId: string, input: CourseInputDto) {
    const course = await this.db.course.create({
      data: { ownerId, title: input.title, description: input.description ?? '' },
    });
    return this.get(course.id, ownerId);
  }
  async update(ownerId: string, id: string, input: UpdateCourseDto) {
    await this.db.$transaction(async (tx) => {
      await ownedCourse(tx, ownerId, id);
      await tx.course.update({ where: { id }, data: input });
    });
    return this.get(id, ownerId);
  }
  async remove(ownerId: string, id: string) {
    await this.db.$transaction(async (tx) => {
      await ownedCourse(tx, ownerId, id);
      const videos = await tx.video.findMany({ where: { courseId: id } });
      for (const video of videos) await queueVideoDeletion(tx, video);
      await tx.course.delete({ where: { id } });
    });
  }
  async setPublished(ownerId: string, id: string, publish: boolean) {
    await this.db.$transaction(async (tx) => {
      await ownedCourse(tx, ownerId, id);
      if (publish && !(await tx.video.count({ where: { courseId: id, status: 'READY' } })))
        throw new ConflictException('Cần ít nhất một video hoàn tất trước khi xuất bản');
      await tx.course.update({ where: { id }, data: { status: publish ? 'PUBLISHED' : 'DRAFT' } });
    });
    return this.get(id, ownerId);
  }
}

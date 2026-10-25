import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
@Injectable()
export class DashboardService {
  constructor(private readonly db: PrismaService) {}
  async summary(ownerId: string) {
    const [courseCount, publishedCourseCount, videoCount] = await this.db.$transaction([
      this.db.course.count({ where: { ownerId } }),
      this.db.course.count({ where: { ownerId, status: 'PUBLISHED' } }),
      this.db.video.count({ where: { course: { ownerId }, status: 'READY' } }),
    ]);
    return { courseCount, publishedCourseCount, videoCount };
  }
}

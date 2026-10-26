import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
export async function lockOwner(tx: Prisma.TransactionClient, ownerId: string) {
  const users = await tx.$queryRaw<
    Array<{ id: string }>
  >`SELECT id FROM "User" WHERE id = ${ownerId}::uuid FOR UPDATE`;
  if (!users.length) throw new NotFoundException();
}
export async function ownedCourse(tx: Prisma.TransactionClient, ownerId: string, courseId: string) {
  await lockOwner(tx, ownerId);
  await tx.$queryRaw`SELECT id FROM "Course" WHERE id = ${courseId}::uuid FOR UPDATE`;
  const course = await tx.course.findFirst({ where: { id: courseId, ownerId } });
  if (!course) throw new NotFoundException('Không tìm thấy khóa học');
  return course;
}

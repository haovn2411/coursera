import { Prisma, Video } from '@prisma/client';
export async function queueDeletion(
  tx: Prisma.TransactionClient,
  key: string,
  notBefore = new Date(),
) {
  await tx.storageDeletionJob.upsert({
    where: { objectKey: key },
    create: { objectKey: key, nextAttemptAt: notBefore },
    update: {},
  });
}
export async function queueVideoDeletion(
  tx: Prisma.TransactionClient,
  video: Pick<Video, 'id' | 'objectKey' | 'createdAt' | 'status'>,
) {
  await queueDeletion(
    tx,
    video.objectKey,
    video.status === 'PENDING'
      ? new Date(Math.max(Date.now(), video.createdAt.getTime() + 24 * 3600_000))
      : new Date(),
  );
  if (video.status === 'PENDING') await queueDeletion(tx, `videos/${video.id}`);
}

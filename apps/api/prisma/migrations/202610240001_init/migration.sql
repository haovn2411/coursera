CREATE TYPE "CourseStatus" AS ENUM ('DRAFT', 'PUBLISHED');
CREATE TYPE "VideoStatus" AS ENUM ('PENDING', 'READY');
CREATE TABLE "User" (
  "id" UUID NOT NULL PRIMARY KEY,
  "email" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "User_email_normalized" CHECK ("email" = lower(trim("email")))
);
CREATE TABLE "Course" (
  "id" UUID NOT NULL PRIMARY KEY,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "status" "CourseStatus" NOT NULL DEFAULT 'DRAFT',
  "ownerId" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "Video" (
  "id" UUID NOT NULL PRIMARY KEY,
  "courseId" UUID NOT NULL REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "title" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "objectKey" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "sizeBytes" BIGINT NOT NULL CHECK ("sizeBytes" > 0),
  "status" "VideoStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "StorageDeletionJob" (
  "id" UUID NOT NULL PRIMARY KEY,
  "objectKey" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leaseUntil" TIMESTAMP(3),
  "leaseToken" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "Course_ownerId_createdAt_idx" ON "Course"("ownerId", "createdAt");
CREATE INDEX "Course_status_createdAt_idx" ON "Course"("status", "createdAt");
CREATE UNIQUE INDEX "Video_objectKey_key" ON "Video"("objectKey");
CREATE INDEX "Video_status_createdAt_idx" ON "Video"("status", "createdAt");
CREATE UNIQUE INDEX "Video_courseId_position_key" ON "Video"("courseId", "position");
CREATE UNIQUE INDEX "StorageDeletionJob_objectKey_key" ON "StorageDeletionJob"("objectKey");
CREATE INDEX "StorageDeletionJob_nextAttemptAt_leaseUntil_idx" ON "StorageDeletionJob"("nextAttemptAt", "leaseUntil");

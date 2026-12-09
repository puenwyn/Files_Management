-- CreateEnum
CREATE TYPE "UploadType" AS ENUM ('SINGLE', 'MULTIPART');

-- AlterTable
ALTER TABLE "FileVersion" ADD COLUMN     "uploadId" TEXT,
ADD COLUMN     "uploadType" "UploadType" NOT NULL DEFAULT 'SINGLE';

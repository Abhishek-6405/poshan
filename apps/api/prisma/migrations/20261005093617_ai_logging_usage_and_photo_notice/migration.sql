-- AlterTable
ALTER TABLE "public"."UserProfile" ADD COLUMN     "photoAiNoticeAcceptedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "public"."AiDailyUsage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "mealPhotoScans" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiDailyUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AiDailyUsage_userId_localDate_key" ON "public"."AiDailyUsage"("userId", "localDate");

-- AddForeignKey
ALTER TABLE "public"."AiDailyUsage" ADD CONSTRAINT "AiDailyUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

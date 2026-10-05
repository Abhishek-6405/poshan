-- AlterTable
ALTER TABLE "public"."CompanionState" ADD COLUMN     "buddyName" TEXT NOT NULL DEFAULT 'Mango ji',
ADD COLUMN     "buddyType" TEXT NOT NULL DEFAULT 'MANGO';

-- AlterTable
ALTER TABLE "public"."UserProfile" ADD COLUMN     "katoriSize" TEXT NOT NULL DEFAULT 'MEDIUM';

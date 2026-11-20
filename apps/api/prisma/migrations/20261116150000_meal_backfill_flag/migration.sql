-- AlterTable
ALTER TABLE "public"."MealLog" ADD COLUMN     "isBackfilled" BOOLEAN NOT NULL DEFAULT false;

-- Calendar day in the user's timezone, so a log stays on its day even if the timezone changes later.
-- Existing rows are backfilled from each user's profile timezone (default Asia/Kolkata).

-- AlterTable
ALTER TABLE "public"."MealLog" ADD COLUMN "localDate" DATE;
UPDATE "public"."MealLog" m
SET "localDate" = (m."loggedAt" AT TIME ZONE 'UTC' AT TIME ZONE COALESCE(p."timezone", 'Asia/Kolkata'))::date
FROM "public"."User" u
LEFT JOIN "public"."UserProfile" p ON p."userId" = u."id"
WHERE m."userId" = u."id";
ALTER TABLE "public"."MealLog" ALTER COLUMN "localDate" SET NOT NULL;

-- AlterTable
ALTER TABLE "public"."WeightLog" ADD COLUMN "localDate" DATE;
UPDATE "public"."WeightLog" w
SET "localDate" = (w."loggedAt" AT TIME ZONE 'UTC' AT TIME ZONE COALESCE(p."timezone", 'Asia/Kolkata'))::date
FROM "public"."User" u
LEFT JOIN "public"."UserProfile" p ON p."userId" = u."id"
WHERE w."userId" = u."id";
ALTER TABLE "public"."WeightLog" ALTER COLUMN "localDate" SET NOT NULL;

-- CreateIndex
CREATE INDEX "MealLog_userId_localDate_idx" ON "public"."MealLog"("userId", "localDate");

-- CreateIndex
CREATE INDEX "WeightLog_userId_localDate_idx" ON "public"."WeightLog"("userId", "localDate");

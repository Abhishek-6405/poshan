CREATE TYPE "public"."MealWriteKind" AS ENUM ('CREATE', 'LOG_AGAIN');

CREATE TABLE "public"."MealWriteOperation" (
    "userId" TEXT NOT NULL,
    "key" VARCHAR(36) NOT NULL,
    "operation" "public"."MealWriteKind" NOT NULL,
    "requestHash" VARCHAR(67) NOT NULL,
    "localDate" DATE NOT NULL,
    "mealId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MealWriteOperation_pkey" PRIMARY KEY ("userId", "key")
);

CREATE UNIQUE INDEX "MealWriteOperation_mealId_key"
    ON "public"."MealWriteOperation"("mealId");

ALTER TABLE "public"."MealWriteOperation"
    ADD CONSTRAINT "MealWriteOperation_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "public"."User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."MealWriteOperation"
    ADD CONSTRAINT "MealWriteOperation_mealId_fkey"
    FOREIGN KEY ("mealId") REFERENCES "public"."MealLog"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

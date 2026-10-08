-- AlterTable
ALTER TABLE "public"."Food" ADD COLUMN     "estimatedPriceInr" DOUBLE PRECISION,
ADD COLUMN     "festivalModes" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "ingredients" JSONB;

-- AlterTable
ALTER TABLE "public"."FoodNutrient" ADD COLUMN     "calciumMg" DOUBLE PRECISION,
ADD COLUMN     "ironMg" DOUBLE PRECISION,
ADD COLUMN     "vitaminB12Mcg" DOUBLE PRECISION,
ADD COLUMN     "vitaminDMcg" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "public"."UserProfile" ADD COLUMN     "fastingReminders" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "festivalEnd" DATE,
ADD COLUMN     "festivalMode" TEXT,
ADD COLUMN     "festivalStart" DATE,
ADD COLUMN     "stepsGoal" INTEGER NOT NULL DEFAULT 8000,
ADD COLUMN     "waterGoalGlasses" INTEGER NOT NULL DEFAULT 8;

-- CreateTable
CREATE TABLE "public"."FoodPriceOverride" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "foodId" TEXT NOT NULL,
    "priceInr" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FoodPriceOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."StepLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "steps" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StepLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FoodPriceOverride_userId_foodId_key" ON "public"."FoodPriceOverride"("userId", "foodId");

-- CreateIndex
CREATE UNIQUE INDEX "StepLog_userId_localDate_key" ON "public"."StepLog"("userId", "localDate");

-- AddForeignKey
ALTER TABLE "public"."FoodPriceOverride" ADD CONSTRAINT "FoodPriceOverride_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."FoodPriceOverride" ADD CONSTRAINT "FoodPriceOverride_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "public"."Food"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."StepLog" ADD CONSTRAINT "StepLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

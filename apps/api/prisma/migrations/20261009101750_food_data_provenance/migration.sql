-- CreateEnum
CREATE TYPE "public"."FoodDataStatus" AS ENUM ('ESTIMATED', 'SOURCED', 'EXPERT_VERIFIED');

-- AlterEnum
ALTER TYPE "public"."FoodSource" ADD VALUE 'INDB';

-- AlterTable
ALTER TABLE "public"."Food" ADD COLUMN     "dataStatus" "public"."FoodDataStatus" NOT NULL DEFAULT 'ESTIMATED',
ADD COLUMN     "reviewNote" TEXT,
ADD COLUMN     "sourceCode" TEXT,
ADD COLUMN     "sourceName" TEXT;

-- AlterTable
ALTER TABLE "public"."FoodNutrient" ALTER COLUMN "energyKcal" DROP NOT NULL,
ALTER COLUMN "proteinG" DROP NOT NULL,
ALTER COLUMN "carbsG" DROP NOT NULL,
ALTER COLUMN "fatG" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "Food_sourceName_sourceCode_idx" ON "public"."Food"("sourceName", "sourceCode");

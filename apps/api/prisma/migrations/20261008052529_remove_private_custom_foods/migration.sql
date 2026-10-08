/*
  Warnings:

  - You are about to drop the column `ownerId` on the `Food` table. All the data in the column will be lost.

*/
BEGIN;

LOCK TABLE "public"."Food" IN ACCESS EXCLUSIVE MODE;

DELETE FROM "public"."FoodFavorite"
WHERE "foodId" IN (SELECT "id" FROM "public"."Food" WHERE "ownerId" IS NOT NULL);

DELETE FROM "public"."FoodPriceOverride"
WHERE "foodId" IN (SELECT "id" FROM "public"."Food" WHERE "ownerId" IS NOT NULL);

DELETE FROM "public"."RecipeIngredient"
WHERE "foodId" IN (SELECT "id" FROM "public"."Food" WHERE "ownerId" IS NOT NULL);

UPDATE "public"."MealLogItem" SET "foodId" = NULL
WHERE "foodId" IN (SELECT "id" FROM "public"."Food" WHERE "ownerId" IS NOT NULL);

DELETE FROM "public"."Food" WHERE "ownerId" IS NOT NULL;

-- DropForeignKey
ALTER TABLE "public"."Food" DROP CONSTRAINT "Food_ownerId_fkey";

-- DropIndex
DROP INDEX "public"."Food_ownerId_idx";

-- AlterTable
ALTER TABLE "public"."Food" DROP COLUMN "ownerId";

COMMIT;

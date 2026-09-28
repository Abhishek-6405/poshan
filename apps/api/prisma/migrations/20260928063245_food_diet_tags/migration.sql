-- AlterTable
ALTER TABLE "public"."Food" ADD COLUMN     "containsEgg" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "containsMeat" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isJain" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isVegan" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isVegetarian" BOOLEAN NOT NULL DEFAULT false;

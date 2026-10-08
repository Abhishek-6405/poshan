-- AlterTable
ALTER TABLE "public"."Food" ADD COLUMN     "ownerId" TEXT;

-- CreateIndex
CREATE INDEX "Food_ownerId_idx" ON "public"."Food"("ownerId");

-- AddForeignKey
ALTER TABLE "public"."Food" ADD CONSTRAINT "Food_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

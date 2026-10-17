-- AlterTable
ALTER TABLE "public"."User" ADD COLUMN     "ageGuardianConsentAt" TIMESTAMP(3),
ADD COLUMN     "legalAcceptedAt" TIMESTAMP(3),
ADD COLUMN     "legalDocumentVersion" TEXT;

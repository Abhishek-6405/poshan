-- CreateEnum
CREATE TYPE "public"."XpKind" AS ENUM ('LOG_MEAL', 'ALL_MAIN_MEALS', 'PROTEIN_TARGET', 'WEIGH_IN', 'COMEBACK');

-- CreateTable
CREATE TABLE "public"."DayStatus" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "isIncomplete" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DayStatus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."XpEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "public"."XpKind" NOT NULL,
    "localDate" DATE NOT NULL,
    "xp" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "XpEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DayStatus_userId_localDate_key" ON "public"."DayStatus"("userId", "localDate");

-- CreateIndex
CREATE INDEX "XpEvent_userId_createdAt_idx" ON "public"."XpEvent"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "XpEvent_userId_kind_localDate_key" ON "public"."XpEvent"("userId", "kind", "localDate");

-- AddForeignKey
ALTER TABLE "public"."DayStatus" ADD CONSTRAINT "DayStatus_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."XpEvent" ADD CONSTRAINT "XpEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

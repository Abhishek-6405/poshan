-- CreateEnum
CREATE TYPE "public"."ParivaarCheerKind" AS ENUM ('YOU_GOT_THIS', 'PROUD_OF_YOU', 'HERE_FOR_YOU', 'LOVELY_CHECK_IN');

-- CreateEnum
CREATE TYPE "public"."TeamQuestMetric" AS ENUM ('PROTEIN', 'BREAKFAST', 'WATER');

-- CreateTable
CREATE TABLE "public"."Parivaar" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "inviteCode" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Parivaar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ParivaarMember" (
    "id" TEXT NOT NULL,
    "parivaarId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParivaarMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TeamQuestTemplate" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "metric" "public"."TeamQuestMetric" NOT NULL,
    "targetDays" INTEGER NOT NULL,
    "rewardCoins" INTEGER NOT NULL,
    "rewardXp" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamQuestTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ParivaarWeeklyQuest" (
    "id" TEXT NOT NULL,
    "parivaarId" TEXT NOT NULL,
    "questCode" TEXT NOT NULL,
    "weekStart" DATE NOT NULL,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParivaarWeeklyQuest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ParivaarQuestTick" (
    "id" TEXT NOT NULL,
    "weeklyQuestId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParivaarQuestTick_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ParivaarCheer" (
    "id" TEXT NOT NULL,
    "parivaarId" TEXT NOT NULL,
    "fromUserId" TEXT NOT NULL,
    "toUserId" TEXT NOT NULL,
    "kind" "public"."ParivaarCheerKind" NOT NULL,
    "localDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParivaarCheer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ParivaarQuestVote" (
    "id" TEXT NOT NULL,
    "parivaarId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "weekStart" DATE NOT NULL,
    "questCode" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParivaarQuestVote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Parivaar_inviteCode_key" ON "public"."Parivaar"("inviteCode");

-- CreateIndex
CREATE INDEX "Parivaar_ownerId_idx" ON "public"."Parivaar"("ownerId");

-- CreateIndex
CREATE INDEX "ParivaarMember_userId_idx" ON "public"."ParivaarMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ParivaarMember_parivaarId_userId_key" ON "public"."ParivaarMember"("parivaarId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamQuestTemplate_code_key" ON "public"."TeamQuestTemplate"("code");

-- CreateIndex
CREATE INDEX "ParivaarWeeklyQuest_questCode_idx" ON "public"."ParivaarWeeklyQuest"("questCode");

-- CreateIndex
CREATE UNIQUE INDEX "ParivaarWeeklyQuest_parivaarId_weekStart_key" ON "public"."ParivaarWeeklyQuest"("parivaarId", "weekStart");

-- CreateIndex
CREATE INDEX "ParivaarQuestTick_memberId_localDate_idx" ON "public"."ParivaarQuestTick"("memberId", "localDate");

-- CreateIndex
CREATE UNIQUE INDEX "ParivaarQuestTick_weeklyQuestId_memberId_localDate_key" ON "public"."ParivaarQuestTick"("weeklyQuestId", "memberId", "localDate");

-- CreateIndex
CREATE INDEX "ParivaarCheer_parivaarId_createdAt_idx" ON "public"."ParivaarCheer"("parivaarId", "createdAt");

-- CreateIndex
CREATE INDEX "ParivaarCheer_fromUserId_localDate_idx" ON "public"."ParivaarCheer"("fromUserId", "localDate");

-- CreateIndex
CREATE INDEX "ParivaarQuestVote_parivaarId_weekStart_questCode_idx" ON "public"."ParivaarQuestVote"("parivaarId", "weekStart", "questCode");

-- CreateIndex
CREATE UNIQUE INDEX "ParivaarQuestVote_parivaarId_userId_weekStart_key" ON "public"."ParivaarQuestVote"("parivaarId", "userId", "weekStart");

-- AddForeignKey
ALTER TABLE "public"."Parivaar" ADD CONSTRAINT "Parivaar_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ParivaarMember" ADD CONSTRAINT "ParivaarMember_parivaarId_fkey" FOREIGN KEY ("parivaarId") REFERENCES "public"."Parivaar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ParivaarMember" ADD CONSTRAINT "ParivaarMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ParivaarWeeklyQuest" ADD CONSTRAINT "ParivaarWeeklyQuest_parivaarId_fkey" FOREIGN KEY ("parivaarId") REFERENCES "public"."Parivaar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ParivaarWeeklyQuest" ADD CONSTRAINT "ParivaarWeeklyQuest_questCode_fkey" FOREIGN KEY ("questCode") REFERENCES "public"."TeamQuestTemplate"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ParivaarQuestTick" ADD CONSTRAINT "ParivaarQuestTick_weeklyQuestId_fkey" FOREIGN KEY ("weeklyQuestId") REFERENCES "public"."ParivaarWeeklyQuest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ParivaarQuestTick" ADD CONSTRAINT "ParivaarQuestTick_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "public"."ParivaarMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ParivaarCheer" ADD CONSTRAINT "ParivaarCheer_parivaarId_fkey" FOREIGN KEY ("parivaarId") REFERENCES "public"."Parivaar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ParivaarCheer" ADD CONSTRAINT "ParivaarCheer_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ParivaarCheer" ADD CONSTRAINT "ParivaarCheer_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ParivaarQuestVote" ADD CONSTRAINT "ParivaarQuestVote_parivaarId_fkey" FOREIGN KEY ("parivaarId") REFERENCES "public"."Parivaar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ParivaarQuestVote" ADD CONSTRAINT "ParivaarQuestVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ParivaarQuestVote" ADD CONSTRAINT "ParivaarQuestVote_questCode_fkey" FOREIGN KEY ("questCode") REFERENCES "public"."TeamQuestTemplate"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

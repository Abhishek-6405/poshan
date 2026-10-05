-- AlterTable
ALTER TABLE "public"."Food" ADD COLUMN     "vegetableColors" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "public"."Quest" ADD COLUMN     "coinReward" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN     "dietTypes" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "metric" TEXT NOT NULL DEFAULT 'MEALS',
ADD COLUMN     "target" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "public"."CoinLedger" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "xpEarned" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoinLedger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."BuddyShopItem" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "color" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BuddyShopItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."BuddyInventory" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "equipped" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BuddyInventory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."BuddyPostcard" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "fact" TEXT NOT NULL,
    "needsReview" BOOLEAN NOT NULL DEFAULT true,
    "recipe" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BuddyPostcard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."BuddyAdventure" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "returnsAt" TIMESTAMP(3) NOT NULL,
    "reductions" INTEGER NOT NULL DEFAULT 0,
    "collectedAt" TIMESTAMP(3),
    "postcardId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BuddyAdventure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DailyPuzzle" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "question" TEXT NOT NULL,
    "choices" TEXT[],
    "answer" INTEGER NOT NULL,
    "explanation" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyPuzzle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."KhelSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "dailyKey" TEXT,
    "payload" JSONB NOT NULL,
    "answers" JSONB NOT NULL DEFAULT '[]',
    "score" INTEGER NOT NULL DEFAULT 0,
    "coins" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KhelSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SwapCard" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SwapCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."UserSwapCard" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserSwapCard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoinLedger_userId_localDate_reason_idx" ON "public"."CoinLedger"("userId", "localDate", "reason");

-- CreateIndex
CREATE UNIQUE INDEX "CoinLedger_userId_eventKey_key" ON "public"."CoinLedger"("userId", "eventKey");

-- CreateIndex
CREATE UNIQUE INDEX "BuddyShopItem_code_key" ON "public"."BuddyShopItem"("code");

-- CreateIndex
CREATE UNIQUE INDEX "BuddyInventory_userId_itemId_key" ON "public"."BuddyInventory"("userId", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "BuddyPostcard_code_key" ON "public"."BuddyPostcard"("code");

-- CreateIndex
CREATE UNIQUE INDEX "BuddyAdventure_userId_localDate_key" ON "public"."BuddyAdventure"("userId", "localDate");

-- CreateIndex
CREATE UNIQUE INDEX "DailyPuzzle_code_key" ON "public"."DailyPuzzle"("code");

-- CreateIndex
CREATE UNIQUE INDEX "DailyPuzzle_ordinal_key" ON "public"."DailyPuzzle"("ordinal");

-- CreateIndex
CREATE INDEX "KhelSession_userId_localDate_completedAt_idx" ON "public"."KhelSession"("userId", "localDate", "completedAt");

-- CreateIndex
CREATE UNIQUE INDEX "KhelSession_userId_dailyKey_key" ON "public"."KhelSession"("userId", "dailyKey");

-- CreateIndex
CREATE UNIQUE INDEX "SwapCard_code_key" ON "public"."SwapCard"("code");

-- CreateIndex
CREATE UNIQUE INDEX "UserSwapCard_userId_cardId_key" ON "public"."UserSwapCard"("userId", "cardId");

-- AddForeignKey
ALTER TABLE "public"."CoinLedger" ADD CONSTRAINT "CoinLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."BuddyInventory" ADD CONSTRAINT "BuddyInventory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."BuddyInventory" ADD CONSTRAINT "BuddyInventory_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "public"."BuddyShopItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."BuddyAdventure" ADD CONSTRAINT "BuddyAdventure_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."BuddyAdventure" ADD CONSTRAINT "BuddyAdventure_postcardId_fkey" FOREIGN KEY ("postcardId") REFERENCES "public"."BuddyPostcard"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."KhelSession" ADD CONSTRAINT "KhelSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."UserSwapCard" ADD CONSTRAINT "UserSwapCard_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."UserSwapCard" ADD CONSTRAINT "UserSwapCard_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "public"."SwapCard"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

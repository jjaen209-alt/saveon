-- CreateEnum
CREATE TYPE "PurchaseStatus" AS ENUM ('ANALYZED', 'WISHLIST', 'PURCHASED', 'DROPPED');

-- CreateTable
CREATE TABLE "PurchaseAnalysis" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "input" TEXT NOT NULL,
    "itemName" TEXT NOT NULL,
    "price" INTEGER,
    "verdict" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "status" "PurchaseStatus" NOT NULL DEFAULT 'ANALYZED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PurchaseAnalysis_userId_createdAt_idx" ON "PurchaseAnalysis"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PurchaseAnalysis_userId_status_idx" ON "PurchaseAnalysis"("userId", "status");

-- AddForeignKey
ALTER TABLE "PurchaseAnalysis" ADD CONSTRAINT "PurchaseAnalysis_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


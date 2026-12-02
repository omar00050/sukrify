-- AlterTable
ALTER TABLE "User" ADD COLUMN "signupUtmCampaign" TEXT;
ALTER TABLE "User" ADD COLUMN "signupUtmContent" TEXT;
ALTER TABLE "User" ADD COLUMN "signupUtmMedium" TEXT;
ALTER TABLE "User" ADD COLUMN "signupUtmSource" TEXT;
ALTER TABLE "User" ADD COLUMN "signupUtmTerm" TEXT;

-- CreateTable
CREATE TABLE "Visit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "path" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "referrer" TEXT,
    "utmSource" TEXT,
    "utmMedium" TEXT,
    "utmCampaign" TEXT,
    "utmTerm" TEXT,
    "utmContent" TEXT,
    "ipHash" TEXT NOT NULL,
    "country" TEXT,
    "deviceType" TEXT NOT NULL,
    "browser" TEXT,
    "os" TEXT,
    "sessionId" TEXT NOT NULL,
    "isLoggedIn" BOOLEAN NOT NULL DEFAULT false
);

-- CreateIndex
CREATE INDEX "Visit_createdAt_idx" ON "Visit"("createdAt");

-- CreateIndex
CREATE INDEX "Visit_path_idx" ON "Visit"("path");

-- CreateIndex
CREATE INDEX "Visit_ipHash_idx" ON "Visit"("ipHash");

-- CreateIndex
CREATE INDEX "Visit_sessionId_idx" ON "Visit"("sessionId");

-- CreateIndex
CREATE INDEX "Visit_utmCampaign_idx" ON "Visit"("utmCampaign");

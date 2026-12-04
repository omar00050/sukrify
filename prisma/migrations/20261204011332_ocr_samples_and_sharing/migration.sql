-- CreateTable
CREATE TABLE "OcrSample" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "image" BLOB NOT NULL,
    "mimeType" TEXT NOT NULL DEFAULT 'image/jpeg',
    "value" TEXT,
    "date" TEXT,
    "time" TEXT,
    "ampm" TEXT,
    "source" TEXT NOT NULL,
    "corrected" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT,
    "locale" TEXT NOT NULL DEFAULT 'ar',
    "signupUtmSource" TEXT,
    "signupUtmMedium" TEXT,
    "signupUtmCampaign" TEXT,
    "signupUtmTerm" TEXT,
    "signupUtmContent" TEXT,
    "notifyContributorActivity" BOOLEAN NOT NULL DEFAULT true,
    "notifyReadingDecisions" BOOLEAN NOT NULL DEFAULT true,
    "shareOcrSamples" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_User" ("createdAt", "email", "id", "locale", "name", "notifyContributorActivity", "notifyReadingDecisions", "passwordHash", "signupUtmCampaign", "signupUtmContent", "signupUtmMedium", "signupUtmSource", "signupUtmTerm", "updatedAt") SELECT "createdAt", "email", "id", "locale", "name", "notifyContributorActivity", "notifyReadingDecisions", "passwordHash", "signupUtmCampaign", "signupUtmContent", "signupUtmMedium", "signupUtmSource", "signupUtmTerm", "updatedAt" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "OcrSample_createdAt_idx" ON "OcrSample"("createdAt");

-- CreateIndex
CREATE INDEX "OcrSample_corrected_createdAt_idx" ON "OcrSample"("corrected", "createdAt");

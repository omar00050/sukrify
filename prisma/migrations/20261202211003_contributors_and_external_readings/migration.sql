-- CreateTable
CREATE TABLE "PatientContributor" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" DATETIME,
    CONSTRAINT "PatientContributor_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PatientContributor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ActivityLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT,
    "type" TEXT NOT NULL,
    "data" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ActivityLog_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ActivityLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_InsulinType" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "proposed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InsulinType_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_InsulinType" ("archived", "createdAt", "id", "kind", "name", "patientId") SELECT "archived", "createdAt", "id", "kind", "name", "patientId" FROM "InsulinType";
DROP TABLE "InsulinType";
ALTER TABLE "new_InsulinType" RENAME TO "InsulinType";
CREATE INDEX "InsulinType_patientId_idx" ON "InsulinType"("patientId");
CREATE UNIQUE INDEX "InsulinType_patientId_name_key" ON "InsulinType"("patientId", "name");
CREATE TABLE "new_Patient" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ownerId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "birthYear" INTEGER,
    "diabetesType" TEXT,
    "preferredUnit" TEXT NOT NULL DEFAULT 'mg/dL',
    "timezone" TEXT NOT NULL DEFAULT 'Africa/Cairo',
    "dateFormat" TEXT NOT NULL DEFAULT 'MD',
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "contributionCode" TEXT,
    "contributionsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Patient_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Patient" ("birthYear", "createdAt", "dateFormat", "diabetesType", "displayName", "fullName", "id", "isPublic", "ownerId", "preferredUnit", "timezone", "updatedAt") SELECT "birthYear", "createdAt", "dateFormat", "diabetesType", "displayName", "fullName", "id", "isPublic", "ownerId", "preferredUnit", "timezone", "updatedAt" FROM "Patient";
DROP TABLE "Patient";
ALTER TABLE "new_Patient" RENAME TO "Patient";
CREATE UNIQUE INDEX "Patient_contributionCode_key" ON "Patient"("contributionCode");
CREATE INDEX "Patient_ownerId_idx" ON "Patient"("ownerId");
CREATE TABLE "new_Reading" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "special" TEXT,
    "measuredAt" DATETIME NOT NULL,
    "context" TEXT,
    "note" TEXT,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "addedById" TEXT,
    "externalStatus" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Reading_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Reading_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Reading" ("context", "createdAt", "id", "measuredAt", "note", "patientId", "source", "special", "updatedAt", "value") SELECT "context", "createdAt", "id", "measuredAt", "note", "patientId", "source", "special", "updatedAt", "value" FROM "Reading";
DROP TABLE "Reading";
ALTER TABLE "new_Reading" RENAME TO "Reading";
CREATE INDEX "Reading_patientId_measuredAt_idx" ON "Reading"("patientId", "measuredAt");
CREATE INDEX "Reading_patientId_externalStatus_idx" ON "Reading"("patientId", "externalStatus");
CREATE INDEX "Reading_addedById_idx" ON "Reading"("addedById");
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_User" ("createdAt", "email", "id", "locale", "name", "passwordHash", "signupUtmCampaign", "signupUtmContent", "signupUtmMedium", "signupUtmSource", "signupUtmTerm", "updatedAt") SELECT "createdAt", "email", "id", "locale", "name", "passwordHash", "signupUtmCampaign", "signupUtmContent", "signupUtmMedium", "signupUtmSource", "signupUtmTerm", "updatedAt" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "PatientContributor_userId_idx" ON "PatientContributor"("userId");

-- CreateIndex
CREATE INDEX "PatientContributor_patientId_idx" ON "PatientContributor"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "PatientContributor_patientId_userId_key" ON "PatientContributor"("patientId", "userId");

-- CreateIndex
CREATE INDEX "ActivityLog_patientId_createdAt_idx" ON "ActivityLog"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");

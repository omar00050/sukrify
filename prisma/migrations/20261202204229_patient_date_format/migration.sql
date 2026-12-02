-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Patient_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Patient" ("birthYear", "createdAt", "diabetesType", "displayName", "fullName", "id", "isPublic", "ownerId", "preferredUnit", "timezone", "updatedAt") SELECT "birthYear", "createdAt", "diabetesType", "displayName", "fullName", "id", "isPublic", "ownerId", "preferredUnit", "timezone", "updatedAt" FROM "Patient";
DROP TABLE "Patient";
ALTER TABLE "new_Patient" RENAME TO "Patient";
CREATE INDEX "Patient_ownerId_idx" ON "Patient"("ownerId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

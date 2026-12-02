-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_InsulinDose" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "readingId" TEXT NOT NULL,
    "insulinTypeId" TEXT NOT NULL,
    "units" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InsulinDose_readingId_fkey" FOREIGN KEY ("readingId") REFERENCES "Reading" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "InsulinDose_insulinTypeId_fkey" FOREIGN KEY ("insulinTypeId") REFERENCES "InsulinType" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_InsulinDose" ("createdAt", "id", "insulinTypeId", "readingId", "units") SELECT "createdAt", "id", "insulinTypeId", "readingId", "units" FROM "InsulinDose";
DROP TABLE "InsulinDose";
ALTER TABLE "new_InsulinDose" RENAME TO "InsulinDose";
CREATE INDEX "InsulinDose_readingId_idx" ON "InsulinDose"("readingId");
CREATE INDEX "InsulinDose_insulinTypeId_idx" ON "InsulinDose"("insulinTypeId");
CREATE TABLE "new_InsulinType" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "patientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InsulinType_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_InsulinType" ("createdAt", "id", "kind", "name", "patientId") SELECT "createdAt", "id", "kind", "name", "patientId" FROM "InsulinType";
DROP TABLE "InsulinType";
ALTER TABLE "new_InsulinType" RENAME TO "InsulinType";
CREATE INDEX "InsulinType_patientId_idx" ON "InsulinType"("patientId");
CREATE UNIQUE INDEX "InsulinType_patientId_name_key" ON "InsulinType"("patientId", "name");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

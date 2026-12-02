-- Convert existing patient primary keys to UUID v4 values without losing rows.
-- Child foreign keys are updated first inside a transaction with deferred
-- foreign-key enforcement, then the Patient primary key is replaced.
PRAGMA foreign_keys=OFF;
PRAGMA defer_foreign_keys=ON;

CREATE TEMP TABLE "_patient_uuid_map" (
    "old_id" TEXT NOT NULL PRIMARY KEY,
    "new_id" TEXT NOT NULL UNIQUE
);

INSERT INTO "_patient_uuid_map" ("old_id", "new_id")
SELECT
    "id",
    lower(hex(randomblob(4))) || '-' ||
    lower(hex(randomblob(2))) || '-4' ||
    substr(lower(hex(randomblob(2))), 2) || '-' ||
    substr('89ab', (random() & 3) + 1, 1) ||
    substr(lower(hex(randomblob(2))), 2) || '-' ||
    lower(hex(randomblob(6)))
FROM "Patient";

UPDATE "InsulinType"
SET "patientId" = (
    SELECT "new_id" FROM "_patient_uuid_map" WHERE "old_id" = "InsulinType"."patientId"
);

UPDATE "Reading"
SET "patientId" = (
    SELECT "new_id" FROM "_patient_uuid_map" WHERE "old_id" = "Reading"."patientId"
);

UPDATE "Patient"
SET "id" = (
    SELECT "new_id" FROM "_patient_uuid_map" WHERE "old_id" = "Patient"."id"
);

DROP TABLE "_patient_uuid_map";

PRAGMA defer_foreign_keys=OFF;
PRAGMA foreign_keys=ON;

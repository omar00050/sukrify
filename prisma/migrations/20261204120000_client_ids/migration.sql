-- Client-generated ids make offline outbox retries idempotent.
ALTER TABLE "Reading" ADD COLUMN "clientId" TEXT;
ALTER TABLE "InsulinType" ADD COLUMN "clientId" TEXT;
CREATE UNIQUE INDEX "Reading_patientId_clientId_key" ON "Reading"("patientId", "clientId");
CREATE UNIQUE INDEX "InsulinType_patientId_clientId_key" ON "InsulinType"("patientId", "clientId");

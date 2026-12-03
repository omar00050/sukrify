-- Add per-key attribution to AI usage
ALTER TABLE "AiUsage" ADD COLUMN "keyIndex" INTEGER NOT NULL DEFAULT 0;

-- Persisted provider key state (never stores the key itself)
CREATE TABLE "ProviderKeyState" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "keyIndex" INTEGER NOT NULL DEFAULT 0,
    "limitedAt" DATETIME,
    "resetAt" DATETIME,
    "reason" TEXT,
    "lastUsedAt" DATETIME,
    "successCount" INTEGER NOT NULL DEFAULT 0,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL
);

CREATE UNIQUE INDEX "ProviderKeyState_provider_model_keyIndex_key" ON "ProviderKeyState"("provider", "model", "keyIndex");
CREATE INDEX "ProviderKeyState_provider_resetAt_idx" ON "ProviderKeyState"("provider", "resetAt");

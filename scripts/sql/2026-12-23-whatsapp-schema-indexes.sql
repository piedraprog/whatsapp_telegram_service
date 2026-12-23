-- ============================================================================
-- RifaExpress WhatsApp Notification API — Schema Indexes & Idempotency Column
-- Idempotent PostgreSQL migration (safe to re-run)
-- ============================================================================

ALTER TABLE IF EXISTS notification_jobs
  ADD COLUMN IF NOT EXISTS "idempotencyKey" VARCHAR(160) NULL;

CREATE INDEX IF NOT EXISTS idx_channels_company_id ON channels ("companyId");
CREATE INDEX IF NOT EXISTS idx_channels_status ON channels (status);

CREATE INDEX IF NOT EXISTS idx_notification_jobs_channel_status_exp
  ON notification_jobs ("channelId", status, "expiresAt");
CREATE INDEX IF NOT EXISTS idx_notification_jobs_company_id
  ON notification_jobs ("companyId");
CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_jobs_idempotency_key_uniq
  ON notification_jobs ("idempotencyKey")
  WHERE "idempotencyKey" IS NOT NULL;

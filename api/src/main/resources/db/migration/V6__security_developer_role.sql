-- Security hardening & Developer login support
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS is_developer BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

ALTER TABLE dev_audit_logs
    ADD COLUMN IF NOT EXISTS details_encrypted BOOLEAN NOT NULL DEFAULT FALSE;


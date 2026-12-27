CREATE TABLE ai_jobs (
    id UUID PRIMARY KEY,
    board_id UUID NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    requested_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind VARCHAR(32) NOT NULL CHECK (kind IN ('CLUSTER', 'DIAGRAM', 'SUMMARY', 'CRITIQUE')),
    status VARCHAR(20) NOT NULL CHECK (status IN ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED')),
    progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
    progress_message VARCHAR(240) DEFAULT 'Queued for processing',
    engine VARCHAR(40),
    params_json TEXT NOT NULL DEFAULT '{}',
    result_json TEXT,
    error_message VARCHAR(500),
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    locked_by VARCHAR(120),
    heartbeat_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ai_jobs_queue ON ai_jobs(status, created_at ASC);
CREATE INDEX idx_ai_jobs_board ON ai_jobs(board_id, created_at DESC);

-- Exact-once idempotency lock preventing duplicate AI plan application
-- even when two sync instances race within millisecond Redis relay delay.
CREATE TABLE ai_applied_jobs (
    job_id UUID PRIMARY KEY REFERENCES ai_jobs(id) ON DELETE CASCADE,
    board_id UUID NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    applied_by_instance VARCHAR(80) NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed built-in system user for AI Design Critique comments (cannot log in)
INSERT INTO users (id, email, password_hash, display_name, avatar_color, is_system, is_eval)
VALUES (
    '00000000-0000-0000-0000-00000000a101',
    'mirro-ai@system.internal',
    '!LOCKED_SYSTEM_ACCOUNT!',
    'Mirro AI',
    '#8B5CF6',
    TRUE,
    FALSE
)
ON CONFLICT (id) DO NOTHING;


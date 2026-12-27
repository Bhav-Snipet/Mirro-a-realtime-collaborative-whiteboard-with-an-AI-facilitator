-- V7: Heaven4-style platform lifecycle, user blocking, and structured user feedback/reports
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS blocked BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS blocked_reason VARCHAR(320),
    ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMPTZ;

CREATE TABLE platform_lifecycle (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED')),
    mode VARCHAR(32) NOT NULL DEFAULT 'ACTIVE' CHECK (mode IN ('ACTIVE', 'MAINTENANCE', 'UPDATE_ROLLOUT', 'HOTFIX', 'CRISIS_PAUSE', 'PAYMENT_HOLD', 'DISCONTINUED')),
    public_title VARCHAR(180) NOT NULL DEFAULT 'Mirro Studio is Online',
    public_message VARCHAR(600) NOT NULL DEFAULT 'All services are operating normally.',
    resume_estimate VARCHAR(120),
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO platform_lifecycle (id, status, mode, public_title, public_message)
VALUES (1, 'ACTIVE', 'ACTIVE', 'Mirro Studio is Online', 'All services are operating normally.')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE feedback_reports (
    id UUID PRIMARY KEY,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    reporter_name VARCHAR(120),
    reporter_email VARCHAR(255),
    category VARCHAR(32) NOT NULL CHECK (category IN ('BUG_REPORT', 'COMPLIMENT', 'RECOMMENDATION', 'SECURITY_CONCERN')),
    severity VARCHAR(16) CHECK (severity IS NULL OR severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    predicted_area VARCHAR(80),
    title VARCHAR(180) NOT NULL,
    description TEXT NOT NULL,
    page_url VARCHAR(400),
    screenshot_data TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED')),
    dev_notes VARCHAR(600),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_feedback_created ON feedback_reports(created_at DESC);
CREATE INDEX idx_feedback_category ON feedback_reports(category, status);

CREATE TABLE dev_audit_logs (
    id UUID PRIMARY KEY,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(80) NOT NULL,
    target_board_id UUID REFERENCES boards(id) ON DELETE SET NULL,
    details VARCHAR(600),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_dev_audit_created ON dev_audit_logs(created_at DESC);


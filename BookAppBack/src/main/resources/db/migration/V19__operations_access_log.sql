-- Who opened which member's detail or revealed their Galpi questions and shelf, and why.
-- No foreign keys: the record must outlive both the operator's and the member's account. Keep at least one year.
CREATE TABLE operations_access_log (
    id             BIGSERIAL PRIMARY KEY,
    operator_id    BIGINT      NOT NULL,
    target_user_id BIGINT      NOT NULL,
    action         VARCHAR(16) NOT NULL CHECK (action IN ('VIEW_DETAIL', 'REVEAL')),
    reason         VARCHAR(16) CHECK (reason IN ('SUPPORT', 'BUG', 'QUALITY')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((action = 'REVEAL') = (reason IS NOT NULL))
);
CREATE INDEX idx_operations_access_log_target ON operations_access_log (target_user_id, created_at DESC);

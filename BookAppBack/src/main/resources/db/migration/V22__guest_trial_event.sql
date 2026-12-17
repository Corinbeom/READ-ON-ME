-- 가입 전 체험 한 번마다 단계별 숫자만 남긴다. 붙여넣은 목록·책 제목·상황 문장·IP는 남기지 않고, 30일 지나면 지운다.
CREATE TABLE guest_trial_event (
    id BIGSERIAL PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL,
    step VARCHAR(16) NOT NULL CHECK (step IN ('borrowable', 'pick')),
    ref VARCHAR(32),
    line_count INT,
    found_count INT,
    borrowable_count INT,
    picked_count INT,
    pick_status VARCHAR(32)
);

CREATE INDEX idx_guest_trial_event_created_at ON guest_trial_event (created_at);

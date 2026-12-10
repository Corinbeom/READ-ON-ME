-- 가입 전 체험은 계정이 없어 내용은 남기지 않고, 날짜별 횟수만 센다(Seoul 날짜).
CREATE TABLE guest_trial_daily (
    trial_date DATE NOT NULL,
    step VARCHAR(16) NOT NULL CHECK (step IN ('borrowable', 'pick')),
    total BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (trial_date, step)
);

-- 체험한 도서관·목록을 서재로 옮긴 계정. 가입 시각과 비교해 체험 뒤 가입인지 가린다.
CREATE TABLE guest_trial_claim (
    user_id BIGINT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

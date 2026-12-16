-- 체험 횟수를 가져온 링크 꼬리표(?ref=)별로도 센다. 꼬리표 없는 체험은 guest_trial_daily에만 남는다.
CREATE TABLE guest_trial_ref_daily (
    trial_date DATE NOT NULL,
    step VARCHAR(16) NOT NULL CHECK (step IN ('borrowable', 'pick')),
    ref VARCHAR(32) NOT NULL,
    total BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (trial_date, step, ref)
);

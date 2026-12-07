-- First-touch marketing source (?ref=threads) per user, recorded once right after signup.
CREATE TABLE signup_attribution (
    user_id BIGINT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    ref VARCHAR(32) NOT NULL CHECK (ref ~ '^[a-z0-9_-]{1,32}$'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

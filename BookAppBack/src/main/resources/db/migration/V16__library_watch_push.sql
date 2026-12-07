-- #58 B2: '대출 가능' 감시, 웹 푸시 구독, 알림의 책 연결
CREATE TABLE library_watch (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    book_id         BIGINT      NOT NULL REFERENCES books (id),
    last_available  BOOLEAN,
    last_checked_on DATE,
    notified_at     TIMESTAMP,
    created_at      TIMESTAMP   NOT NULL DEFAULT now(),
    CONSTRAINT uk_library_watch_user_book UNIQUE (user_id, book_id)
);
CREATE INDEX idx_library_watch_user ON library_watch (user_id);

CREATE TABLE web_push_subscription (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    endpoint        TEXT         NOT NULL,
    p256dh          VARCHAR(255) NOT NULL,
    auth            VARCHAR(255) NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT now(),
    last_success_at TIMESTAMP,
    CONSTRAINT uk_web_push_endpoint UNIQUE (endpoint)
);
CREATE INDEX idx_web_push_user ON web_push_subscription (user_id);

ALTER TABLE notifications ADD COLUMN book_id BIGINT REFERENCES books (id);
ALTER TABLE notifications ADD COLUMN opened_from_push_at TIMESTAMP;

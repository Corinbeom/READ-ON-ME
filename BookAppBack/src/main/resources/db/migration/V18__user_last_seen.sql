-- Last day a member used the app, written at most once per Seoul day on sign-in or session refresh.
ALTER TABLE users ADD COLUMN last_seen_at TIMESTAMP;

UPDATE users u SET last_seen_at = GREATEST(
    u.created_at,
    (SELECT max(r.created_at) FROM refresh_tokens r WHERE r.user_id = u.id),
    (SELECT max(j.created_at) FROM ai_search_jobs j WHERE j.user_id = u.id));

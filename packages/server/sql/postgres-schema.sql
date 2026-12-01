CREATE TABLE IF NOT EXISTS reports (
    report_id uuid PRIMARY KEY,
    report jsonb NOT NULL CHECK (jsonb_typeof(report) = 'object'),
    display_name varchar(64),
    visibility text NOT NULL DEFAULT 'unlisted' CHECK (visibility IN ('public', 'unlisted', 'private')),
    manage_token_hash char(64) NOT NULL CHECK (manage_token_hash ~ '^[0-9a-f]{64}$'),
    idempotency_key varchar(128) UNIQUE,
    payload_hash char(64) NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL
);

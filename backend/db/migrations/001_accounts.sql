-- Accounts. Applied once by app/migrations.py, which wraps each file in a
-- transaction: do not add BEGIN or COMMIT here. Never edit this file after it
-- has been applied; add a new numbered file instead.
--
-- Everything lives in its own schema, away from the Pro database tables, and
-- nothing here links to them.

CREATE SCHEMA accounts;

CREATE TABLE accounts.users (
    user_id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- Stored already trimmed and in lower case, so one address is one account.
    email             text NOT NULL UNIQUE
        CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254),
    password_hash     text NOT NULL CHECK (password_hash <> ''),
    role              text NOT NULL CHECK (role IN ('scout', 'player', 'admin')),
    display_name      text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 80),
    date_of_birth     date NOT NULL,
    email_verified_at timestamptz,
    disabled_at       timestamptz,
    last_login_at     timestamptz,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
);

COMMENT ON COLUMN accounts.users.date_of_birth IS
    'Private. Used only to check the age. Never returned by the API.';

-- Only a hash of the cookie token is stored, so a copy of this table cannot be
-- used to sign in. expires_at is the absolute limit (30 days); the idle limit
-- (7 days) is worked out from last_seen_at.
CREATE TABLE accounts.sessions (
    token_hash   bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    user_id      bigint NOT NULL REFERENCES accounts.users ON DELETE CASCADE,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL
);

CREATE INDEX sessions_user_id_idx ON accounts.sessions (user_id);
CREATE INDEX sessions_expires_at_idx ON accounts.sessions (expires_at);

-- Single-use links sent by email. Only the hash of the token is stored.
CREATE TABLE accounts.email_tokens (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    user_id    bigint NOT NULL REFERENCES accounts.users ON DELETE CASCADE,
    purpose    text NOT NULL CHECK (purpose IN ('password_reset', 'email_verification')),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    used_at    timestamptz,
    CHECK (expires_at > created_at)
);

CREATE INDEX email_tokens_user_id_idx ON accounts.email_tokens (user_id);

-- Counters for rate limiting, one row per action, key and time window. The key
-- is a hash, so no email address or IP address is stored here.
CREATE TABLE accounts.auth_attempts (
    action       text NOT NULL,
    key_hash     bytea NOT NULL,
    window_start timestamptz NOT NULL,
    attempts     integer NOT NULL CHECK (attempts > 0),
    PRIMARY KEY (action, key_hash, window_start)
);

CREATE INDEX auth_attempts_window_start_idx ON accounts.auth_attempts (window_start);

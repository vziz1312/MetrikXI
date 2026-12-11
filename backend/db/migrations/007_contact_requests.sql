-- Contact requests: a verified scout asks a talent for contact. Applied once by
-- app/migrations.py, which wraps each file in a transaction: do not add BEGIN or
-- COMMIT here. Never edit this file after it has been applied; add a new
-- numbered file instead.
--
-- This file holds the request only: who asked whom, why, and what they wrote.
-- It holds no contact detail. What a talent chooses to share after accepting is
-- a later migration (008), in its own table, so that it can be read in exactly
-- one place.
--
-- Who may send is decided by the API (a scout with a confirmed email and
-- scout_verified_at, app/talents/access.py), not here: a CHECK cannot look at
-- another table, and make_admin changes roles.
--
-- Retention: a request lives until the talent's profile or the scout's account
-- is deleted (both cascade), or the owner removes it (app.cli, a later step).
-- There is no timer. A pending request older than 30 days is treated as expired
-- by the code that reads it; the code that sends a new request marks the old
-- ones expired first.

CREATE TABLE talents.contact_requests (
    request_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- The only ID the API shows. Row numbers would let anyone count requests.
    public_id      uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),

    scout_user_id  bigint NOT NULL REFERENCES accounts.users ON DELETE CASCADE,
    profile_id     bigint NOT NULL REFERENCES talents.profiles ON DELETE CASCADE,

    reason         text NOT NULL CHECK (reason IN ('trial', 'watch_match', 'more_clips', 'hello')),
    -- What the scout wrote, as written. It is never edited after sending.
    -- At least one character that is not white space (btrim would leave a note
    -- of line breaks). A line break is allowed; other control characters and
    -- < > are not.
    note           text NOT NULL CHECK (
        note ~ '\S'
        AND char_length(note) <= 300
        AND note !~ '[\x01-\x09\x0b-\x1f\x7f<>]'
    ),

    status         text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
    -- Set by a Report: the scout may never ask this talent again. Only a
    -- declined request can carry it, because a Report declines the request.
    blocked        boolean NOT NULL DEFAULT false,

    created_at     timestamptz NOT NULL DEFAULT now(),
    -- Empty exactly while the request is pending. Accepting, declining and
    -- expiring all set it. The 90 day wait after a Decline counts from here.
    decided_at     timestamptz,

    CONSTRAINT contact_requests_decided_check
        CHECK ((status = 'pending') = (decided_at IS NULL)),
    CONSTRAINT contact_requests_order_check
        CHECK (decided_at IS NULL OR decided_at >= created_at),
    CONSTRAINT contact_requests_blocked_check
        CHECK (NOT blocked OR status = 'declined')
);

-- One open request per scout and talent. Open means pending or accepted. The
-- database enforces it, so two requests sent at the same moment cannot both
-- succeed.
CREATE UNIQUE INDEX contact_requests_one_open
    ON talents.contact_requests (scout_user_id, profile_id)
    WHERE status IN ('pending', 'accepted');

-- The talent's inbox: their requests by status, newest first.
CREATE INDEX contact_requests_inbox_idx
    ON talents.contact_requests (profile_id, status, created_at DESC);

-- The scout's own list, newest first.
CREATE INDEX contact_requests_scout_idx
    ON talents.contact_requests (scout_user_id, created_at DESC);

-- The wait after a Decline, and the block after a Report: the earlier
-- requests of one scout to one talent.
CREATE INDEX contact_requests_pair_idx
    ON talents.contact_requests (scout_user_id, profile_id);

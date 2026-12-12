-- Reports of a contact request. Applied once by app/migrations.py, which wraps
-- each file in a transaction: do not add BEGIN or COMMIT here. Never edit this
-- file after it has been applied; add a new numbered file instead.
--
-- A player reports a request they were sent. The API declines it and blocks that
-- scout for that player in the same transaction (007's blocked column); this
-- table only keeps what the player wrote, for the owner to read.
--
-- Retention: a report goes with its request (its scout or profile is deleted, or
-- app.cli remove_request) and with the account that made it, through the foreign
-- keys, or when the owner purges it.

CREATE TABLE talents.request_reports (
    report_id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_id        bigint NOT NULL REFERENCES talents.contact_requests ON DELETE CASCADE,
    reporter_user_id  bigint NOT NULL REFERENCES accounts.users ON DELETE CASCADE,
    note              text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 300),
    status            text NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'reviewed', 'dismissed', 'action_taken')),
    created_at        timestamptz NOT NULL DEFAULT now(),
    handled_at        timestamptz,
    handled_by        text,

    -- Who handled it, and when. Both are empty exactly while it is open.
    CONSTRAINT request_reports_handled_check CHECK (
        (status = 'open') = (handled_at IS NULL)
        AND (handled_at IS NULL) = (handled_by IS NULL)
    )
);

-- One OPEN report per request. A handled one does not stop another.
CREATE UNIQUE INDEX request_reports_one_open
    ON talents.request_reports (request_id) WHERE status = 'open';
CREATE INDEX request_reports_request_idx ON talents.request_reports (request_id);

-- The owner's request commands are logged too. A line names the scout's account
-- and the request number, never the player who was asked or who reported, and
-- holds nothing of a message, a report or a contact. The two listings are about
-- no one account, except list_requests filtered by a scout's address.
ALTER TABLE accounts.admin_log
    ADD COLUMN request_id bigint,
    DROP CONSTRAINT admin_log_action_check,
    ADD CONSTRAINT admin_log_action_check CHECK (action IN (
        'verify_scout', 'unverify_scout', 'disable', 'enable',
        'list_reports', 'show_report', 'resolve_report', 'purge_report',
        'delete_account',
        'list_requests', 'show_request', 'remove_request',
        'list_request_reports', 'show_request_report', 'resolve_request_report',
        'purge_request_report'
    )),
    DROP CONSTRAINT admin_log_account_check,
    ADD CONSTRAINT admin_log_account_check CHECK (
        CASE
            WHEN action IN ('list_reports', 'list_request_reports')
                THEN user_id IS NULL AND email IS NULL
            WHEN action = 'list_requests' THEN user_id IS NOT NULL OR email IS NULL
            WHEN action = 'delete_account' THEN user_id IS NOT NULL AND email IS NULL
            ELSE user_id IS NOT NULL
        END
    );

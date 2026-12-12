-- What a talent chooses to share after accepting a contact request. Applied once
-- by app/migrations.py, which wraps each file in a transaction: do not add BEGIN
-- or COMMIT here. Never edit this file after it has been applied; add a new
-- numbered file instead.
--
-- THIS TABLE HOLDS CONTACT DETAILS. One file of the application reads it, and a
-- test fails if another one names it: app/talents/request_contact_repository.py.
-- Nothing from it goes into a list, a search, a report copy, a log, an email or
-- accounts.admin_log.
--
-- A value is a copy the talent typed or confirmed. It is never taken from the
-- account, so changing the account's email later changes nothing here.
--
-- Retention: until the talent stops sharing (the rows are deleted), or the
-- request goes (its scout or profile is deleted), which cascades. A restored
-- backup brings deleted rows back.

CREATE TABLE talents.request_contacts (
    request_id  bigint NOT NULL REFERENCES talents.contact_requests ON DELETE CASCADE,
    slot        smallint NOT NULL CHECK (slot BETWEEN 1 AND 3),
    kind        text NOT NULL CHECK (kind IN ('email', 'phone', 'link', 'text')),
    value       text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),

    PRIMARY KEY (request_id, slot),
    -- app/talents/request_rules.py is stricter than this, never looser.
    CONSTRAINT request_contacts_value_check CHECK (
        value ~ '\S'
        AND char_length(value) <= 200
        AND value !~ '[\x01-\x1f\x7f<>]'
        AND CASE kind
            WHEN 'email' THEN value ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
            WHEN 'phone' THEN value ~ '^[0-9+ ]{7,20}$' AND value ~ '[0-9]'
            WHEN 'link' THEN value ~ '^https://[^[:space:]]+$'
            WHEN 'text' THEN char_length(value) <= 120
        END
    )
);

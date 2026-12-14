-- Shadow XI: a scout's own squad of saved talents. Applied once by
-- app/migrations.py, which wraps each file in a transaction: do not add BEGIN or
-- COMMIT here. Never edit this file after it has been applied; add a new
-- numbered file instead.
--
-- Private to the person who saves: the saved talent is never told, and nothing
-- sent to a player reads these tables.
--
-- There is no column for a contact or a birth date, and none that could hold
-- one: the two text columns accept only the values listed, the numbers point at
-- rows that exist, and the times cannot be before the site existed.
--
-- Who may save is decided by the API (app/talents/access.py), not here: a CHECK
-- cannot look at another table, and make_admin changes roles.
--
-- Retention: a save lives until the saver removes it, or the saver's account or
-- the saved profile is deleted (both cascade). A profile that is unpublished or
-- disabled keeps its saves; the API shows them to no one while it is hidden.

-- talents.saved_twins (002) was made for a Save button that was never built.
-- It goes, but only if it is empty. The lock keeps a row from arriving between
-- the look and the drop.
LOCK TABLE talents.saved_twins IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM talents.saved_twins) THEN
        RAISE EXCEPTION 'talents.saved_twins has rows, so migration 010 did nothing. '
            'Look at those rows and decide what to keep before running it again.';
    END IF;
END
$$;

DROP TABLE talents.saved_twins;

-- One XI per person. A row is made when they first choose a formation; without
-- one the formation is 4-3-3.
CREATE TABLE talents.shadow_xis (
    user_id     bigint PRIMARY KEY REFERENCES accounts.users ON DELETE CASCADE,
    formation   text NOT NULL DEFAULT '4-3-3'
        CONSTRAINT shadow_xis_formation_check CHECK (formation IN ('4-3-3', '4-4-2', '3-5-2')),
    updated_at  timestamptz NOT NULL DEFAULT now()
        CONSTRAINT shadow_xis_updated_check CHECK (updated_at >= TIMESTAMPTZ '2026-01-01+00')
);

-- The saved talents: the shortlist and the pitch together. A row with no slot is
-- on the shortlist only.
CREATE TABLE talents.shadow_saves (
    user_id     bigint NOT NULL REFERENCES accounts.users ON DELETE CASCADE,
    profile_id  bigint NOT NULL REFERENCES talents.profiles ON DELETE CASCADE,
    -- Every slot of every formation (app/talents/shadow_rules.py, which also
    -- says which slots a formation has).
    slot        text
        CONSTRAINT shadow_saves_slot_check CHECK (slot IN (
            'GK', 'LB', 'LCB', 'CB', 'RCB', 'RB', 'LWB', 'RWB',
            'LM', 'LCM', 'CM', 'RCM', 'RM', 'LW', 'ST', 'RW', 'LST', 'RST'
        )),
    created_at  timestamptz NOT NULL DEFAULT now()
        CONSTRAINT shadow_saves_created_check CHECK (created_at >= TIMESTAMPTZ '2026-01-01+00'),

    -- A player is saved once by each person.
    CONSTRAINT shadow_saves_pkey PRIMARY KEY (user_id, profile_id),
    -- One player in each slot. Empty slots never clash, so the shortlist is free.
    CONSTRAINT shadow_saves_one_per_slot UNIQUE (user_id, slot)
);

-- For deleting a profile. A person's own rows are found by the primary key.
CREATE INDEX shadow_saves_profile_idx ON talents.shadow_saves (profile_id);

-- The owner's two Shadow XI commands are logged. A line names the scout's
-- account, never a player, so the account rule of 009 already fits them. It may
-- also hold how many saved players there were, and only that about them.
ALTER TABLE accounts.admin_log
    ADD COLUMN saved_count integer,
    ADD CONSTRAINT admin_log_saved_count_check CHECK (
        saved_count IS NULL
        OR (saved_count >= 0 AND action IN ('show_shadow_xi', 'clear_shadow_xi'))
    ),
    DROP CONSTRAINT admin_log_action_check,
    ADD CONSTRAINT admin_log_action_check CHECK (action IN (
        'verify_scout', 'unverify_scout', 'disable', 'enable',
        'list_reports', 'show_report', 'resolve_report', 'purge_report',
        'delete_account',
        'list_requests', 'show_request', 'remove_request',
        'list_request_reports', 'show_request_report', 'resolve_request_report',
        'purge_request_report',
        'show_shadow_xi', 'clear_shadow_xi'
    ));

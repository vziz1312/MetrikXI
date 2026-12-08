-- Open talent. Applied once by app/migrations.py, which wraps each file in a
-- transaction: do not add BEGIN or COMMIT here. Never edit this file after it
-- has been applied; add a new numbered file instead.
--
-- Everything here lives in its own schema, away from the Pro database tables.
-- The only link out is to accounts.users, to say whose profile it is. Nothing
-- here links to a Pro table, and no value here is ever mixed with Pro data:
-- every number on a profile is what the player says about themselves.
--
-- There is no column for an email address, a phone number or any other contact,
-- on purpose. There is no birth date or birth year either: age is worked out
-- from the private date of birth in accounts.users, when it is read.
--
-- Pro tables are not touched.

CREATE SCHEMA talents;

-- Letters are matched without accents, as in the Pro database. The extensions
-- already exist in a database that has the Pro tables; this makes the file
-- safe on its own.
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- One profile per person. A draft is private; only a published one is public.
CREATE TABLE talents.profiles (
    profile_id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- The only ID the API shows. Row numbers would let anyone count profiles.
    public_id           uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    user_id             bigint NOT NULL UNIQUE REFERENCES accounts.users ON DELETE CASCADE,

    -- The name the player chose to show (for example "Ziad H."). The account
    -- name stays private. Empty while a draft, required once published.
    display_name        text CHECK (
        char_length(btrim(display_name)) BETWEEN 1 AND 80
        AND display_name !~ '[[:cntrl:]<>]'
    ),
    -- Lower case and without accents, kept in step by the trigger below.
    search_name         text NOT NULL DEFAULT '',

    position            text CHECK (position IN (
        'GK', 'CB', 'LB', 'RB', 'LWB', 'RWB', 'CDM', 'CM', 'CAM', 'LM', 'RM',
        'LW', 'RW', 'CF', 'ST'
    )),
    secondary_positions text[] NOT NULL DEFAULT '{}' CHECK (
        cardinality(secondary_positions) <= 3
        AND secondary_positions <@ ARRAY[
            'GK', 'CB', 'LB', 'RB', 'LWB', 'RWB', 'CDM', 'CM', 'CAM', 'LM', 'RM',
            'LW', 'RW', 'CF', 'ST'
        ]::text[]
        AND NOT (position = ANY (secondary_positions))
    ),
    -- Same words as the Pro database, so the two can be told apart and compared
    -- by group. Twins use it; goalkeepers have none.
    position_group      text GENERATED ALWAYS AS (
        CASE
            WHEN position = 'GK' THEN 'Goalkeeper'
            WHEN position IN ('CB', 'LB', 'RB', 'LWB', 'RWB') THEN 'Defender'
            WHEN position IN ('CDM', 'CM', 'CAM', 'LM', 'RM') THEN 'Midfield'
            WHEN position IN ('LW', 'RW', 'CF', 'ST') THEN 'Attack'
        END
    ) STORED,
    strong_foot         text CHECK (strong_foot IN ('left', 'right', 'both')),

    city                text CHECK (
        char_length(btrim(city)) BETWEEN 1 AND 80 AND city !~ '[[:cntrl:]<>]'
    ),
    -- ISO 3166 alpha-2, upper case. The list of countries we accept is in code.
    country             text CHECK (country ~ '^[A-Z]{2}$'),
    -- Self-reported, like every value below.
    current_club        text CHECK (
        char_length(btrim(current_club)) BETWEEN 1 AND 80
        AND current_club !~ '[[:cntrl:]<>]'
    ),
    height_cm           smallint CHECK (height_cm BETWEEN 120 AND 230),

    -- Self-reported skills, 1 to 99. NULL means Unknown, never 0.
    pace                smallint CHECK (pace BETWEEN 1 AND 99),
    dribbling           smallint CHECK (dribbling BETWEEN 1 AND 99),
    passing             smallint CHECK (passing BETWEEN 1 AND 99),
    finishing           smallint CHECK (finishing BETWEEN 1 AND 99),
    physical            smallint CHECK (physical BETWEEN 1 AND 99),

    -- A line break is allowed; other control characters and angle brackets are not.
    bio                 text CHECK (
        char_length(bio) BETWEEN 1 AND 500
        AND bio !~ '[\x01-\x09\x0b-\x1f\x7f<>]'
    ),

    status              text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    -- While published: may someone who is not a scout or an admin open it by its
    -- address? It never makes a draft visible.
    public_link         boolean NOT NULL DEFAULT true,
    -- Set while published, empty otherwise.
    published_at        timestamptz,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),

    CHECK ((status = 'published') = (published_at IS NOT NULL)),
    -- A profile cannot be public without the facts a scout searches on.
    CHECK (
        status = 'draft' OR (
            display_name IS NOT NULL AND position IS NOT NULL AND strong_foot IS NOT NULL
            AND city IS NOT NULL AND country IS NOT NULL
        )
    )
);

COMMENT ON TABLE talents.profiles IS
    'Self-reported. Every value is what the player says about themselves.';

CREATE FUNCTION talents.set_search_name() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.search_name := lower(unaccent(coalesce(NEW.display_name, '')));
    RETURN NEW;
END
$$;

CREATE TRIGGER profiles_search_name
    BEFORE INSERT OR UPDATE OF display_name ON talents.profiles
    FOR EACH ROW EXECUTE FUNCTION talents.set_search_name();

-- Only published profiles are ever listed, so these indexes cover only those.
CREATE INDEX profiles_published_idx
    ON talents.profiles (published_at DESC, profile_id) WHERE status = 'published';
CREATE INDEX profiles_group_idx
    ON talents.profiles (position_group) WHERE status = 'published';
CREATE INDEX profiles_place_idx
    ON talents.profiles (country, lower(city)) WHERE status = 'published';
CREATE INDEX profiles_search_name_idx
    ON talents.profiles USING gin (search_name gin_trgm_ops) WHERE status = 'published';

-- Where the player can play and when. One row per profile.
CREATE TABLE talents.signals (
    profile_id      bigint PRIMARY KEY REFERENCES talents.profiles ON DELETE CASCADE,
    -- city and country mean the profile's own; region is the region of that country.
    play_areas      text[] NOT NULL DEFAULT '{}' CHECK (
        cardinality(play_areas) <= 5
        AND play_areas <@ ARRAY['city', 'country', 'region', 'europe', 'gulf']::text[]
    ),
    -- The first day of a month; the page shows the month only.
    available_from  date,
    open_to_trials  boolean NOT NULL DEFAULT false,
    updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Links to a player's own clips, three at most. Links only: nothing is uploaded,
-- and the server never opens them. The host check is a second lock behind the
-- API's own: the address must be https, on one of these sites, with no user
-- name, no port and no spaces.
CREATE TABLE talents.clip_links (
    clip_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    profile_id  bigint NOT NULL REFERENCES talents.profiles ON DELETE CASCADE,
    slot        smallint NOT NULL CHECK (slot BETWEEN 1 AND 3),
    url         text NOT NULL CHECK (
        char_length(url) <= 300
        AND url ~* '^https://(www\.|m\.)?(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|vimeo\.com)(/[^\s<>"'']*)?$'
    ),
    platform    text GENERATED ALWAYS AS (
        CASE
            WHEN url ~* '^https://(www\.|m\.)?(youtube\.com|youtu\.be)(/|$)' THEN 'youtube'
            WHEN url ~* '^https://(www\.|m\.)?instagram\.com(/|$)' THEN 'instagram'
            WHEN url ~* '^https://(www\.|m\.)?tiktok\.com(/|$)' THEN 'tiktok'
            WHEN url ~* '^https://(www\.|m\.)?vimeo\.com(/|$)' THEN 'vimeo'
        END
    ) STORED,
    created_at  timestamptz NOT NULL DEFAULT now(),
    -- Three slots, so a fourth link cannot exist.
    UNIQUE (profile_id, slot),
    UNIQUE (profile_id, url)
);

-- The answers to Pick your side. Kept by person, so the quiz can be taken
-- before a profile exists. Private: never part of a public answer.
CREATE TABLE talents.quiz_answers (
    user_id      bigint NOT NULL REFERENCES accounts.users ON DELETE CASCADE,
    question_key text NOT NULL CHECK (question_key ~ '^[a-z_]{1,32}$'),
    answer_key   text NOT NULL CHECK (answer_key ~ '^[a-z_]{1,32}$'),
    answered_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, question_key)
);

-- A person's own list of twins they saved. Private to that person. If a saved
-- profile is deleted the row goes with it; if the profile it was found from is
-- deleted, the row stays.
CREATE TABLE talents.saved_twins (
    user_id          bigint NOT NULL REFERENCES accounts.users ON DELETE CASCADE,
    twin_profile_id  bigint NOT NULL REFERENCES talents.profiles ON DELETE CASCADE,
    liked_profile_id bigint REFERENCES talents.profiles ON DELETE SET NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, twin_profile_id),
    CHECK (liked_profile_id IS NULL OR liked_profile_id <> twin_profile_id)
);

CREATE INDEX saved_twins_user_idx ON talents.saved_twins (user_id, created_at DESC);
CREATE INDEX saved_twins_twin_idx ON talents.saved_twins (twin_profile_id);

-- Reports of abuse. The person who reported is never shown to the reported
-- player. An admin reviews them in a later phase; nothing hides a profile by itself.
CREATE TABLE talents.profile_reports (
    report_id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    profile_id       bigint NOT NULL REFERENCES talents.profiles ON DELETE CASCADE,
    reporter_user_id bigint REFERENCES accounts.users ON DELETE SET NULL,
    reason           text NOT NULL CHECK (reason IN (
        'fake_profile', 'contact_details', 'inappropriate', 'under_18', 'other'
    )),
    note             text CHECK (
        char_length(note) BETWEEN 1 AND 300 AND note !~ '[\x01-\x09\x0b-\x1f\x7f<>]'
    ),
    status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
    created_at       timestamptz NOT NULL DEFAULT now(),
    -- One report per person and profile.
    UNIQUE (profile_id, reporter_user_id)
);

CREATE INDEX profile_reports_open_idx
    ON talents.profile_reports (created_at) WHERE status = 'open';

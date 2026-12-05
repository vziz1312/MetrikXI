-- Pro database tables. Safe to run more than once.
-- An empty (NULL) value means "Unknown".
-- CREATE ... IF NOT EXISTS does not change a table that already exists.

BEGIN;

CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS competitions (
    competition_id text PRIMARY KEY,
    name           text,
    type           text,
    country_name   text
);

CREATE TABLE IF NOT EXISTS clubs (
    club_id                 integer PRIMARY KEY,
    name                    text NOT NULL,
    domestic_competition_id text
);

CREATE TABLE IF NOT EXISTS players (
    player_id              integer PRIMARY KEY,
    name                   text NOT NULL,
    first_name             text,
    last_name              text,
    search_name            text NOT NULL,
    date_of_birth          date NOT NULL,
    country_of_citizenship text,
    position               text CHECK (position IN ('Goalkeeper', 'Defender', 'Midfield', 'Attack')),
    sub_position           text,
    foot                   text,
    height_in_cm           smallint CHECK (height_in_cm BETWEEN 140 AND 230),
    current_club_id        integer REFERENCES clubs,
    last_season            smallint NOT NULL
);

CREATE TABLE IF NOT EXISTS games (
    game_id         integer PRIMARY KEY,
    competition_id  text NOT NULL REFERENCES competitions,
    season          smallint NOT NULL,
    date            date NOT NULL,
    home_club_id    integer,
    away_club_id    integer,
    home_club_name  text,
    away_club_name  text,
    home_club_goals smallint,
    away_club_goals smallint
);

-- Club matches only.
CREATE TABLE IF NOT EXISTS appearances (
    player_id      integer NOT NULL REFERENCES players ON DELETE CASCADE,
    game_id        integer NOT NULL REFERENCES games ON DELETE CASCADE,
    club_id        integer,
    competition_id text NOT NULL REFERENCES competitions,
    date           date NOT NULL,
    goals          smallint NOT NULL CHECK (goals >= 0),
    assists        smallint NOT NULL CHECK (assists >= 0),
    minutes_played smallint CHECK (minutes_played > 0),
    yellow_cards   smallint NOT NULL CHECK (yellow_cards >= 0),
    red_cards      smallint NOT NULL CHECK (red_cards >= 0),
    PRIMARY KEY (player_id, game_id)
);

-- Club matches only. A player with no appearances has no row here.
CREATE TABLE IF NOT EXISTS player_stats (
    player_id              integer PRIMARY KEY REFERENCES players ON DELETE CASCADE,
    appearances            integer NOT NULL CHECK (appearances > 0),
    goals                  integer NOT NULL CHECK (goals >= 0),
    assists                integer NOT NULL CHECK (assists >= 0),
    goals_per_appearance   double precision NOT NULL
        GENERATED ALWAYS AS (goals::double precision / appearances) STORED,
    assists_per_appearance double precision NOT NULL
        GENERATED ALWAYS AS (assists::double precision / appearances) STORED
);

-- Columns added after the first import. ADD COLUMN also updates an existing table.
-- Only filled when current_club_id is unknown: a name for "Last known club".
ALTER TABLE players ADD COLUMN IF NOT EXISTS last_known_club_name text;
-- Date of the latest recorded club match.
ALTER TABLE player_stats ADD COLUMN IF NOT EXISTS last_match_date date;

CREATE TABLE IF NOT EXISTS import_runs (
    import_run_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    imported_at    timestamptz NOT NULL DEFAULT now(),
    source_sha256  text NOT NULL,
    reference_date date NOT NULL,
    row_counts     jsonb NOT NULL
);

CREATE INDEX IF NOT EXISTS appearances_game_id_idx ON appearances (game_id);
CREATE INDEX IF NOT EXISTS players_position_idx ON players (position);
CREATE INDEX IF NOT EXISTS players_search_name_idx ON players USING gin (search_name gin_trgm_ops);

COMMIT;

-- Stored consent. Applied once by app/migrations.py, which wraps each file in a
-- transaction: do not add BEGIN or COMMIT here. Never edit this file after it
-- has been applied; add a new numbered file instead.
--
-- One row says: this account accepted this version of this document at this
-- time. The text of each version is kept in docs/legal/<document>-<version>.md.
-- Nothing else is stored with it: no IP address, no browser details.
--
-- document: only 'privacy' for now. A new kind of document needs a new numbered
-- file that widens the check.
-- age_confirmed: true when the person passed the sign-up age check (18 or over)
-- in the same request. The date of birth itself stays in accounts.users.
-- Accounts made before this file have no row; nothing is filled in for them.
--
-- Retention: a row goes with its account, through the foreign key (account
-- deletion, by the person or by app.cli delete_account). There is no other timer.

CREATE TABLE accounts.consents (
    user_id        bigint NOT NULL REFERENCES accounts.users ON DELETE CASCADE,
    document       text NOT NULL CHECK (document IN ('privacy')),
    version        text NOT NULL CHECK (char_length(version) BETWEEN 1 AND 40),
    accepted_at    timestamptz NOT NULL DEFAULT now(),
    age_confirmed  boolean NOT NULL,

    -- A person can accept a later version of the same document, never the same one twice.
    PRIMARY KEY (user_id, document, version)
);

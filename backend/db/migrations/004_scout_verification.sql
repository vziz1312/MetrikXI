-- Scout verification and the admin log. Applied once by app/migrations.py,
-- which wraps each file in a transaction: do not add BEGIN or COMMIT here.
-- Never edit this file after it has been applied; add a new numbered file instead.
--
-- scout_verified_at is set by hand, by the owner, on this computer (app.cli).
-- NULL means not verified. Only scouts are asked about it (app/talents/access.py).
-- Every scout that exists when this runs starts unverified: nobody was checked.
-- There is no CHECK tying it to the scout role, because make_admin changes roles.

ALTER TABLE accounts.users ADD COLUMN scout_verified_at timestamptz;

-- What the owner did with app.cli, and when. Written in the same transaction as
-- the change itself. user_id is deliberately not a foreign key, and the address
-- is copied, so a row stays readable after an account is deleted.
CREATE TABLE accounts.admin_log (
    log_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at       timestamptz NOT NULL DEFAULT now(),
    action   text NOT NULL
        CHECK (action IN ('verify_scout', 'unverify_scout', 'disable', 'enable')),
    user_id  bigint NOT NULL,
    email    text NOT NULL,
    database text NOT NULL
);

CREATE INDEX admin_log_user_id_idx ON accounts.admin_log (user_id);

-- The signal's one choice, as features/Signal draws it. Applied once by
-- app/migrations.py, which wraps each file in a transaction: do not add BEGIN
-- or COMMIT here. Never edit this file after it has been applied; add a new
-- numbered file instead.
--
-- NULL means the player has not chosen. open_to_trials stays, for the list and
-- its filter, and the last rule keeps it true to the choice.

ALTER TABLE talents.signals
    ADD COLUMN status text CHECK (status IN ('trials', 'abroad', 'not'));

-- Whoever had said yes keeps saying it. A "no" cannot be told from "never
-- asked", so those stay not chosen.
UPDATE talents.signals SET status = 'trials' WHERE open_to_trials;

ALTER TABLE talents.signals
    ADD CONSTRAINT signals_trials_follow_status
    CHECK (open_to_trials = COALESCE(status IN ('trials', 'abroad'), false));

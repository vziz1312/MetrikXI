-- Reports of a profile. Applied once by app/migrations.py, which wraps each file
-- in a transaction: do not add BEGIN or COMMIT here. Never edit this file after
-- it has been applied; add a new numbered file instead.
--
-- talents.profile_reports was made in 002 and nothing wrote to it. The design
-- draws no list of reasons, so a report is what the person writes, in their own
-- words.

ALTER TABLE talents.profile_reports DROP COLUMN reason;

UPDATE talents.profile_reports SET note = 'No note.' WHERE note IS NULL;
ALTER TABLE talents.profile_reports ALTER COLUMN note SET NOT NULL;

-- The public text and clip links of the profile as they were when it was
-- reported, so that an edit afterwards does not hide what was reported.
--
-- Retention: the copy lives in the report's own row and nowhere else. It goes
-- with the row: when the reported account or profile is deleted (the cascade
-- from 002), or when the owner purges the report (app.cli purge_report).
ALTER TABLE talents.profile_reports ADD COLUMN profile_copy jsonb NOT NULL DEFAULT '{}';
ALTER TABLE talents.profile_reports ALTER COLUMN profile_copy DROP DEFAULT;

-- Who handled it, and when. Both are empty exactly while it is open.
ALTER TABLE talents.profile_reports
    ADD COLUMN handled_at timestamptz,
    ADD COLUMN handled_by text;

UPDATE talents.profile_reports SET handled_at = now(), handled_by = 'before 005'
    WHERE status <> 'open';

ALTER TABLE talents.profile_reports
    DROP CONSTRAINT profile_reports_status_check,
    ADD CONSTRAINT profile_reports_status_check
        CHECK (status IN ('open', 'reviewed', 'dismissed', 'action_taken')),
    ADD CONSTRAINT profile_reports_handled_check CHECK (
        (status = 'open') = (handled_at IS NULL)
        AND (handled_at IS NULL) = (handled_by IS NULL)
    );

-- One OPEN report per person and profile, not one for ever: a handled report
-- does not stop the person saying that it happened again.
ALTER TABLE talents.profile_reports
    DROP CONSTRAINT profile_reports_profile_id_reporter_user_id_key;
CREATE UNIQUE INDEX profile_reports_one_open
    ON talents.profile_reports (profile_id, reporter_user_id) WHERE status = 'open';
CREATE INDEX profile_reports_profile_idx ON talents.profile_reports (profile_id);

-- The owner's report commands are logged too. The log names the reported
-- account, never the reporter, and holds nothing of what the report says.
-- Listing is about no one account, so it alone has no account.
ALTER TABLE accounts.admin_log
    DROP CONSTRAINT admin_log_action_check,
    ADD CONSTRAINT admin_log_action_check CHECK (action IN (
        'verify_scout', 'unverify_scout', 'disable', 'enable',
        'list_reports', 'show_report', 'resolve_report', 'purge_report'
    )),
    ADD COLUMN report_id bigint,
    ALTER COLUMN user_id DROP NOT NULL,
    ALTER COLUMN email DROP NOT NULL,
    ADD CONSTRAINT admin_log_account_check CHECK (
        (action = 'list_reports') = (user_id IS NULL)
        AND (action = 'list_reports') = (email IS NULL)
    );

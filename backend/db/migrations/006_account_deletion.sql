-- Account deletion. Applied once by app/migrations.py, which wraps each file in
-- a transaction: do not add BEGIN or COMMIT here. Never edit this file after it
-- has been applied; add a new numbered file instead.
--
-- The accounts and talents tables need no change: their foreign keys already
-- remove or unlink everything when a row of accounts.users is deleted (001, 002).
--
-- The admin log has no foreign key, so it stays. Deleting an account blanks the
-- address in that account's lines and adds a delete_account line. What is left
-- is the account number, which is what the owner needs to delete the account
-- again after restoring an older backup.

ALTER TABLE accounts.admin_log
    DROP CONSTRAINT admin_log_action_check,
    ADD CONSTRAINT admin_log_action_check CHECK (action IN (
        'verify_scout', 'unverify_scout', 'disable', 'enable',
        'list_reports', 'show_report', 'resolve_report', 'purge_report',
        'delete_account'
    )),
    -- As before, only listing is about no account. An address may now be empty
    -- (blanked), and a delete_account line never has one.
    DROP CONSTRAINT admin_log_account_check,
    ADD CONSTRAINT admin_log_account_check CHECK (
        (action = 'list_reports') = (user_id IS NULL)
        AND (action NOT IN ('list_reports', 'delete_account') OR email IS NULL)
    );

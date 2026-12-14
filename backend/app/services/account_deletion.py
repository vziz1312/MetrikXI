"""Deleting an account for good, at once.

What goes: the account, its sessions and emailed links, the profile with its
signal and clip links, the quiz answer, and reports about the person with their
profile copies. A scout's Shadow XI and saved talents go, and so does every save
of a player, so they leave other people's squads (010). Also every contact request
they sent (a scout) or received (a player), with what was shared on it and the
reports of it: the foreign keys of 007, 008 and 009 take them, so the other person
loses them too, and with them any block or wait those requests carried.

What stays: reports the person made, without their link to them; the admin log,
without their address; and the hashed rate limit counters, which expire.
Backups are out of reach.
"""

from app.repositories import accounts


class AdminAccount(Exception):
    """An admin account is not deleted this way, so the owner cannot lock themselves out."""


def delete_account(connection, user_id):
    """True if the account was deleted, False if there is none with that number.

    Takes a connection that can write. All of it happens or none of it does.
    """
    with connection.transaction():
        role = accounts.lock_role(connection, user_id)
        if role is None:
            return False
        if role == "admin":
            raise AdminAccount
        accounts.delete_user(connection, user_id)
        # Blank after deleting. The delete waits for an owner command that is
        # still working on one of this person's reports, so its log line, with
        # the address, is already there to be blanked.
        accounts.blank_log_emails(connection, user_id)
        accounts.write_admin_log(connection, action="delete_account", user_id=user_id,
                                 email=None, database=accounts.current_database(connection))
    return True

"""Rate limits for the talent endpoints.

They use the same counters as accounts (accounts.auth_attempts): fixed windows,
kept in the database, so a restart does not reset them and every worker agrees.
Only a hash of the key is stored. A limit slows the person down; it never locks
the account.
"""

from datetime import timedelta

from app.services import rate_limit

# Every change to a profile counts, valid or not.
PROFILE_WRITE_BY_USER = rate_limit.Rule("talent_profile_write_user", 60, timedelta(hours=1))


# Publishing and unpublishing share this one counter, whether or not they change anything.
PUBLISH_BY_USER = rate_limit.Rule("talent_publish_user", 10, timedelta(hours=1))


# Changes to the list of clip links. Signal changes use the profile write counter above.
CLIP_WRITE_BY_USER = rate_limit.Rule("talent_clip_write_user", 20, timedelta(hours=1))


# Reports of a profile, counted for the person and for the network address.
REPORT_BY_USER = rate_limit.Rule("talent_report_user", 5, timedelta(hours=1))
REPORT_BY_IP = rate_limit.Rule("talent_report_ip", 10, timedelta(hours=1))


# New contact requests from a scout. Every attempt counts, whatever it is answered,
# so trying addresses to find hidden profiles uses up the allowance. Only a 422
# (a typo) gives its day count back. A day is a calendar day in UTC.
REQUEST_BY_USER_DAY = rate_limit.Rule("contact_request_day", 5, timedelta(days=1))
REQUEST_BY_USER_HOUR = rate_limit.Rule("contact_request_hour", 3, timedelta(hours=1))
REQUEST_BY_IP = rate_limit.Rule("contact_request_ip", 10, timedelta(hours=1))


# The email about a new request: one to a player in any 24 hours (rate_limit.once_in).
REQUEST_MAIL_BY_PLAYER = rate_limit.Rule("contact_request_mail", 1, timedelta(days=1))


# A player accepting or declining. Every attempt counts.
REQUEST_ANSWER_BY_USER = rate_limit.Rule("contact_answer_user", 60, timedelta(hours=1))


# Shadow XI, for each person. A "save" is an attempt to add a player who is not
# already saved, whatever it is answered; a day is a calendar day in UTC. Every
# attempt to change anything counts as a change.
SHADOW_SAVE_BY_HOUR = rate_limit.Rule("shadow_save_hour", 30, timedelta(hours=1))
SHADOW_SAVE_BY_DAY = rate_limit.Rule("shadow_save_day", 100, timedelta(days=1))
SHADOW_CHANGE_BY_USER = rate_limit.Rule("shadow_change_user", 120, timedelta(hours=1))
SHADOW_READ_BY_USER = rate_limit.Rule("shadow_read_user", 120, timedelta(minutes=1))


# Public reading, counted by network address. A name search counts against both.
PUBLIC_READ_BY_IP = rate_limit.Rule("talent_public_read_ip", 120, timedelta(minutes=1))
SEARCH_BY_IP = rate_limit.Rule("talent_search_ip", 60, timedelta(minutes=1))


def count_clip_write(connection, user_id):
    """Count one change to the clip links. Raises rate_limit.Limited if that is too many."""
    return rate_limit.attempt(connection, CLIP_WRITE_BY_USER, str(user_id))


def count_publish_action(connection, user_id):
    """Count one publish or unpublish. Raises rate_limit.Limited if that is too many."""
    return rate_limit.attempt(connection, PUBLISH_BY_USER, str(user_id))


def count_profile_write(connection, user_id):
    """Count one profile change. Raises rate_limit.Limited if that is too many."""
    return rate_limit.attempt(connection, PROFILE_WRITE_BY_USER, str(user_id))

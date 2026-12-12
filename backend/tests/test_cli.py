"""The owner's command line tool. Every person here is invented.

They need the local database (docker compose up -d --wait) and run only
against metrikxi_test. The real metrikxi is never opened: the tool's connection
is replaced by one to metrikxi_test, and the test fails if it is asked for any other.
"""

import logging
import re
from contextlib import contextmanager

import pytest
from auth_helpers import OTHER, add_user, sign_up
from conftest import TEST_DATABASE, require_test_database
from psycopg.types.json import Jsonb
from talent_helpers import make_talent

from app import cli, database, dev_guard
from app.services import auth

NEW = "Mn4$rT8!new-phrase"
LINK = re.compile(r"^(http://localhost:4200/(reset-password|verify-email)#token=([A-Za-z0-9_-]{43}))$")


@pytest.fixture
def tool(migrated, monkeypatch):
    """Runs cli.main against metrikxi_test and says which database it was asked for."""
    asked = []

    @contextmanager
    def test_connection(name):
        asked.append(name)
        with database.connect(TEST_DATABASE) as connection:
            require_test_database(connection)
            yield connection

    monkeypatch.setattr(cli, "connect", test_connection)
    # The real guard would (rightly) refuse metrikxi_test. Here it only checks that it is
    # asked, and that the connection is the test one. test_the_guard_* use the real one.
    monkeypatch.setattr(cli, "require_dev_database", lambda connection: require_test_database(
        connection))
    # An empty value beats anything in backend/.env: no mail server chosen, default address.
    monkeypatch.setenv("SMTP_HOST", "")
    monkeypatch.setenv("APP_BASE_URL", "http://localhost:4200")

    def run(*arguments):
        cli.main(list(arguments))
        return asked

    run.asked = asked
    return run


def role(db, email="ana@example.com"):
    return db.execute("SELECT role FROM accounts.users WHERE email = %s", (email,)).fetchone()[0]


# --- make_admin ------------------------------------------------------------


@pytest.mark.parametrize("before", ["player", "scout"])
def test_make_admin_promotes_an_existing_account(tool, db, capsys, before):
    add_user(db, role=before)
    add_user(db, email="bob@example.com", role="player")

    tool("make_admin", "ana@example.com")

    assert capsys.readouterr().out == "ana@example.com is now an admin.\n"
    assert role(db) == "admin"
    assert role(db, "bob@example.com") == "player"  # nobody else changes


def test_make_admin_finds_the_address_however_it_is_typed(tool, db):
    add_user(db)

    tool("make_admin", "  ANA@Example.com ")

    assert role(db) == "admin"


def test_make_admin_twice_is_fine(tool, db, capsys):
    add_user(db, role="admin")
    before = db.execute("SELECT xmin::text FROM accounts.users").fetchone()

    tool("make_admin", "ana@example.com")

    assert capsys.readouterr().out == "ana@example.com is already an admin.\n"
    assert db.execute("SELECT xmin::text FROM accounts.users").fetchone() == before


@pytest.mark.parametrize("email, message", [
    ("nobody@example.com", "No account has that address."),
    ("not an address", "That is not a valid email address."),
    ("", "That is not a valid email address."),
])
def test_make_admin_says_when_there_is_no_such_account(tool, db, email, message):
    add_user(db)

    with pytest.raises(SystemExit, match=re.escape(message)):
        tool("make_admin", email)

    assert role(db) == "player"


def test_make_admin_will_not_promote_a_disabled_account(tool, db):
    add_user(db, disabled=True)

    with pytest.raises(SystemExit, match="disabled"):
        tool("make_admin", "ana@example.com")

    assert role(db) == "player"


def test_make_admin_never_creates_an_account(tool, db):
    with pytest.raises(SystemExit):
        tool("make_admin", "new@example.com")

    assert db.execute("SELECT count(*) FROM accounts.users").fetchone() == (0,)


def test_a_new_admin_is_an_admin_for_a_session_they_already_have(tool, db, client):
    sign_up(client)
    client.post("/auth/login", json={"email": "ana@example.com", "password": "kV9#xQ2$pL-fish"})
    assert client.get("/auth/me").json()["role"] == "player"

    tool("make_admin", "ana@example.com")

    assert client.get("/auth/me").json()["role"] == "admin"


def test_the_database_defaults_to_the_real_one_and_can_be_chosen(tool, db):
    add_user(db)

    tool("make_admin", "ana@example.com")
    tool("--database", "metrikxi_rehearsal", "make_admin", "ana@example.com")

    assert tool.asked == ["metrikxi", "metrikxi_rehearsal"]


def test_a_missing_database_password_is_a_plain_message(monkeypatch):
    def refuse(name):
        raise database.DatabaseNotConfigured("POSTGRES_PASSWORD is not set.")

    monkeypatch.setattr(cli, "connect", refuse)

    with pytest.raises(SystemExit, match="POSTGRES_PASSWORD is not set"):
        cli.main(["make_admin", "ana@example.com"])


@pytest.mark.parametrize("arguments", [[], ["make_admin"], ["unknown", "a@example.com"],
                                       ["make_admin", "a@example.com", "extra"]])
def test_wrong_commands_are_refused(arguments):
    with pytest.raises(SystemExit) as stopped:
        cli.main(arguments)

    assert stopped.value.code == 2  # the usual code for a command typed wrongly


def test_the_tool_never_takes_or_shows_a_password(tool, db, capsys, caplog):
    add_user(db)
    caplog.set_level(logging.DEBUG)

    tool("make_admin", "ana@example.com")

    output = capsys.readouterr()
    shown = output.out + output.err + caplog.text
    assert "password" not in shown.lower() and "not-a-real-hash" not in shown


# --- reset_link and verify_link --------------------------------------------


@pytest.mark.parametrize("command, page, purpose", [
    ("reset_link", "reset-password", "password_reset"),
    ("verify_link", "verify-email", "email_verification"),
])
def test_a_link_is_printed_and_saved_only_as_a_hash(tool, db, capsys, command, page, purpose):
    add_user(db)

    tool(command, "ana@example.com")

    notice, link = capsys.readouterr().out.strip().split("\n")
    match = LINK.match(link)
    assert match and match.group(2) == page
    assert "works once" in notice and "30 minutes" in notice and "like a password" in notice
    [(kind, stored, lifetime)] = db.execute(
        "SELECT purpose, token_hash, expires_at - created_at FROM accounts.email_tokens").fetchall()
    assert kind == purpose and lifetime == auth.EMAIL_TOKEN_LIFETIME
    assert bytes(stored) == auth.hash_token(match.group(3))


@pytest.mark.parametrize("command", ["reset_link", "verify_link"])
def test_a_link_goes_to_the_screen_and_never_to_a_log(tool, db, capsys, caplog, command):
    add_user(db)
    caplog.set_level(logging.DEBUG)

    tool(command, "ana@example.com")

    out = capsys.readouterr()
    token = LINK.match(out.out.strip().split("\n")[1]).group(3)
    assert token in out.out
    assert token not in out.err  # not on the error stream, which is often captured
    assert token not in caplog.text and "token" not in caplog.text.lower()


def test_the_link_is_built_from_the_configured_address(tool, db, capsys, monkeypatch):
    add_user(db)
    monkeypatch.setenv("APP_BASE_URL", "https://metrikxi.example")

    tool("reset_link", "ana@example.com")

    assert capsys.readouterr().out.strip().split("\n")[1].startswith(
        "https://metrikxi.example/reset-password#token=")


def test_a_printed_reset_link_really_resets_the_password(tool, db, capsys, client):
    sign_up(client)
    tool("reset_link", "ana@example.com")
    token = LINK.match(capsys.readouterr().out.strip().split("\n")[1]).group(3)

    response = client.post("/auth/password-reset/confirm", json={"token": token, "password": NEW})

    assert response.status_code == 200
    assert client.post("/auth/login", json={"email": "ana@example.com", "password": NEW}
                       ).status_code == 200


def test_a_printed_verification_link_really_confirms_the_address(tool, db, capsys, client):
    sign_up(client)
    tool("verify_link", "ana@example.com")
    token = LINK.match(capsys.readouterr().out.strip().split("\n")[1]).group(3)

    response = client.post("/auth/email-verification/confirm", json={"token": token})

    assert response.status_code == 200
    assert db.execute("SELECT email_verified_at IS NOT NULL FROM accounts.users").fetchone() == (True,)


def test_a_new_link_replaces_the_one_sent_by_email(tool, db, capsys, client, mailbox):
    sign_up(client)
    emailed = re.search(r"#token=([A-Za-z0-9_-]+)", mailbox.outbox[0].body).group(1)

    tool("verify_link", "ana@example.com")

    printed = LINK.match(capsys.readouterr().out.strip().split("\n")[1]).group(3)
    assert client.post("/auth/email-verification/confirm", json={"token": emailed}).status_code == 400
    assert client.post("/auth/email-verification/confirm", json={"token": printed}).status_code == 200


def test_no_verification_link_for_an_address_already_confirmed(tool, db):
    add_user(db)
    db.execute("UPDATE accounts.users SET email_verified_at = now()")

    with pytest.raises(SystemExit, match="already confirmed"):
        tool("verify_link", "ana@example.com")

    assert db.execute("SELECT count(*) FROM accounts.email_tokens").fetchone() == (0,)


@pytest.mark.parametrize("command", ["reset_link", "verify_link"])
@pytest.mark.parametrize("email, message", [
    ("nobody@example.com", "No account has that address."),
    ("not an address", "not a valid email"),
])
def test_no_link_for_an_unknown_address(tool, db, command, email, message):
    add_user(db)

    with pytest.raises(SystemExit, match=message):
        tool(command, email)

    assert db.execute("SELECT count(*) FROM accounts.email_tokens").fetchone() == (0,)


def test_no_link_for_a_disabled_account(tool, db):
    add_user(db, disabled=True)

    with pytest.raises(SystemExit, match="disabled"):
        tool("reset_link", "ana@example.com")


def test_with_a_mail_server_configured_the_tool_refuses_unless_forced(tool, db, capsys, monkeypatch):
    add_user(db)
    monkeypatch.setenv("SMTP_HOST", "smtp.provider.example")

    with pytest.raises(SystemExit, match="mail server is configured"):
        tool("reset_link", "ana@example.com")
    assert db.execute("SELECT count(*) FROM accounts.email_tokens").fetchone() == (0,)

    tool("reset_link", "ana@example.com", "--force")
    assert "#token=" in capsys.readouterr().out


def test_the_local_inbox_alone_does_not_count_as_a_configured_mail_server(tool, db, monkeypatch):
    add_user(db)
    monkeypatch.setenv("SMTP_PORT", "1025")  # the default setting, written out

    tool("reset_link", "ana@example.com")


def test_a_bad_base_address_stops_the_tool_with_a_message_and_saves_nothing(tool, db, monkeypatch):
    add_user(db)
    monkeypatch.setenv("APP_BASE_URL", "http://metrikxi.example")

    with pytest.raises(SystemExit, match="APP_BASE_URL"):
        tool("reset_link", "ana@example.com")

    assert db.execute("SELECT count(*) FROM accounts.email_tokens").fetchone() == (0,)


# --- The guard, on every command ---------------------------------------------

EVERY_COMMAND = [
    ("make_admin", "ana@example.com"), ("reset_link", "ana@example.com"),
    ("verify_link", "ana@example.com"), ("verify_scout", "ana@example.com"),
    ("unverify_scout", "ana@example.com"), ("disable", "ana@example.com"),
    ("enable", "ana@example.com"), ("delete_account", "ana@example.com"), ("show_log",), ("list_reports",), ("show_report", "1"),
    ("resolve_report", "1", "dismissed"), ("purge_report", "1"), ("list_requests",),
    ("show_request", "1"), ("remove_request", "1"), ("list_request_reports",),
    ("show_request_report", "1"), ("resolve_request_report", "1", "dismissed"),
    ("purge_request_report", "1"),
]


@pytest.mark.parametrize("command", EVERY_COMMAND)
def test_the_guard_refuses_every_command_before_anything_is_done(tool, db, monkeypatch, command):
    """The real guard, against metrikxi_test, which is not the dev database."""
    monkeypatch.setattr(cli, "require_dev_database", dev_guard.require_dev_database)
    add_user(db, role="scout")
    before = db.execute("SELECT xmin::text FROM accounts.users").fetchone()

    with pytest.raises(SystemExit, match="Refusing to run"):
        tool(*command, "--force") if command[0].endswith("_link") else tool(*command)

    assert db.execute("SELECT xmin::text FROM accounts.users").fetchone() == before
    assert db.execute("SELECT count(*) FROM accounts.admin_log").fetchone() == (0,)
    assert db.execute("SELECT count(*) FROM accounts.email_tokens").fetchone() == (0,)


def test_the_override_asks_for_the_database_name(tool, db, monkeypatch, capsys):
    monkeypatch.setattr(cli, "require_dev_database", dev_guard.require_dev_database)
    add_user(db, role="scout")
    monkeypatch.setattr("builtins.input", lambda prompt: (
        "metrikxi_test" if "database" in prompt else "ana@example.com"))

    tool("--allow-real-database", "verify_scout", "ana@example.com")

    assert "is now verified" in capsys.readouterr().out


def test_the_override_with_a_wrong_name_does_nothing(tool, db, monkeypatch):
    monkeypatch.setattr(cli, "require_dev_database", dev_guard.require_dev_database)
    add_user(db, role="scout")
    monkeypatch.setattr("builtins.input", lambda prompt: "metrikxi")

    with pytest.raises(SystemExit, match="not its name"):
        tool("--allow-real-database", "verify_scout", "ana@example.com")

    assert scout_verified(db) is False


# --- verify_scout and unverify_scout -----------------------------------------


def scout_verified(db, email="ana@example.com"):
    return db.execute("SELECT scout_verified_at IS NOT NULL FROM accounts.users WHERE email = %s",
                      (email,)).fetchone()[0]


def log_rows(db):
    return db.execute("SELECT action, email, database FROM accounts.admin_log "
                      "ORDER BY log_id").fetchall()


def test_verify_and_unverify_a_scout_and_log_both(tool, db, capsys, typed):
    typed("ana@example.com")
    add_user(db, role="scout")
    db.execute("UPDATE accounts.users SET email_verified_at = now()")
    add_user(db, "bob@example.com", "scout")

    tool("verify_scout", " ANA@example.com ")
    assert capsys.readouterr().out.endswith("\nana@example.com is now verified.\n")
    assert scout_verified(db) is True
    assert scout_verified(db, "bob@example.com") is False  # nobody else changes

    tool("unverify_scout", "ana@example.com")
    assert capsys.readouterr().out == "ana@example.com is no longer verified.\n"
    assert scout_verified(db) is False
    assert log_rows(db) == [("verify_scout", "ana@example.com", TEST_DATABASE),
                            ("unverify_scout", "ana@example.com", TEST_DATABASE)]


def test_a_repeat_changes_nothing_and_logs_nothing(tool, db, capsys, typed):
    asked = typed("ana@example.com")
    add_user(db, role="scout")
    tool("verify_scout", "ana@example.com")
    first = db.execute("SELECT scout_verified_at FROM accounts.users").fetchone()
    capsys.readouterr()

    tool("verify_scout", "ana@example.com")

    assert capsys.readouterr().out == "ana@example.com is already verified.\n"
    assert len(asked) == 1  # nothing to confirm the second time
    assert db.execute("SELECT scout_verified_at FROM accounts.users").fetchone() == first
    tool("unverify_scout", "ana@example.com")
    tool("unverify_scout", "ana@example.com")
    assert len(log_rows(db)) == 2


@pytest.mark.parametrize("kind", ["player", "admin"])
def test_only_a_scout_can_be_verified(tool, db, kind):
    add_user(db, role=kind)

    with pytest.raises(SystemExit, match=f"is a {kind}, not a scout"):
        tool("verify_scout", "ana@example.com")

    assert scout_verified(db) is False
    assert log_rows(db) == []


def test_verifying_a_scout_with_an_unconfirmed_email_says_so(tool, db, capsys, typed):
    typed("ana@example.com")
    add_user(db, role="scout")

    tool("verify_scout", "ana@example.com")

    assert "email address is not confirmed" in capsys.readouterr().out


@pytest.mark.parametrize("email, message", [
    ("nobody@example.com", "No account has that address."),
    ("not an address", "That is not a valid email address."),
])
def test_verify_scout_says_when_there_is_no_such_account(tool, db, email, message):
    with pytest.raises(SystemExit, match=re.escape(message)):
        tool("verify_scout", email)

    assert log_rows(db) == []


# --- verify_scout shows the name and asks ---------------------------------------


def test_verify_scout_shows_the_name_before_asking(tool, db, capsys, monkeypatch):
    add_user(db, role="scout", name="Sami Invented 20 123 456")
    seen = []

    def read_then_type(prompt):
        seen.append((capsys.readouterr().out, prompt, scout_verified(db)))
        return " ANA@example.com "

    monkeypatch.setattr("builtins.input", read_then_type)

    tool("verify_scout", "ana@example.com")

    [(shown, prompt, already)] = seen
    assert "    Sami Invented 20 123 456\n" in shown
    assert "Email confirmed:  no" in shown
    assert prompt == "Type the email address again to verify them: "
    assert already is False  # nothing changes before the address is typed
    assert scout_verified(db) is True


@pytest.mark.parametrize("answer", ["", "yes", "bob@example.com"])
def test_verify_scout_with_another_address_changes_nothing(tool, db, typed, answer):
    add_user(db, role="scout")
    typed(answer)

    with pytest.raises(SystemExit, match="not the same address. Nothing was changed."):
        tool("verify_scout", "ana@example.com")

    assert scout_verified(db) is False
    assert log_rows(db) == []


def test_verify_scout_with_nobody_to_type_changes_nothing(tool, db, monkeypatch):
    add_user(db, role="scout")

    def closed(prompt):
        raise EOFError

    monkeypatch.setattr("builtins.input", closed)

    with pytest.raises(SystemExit, match="Nothing was changed"):
        tool("verify_scout", "ana@example.com")

    assert scout_verified(db) is False


def test_a_name_cannot_disguise_itself_on_the_screen(tool, db, capsys, typed):
    add_user(db, role="scout", name="Sami\u202e\u200binvented\x9b2J")
    typed("ana@example.com")

    tool("verify_scout", "ana@example.com")

    shown = capsys.readouterr().out
    assert "    Sami\\u202e\\u200binvented\\u009b2J\n" in shown
    assert not any(c in shown for c in "\u202e\u200b\x9b")


def test_only_the_account_that_was_shown_is_verified(tool, db, monkeypatch):
    add_user(db, role="scout", name="Sami Invented")

    def replaced_while_reading(prompt):
        db.execute("DELETE FROM accounts.users")
        add_user(db, role="scout", name="Call 20 123 456")
        return "ana@example.com"

    monkeypatch.setattr("builtins.input", replaced_while_reading)

    with pytest.raises(SystemExit, match="changed while you were reading"):
        tool("verify_scout", "ana@example.com")

    assert scout_verified(db) is False
    assert log_rows(db) == []


# --- disable and enable ------------------------------------------------------


def test_disable_closes_an_account_and_enable_opens_it(tool, db, capsys):
    add_user(db, role="scout")
    db.execute("INSERT INTO accounts.sessions (token_hash, user_id, expires_at) "
               "VALUES (decode(repeat('ab', 32), 'hex'), (SELECT user_id FROM accounts.users), "
               "now() + interval '1 day')")

    tool("disable", "ana@example.com")
    assert "is disabled" in capsys.readouterr().out
    assert db.execute("SELECT disabled_at IS NOT NULL FROM accounts.users").fetchone() == (True,)
    assert db.execute("SELECT count(*) FROM accounts.sessions").fetchone() == (0,)

    tool("enable", "ana@example.com")  # a disabled account is found, unlike by make_admin
    assert "enabled again" in capsys.readouterr().out
    assert db.execute("SELECT disabled_at IS NOT NULL FROM accounts.users").fetchone() == (False,)
    assert [row[0] for row in log_rows(db)] == ["disable", "enable"]


def test_disable_and_enable_twice_are_fine(tool, db, capsys):
    add_user(db)
    tool("enable", "ana@example.com")
    tool("disable", "ana@example.com")
    tool("disable", "ana@example.com")
    out = capsys.readouterr().out

    assert "already enabled" in out and "already disabled" in out
    assert [row[0] for row in log_rows(db)] == ["disable"]


def test_an_admin_is_not_closed_with_this_tool(tool, db):
    add_user(db, role="admin")

    with pytest.raises(SystemExit, match="lock yourself out"):
        tool("disable", "ana@example.com")

    assert db.execute("SELECT disabled_at FROM accounts.users").fetchone() == (None,)


def test_a_disabled_account_cannot_log_in_and_its_profile_goes(client, db):
    from talent_helpers import make_talent

    sign_up(client, role="scout")
    public_id = make_talent(db, "Ziad H.", email="z@example.com")
    cli.set_disabled(db, "z@example.com", True)

    assert db.execute("SELECT count(*) FROM accounts.admin_log").fetchone() == (1,)
    from auth_helpers import log_in, new_browser
    assert log_in(new_browser(), "z@example.com").status_code == 401
    assert client.get(f"/talents/{public_id}").status_code == 404

    cli.set_disabled(db, "z@example.com", False)
    assert client.get(f"/talents/{public_id}").status_code == 200


# --- show_log ----------------------------------------------------------------


def test_show_log_lists_newest_first_and_can_filter(tool, db, capsys, typed):
    typed("ana@example.com")
    add_user(db, role="scout")
    add_user(db, "bob@example.com", "scout")
    tool("verify_scout", "ana@example.com")
    tool("disable", "bob@example.com")
    capsys.readouterr()

    tool("show_log")
    lines = capsys.readouterr().out.splitlines()
    assert [line.split()[3] for line in lines] == ["disable", "verify_scout"]
    assert "bob@example.com" in lines[0] and TEST_DATABASE in lines[0]

    tool("show_log", "ana@example.com")
    assert len(capsys.readouterr().out.splitlines()) == 1


def test_show_log_when_empty(tool, db, capsys):
    tool("show_log")

    assert capsys.readouterr().out == "Nothing has been logged.\n"


# --- Reports -----------------------------------------------------------------


NOTE = "The photo is not this player."


def add_report(db, note=NOTE, email="ana@example.com", copy=None):
    """A report on ana's profile by bob. Returns its number."""
    public_id = make_talent(db, "Ana A.", email=email, bio="Winger.")
    reporter = add_user(db, email="bob@example.com")
    return db.execute(
        "INSERT INTO talents.profile_reports (profile_id, reporter_user_id, note, profile_copy) "
        "SELECT profile_id, %s, %s, %s FROM talents.profiles WHERE public_id = %s "
        "RETURNING report_id",
        (reporter, note, Jsonb(copy or {"display_name": "Ana A.", "bio": "Winger.",
                                        "clips": ["https://youtu.be/invented1"]}), public_id),
    ).fetchone()[0]


def report_log(db):
    return db.execute("SELECT action, email, report_id FROM accounts.admin_log "
                      "ORDER BY log_id").fetchall()


def test_list_reports_shows_open_ones_without_the_reporter(tool, db, capsys):
    number = add_report(db, note="Under 18.\nSays so in the clip. " + "x" * 100)

    tool("list_reports")

    out = capsys.readouterr().out
    assert f"{number}  " in out and "Ana A.  (open on this profile: 1)" in out
    assert "Under 18. Says so in the clip." in out and "…" in out
    assert "bob@example.com" not in out
    assert report_log(db) == [("list_reports", None, None)]


def test_list_reports_all_includes_the_handled_ones(tool, db, capsys):
    number = add_report(db)
    tool("resolve_report", str(number), "dismissed")
    capsys.readouterr()

    tool("list_reports")
    assert capsys.readouterr().out == "There are no open reports.\n"
    tool("list_reports", "--all")
    assert "dismissed" in capsys.readouterr().out


def test_show_report_shows_the_copy_and_the_reporter_and_is_logged(tool, db, capsys):
    number = add_report(db)

    tool("show_report", str(number))

    out = capsys.readouterr().out
    for words in (f"Report {number}: open", "Reported account: ana@example.com",
                  "Reported by:      bob@example.com", NOTE, "Name: Ana A.", "About: Winger.",
                  "Clip: https://youtu.be/invented1", "(published)"):
        assert words in out, words
    assert report_log(db) == [("show_report", "ana@example.com", number)]


def test_a_line_in_a_note_cannot_pass_for_one_of_the_tools(tool, db, capsys):
    number = add_report(db, note="x\nReported by:      someone@example.com")

    tool("show_report", str(number))

    assert "\n    Reported by:      someone@example.com\n" in capsys.readouterr().out


@pytest.mark.parametrize("status", ["reviewed", "dismissed", "action_taken"])
def test_resolve_report_records_who_and_when_and_logs_it(tool, db, monkeypatch, status):
    monkeypatch.setattr(cli.getpass, "getuser", lambda: "invented-owner")
    number = add_report(db)

    tool("resolve_report", str(number), status)

    row = db.execute("SELECT status, handled_by, handled_at IS NOT NULL "
                     "FROM talents.profile_reports").fetchone()
    assert row == (status, "invented-owner", True)
    assert report_log(db) == [("resolve_report", "ana@example.com", number)]


def test_resolve_report_changes_nothing_about_the_account(tool, db, capsys):
    number = add_report(db)

    tool("resolve_report", str(number), "action_taken")

    assert "run disable ana@example.com" in capsys.readouterr().out
    assert db.execute("SELECT count(*) FROM accounts.users WHERE disabled_at IS NOT NULL"
                      ).fetchone() == (0,)


def test_resolve_report_twice_logs_once_and_it_is_never_opened_again(tool, db, capsys):
    number = add_report(db)
    tool("resolve_report", str(number), "reviewed")
    tool("resolve_report", str(number), "reviewed")

    assert "already reviewed" in capsys.readouterr().out
    assert len(report_log(db)) == 1
    with pytest.raises(SystemExit):
        tool("resolve_report", str(number), "open")


def test_purge_report_deletes_a_handled_report_and_its_copy(tool, db, capsys):
    number = add_report(db)
    tool("resolve_report", str(number), "dismissed")

    tool("purge_report", str(number))

    assert db.execute("SELECT count(*) FROM talents.profile_reports").fetchone() == (0,)
    assert report_log(db)[-1] == ("purge_report", "ana@example.com", number)
    # Nothing of the report or the copy is left in the log.
    log = str(db.execute("SELECT * FROM accounts.admin_log").fetchall())
    assert "Winger" not in log and NOTE not in log and "bob@" not in log


def test_an_open_report_cannot_be_purged(tool, db):
    number = add_report(db)

    with pytest.raises(SystemExit, match="still open"):
        tool("purge_report", str(number))

    assert db.execute("SELECT count(*) FROM talents.profile_reports").fetchone() == (1,)


@pytest.mark.parametrize("command", ["show_report", "purge_report"])
@pytest.mark.parametrize("number", ["999", "0", "99999999999999999999"])
def test_a_report_that_is_not_there(tool, db, command, number):
    with pytest.raises(SystemExit, match="No report has that number."):
        tool(command, number)
    assert report_log(db) == []


def test_show_log_names_the_report(tool, db, capsys):
    number = add_report(db)
    tool("list_reports")
    tool("show_report", str(number))
    capsys.readouterr()

    tool("show_log")

    newest, older = capsys.readouterr().out.splitlines()
    assert "show_report" in newest and newest.endswith(f"report {number}")
    assert "list_reports" in older and "  -  " in older


# --- delete_account -----------------------------------------------------------


@pytest.fixture
def typed(monkeypatch):
    """What the owner types when asked. Records the questions."""
    asked = []

    def answer(text):
        monkeypatch.setattr("builtins.input", lambda prompt: asked.append(prompt) or text)
        return asked

    return answer


def number_of(db, email):
    return db.execute("SELECT user_id FROM accounts.users WHERE email = %s", (email,)).fetchone()[0]


def accounts_left(db):
    rows = db.execute("SELECT email FROM accounts.users ORDER BY email").fetchall()
    return [row[0] for row in rows]


def file_report(db, about, by, note="Invented complaint.", status="open"):
    return db.execute(
        "INSERT INTO talents.profile_reports "
        "(profile_id, reporter_user_id, note, profile_copy, status, handled_at, handled_by) "
        "SELECT profile_id, %s, %s, '{}', %s, CASE WHEN %s <> 'open' THEN now() END, "
        "CASE WHEN %s <> 'open' THEN 'owner' END FROM talents.profiles WHERE user_id = %s "
        "RETURNING report_id",
        (number_of(db, by), note, status, status, status, number_of(db, about)),
    ).fetchone()[0]


def test_delete_account_shows_it_asks_and_deletes(tool, db, capsys, typed):
    make_talent(db, "Ziad H.", email="ana@example.com")
    make_talent(db, "Ben B.", email="bob@example.com")
    first = file_report(db, "ana@example.com", "bob@example.com")
    file_report(db, "ana@example.com", "bob@example.com", status="dismissed")
    file_report(db, "bob@example.com", "ana@example.com")
    number = number_of(db, "ana@example.com")
    questions = typed("  ANA@Example.com ")

    tool("delete_account", "ana@example.com")

    out = capsys.readouterr().out
    assert f"Account {number}: ana@example.com\n" in out
    assert "Role:                player" in out and "Profile:             published" in out
    assert "Reports about them:  2, of which 1 open" in out
    assert "Reports they made:   1 (kept, without their name)" in out
    assert f"WARNING: open reports about this account: {first}." in out
    assert "Invented complaint." not in out
    assert f"is deleted (account {number})" in out
    assert len(questions) == 1
    assert accounts_left(db) == ["bob@example.com"]
    assert log_rows(db) == [("delete_account", None, TEST_DATABASE)]


@pytest.mark.parametrize("kind", ["player", "scout"])
def test_delete_account_with_no_profile_or_reports_warns_of_nothing(tool, db, capsys, typed, kind):
    add_user(db, role=kind)
    typed("ana@example.com")

    tool("delete_account", "ana@example.com")

    out = capsys.readouterr().out
    assert "Profile:             none" in out and "Account:             open" in out
    assert "Reports about them:  0, of which 0 open" in out
    assert "WARNING" not in out
    assert accounts_left(db) == []


def test_a_disabled_account_can_be_deleted(tool, db, capsys, typed):
    add_user(db)
    tool("disable", "ana@example.com")
    typed("ana@example.com")

    tool("delete_account", "ana@example.com")

    assert "Account:             disabled" in capsys.readouterr().out
    assert accounts_left(db) == []


@pytest.mark.parametrize("answer", ["", "yes", "bob@example.com", "ana@example.co"])
def test_a_different_answer_deletes_nothing(tool, db, typed, answer):
    add_user(db)
    add_user(db, "bob@example.com")
    typed(answer)

    with pytest.raises(SystemExit, match="Nothing was deleted"):
        tool("delete_account", "ana@example.com")

    assert accounts_left(db) == ["ana@example.com", "bob@example.com"]
    assert log_rows(db) == []


def test_no_one_to_answer_deletes_nothing(tool, db, monkeypatch):
    add_user(db)

    def end_of_input(prompt):
        raise EOFError

    monkeypatch.setattr("builtins.input", end_of_input)

    with pytest.raises(SystemExit, match="Nothing was deleted"):
        tool("delete_account", "ana@example.com")

    assert accounts_left(db) == ["ana@example.com"]


@pytest.mark.parametrize("email, kind, message", [
    ("ana@example.com", "admin", "lock yourself out"),
    ("nobody@example.com", "player", "No account has that address."),
    ("not an address", "player", "That is not a valid email address."),
])
def test_delete_account_refuses_before_asking(tool, db, typed, email, kind, message):
    add_user(db, role=kind)
    questions = typed(email)

    with pytest.raises(SystemExit, match=re.escape(message)):
        tool("delete_account", email)

    assert questions == []
    assert accounts_left(db) == ["ana@example.com"]
    assert log_rows(db) == []


def test_nothing_is_locked_while_the_owner_is_asked(tool, db, monkeypatch):
    add_user(db)

    def while_asked(prompt):  # another connection can still change the row
        db.execute("SET lock_timeout = '2s'")
        db.execute("UPDATE accounts.users SET updated_at = now()")
        return "ana@example.com"

    monkeypatch.setattr("builtins.input", while_asked)

    tool("delete_account", "ana@example.com")

    assert accounts_left(db) == []


def test_show_log_names_a_deleted_account_by_number(tool, db, capsys, typed):
    add_user(db)
    number = number_of(db, "ana@example.com")
    tool("disable", "ana@example.com")
    typed("ana@example.com")
    tool("delete_account", "ana@example.com")
    capsys.readouterr()

    tool("show_log")

    out = capsys.readouterr().out
    assert "ana@example.com" not in out
    assert [line.split()[3:6] for line in out.splitlines()] == [
        ["delete_account", "account", str(number)], ["disable", "account", str(number)]]

"""The owner's commands for contact requests and their reports.

Every person here is invented. These tests need the local database and run only
against metrikxi_test.
"""

import shutil

import pytest
from auth_helpers import add_user
from request_helpers import add_request
from talent_helpers import make_talent, user_id
from test_cli import TEST_DATABASE, tool, typed  # noqa: F401  (fixtures)

from app import cli, migrations
from app.services import account_deletion

SCOUT = "sami@example.com"
PLAYER = "ziad.owner@example.com"
MESSAGE = "Private message from the scout."
REPORT = "Private words of the report."
SHARED = "zzsecret.mail@example.com"


@pytest.fixture
def request_id(db, tool):
    """An accepted request with a contact shared."""
    add_user(db, SCOUT, "scout", name="Sami Invented")
    public_id = make_talent(db, "Ziad H.", email=PLAYER)
    add_request(db, user_id(db, SCOUT), public_id, status="accepted")
    number = db.execute("UPDATE talents.contact_requests SET note = %s RETURNING request_id",
                        (MESSAGE,)).fetchone()[0]
    db.execute("INSERT INTO talents.request_contacts (request_id, slot, kind, value) VALUES "
               "(%s, 1, 'email', %s), (%s, 2, 'phone', '+216 99 888 777')",
               (number, SHARED, number))
    return number


@pytest.fixture
def report_id(db, request_id):
    db.execute("UPDATE talents.contact_requests SET status = 'declined', blocked = true")
    return db.execute(
        "INSERT INTO talents.request_reports (request_id, reporter_user_id, note) "
        "VALUES (%s, %s, %s) RETURNING report_id",
        (request_id, user_id(db, PLAYER), REPORT)).fetchone()[0]


def log_rows(db):
    return db.execute("SELECT action, email, report_id, request_id FROM accounts.admin_log "
                      "ORDER BY log_id").fetchall()


def whole_log(db):
    return str(db.execute("SELECT * FROM accounts.admin_log").fetchall())


def count(db, table):
    return db.execute(f"SELECT count(*) FROM talents.{table}").fetchone()[0]


def test_list_requests_shows_no_message_and_no_contact(tool, db, capsys, request_id):
    tool("list_requests")

    shown = capsys.readouterr().out
    assert "pending: 0  accepted: 1  declined: 0  expired: 0" in shown
    assert f"{request_id:>5}  " in shown and "accepted" in shown and "hello" in shown
    for secret in (MESSAGE, SHARED, "99 888 777", "example.com"):
        assert secret not in shown
    assert log_rows(db) == [("list_requests", None, None, None)]


@pytest.mark.parametrize("email, logged", [(SCOUT, SCOUT), (PLAYER, None)])
def test_list_requests_for_one_account_never_logs_the_player(tool, db, capsys, request_id,
                                                             email, logged):
    add_user(db, "bob@example.com", "scout")

    tool("list_requests", email)
    assert f"{request_id:>5}  " in capsys.readouterr().out
    tool("list_requests", "bob@example.com")
    assert capsys.readouterr().out == "There are no requests.\n"

    assert log_rows(db)[0] == ("list_requests", logged, None, None)
    assert PLAYER not in whole_log(db)


def test_list_requests_shows_only_the_newest(tool, db, capsys, request_id):
    public_id = str(db.execute("SELECT public_id FROM talents.profiles").fetchone()[0])
    for _ in range(cli.RECENT):
        add_request(db, user_id(db, SCOUT), public_id, status="declined", days_old=3)

    tool("list_requests")

    lines = capsys.readouterr().out.splitlines()
    assert len(lines) == cli.RECENT + 2
    assert lines[-1] == "Only the newest 20 are shown."


def test_show_request_shows_the_kinds_and_never_the_values(tool, db, capsys, request_id):
    tool("show_request", str(request_id))

    shown = capsys.readouterr().out
    for expected in (SCOUT, PLAYER, "Sami Invented", "  Shared:   email, phone", MESSAGE):
        assert expected in shown
    assert SHARED not in shown and "99 888 777" not in shown
    assert log_rows(db) == [("show_request", SCOUT, None, request_id)]


def test_there_is_no_option_to_print_the_contact(tool, db, request_id):
    with pytest.raises(SystemExit):
        tool("show_request", str(request_id), "--with-contact")

    assert log_rows(db) == []


def test_remove_request_asks_and_deletes_everything_of_it(tool, db, capsys, monkeypatch,
                                                          request_id, report_id):
    seen = []

    def read_then_type(prompt):
        seen.append((capsys.readouterr().out, prompt, count(db, "contact_requests")))
        return " SAMI@example.com "

    monkeypatch.setattr("builtins.input", read_then_type)

    tool("remove_request", str(request_id))

    [(shown, prompt, still_there)] = seen
    assert prompt == "Type the scout's email address to delete it: "
    assert still_there == 1
    assert "lifts the block" in shown and "open reports are erased" in shown
    assert SHARED not in shown
    for table in ("contact_requests", "request_contacts", "request_reports"):
        assert count(db, table) == 0, table
    assert log_rows(db) == [("remove_request", SCOUT, None, request_id)]


@pytest.mark.parametrize("answer", ["", "yes", PLAYER])
def test_remove_request_with_another_answer_deletes_nothing(tool, db, typed, request_id, answer):
    typed(answer)

    with pytest.raises(SystemExit, match="Nothing was deleted"):
        tool("remove_request", str(request_id))

    assert count(db, "contact_requests") == 1
    assert log_rows(db) == []


def test_remove_request_with_nobody_to_type_deletes_nothing(tool, db, monkeypatch, request_id):
    def closed(prompt):
        raise EOFError

    monkeypatch.setattr("builtins.input", closed)

    with pytest.raises(SystemExit, match="Nothing was deleted"):
        tool("remove_request", str(request_id))

    assert count(db, "contact_requests") == 1


@pytest.mark.parametrize("command", [
    "show_request", "remove_request", "show_request_report", "purge_request_report",
])
@pytest.mark.parametrize("number", ["0", "-1", "999", "99999999999999999999"])
def test_a_number_that_is_not_there(tool, db, request_id, command, number):
    with pytest.raises(SystemExit, match="has that number"):
        tool(command, number)

    assert log_rows(db) == []


def test_list_and_show_reports(tool, db, capsys, report_id, request_id):
    tool("list_request_reports")
    listed = capsys.readouterr().out
    assert REPORT in listed and f"request {request_id}" in listed
    assert PLAYER not in listed

    tool("show_request_report", str(report_id))
    shown = capsys.readouterr().out
    for expected in (REPORT, MESSAGE, SCOUT, PLAYER):
        assert expected in shown
    assert SHARED not in shown
    assert log_rows(db) == [("list_request_reports", None, None, None),
                            ("show_request_report", SCOUT, report_id, request_id)]


def test_resolve_then_purge_a_report_and_the_block_stays(tool, db, capsys, report_id,
                                                         request_id):
    with pytest.raises(SystemExit, match="still open"):
        tool("purge_request_report", str(report_id))

    tool("resolve_request_report", str(report_id), "action_taken")
    assert "unverify_scout or disable" in capsys.readouterr().out
    tool("resolve_request_report", str(report_id), "action_taken")
    tool("list_request_reports")
    assert "There are no open reports." in capsys.readouterr().out
    tool("purge_request_report", str(report_id))

    assert count(db, "request_reports") == 0
    assert db.execute("SELECT status, blocked FROM talents.contact_requests").fetchone() == (
        "declined", True)
    assert [row[0] for row in log_rows(db)] == [
        "resolve_request_report", "list_request_reports", "purge_request_report"]


def test_the_log_never_holds_a_message_a_report_a_contact_or_the_player(
        tool, db, capsys, typed, report_id, request_id):
    typed(SCOUT)
    for command in (("list_requests",), ("list_requests", PLAYER), ("show_request", request_id),
                    ("list_request_reports", "--all"), ("show_request_report", report_id),
                    ("resolve_request_report", report_id, "dismissed"),
                    ("purge_request_report", report_id), ("remove_request", request_id)):
        tool(*(str(part) for part in command))
    capsys.readouterr()
    tool("show_log")

    log = whole_log(db) + capsys.readouterr().out
    for secret in (MESSAGE, REPORT, SHARED, "99 888 777", PLAYER):
        assert secret not in log
    assert len(log_rows(db)) == 8
    assert f"request {request_id}" in log


def test_deleting_the_scout_blanks_their_address_in_these_lines(tool, db, request_id):
    tool("show_request", str(request_id))

    account_deletion.delete_account(db, user_id(db, SCOUT))

    assert log_rows(db)[0] == ("show_request", None, None, request_id)
    assert SCOUT not in whole_log(db)


@pytest.mark.parametrize("values", [
    "('list_request_reports', 1, NULL)", "('show_request', NULL, NULL)",
    "('list_requests', NULL, 'a@example.com')", "('read_contact', 1, NULL)",
])
def test_the_log_refuses_a_line_that_names_the_wrong_thing(db, migrated, values):
    with pytest.raises(Exception, match="admin_log_(account|action)_check"):
        db.execute("INSERT INTO accounts.admin_log (action, user_id, email, database) VALUES "
                   + values.replace(")", f", '{TEST_DATABASE}')"))


@pytest.mark.parametrize("email, sentence", [
    (SCOUT, "open reports about requests this account sent: {}. Deleting erases them, and the "
            "blocks with them."),
    (PLAYER, "open reports this account made about requests: {}. Deleting erases them."),
])
def test_delete_account_warns_about_open_request_reports(tool, db, capsys, typed, report_id,
                                                         email, sentence):
    typed("no")

    with pytest.raises(SystemExit, match="Nothing was deleted"):
        tool("delete_account", email)

    shown = capsys.readouterr().out
    assert "WARNING: " + sentence.format(report_id) in shown
    assert "show_request_report <number>" in shown
    assert REPORT not in shown
    assert count(db, "request_reports") == 1


def test_delete_account_does_not_warn_about_a_handled_one(tool, db, capsys, typed, report_id):
    tool("resolve_request_report", str(report_id), "dismissed")
    capsys.readouterr()
    typed("no")

    with pytest.raises(SystemExit):
        tool("delete_account", SCOUT)

    assert "WARNING" not in capsys.readouterr().out


def test_the_older_commands_still_work_before_009(unmigrated, tmp_path, capsys, typed):
    """The dev database gets 007 to 009 later, all together."""
    for path in migrations.MIGRATIONS.iterdir():
        if path.name < "007":
            shutil.copy(path, tmp_path / path.name)
    migrations.run_migrations(unmigrated, tmp_path)
    add_user(unmigrated, SCOUT, "scout")

    cli.set_disabled(unmigrated, SCOUT, True)
    assert len(cli.show_log(unmigrated)) == 1
    typed(SCOUT)
    assert "is deleted" in cli.delete_account(unmigrated, SCOUT)
    assert len(cli.show_log(unmigrated)) == 2

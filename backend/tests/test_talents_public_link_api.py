"""The public link switch: who may change it, who is told about it, and what it does.

Every person is invented. These tests need the local database and run only
against metrikxi_test.
"""

import pytest
from auth_helpers import new_browser
from talent_helpers import ME_URL, PROFILE_URL, browser_for, make_talent, sign_in


def mine(browser):
    response = browser.get(ME_URL)
    assert response.status_code == 200, response.text
    return response.json()["profile"]


def switch(browser, value):
    return browser.patch(PROFILE_URL, json={"public_link": value})


def stored(db, public_id):
    return db.execute(
        "SELECT public_link FROM talents.profiles WHERE public_id = %s", (public_id,)
    ).fetchone()[0]


@pytest.fixture
def owner(client, db):
    """A signed-in player with a published profile, and its public ID."""
    sign_in(client)
    body = {"display_name": "Ziad H.", "position": "LW", "strong_foot": "left",
            "city": "Sfax", "country": "TN"}
    assert client.patch(PROFILE_URL, json=body).status_code == 200
    db.execute("UPDATE talents.profiles SET status = 'published', published_at = now()")
    return client, mine(client)["public_id"]


# --- The owner -------------------------------------------------------------


def test_it_is_on_for_a_new_profile(client, db):
    sign_in(client)
    response = client.patch(PROFILE_URL, json={"city": "Sfax"})

    assert response.json()["profile"]["public_link"] is True


def test_the_owner_turns_it_off_and_on_again(owner, db):
    browser, public_id = owner

    for value in (False, True):
        response = switch(browser, value)
        assert response.status_code == 200
        assert response.json()["profile"]["public_link"] is value
        assert mine(browser)["public_link"] is value
        assert stored(db, public_id) is value


def test_a_change_to_something_else_leaves_it_alone(owner, db):
    browser, public_id = owner
    switch(browser, False)

    assert browser.patch(PROFILE_URL, json={"city": "Tunis"}).status_code == 200
    assert stored(db, public_id) is False


def test_unpublishing_and_publishing_again_keeps_it(owner, db):
    browser, _ = owner
    db.execute("UPDATE accounts.users SET email_verified_at = now()")
    switch(browser, False)

    assert browser.post("/talents/me/unpublish", json={}).status_code == 200
    assert browser.post("/talents/me/publish", json={}).status_code == 200
    assert mine(browser)["public_link"] is False


def test_it_cannot_be_emptied(owner, db):
    browser, public_id = owner
    response = browser.patch(PROFILE_URL, json={"public_link": None, "city": "Tunis"})

    assert response.status_code == 422
    assert [(item["loc"], item["code"]) for item in response.json()["detail"]] == [
        (["body", "public_link"], "not_on_or_off")
    ]
    assert stored(db, public_id) is True
    assert mine(browser)["city"] == "Sfax"  # nothing from that request was written


@pytest.mark.parametrize("value", ["false", "off", 0, 1, []])
def test_only_true_or_false_is_taken(owner, db, value):
    browser, public_id = owner

    assert switch(browser, value).status_code == 422
    assert stored(db, public_id) is True


# --- Nobody else can change it -----------------------------------------------


def test_a_stranger_cannot_change_it(owner, db):
    _, public_id = owner

    assert switch(new_browser(), False).status_code == 401
    assert stored(db, public_id) is True


def test_a_scout_cannot_change_it(owner, db):
    _, public_id = owner

    assert switch(browser_for(db, "scout"), False).status_code == 403
    assert stored(db, public_id) is True


def test_another_player_changes_only_their_own(owner, db):
    _, public_id = owner

    response = switch(browser_for(db, "player"), False)

    assert response.status_code == 200
    assert response.json()["profile"]["public_id"] != public_id
    assert stored(db, public_id) is True


# --- What it does ------------------------------------------------------------


@pytest.mark.parametrize("value, expected", [
    (True, {"owner": 200, "other player": 200, "scout": 200, "admin": 200, "stranger": 200}),
    (False, {"owner": 404, "other player": 404, "scout": 200, "admin": 200, "stranger": 404}),
])
def test_who_sees_the_public_address(owner, db, value, expected):
    browser, public_id = owner
    assert switch(browser, value).status_code == 200
    viewers = {
        "owner": browser,
        "other player": browser_for(db, "player"),
        "scout": browser_for(db, "scout"),
        "admin": browser_for(db, "admin"),
        "stranger": new_browser(),
    }

    seen = {who: view.get(f"/talents/{public_id}").status_code for who, view in viewers.items()}

    assert seen == expected
    assert mine(browser)["public_id"] == public_id  # the owner always has /talents/me


def test_nobody_else_is_told_the_setting(owner, db):
    browser, public_id = owner
    switch(browser, False)
    scout = browser_for(db, "scout")

    assert "public_link" not in scout.get(f"/talents/{public_id}").json()
    assert all("public_link" not in item for item in scout.get("/talents").json()["items"])


def test_turning_it_on_never_shows_a_draft(client, db):
    # `client` is not called, but it is what points the API at the test database.
    public_id = make_talent(db, status="draft", public_link=True)

    assert new_browser().get(f"/talents/{public_id}").status_code == 404
    assert browser_for(db, "scout").get(f"/talents/{public_id}").status_code == 404

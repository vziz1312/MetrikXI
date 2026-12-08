"""The body-size cap cannot be skipped, and every 422 item carries a code."""

import pytest
from auth_helpers import ORIGIN, new_browser
from talent_helpers import PROFILE_URL, sign_in

LENGTH_REQUIRED = {"detail": "Length required."}
HEADERS = {"Content-Type": "application/json", "Origin": ORIGIN}


def chunks():
    yield b'{"city": '
    yield b'"Sfax"}'


@pytest.mark.parametrize("url", ["/auth/register", "/auth/login", "/auth/password-reset/request",
                                 "/auth/password-reset/confirm", "/auth/email-verification/confirm"])
def test_accounts_refuse_a_chunked_body_with_411(client, url):
    response = client.post(url, content=chunks(), headers=HEADERS)

    assert (response.status_code, response.json()) == (411, LENGTH_REQUIRED)


def test_talents_refuse_a_chunked_body_with_411(client, db):
    sign_in(client)

    response = client.patch(PROFILE_URL, content=chunks(), headers=HEADERS)

    assert (response.status_code, response.json()) == (411, LENGTH_REQUIRED)
    assert db.execute("SELECT count(*) FROM talents.profiles").fetchone()[0] == 0


def test_a_body_without_content_length_is_refused_with_411(client, db):
    sign_in(client)
    request = client.build_request("PATCH", PROFILE_URL, content=b"{}", headers=HEADERS)
    del request.headers["content-length"]

    response = client.send(request)

    assert (response.status_code, response.json()) == (411, LENGTH_REQUIRED)


def test_chunked_with_a_small_length_header_is_still_refused(client, db):
    sign_in(client)
    request = client.build_request("PATCH", PROFILE_URL, content=b"{}", headers=HEADERS)
    request.headers["transfer-encoding"] = "chunked"

    response = client.send(request)

    assert response.status_code == 411


def test_an_oversize_body_still_gets_413(client, db):
    sign_in(client)

    response = client.patch(PROFILE_URL, json={"bio": "a" * 20_000})

    assert (response.status_code, response.json()) == (413, {"detail": "Request too large."})


def test_a_length_that_is_not_a_number_is_still_400(client, db):
    sign_in(client)
    request = client.build_request("PATCH", PROFILE_URL, content=b"{}", headers=HEADERS)
    request.headers["content-length"] = "abc"

    assert client.send(request).status_code == 400


def test_the_wrong_content_type_is_still_415_first(client, db):
    sign_in(client)

    response = client.patch(PROFILE_URL, content=chunks(), headers={"Content-Type": "text/plain",
                                                                  "Origin": ORIGIN})

    assert response.status_code == 415


def test_a_normal_json_call_is_unaffected(client, db):
    sign_in(client)

    assert client.patch(PROFILE_URL, json={"city": "Sfax"}).status_code == 200


# --- the code on every 422 item ---------------------------------------------


def items(response):
    assert response.status_code == 422, response.text
    return response.json()["detail"]


def test_a_wrong_type_has_a_code(client, db):
    sign_in(client)

    detail = items(client.patch(PROFILE_URL, json={"pace": "SECRET"}))

    assert detail[0]["code"] == "invalid_value"
    assert "SECRET" not in str(detail)


def test_an_unknown_field_has_a_code(client, db):
    sign_in(client)

    detail = items(client.patch(PROFILE_URL, json={"status": "published"}))

    assert detail[0]["code"] == "unknown_field"
    assert "published" not in str(detail)


def test_a_body_that_is_not_an_object_has_a_code(client, db):
    sign_in(client)

    response = client.patch(PROFILE_URL, content="[]", headers=HEADERS)

    assert items(response)[0]["code"] == "invalid_body"


def test_a_body_that_is_not_json_has_a_code(client, db):
    sign_in(client)

    response = client.patch(PROFILE_URL, content="{nope", headers=HEADERS)

    assert items(response)[0]["code"] == "invalid_json"


def test_a_missing_field_on_the_accounts_side_has_a_code(client):
    detail = items(client.post("/auth/login", json={"email": "a@example.com"}))

    assert detail[0]["code"] == "required"


def test_an_unknown_field_on_the_accounts_side_has_a_code(client):
    detail = items(client.post("/auth/login", json={"email": "a@example.com", "password": "x",
                                                    "role": "admin"}))

    assert detail[0]["code"] == "unknown_field"
    assert "admin" not in str(detail)


def test_the_accounts_own_refusals_carry_a_code(client):
    detail = items(client.post("/auth/register", json={
        "email": "ana@example.com", "password": "short", "display_name": "Ana",
        "date_of_birth": "1990-01-01", "role": "player",
    }))

    assert all(set(item) == {"loc", "msg", "type", "code"} and item["code"] for item in detail)


def test_a_rule_problem_keeps_its_own_code(client, db):
    sign_in(client)

    detail = items(client.patch(PROFILE_URL, json={"pace": 0}))

    assert detail[0]["code"] == "out_of_range"


def test_no_item_anywhere_has_an_empty_code(client, db):
    sign_in(client)
    for body in ({"pace": "x"}, {"zzz": 1}, {"pace": 0}, {"city": "<"}):
        for item in items(client.patch(PROFILE_URL, json=body)):
            assert isinstance(item["code"], str) and item["code"]

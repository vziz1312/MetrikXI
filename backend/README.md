# MetrikXI backend

FastAPI app serving the Pro database from a local PostgreSQL database.

You need [uv](https://docs.astral.sh/uv/). Run these in PowerShell, starting from the project root.

## Install

```powershell
cd backend
uv venv --python 3.14 .venv
uv pip install -r requirements.txt -r requirements-import.txt
```

## Database

You need Docker Desktop, running. From `backend`, once:

```powershell
Copy-Item .env.example .env
notepad .env
```

Set your own password in `.env` before the first start. Never commit that file.

Start the database, create the tables and list them:

```powershell
docker compose up -d --wait
docker compose exec db psql -U metrikxi -d metrikxi -v ON_ERROR_STOP=1 -f /schema/schema.sql
docker compose exec db psql -U metrikxi -d metrikxi -c "\dt"
```

Stop it (the data is kept):

```powershell
docker compose stop
```

It listens on `127.0.0.1:5433`.

## Import the Pro database

Needs the database running and the dataset at `data/transfermarkt-datasets.duckdb` in the project root (see `docs/data-notes.md`). From `backend`:

```powershell
.\.venv\Scripts\python.exe -m importer.import_data
```

It creates any missing tables and columns and is safe to run again. Ages are checked against today's date.

`--database NAME` imports into another database in the same container instead of `metrikxi`, for a rehearsal:

```powershell
.\.venv\Scripts\python.exe -m importer.import_data --database metrikxi_rehearsal
```

Before importing into `metrikxi`, make a backup and rehearse on a copy of it: see "Backup, rehearsal and rollback" in `docs/data-notes.md`.

After an import, check these values, which are written in the code:

| Value | Where | Change together with |
|---|---|---|
| `CLUB_MATCHES_CUTOFF` | `frontend/src/app/pro/pro-api.ts` | the last imported club match |
| `ACTIVE_SINCE_SEASON` | `backend/app/repositories/players.py` | `LISTED_SEASON` in `frontend/src/app/pro/pro-api.ts`: **always both** |
| `RECENT_SINCE` | `backend/app/repositories/players.py` | `NO_RECENT_MATCH_WARNING` and `NO_RECENT_MATCH_TAG` in `frontend/src/app/pro/format.ts`, which spell out the date |

## Accounts database

Accounts live in their own `accounts` schema, apart from the Pro tables, and a Pro import never touches them. Numbered SQL files in `db/migrations` build it. Each file is applied once, in order, in its own transaction, and a file that was already applied must not be edited: add a new numbered file instead.

With the database running, from `backend`:

```powershell
.\.venv\Scripts\python.exe -m app.migrations
```

It is safe to run again and prints what it applied. `--database NAME` uses another database. The Pro tables come from `schema.sql` and the importer; the migrations do not create them.

Passwords are handled only by `app/services/passwords.py`: Argon2id hashes (`argon2-cffi`), 10 to 128 characters after Unicode normalisation (NFKC), and a check against `app/data/common-passwords.txt`. That list comes from SecLists under the MIT licence; keep `app/data/SecLists-LICENSE.txt` beside it. Passwords are never logged or printed.

The API's normal connection is read-only. Code that changes accounts uses `get_write_connection` in `app/database.py`.

## Accounts API

Needs the accounts migration (see above). Everything here is JSON, and the browser keeps the session in an HttpOnly cookie, `mx_session`.

| Endpoint | Does |
|---|---|
| `POST /auth/register` | Creates an account. Always answers 202 with the same message, whether or not the address already has one, and never logs anyone in. |
| `POST /auth/login` | Starts a session (a new token every time) and returns `display_name`, `role`, `email_verified`. A wrong password, an unknown email and a disabled account all get the same 401. |
| `POST /auth/logout` | Ends this browser's session. Always 204. |
| `GET /auth/me` | The signed-in person, with their `email`. The only place the address is sent. 401 if not signed in. |

Sign-up takes `email` (plain letters, digits and usual symbols), `password` (see above), `role` (`scout` or `player`; `admin` is refused, as is any extra field), `display_name` (1 to 80 characters) and `date_of_birth` (`YYYY-MM-DD`). The date is only used to check that the person is 18 or over; it is never kept for someone who is not, and never returned.

Sessions end after 7 days unused or 30 days in all. Every change (anything but GET) must carry an `Origin` header from `ALLOWED_ORIGINS`, and sign-up and log-in must be sent as `application/json` and under 16 KiB. A 422 says where the problem is, never what was sent.

Optional settings, in the environment or `backend/.env` (see `.env.example`):

| Name | Default | Meaning |
|---|---|---|
| `ALLOWED_ORIGINS` | `http://localhost:4200,http://127.0.0.1:4200` | Pages allowed to change accounts |
| `COOKIE_SECURE` | `true` | `false` sends the cookie over plain http, for your own computer only |
| `TRUSTED_PROXIES` | empty | Address or network of a reverse proxy in front of the API. Only then is `X-Forwarded-For` believed, from the right and only as far as the proxies you list. A wrong entry stops the API with an error rather than guessing |

Sign-up sends no email yet; that comes with password reset.

### Limits

Counted in the database (table `accounts.auth_attempts`), per fixed time window, under a hash of the address, so no email or IP address is stored. Over a limit, the API answers 429 with a `Retry-After` header (seconds to the end of the window) and does no password work.

| What | Limit |
|---|---|
| Failed log-ins, per email and network address | 5 per 15 minutes |
| Failed log-ins, per network address | 20 per 15 minutes |
| Sign-ups that pass validation, per network address | 5 per hour |

- A correct log-in does not count, and clears that email and address's failures.
- Only that one source is slowed down. Nothing is written to the account, so its owner can still log in from anywhere else.
- A blocked address cannot even log in with the right password until the window ends.
- The network address of an IPv6 caller is its /64, because one person controls a whole /64.
- At most 4 password hashes run at once (64 MiB each). A fifth waits up to 5 seconds, then gets 503 with `Retry-After: 5`, and the attempt is not counted.
- Fixed windows allow a burst across a window boundary: up to twice the limit within a few minutes.

## Run the server

From `backend`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000/health, or http://127.0.0.1:8000/docs to try the endpoints. Press Ctrl+C to stop.

## Players API

The database must be running. No sign-in yet: keep it local, because public use of the data is not verified.

| Endpoint | Returns |
|---|---|
| `GET /players` | One page of players, sorted by name |
| `GET /players/batch` | Several players by ID, without statistics |
| `GET /players/{player_id}` | Profile and club-match statistics |
| `GET /players/{player_id}/similar` | Players with similar goal and assist rates |

`GET /players` parameters, all optional:

| Name | Default | Values |
|---|---|---|
| `name` | | 2 to 100 characters; every word must match, any order, accents ignored |
| `position` | | `Goalkeeper`, `Defender`, `Midfield`, `Attack` |
| `foot` | | `right`, `left`, `both` |
| `active_only` | `true` | Active means listed for the 2025 season or later (`last_season`); it says nothing about matches |
| `page` | 1 | 1 to 10,000 |
| `page_size` | 20 | 1 to 100 |

Every player in a response has, among others:

| Field | Meaning |
|---|---|
| `current_club` | The club the source lists, or `null` |
| `last_known_club_name` | A recovered name, only when `current_club` is `null`; otherwise `null` |
| `active` | `last_season` is 2025 or later |
| `last_season` | The season the source last lists the player for |
| `has_recent_match` | `true` when a club match on or after 1 January 2024 is recorded. `false` means only that our data has none |

`null` means Unknown. Ages are whole years today; birth dates are not returned. Under-18s are never returned.

Errors: 404 unknown player, 422 bad or misspelled parameter, 503 database unavailable.

`GET /players/batch` takes one parameter, repeated once per player: `/players/batch?ids=1&ids=2`.

| Name | Values |
|---|---|
| `ids` | Required. 1 to 50 player IDs; repeats count towards the 50 |

It returns `source` and `items`, with the same player fields as search plus `last_name` (the source's surname, or `null`; it is never worked out from `name`), sorted by name. Each player appears once. Players not listed for 2025 are included. An ID that is unknown or belongs to an under-18 is left out, with no way to tell which; if none can be shown, `items` is empty. Errors: 422 bad or misspelled parameter, 503 database unavailable.

`GET /players/{player_id}/similar` parameters, both optional:

| Name | Default | Values |
|---|---|---|
| `limit` | 10 | 1 to 50 |
| `active_only` | `false` | `true` leaves out players not listed for 2025 |

It compares goals and assists per club appearance (not scaled) within the same position, among adults with at least 100 recorded club appearances. `similarity = 1 / (1 + distance)` is for ranking: show rank and raw rates, never a percentage match. The response lists the model's limits.

Errors: 404 unknown player; 422 goalkeeper, unknown position, fewer than 100 recorded club appearances, or a bad parameter.

## Run the tests

The importer tests need the database running. They use invented data and only the `metrikxi_test` database, which they reset.

From `backend`:

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```

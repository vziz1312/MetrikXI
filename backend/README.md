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
| `POST /auth/login` | Starts a session (a new token every time) and returns `display_name`, `role`, `email_verified` and `scout_verified` (true only for a scout MetrikXI has verified). A wrong password, an unknown email and a disabled account all get the same 401. |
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

### Forgotten password and address confirmation

Both use a link sent by email. The secret in it is 256 random bits, only its hash is kept, it works once, lasts 30 minutes, and a newer link of the same kind replaces an older one. It sits after the `#` in the address (`/reset-password#token=...`, `/verify-email#token=...`), so a browser never sends it to a server and it stays out of logs and Referer headers.

| Endpoint | Does |
|---|---|
| `POST /auth/password-reset/request` | Body `{"email"}`. Always 202 with the same words, whether or not there is an account (a disabled account gets no email). |
| `POST /auth/password-reset/confirm` | Body `{"token", "password"}`. Sets the new password, ends every session of that person, deletes their other reset links, and confirms their email address (the link reached their inbox). A weak password is a 422 and does not use the link up. |
| `POST /auth/email-verification/request` | For the person signed in: sends the link again. 202 even if already confirmed (then nothing is sent). |
| `POST /auth/email-verification/confirm` | Body `{"token"}`. Needs no login, so the link works from any browser. |

A link that is unknown, used, expired, of the wrong kind or for a disabled account always gets the same 400. Signing up sends the first confirmation email, to new addresses only; the reply is the same for an address that is taken. A person can log in before confirming, but cannot publish a profile or send a contact request until they have (that comes in later phases).

Emails are sent after the reply has gone, so a slow or broken mail server cannot change what the caller sees. A failure is logged as `Could not send the ... email: <error name>`, never with an address or a link.

| What | Limit |
|---|---|
| Reset requests, per email address | 3 per hour (counted for unknown addresses too) |
| Reset requests, per network address | 10 per hour |
| Confirmation emails sent again, per person | 3 per hour, and 10 per network address |
| Links that did not work, per network address | 10 per hour (a link that works gives its attempt back) |

Settings (see `.env.example`): `APP_BASE_URL` (default `http://localhost:4200`; plain http only for this computer), and `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`, `SMTP_USER`, `SMTP_PASSWORD` (default: the local Mailpit). A wrong value stops the API with an error rather than a guess. A mail server on any host but this computer must offer STARTTLS, which is required before anything is sent.

### Admins, and the owner's commands

There is **no endpoint that changes a role**: sign-up accepts only `scout` and `player`, and nothing else in the API accepts a role. An admin is made only on this computer, by the project owner. The role is read from the database on every request, so a change takes effect at once.

Routes that are for admins only use `require_admin` from `app/security.py`: 401 if not signed in, 403 if signed in as anyone else. (`require_role("scout", "player")` does the same for other roles.) No admin page exists yet.

From `backend`, with the database running:

```powershell
.\.venv\Scripts\python.exe -m app.cli make_admin ana@example.com
.\.venv\Scripts\python.exe -m app.cli reset_link ana@example.com
.\.venv\Scripts\python.exe -m app.cli verify_link ana@example.com
.\.venv\Scripts\python.exe -m app.cli verify_scout sami@example.com
.\.venv\Scripts\python.exe -m app.cli unverify_scout sami@example.com
.\.venv\Scripts\python.exe -m app.cli disable ana@example.com
.\.venv\Scripts\python.exe -m app.cli enable ana@example.com
.\.venv\Scripts\python.exe -m app.cli list_reports
.\.venv\Scripts\python.exe -m app.cli show_report 7
.\.venv\Scripts\python.exe -m app.cli resolve_report 7 dismissed
.\.venv\Scripts\python.exe -m app.cli purge_report 7
.\.venv\Scripts\python.exe -m app.cli show_log
```

| Command | Does |
|---|---|
| `make_admin <email>` | Makes an existing, enabled account an admin. It never creates an account. |
| `reset_link <email>` | Prints a password reset link, for when no email can be sent. |
| `verify_link <email>` | Prints an address confirmation link. |
| `verify_scout <email>` / `unverify_scout <email>` | Sets or clears `scout_verified_at`. Only a scout can be verified. A scout can search and open profiles only with a confirmed email **and** this. Admins are not asked. |
| `disable <email>` / `enable <email>` | Closes an account (no log-in, sessions deleted, public profile hidden) or opens it again, which needs a new log-in. An admin cannot be closed with this tool. |
| `list_reports [--all]` | Open reports, oldest first, with the start of each note. `--all` adds the handled ones. |
| `show_report <number>` | One report in full: the note, the profile copy, the reported account and who reported. |
| `resolve_report <number> <status>` | Marks it `reviewed`, `dismissed` or `action_taken`, with your computer's user name and the time. It changes nothing about the account. |
| `purge_report <number>` | Deletes a handled report, with its note and profile copy. An open one is refused. |
| `show_log [email]` | What was done with this tool, newest first: when, what, which account, which database, which report. Stored in `accounts.admin_log`, written in the same transaction as the change. Listing and showing reports are logged too; the log never names a reporter. A repeat that changes nothing writes nothing. |

**Every command refuses to run unless it is aimed at the local development database** (the same check as `seed_dev`, `app/dev_guard.py`): this computer, port 5433, the database `metrikxi`, and a local `APP_BASE_URL`. Nothing is read or written before that check. Existing scouts start unverified; you verify each one by hand.

To act on a real server on purpose, later: log in to that server, run the command there (inside the backend's environment, with that server's `POSTGRES_*` settings) and add `--allow-real-database` before the command. You are then asked to type the database's name. There is deliberately no web endpoint for any of this. Reaching a database from another computer needs host and port settings that `app/database.py` does not have yet. Do not rely on an SSH tunnel to look "local": it would pass the host check, and only `APP_BASE_URL` and the name would stand in the way.

All of them use the `metrikxi` database unless you add `--database NAME` before the command (refused unless `--allow-real-database` is given). The two link commands print the link on the screen only, never to a log, with a reminder that it works once, lasts 30 minutes and is a secret: send it only to that person, by a private route. A new link replaces any older one. They refuse when a mail server has been chosen (`SMTP_HOST` is set), because then people get their links by email; `--force` overrides that.

### Reports of a profile

| Endpoint | Does |
|---|---|
| `POST /talents/{public_id}/reports` | Body `{"note"}`, 1 to 300 characters. 202 `{"message": "Report received."}`. |

Only a signed-in person with a confirmed email can report, and only a profile they can open: every other address, their own included, gets the same 404 as the profile page. One open report per person and profile; a second one gets the same 202 and changes nothing. 401 signed out, 403 for an unconfirmed email (before the profile is looked up), 422 for a bad note, 429 over a limit. Nothing in the API reads a report back, and the reported player is never told who reported. A report hides nothing by itself.

**Nobody is emailed about a new report: run `list_reports` every day, and handle one that says the person is under 18 first.**

#### What is kept, and for how long

A report holds the note, who sent it, and a copy of the profile's public text (name, city, club, about) and clip links as they were at that moment, so that a later edit does not hide what was reported.

- The copy is part of the report's row and is stored nowhere else.
- **Deleting the reported account (or its profile) deletes its reports, with their copies**, through the foreign keys. This is tested.
- **Purging a report** (`purge_report`) deletes it with its copy. Handled reports are kept until you do.
- Deleting the reporter's account keeps the report and removes their link to it.
- `accounts.admin_log` stays after all of these. It holds the reported account's email address, the report number, the action and the time, and nothing from the note or the copy.

Migration `005_reports.sql` is needed. Until it is applied, reporting fails, and so does every command that writes or reads the log (`verify_scout`, `disable`, `show_log` and the rest).

### Reading the emails in development

`docker compose up -d --wait` also starts Mailpit, a development inbox. The API sends to it on `127.0.0.1:1025`, and you read the emails (and click the links) at http://127.0.0.1:8025. Both ports are open only on this computer, and messages are kept inside the container only. Mailpit is for development: nothing it receives leaves your computer.

### Test accounts for development

From `backend`, `.\.venv\Scripts\python.exe -m scripts.seed_dev` makes fictional accounts and profiles in the local `metrikxi` database and prints the logins; add `--remove` to delete them (it refuses any other database). `seed.scout` is verified, `seed.scout.pending` has a confirmed email and waits for verification, and `seed.scout.unconfirmed` has neither.

### Limits

Counted in the database (table `accounts.auth_attempts`), per fixed time window, under a hash of the address, so no email or IP address is stored. Over a limit, the API answers 429 with a `Retry-After` header (seconds to the end of the window) and does no password work.

| What | Limit |
|---|---|
| Failed log-ins, per email and network address | 5 per 15 minutes |
| Failed log-ins, per network address | 20 per 15 minutes |
| Sign-ups that pass validation, per network address | 5 per hour |
| Reports of a profile, per person | 5 per hour |
| Reports of a profile, per network address | 10 per hour |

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

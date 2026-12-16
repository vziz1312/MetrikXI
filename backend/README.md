# MetrikXI backend

FastAPI app for MetrikXI: accounts and Open talent profiles, in a local PostgreSQL database.

You need [uv](https://docs.astral.sh/uv/). Run these in PowerShell, starting from the project root.

## Install

```powershell
cd backend
uv venv --python 3.14 .venv
uv pip install -r requirements.txt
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
.\.venv\Scripts\python.exe -m app.migrations
docker compose exec db psql -U metrikxi -d metrikxi -c "\dt *.*"
```

Stop it (the data is kept):

```powershell
docker compose stop
```

It listens on `127.0.0.1:5433`.

## Back up and restore the database

PowerShell, from the project root, with the database container running. A backup holds people's email addresses and birth dates: keep it in `data/` (ignored by Git) and do not share it.

### Make a backup

```powershell
$db = 'metrikxi'
$file = "data\metrikxi-before-$(Get-Date -Format yyyy-MM-dd-HHmm).dump"
New-Item -ItemType Directory -Force data | Out-Null
docker exec metrikxi-db pg_dump -U metrikxi -d $db -Fc -f /tmp/backup.dump
"pg_dump exit: $LASTEXITCODE"    # must be 0
docker cp metrikxi-db:/tmp/backup.dump $file
docker exec metrikxi-db rm /tmp/backup.dump
if ((Test-Path $file) -and (Get-Item $file).Length -gt 0) {
    "OK: $file, $((Get-Item $file).Length) bytes"
    (Get-FileHash $file -Algorithm SHA256).Hash    # note it down
} else {
    "STOP: the backup is missing or empty"
}
```

### Restore

This puts the database back as it was in the backup: anything written since is lost. **That includes deletions: accounts deleted after the backup was made come back, and so do contacts a player stopped sharing, requests removed with `remove_request`, and saved players a scout removed or `clear_shadow_xi` cleared.** Stop the API first, and keep it stopped until step 4 is done.

**1. Save the list of deletions, before restoring.** The restore replaces the log, so afterwards the list is gone. It holds account numbers and times, no addresses:

```powershell
$db = 'metrikxi'
$list = "data\deletions-$(Get-Date -Format yyyy-MM-dd-HHmm).txt"
New-Item -ItemType Directory -Force data | Out-Null
$rows = docker exec metrikxi-db psql -U metrikxi -d $db -v ON_ERROR_STOP=1 -At -c "SELECT user_id, at FROM accounts.admin_log WHERE action = 'delete_account' ORDER BY at"
"psql exit: $LASTEXITCODE"    # must be 0
Set-Content -Path $list -Value $rows
"Saved to $list"
Get-Content $list             # empty if nothing was ever deleted
```

If the database is too damaged to read, use the last list you saved.

**2. Restore.**

```powershell
$db = 'metrikxi'
$file = 'data\NAME-OF-THE-BACKUP.dump'
if ((Test-Path $file) -and (Get-Item $file).Length -gt 0) {
    docker cp $file metrikxi-db:/tmp/restore.dump
    docker exec metrikxi-db pg_restore -U metrikxi -d $db --clean --if-exists --single-transaction --exit-on-error /tmp/restore.dump
    "pg_restore exit: $LASTEXITCODE"    # must be 0
    docker exec metrikxi-db rm /tmp/restore.dump
} else {
    "STOP: no backup at $file, or it is empty"
}
```

The restore is one transaction: if it fails, nothing changes. It replaces what is in the backup and leaves other tables alone, so it can fail on a database that has gained tables since the backup was made. To try a backup without touching your data, create an empty database (`docker exec metrikxi-db createdb -U metrikxi metrikxi_rehearsal`) and set `$db = 'metrikxi_rehearsal'`.

**3. Bring the tables up to date**, in case the backup is older than a migration:

```powershell
cd backend
.\.venv\Scripts\python.exe -m app.migrations
cd ..
```

**4. Delete those accounts again.** Look up the numbers from your list (replace `12, 15`):

```powershell
docker exec metrikxi-db psql -U metrikxi -d $db -c "SELECT user_id, email, created_at FROM accounts.users WHERE user_id IN (12, 15)"
```

For each address it shows, run `delete_account` from `backend`. A number with no row needs nothing: that account was made after the backup. Do this before anyone can sign up, because a new account could be given such a number.

## Accounts database

Accounts live in the `accounts` schema and Open talent profiles in the `talents` schema. Numbered SQL files in `db/migrations` build them. Each file is applied once, in order, in its own transaction, and a file that was already applied must not be edited: add a new numbered file instead.

With the database running, from `backend`:

```powershell
.\.venv\Scripts\python.exe -m app.migrations
```

It is safe to run again and prints what it applied. `--database NAME` uses another database. A database made before the Pro database was removed (tag `archive/pro-database`) may still hold its tables; nothing reads them.

### Deleting an account

`delete_account` in `app/services/account_deletion.py` deletes one account at once, in one transaction. It needs migration `006_account_deletion.sql`. Admin accounts are refused. A scout or player does it with `POST /auth/me/delete` (see "Accounts API"), and the owner with `app.cli delete_account` (see below). On the site it is the page `/account`, from the name menu.

A request that is writing about an account or profile at the moment it is deleted saves nothing and gets a 409.

| Goes | Stays |
|---|---|
| The account: email, name, date of birth, password hash | Reports the person **made**, without their link to them. The note stays as written |
| Sessions and emailed links | The admin log: action, time, account number and report number. Their email address in it is blanked |
| Profile, signal, clip links, quiz answer. A scout's Shadow XI, and every save of a player in anyone's Shadow XI | Hashed rate limit counters, which expire and are removed at a later counted attempt |
| Reports **about** the person, open ones too, with their profile copies | Backups, and emails already sent. Restoring a backup brings deleted accounts back |
| Contact requests the person sent (a scout) or received (a player), with their messages. The other person no longer sees them | The admin log's lines about a request: the action, the time, the scout's account number and the request number |
| Contacts shared on those requests | The admin log's lines about a Shadow XI: the action, the time, the scout's account number and how many saved players |
| Reports of those requests, open ones too | |
| The stored consent: which version of the privacy notice they accepted, and when (011) | |

### Stored consent

Migration `011_consents.sql` adds `accounts.consents`: one row per account, document and version, with the time and `age_confirmed`. It stores nothing else: no IP address, no browser details. `POST /auth/register` writes the row in the same transaction as the account, only for a new account, so a taken email writes nothing and gets the same 202. The known versions are one list, `PRIVACY_VERSIONS` in `app/consent.py`; the text of each is kept in `docs/legal/`. The list holds `2026-12-16`, the notice shown at `/privacy` (the frontend's `PRIVACY_VERSION` is the only other copy of that name, and a test of the notice checks they agree). The placeholder `placeholder-unapproved` was removed from the list in PR 5: no account can hold it, and a test checks that every listed version has its file `docs/legal/privacy-<version>.md`. A changed notice is a new file and a new name added to the list; never delete a name while accounts that accepted it exist. Accounts made before 011 have no row, and `/auth/me` shows nothing of it. The row goes with its account (cascade), so `delete_account` needs no change and prints nothing new. `011` has to be applied (`python -m app.migrations`) before the API with this change runs against a database: until then sign-up answers 500.

Passwords are handled only by `app/services/passwords.py`: Argon2id hashes (`argon2-cffi`), 10 to 128 characters after Unicode normalisation (NFKC), and a check against `app/data/common-passwords.txt`. That list comes from SecLists under the MIT licence; keep `app/data/SecLists-LICENSE.txt` beside it. Passwords are never logged or printed.

The API's normal connection is read-only. Code that changes accounts uses `get_write_connection` in `app/database.py`.

## Accounts API

Needs the accounts migration (see above). Everything here is JSON, and the browser keeps the session in an HttpOnly cookie, `mx_session`.

| Endpoint | Does |
|---|---|
| `POST /auth/register` | Creates an account. Body: `email`, `password`, `role`, `display_name`, `date_of_birth` and `consent_version`, the version of the privacy notice the person accepted. A version not in `app/consent.py` is a 422 ("Reload the page and try again."), and so is a missing one; the sign-up page shows its own sentence for it (the privacy notice changed while the page was open). The consent row (see "Stored consent") is written in the same transaction as the account, only for a new one. Always answers 202 with the same message, whether or not the address already has one, and never logs anyone in. |
| `POST /auth/login` | Starts a session (a new token every time) and returns `display_name`, `role`, `email_verified` and `scout_verified` (true only for a scout MetrikXI has verified). A wrong password, an unknown email and a disabled account all get the same 401. |
| `POST /auth/logout` | Ends this browser's session. Always 204. |
| `GET /auth/me` | The signed-in person, with their `email`. The only place the address is sent. 401 if not signed in. |
| `POST /auth/me/delete` | Body `{"password"}`. Deletes the signed-in person's own account at once (see "Deleting an account"), clears the cookie and answers 204. Then emails them that it was deleted; if that email fails, the account stays deleted and the answer is the same. A wrong password is a 422, 5 of them per 15 minutes is a 429, and an admin gets a 403. |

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

A link that is unknown, used, expired, of the wrong kind or for a disabled account always gets the same 400. Signing up sends the first confirmation email, to new addresses only; the reply is the same for an address that is taken. A person can log in before confirming, but cannot publish a profile or send a contact request until they have.

Emails are sent after the reply has gone, so a slow or broken mail server cannot change what the caller sees. A failure is logged as `Could not send the ... email: <error name>`, never with an address or a link.

| What | Limit |
|---|---|
| Reset requests, per email address | 3 per hour (counted for unknown addresses too) |
| Reset requests, per network address | 10 per hour |
| Confirmation emails sent again, per person | 3 per hour, and 10 per network address |
| Links that did not work, per network address | 10 per hour (a link that works gives its attempt back) |

**The words of the replies.** Email is not switched on for real people yet (see the pre-launch list in `design/APPROVED-DIFFERENCES.md`), so the three replies say so and promise nothing. They are constants, and each is the same for every address, so none can tell whether an account exists: `RESET_REQUESTED` and `VERIFICATION_REQUESTED` (`app/routers/recovery.py`, one sentence, `EMAIL_IS_OFF`) and `ACCOUNT_REQUEST_RECEIVED` (`app/routers/auth.py`). `tests/test_recovery_api.py` fixes their exact words. When real email works, the sentences and the pages that show them change back together.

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
.\.venv\Scripts\python.exe -m app.cli delete_account ana@example.com
.\.venv\Scripts\python.exe -m app.cli list_reports
.\.venv\Scripts\python.exe -m app.cli show_report 7
.\.venv\Scripts\python.exe -m app.cli resolve_report 7 dismissed
.\.venv\Scripts\python.exe -m app.cli purge_report 7
.\.venv\Scripts\python.exe -m app.cli list_requests
.\.venv\Scripts\python.exe -m app.cli show_request 12
.\.venv\Scripts\python.exe -m app.cli remove_request 12
.\.venv\Scripts\python.exe -m app.cli list_request_reports
.\.venv\Scripts\python.exe -m app.cli show_request_report 3
.\.venv\Scripts\python.exe -m app.cli resolve_request_report 3 dismissed
.\.venv\Scripts\python.exe -m app.cli purge_request_report 3
.\.venv\Scripts\python.exe -m app.cli list_shadow_xi sami@example.com
.\.venv\Scripts\python.exe -m app.cli clear_shadow_xi sami@example.com
.\.venv\Scripts\python.exe -m app.cli show_log
```

| Command | Does |
|---|---|
| `make_admin <email>` | Makes an existing, enabled account an admin. It never creates an account. |
| `reset_link <email>` | Prints a password reset link, for when no email can be sent. |
| `verify_link <email>` | Prints an address confirmation link. |
| `verify_scout <email>` / `unverify_scout <email>` | Sets or clears `scout_verified_at`. `verify_scout` first shows the account's display name, which players see with a contact request and which nothing else checks, and asks you to type the address again. Only a scout can be verified. A scout can search and open profiles only with a confirmed email **and** this. Admins are not asked. |
| `disable <email>` / `enable <email>` | Closes an account (no log-in, sessions deleted, public profile hidden) or opens it again, which needs a new log-in. An admin cannot be closed with this tool. |
| `delete_account <email>` | Deletes the account for good (see "Deleting an account"). It first shows the role, whether the account is disabled, the profile's state, the report counts and, for a scout, how many players they saved, warns about open reports, and asks you to type the address again. An admin is refused. Needs migration `006`. |
| `list_reports [--all]` | Open reports, oldest first, with the start of each note. `--all` adds the handled ones. |
| `show_report <number>` | One report in full: the note, the profile copy, the reported account and who reported. |
| `resolve_report <number> <status>` | Marks it `reviewed`, `dismissed` or `action_taken`, with your computer's user name and the time. It changes nothing about the account. |
| `purge_report <number>` | Deletes a handled report, with its note and profile copy. An open one is refused. |
| `list_requests [email]` | Counts by status and the newest 20 requests, without the messages. With an address, that account's. |
| `show_request <number>` | Both accounts, the status, the times, the message, and which kinds of contact are shared. **Never the values.** |
| `remove_request <number>` | Deletes the request, what was shared and its reports, after showing it and asking for the scout's address. It also lifts the block or the wait that request carried. |
| `list_request_reports [--all]` | Open reports of requests, oldest first. |
| `show_request_report <number>` | One report: what the player wrote, what the scout sent, and both accounts. |
| `resolve_request_report <number> <status>` | As `resolve_report`. It changes nothing about the scout, and the block stays. |
| `purge_request_report <number>` | Deletes a handled report. The request stays declined and blocked. |
| `list_shadow_xi <scout email>` | The formation, the number of saved players, and for each the slot or "unplaced", the profile ID, the date saved, and whether it is hidden from the scout. No names. Logged. Needs migration `010`. |
| `clear_shadow_xi <scout email>` | Deletes the scout's formation and saved players, after showing how many and asking for the address again. Logged. |
| `show_log [email]` | What was done with this tool, newest first: when, what, which account, which database, which report, and for the Shadow XI commands how many saved players. Stored in `accounts.admin_log`, written in the same transaction as the change. Listing and showing reports are logged too; the log never names a reporter. A deleted account appears as `account <number>`, and filtering by its old address finds nothing. A repeat that changes nothing writes nothing. |

**Every command refuses to run unless it is aimed at the local development database** (the same check as `seed_dev`, `app/dev_guard.py`): this computer, port 5433, the database `metrikxi`, and a local `APP_BASE_URL`. Nothing is read or written before that check. Existing scouts start unverified; you verify each one by hand.

To act on a real server on purpose, later: log in to that server, run the command there (inside the backend's environment, with that server's `POSTGRES_*` settings) and add `--allow-real-database` before the command. You are then asked to type the database's name. There is deliberately no web endpoint for any of this. Reaching a database from another computer needs host and port settings that `app/database.py` does not have yet. Do not rely on an SSH tunnel to look "local": it would pass the host check, and only `APP_BASE_URL` and the name would stand in the way.

All of them use the `metrikxi` database unless you add `--database NAME` before the command (refused unless `--allow-real-database` is given). The two link commands print the link on the screen only, never to a log, with a reminder that it works once, lasts 30 minutes and is a secret: send it only to that person, by a private route. A new link replaces any older one. They refuse when a mail server has been chosen (`SMTP_HOST` is set), because then people get their links by email; `--force` overrides that.

### Reports of a profile

| Endpoint | Does |
|---|---|
| `POST /talents/{public_id}/reports` | Body `{"note"}`, 1 to 300 characters. 202 `{"message": "Report received."}`. |

Only a signed-in person with a confirmed email can report, and only a profile they can open: every other address, their own included, gets the same 404 as the profile page. One open report per person and profile; a second one gets the same 202 and changes nothing. 401 signed out, 403 for an unconfirmed email (before the profile is looked up), 422 for a bad note, 429 over a limit. Nothing in the API reads a report back, and the reported player is never told who reported. A report hides nothing by itself.

**Nobody is emailed about a new report: run `list_reports` every day, and handle one that says the person is under 18 first.** The Rules say such an account is removed once MetrikXI finds out: remove it with `delete_account`, not `disable`, which keeps all their data.

#### What is kept, and for how long

A report holds the note, who sent it, and a copy of the profile's public text (name, city, club, about) and clip links as they were at that moment, so that a later edit does not hide what was reported.

- The copy is part of the report's row and is stored nowhere else.
- **Deleting the reported account (or its profile) deletes its reports, with their copies**, through the foreign keys. This is tested.
- **Purging a report** (`purge_report`) deletes it with its copy. Handled reports are kept until you do.
- Deleting the reporter's account keeps the report and removes their link to it.
- `accounts.admin_log` stays after all of these. It holds the reported account's number and email address, the report number, the action and the time, and nothing from the note or the copy. Deleting an account blanks the address (see "Deleting an account").

Migration `005_reports.sql` is needed. Until it is applied, reporting fails, and so does every command that writes or reads the log (`verify_scout`, `disable`, `show_log` and the rest).

### Contact requests

A verified scout asks a player for contact. The player accepts, declines or reports it, and after accepting may share up to three contacts with that scout. These need migrations `007`, `008` and `009`.

On the site:

| Page | Who | Does |
|---|---|---|
| `/open-talent/:id/request` | Verified scout | The request form, from "Request contact" on a profile. |
| `/open-talent/requests` | Player | The inbox ("Requests" in the header): filter, accept, decline, report, and share, change or stop a contact. |
| `/scout/requests` | Verified scout | "Your requests" ("Requests" in the header). "Show contact" reads it from the API each time; "Hide contact" and leaving the page drop it. |

**Not built:** the notification bell, Messages, the Settings toggle for request emails, and the player's and scout's dashboards.

| Endpoint | Who | Does |
|---|---|---|
| `POST /talents/{public_id}/requests` | Scout, confirmed and verified | Body `{"reason", "note"}`: `trial`, `watch_match`, `more_clips` or `hello`, and 1 to 300 characters with no contact details. 201 `{"request_id", "status": "pending"}`. |
| `GET /talents/me/requests?status=` | Player | Their requests from scouts who are still verified, newest first, with counts by status and `has_contact`. Never the scout's email. |
| `POST /talents/me/requests/{id}/accept`, `/decline` | Player | Only a waiting request; otherwise 409 `not_pending`. |
| `PUT /talents/me/requests/{id}/contact` | Player | Body `{"items": [{"kind", "value"}]}`, 1 to 3, kinds `email`, `phone`, `link` (https) or `text`. Replaces what was shared. 409 `not_accepted` before accepting. |
| `DELETE /talents/me/requests/{id}/contact` | Player | Stops sharing, at once. |
| `POST /talents/me/requests/{id}/report` | Player | Body `{"note"}`. 202. The request is declined, what was shared is removed, and that scout can never ask this player again. |
| `GET /scout/requests` | Scout, confirmed and verified | Their own requests. `has_contact`, never the contact. |
| `GET /scout/requests/{id}` | The same | With the contact, only while the request is accepted, the scout is verified and not disabled, and the profile can still be opened. |

- **One 404** for every player who cannot be asked (hidden, unpublished, disabled, under 18, unknown), and one for every request that is not yours.
- **409 `request_open`:** this scout already has a waiting or accepted request. **409 `request_not_possible`:** one answer, with no reason, for the 90 days after a Decline, a block after a report, a player with 20 waiting requests, and a player whose signal is "Not right now" (`status` `not`).
- A request nobody answers expires after 30 days.
- "Not right now" stops new requests only. Waiting and accepted ones stay: the player can answer them and share or stop a contact. On the site, "Request contact" is hidden on that profile.
- The scout sees a reported request as `declined`, and nothing about the report.
- **One place reads a shared value:** `read_contact` in `app/talents/request_contact_repository.py`. No command of `app.cli` prints one.

**Email.** A new request sends the player one email, after the reply, at most once in any 24 hours and only to a confirmed address. It says a verified scout sent a request and links to `/open-talent/requests`, the player's inbox. It holds no name, message, reason or contact. It is sent only while the mail server is on this computer: real email waits for legal advice.

**Nobody is emailed about a new report: run `list_request_reports` every day.**

#### What is kept, and for how long

A request holds who asked whom, the reason, the message and the answer. A shared contact is a copy the player typed, deleted when they stop sharing. A report holds what the player wrote. All three go when either account is deleted, or with `remove_request`. There is no timer. `accounts.admin_log` holds the scout's account number and address, the request and report numbers, the action and the time: never a message, a note, a contact or the player.

### Shadow XI

A scout's own squad of saved talents: a shortlist, and eleven slots on a pitch. The page is `/scout/shadow-xi`, and profiles and talent twins have Save buttons. It needs migration `010_shadow_xi.sql`: until that is applied these endpoints fail, and everything else works.

Only admins, and scouts who are confirmed and verified, can use it, and each sees only their own. The saved player is never told: no email, no count, and nothing in any answer to a player changes.

| Endpoint | Does |
|---|---|
| `GET /scout/shadow-xi` | `{"source", "formation", "fit_caption", "slots", "shortlist", "stats"}`. `slots` holds the formation's eleven, each with its player or null, and `fit`. `stats` (filled, average age, left-footed) counts the pitch only. |
| `GET /scout/shadow-xi/suggestions?slot=LB` | Up to 2 talents for a slot of the formation, not saved yet, each with `fit`. |
| `PUT /scout/shadow-xi/players/{public_id}` | Body `{}`. Saves to the shortlist. Saving again changes nothing. |
| `DELETE /scout/shadow-xi/players/{public_id}` | Removes from the shortlist and the pitch. |
| `PUT /scout/shadow-xi/slots/{slot}` | Body `{"public_id"}`. Places or moves a player, saving them if needed. Whoever was there goes to the shortlist. |
| `DELETE /scout/shadow-xi/slots/{slot}` | Takes the player off the pitch. They stay saved. |
| `PUT /scout/shadow-xi/formation` | Body `{"formation"}`: `4-3-3` (the start), `4-4-2` or `3-5-2`. |

Every change answers 204 with no body, and needs an allowed `Origin`; a `PUT` must be JSON.

- **Errors:** 401 signed out; 403 for the wrong role, `email_not_verified` or `scout_not_verified`, before any profile is read; 422 `unknown_slot` or an unknown formation; 409 `shadow_xi_full`; 429 with `Retry-After`.
- **One 404** ("Profile not found.") for every player who cannot be saved or placed: unknown, malformed, unpublished, disabled or under 18, saved earlier or not. The two `DELETE`s of a player answer 204 whatever the ID.
- **50 saved players at most.** Only visible ones are counted, or the count would show that a hidden one is still there. A player who reappears can therefore make it 51; no one new can be saved until it is under 50.
- **Changing formation:** a player keeps their slot, or takes its equivalent (LW and LM, RW and RM, ST and LST). Anyone left stays saved, without a slot. Hidden players move by the same rule.
- **`fit`** is the average, rounded down, of three self-rated skills that matter for the slot. It is null for an empty slot, the goalkeeper's, or when one of the three is not rated. It is worked out for whoever is in the slot, whatever their position. The rules, with the positions each slot suggests, are in `app/talents/shadow_rules.py`.

**Hidden players.** When a player is unpublished or disabled, their saves are kept, shown to no one, and back when they are visible again. To delete them instead, change one line in `app/talents/shadow_repository.py`, `HIDDEN_SAVES = "keep"` to `"delete"`. That covers players hidden from then on; the SQL to remove the saves already hidden is in `player_hidden`, in the same file.

#### What is kept, and for how long

A formation per scout, and for each saved player: which scout, which profile, the slot and when. No note, name or contact is copied. There is no timer: a save goes when the scout removes it, with `clear_shadow_xi`, or when the scout's account or the player's profile is deleted. `accounts.admin_log` holds the scout's account number and address, the action, the time and how many saved players there were, never who.

### Talent twins

`GET /talents/{public_id}/twins` is for admins and for scouts who are confirmed and verified (401 and 403 otherwise). Filters, all off by default: `same_region`, `age_near` (two years either way) and `has_clip`.

It answers `{"source", "state", "total", "items"}`. `state` is `ok`, `goalkeeper` or `not_enough_skills` (fewer than 3 rated). `total` counts every twin; `items` holds the closest 12. A profile the caller cannot open gives the same 404 as the profile page.

Similarity is 100 minus twice the average gap between the skills both players have rated, rounded down; only players above 80% similar are twins. The rules are in `app/talents/twin_rules.py`. Reads count against the 120 a minute per network address that the list and the profiles share.

### Reading the emails in development

`docker compose up -d --wait` also starts Mailpit, a development inbox. The API sends to it on `127.0.0.1:1025`, and you read the emails (and click the links) at http://127.0.0.1:8025. Both ports are open only on this computer, and messages are kept inside the container only. Mailpit is for development: nothing it receives leaves your computer.

### Test accounts for development

From `backend`, `.\.venv\Scripts\python.exe -m scripts.seed_dev` makes fictional accounts, profiles and a demo Shadow XI for `seed.scout` in the local `metrikxi` database and prints the logins; add `--remove` to delete them (it refuses any other database). `seed.scout` is verified, `seed.scout.pending` has a confirmed email and waits for verification, and `seed.scout.unconfirmed` has neither.

### Limits

Counted in the database (table `accounts.auth_attempts`), per fixed time window, under a hash of the address, so no email or IP address is stored. Over a limit, the API answers 429 with a `Retry-After` header (seconds to the end of the window) and does no password work.

| What | Limit |
|---|---|
| Failed log-ins, per email and network address | 5 per 15 minutes |
| Failed log-ins, per network address | 20 per 15 minutes |
| Wrong passwords when deleting one's own account, per account | 5 per 15 minutes |
| Sign-ups that pass validation, per network address | 5 per hour |
| Reports of a profile, per person | 5 per hour |
| Reports of a profile, per network address | 10 per hour |
| New contact requests, per scout | 3 per hour and 5 per day (UTC) |
| New contact requests, per network address | 10 per hour |
| Emails about a new request, per player | 1 in any 24 hours |
| A player's accept, decline, share, stop and report, together | 60 per hour |
| Shadow XI: new saves, per person, refused tries included | 30 per hour and 100 per day (UTC) |
| Shadow XI: changes of any kind, per person | 120 per hour |
| Shadow XI: reading it and its suggestions, together, per person | 120 per minute |

Saving or moving a player who is already saved and visible is not a new save.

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

## Run the tests

The database tests need the database running. They use invented data and only the `metrikxi_test` database, which they reset.

From `backend`:

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```

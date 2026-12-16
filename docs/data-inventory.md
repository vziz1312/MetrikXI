# Data inventory

What MetrikXI stores about people, who can see it, and how it goes. This is taken from
the code and migrations as they are on 15 December 2026, not from plans. It is the only
source for the privacy notice (`design/APPROVED-DIFFERENCES.md`, pre-launch items 13 and 20 to 23).

It is not legal advice, and it says nothing about what the law requires. The questions
that need a lawyer are in [lawyer-questions.md](lawyer-questions.md).

Paths are from the project root. `001:10` means line 10 of
`backend/db/migrations/001_accounts.sql`. "The owner" is the person who runs
`python -m app.cli` on their own computer; nobody else has these commands.

## Who can see what, in short

- A **player** sees their own profile, their quiz answer and the requests sent to them.
- A **verified scout** sees published profiles, their own requests and their own Shadow XI.
- An **admin** sees what a verified scout sees (and can reach Shadow XI by address).
- **Anyone with the link** sees a published profile whose public link is on.
- **The owner** sees, by command, accounts, reports (with the reporter's email), requests
  (with both emails and the message), the kinds of shared contacts (never the values),
  the make-up of a Shadow XI, and the admin log.
- **Nobody** ever sees a date of birth, a password hash, a session token or a hashed counter.

## The table

| # | Data | What is stored | Who can see it | How it is deleted | Source |
|---|---|---|---|---|---|
| 1 | **Account** | Email, Argon2id password hash, role, full name (private), date of birth (private), `email_verified_at`, `scout_verified_at`, `disabled_at`, `last_login_at`, created and updated times | The person: their own email, name and role through `/auth/me`. Never the date of birth or hash. The owner: through the CLI | The person deletes it with their password (`POST /auth/me/delete`), or the owner runs `delete_account`. At once, in one transaction. An admin account cannot be deleted this way | `001:10`, `001:18` (date of birth), `001:26` (comment: never returned), `routers/auth.py:197`, `routers/auth.py:240`, `schemas.py:16`, `services/account_deletion.py`, `cli.py:235` |
| 2 | **Sessions** | Hash of the cookie token, created, last seen, expiry. **No IP address, no browser details** (no such column) | Nobody | Logout, a password change or reset, account deletion. An ended session is removed **only when that person logs in again** (see "Open points", O1) | `001:32`, `repositories/accounts.py:62`, `routers/auth.py:162`, `routers/auth.py:181` (logout) |
| 3 | **Cookie** | One cookie, `mx_session`: HttpOnly, SameSite=Lax, Secure unless `COOKIE_SECURE=false`. Lasts 30 days at most, 7 unused | The browser | Logout, or it expires. Removed by `signed_out()` | `security.py:14`, `routers/auth.py:172`, `settings.py:46`, `services/auth.py:9-10` |
| 4 | **Emailed links** | Hash of the token, which kind (reset or confirm), times, used or not. 30 minutes, once | Nobody | Used, replaced by a newer one of the same kind, or deleted when a reset succeeds. Rows expired for over a day are removed whenever anyone makes a new link | `001:44`, `repositories/accounts.py:103-110`, `services/auth.py:60` |
| 5 | **Rate-limit counters** | A hashed key (not the raw email, IP or account number), a counter and a window start. Kept for 2 hours, or 25 hours for the three per-day counters | Nobody. A hash cannot be read back | Removed when a later counted attempt tidies up | `001:58`, `services/rate_limit.py:25-45`, `services/rate_limit.py:91`, `talents/limits.py` |
| 6 | **Player profile** | Chosen display name, positions, strong foot, city, country, current club, height, five skills (1 to 99, or none), about text, status, public-link switch, publish time. **All self-reported** | A draft: only the player. Published: verified scouts, admins, and anyone with the link while the link is on. Age is shown, never the birth date. The account name is not shown | Deleted with the account (cascade). Unpublishing hides it and keeps it | `002:25`, `design/APPROVED-DIFFERENCES.md` W10 (line 273), R2 (line 277), `talents/public_repository.py:171` |
| 7 | **Signal** | Where the player can play, "available from" month, choice (trials, abroad or not now) | Same as the profile, except that a "not now" choice and a passed month are not sent to others | Cascade with the profile | `002:134`, `003`, `design/APPROVED-DIFFERENCES.md` Your signal 18 |
| 8 | **Clip links** | Up to three links, https only, on five named sites. Links only: nothing is uploaded and the server never opens them | Same as the profile | Cascade with the profile | `002:151` |
| 9 | **Quiz answer** | One answer | Only the player | Cascade. The API can remove it; there is no button yet (pre-launch 8) | `002:175` |
| 10 | **Contact requests** | The scout, the profile, a reason, a message (up to 300 characters), status, blocked flag, times | The player (inbox), the scout (own list), the owner (`show_request` shows both emails and the message) | Cascade from either account, or the owner's `remove_request`. **No timer**: expired requests stay | `007:21`, `cli.py:443`, `cli.py:452` |
| 11 | **Shared contacts** | Up to three values the player typed: email, phone, link or text | Only the scout of that request, and only while it is accepted, the scout is verified and the profile can be opened. The owner sees only the **kinds** | The player stops sharing, or a cascade. A scout who saw one may have kept a copy. A restored backup brings deleted rows back | `008:18`, `cli.py:426` |
| 12 | **Reports of a profile** | The reporter's account (unlinked if that account is deleted), a note (up to 300 characters), status, time, who handled it and when, and a **copy of the profile as reported** (name, city, club, about, clip links) | The owner, who sees the reporter's email. The reported player is not told who reported | Cascade with the reported profile or account, or the owner's `purge_report`. If the reporter is deleted the report stays without the link | `002:200`, `005` (profile copy), `cli.py:322`, `cli.py:366` |
| 13 | **Reports of a request** | The reporting player, a note, status, handler, times | The owner | Cascade with the request or the reporter, or `purge_request_report` | `009:13`, `cli.py:516`, `cli.py:554` |
| 14 | **Shadow XI** | A scout's formation, and the saved profiles with their slot and save date | Only the saving verified scout or admin. The saved player is never told: no email, no count. The owner sees profile IDs and save dates, **no names** (`list_shadow_xi`), and can clear a list (`clear_shadow_xi`). Both are logged | The saver removes a save; deleting either account cascades. **Saves of an unpublished or disabled player are kept** and hidden, and return with them | `010:38`, `010:48`, `talents/shadow_repository.py:18`, `cli.py:574`, `cli.py:601` |
| 15 | **Admin log** | Time, action, account number, the account's **email** (blanked when the account is deleted), database name, report or request number, saved-players count. It never holds a message, a report note or a contact | The owner (`show_log`) | Only the email is blanked on account deletion. The account number stays on purpose. **No time limit on the rest** | `004:15`, `006`, `010`, `repositories/accounts.py:259`, `cli.py:262`, `services/account_deletion.py` |
| 16 | **Email sent** | Nothing is stored in the database. Sent: reset link, confirmation link, "account deleted" notice, and "new request" notice (no name, no message) | The inbox that receives it. For now that is a mail server on this computer (Mailpit), so no email leaves it. Mailpit keeps messages inside its container only | Gone when the Mailpit container is removed | `services/mailer.py:88,101,113,126`, `backend/compose.yaml` (mailpit), `settings.py:88`, `talents/request_router.py:163-176` |
| 17 | **Mailbox for scouts and reports** | Not app data. A visitor's own mail program writes to the owner's inbox (`REPORT_ADDRESS`, `VERIFICATION_ADDRESS`, both the same Gmail address). Whatever they write, and their address, sits there | The owner | Not controlled by the app | `frontend/src/app/site-config.ts:8,14`, `pages/rules/rules.ts` (`problemLink`) |
| 18 | **Backups** | Everything above, as a `pg_dump` file in `data/` (ignored by Git) | The owner | Not deleted by the app. **A restore brings deleted accounts, contacts, requests and saves back**, and the README has a procedure to delete them again | `backend/README.md:42-114` and `128-141` |
| 19 | **Consent** | Which version of which document (only the privacy notice, for now; the sign-up page sends version `2026-12-16`) the account accepted, when, and `age_confirmed` (true: the person passed the 18-or-over check in the same sign-up). **No IP address, no browser details** (no such column). The text of each version is in `docs/legal/`. Accounts made before this have no row | The owner, by database only: no command shows it and `/auth/me` does not return it | Deleted with the account (cascade, tested). No timer | `011`, `app/consent.py`, `repositories/accounts.py` (`record_consent`), `routers/auth.py` (`register`), `pages/register` (the box) |

### What deleting an account takes and leaves

Taken from `services/account_deletion.py` and `backend/README.md` (section "Deleting an account", lines 128 to 141).

- **Goes:** the account, sessions, emailed links, the stored consent, the profile with signal and clip links,
  the quiz answer, reports about the person (with their profile copies), the Shadow XI of a
  scout, every save of the player in anyone's Shadow XI, every request the person sent or
  received with its shared contacts and its reports.
- **Stays:** reports the person made (without the link to them); the admin log (account
  number, no address); hashed counters, which expire; backups; emails already sent.

## Open points that were checked

### Are client IP addresses logged by uvicorn, and where?

- **The code stores none.** No table has an IP column, and the only IP-derived value is a
  hashed key in the counters (row 5). `grep` for `logger`, `logging`, `print(` and `open(`
  in `backend/app` shows three log lines only: `main.py:61`, `main.py:71` and
  `services/mailer.py:85`. They log a constraint name, a database error and a mail error
  name. None logs an address, a link or an IP.
- **The server is started** with `.venv\Scripts\python.exe -m uvicorn app.main:app --reload`
  (`dev.cmd`, last line; `backend/README.md:400`). It has no logging option, no log file and
  no `--no-access-log`.
- **Checked on 16 December 2026:** uvicorn was started as in `dev.cmd` (without `--reload`, on
  port 8011) and one request, `GET /health?name=ziad-secret-query`, was made. The terminal
  printed `INFO:     127.0.0.1:50102 - "GET /health?name=ziad-secret-query HTTP/1.1" 200 OK`:
  the client address and port, the method, the path with its query, the HTTP version and the
  status. So each request prints such a line in that window, including a query such as a
  name typed in the Talents search. No database call was made. See L19 in lawyer-questions.md. Nothing in the repository
  writes it to a file. Behind a proxy the address would be the proxy's, unless
  `TRUSTED_PROXIES` is set (`settings.py`). The email-link tokens are after the `#`, which a
  browser never sends (`mailer.py:144`).

### Does `index.html` load anything external?

- **No.** `frontend/src/index.html` has no script, stylesheet, font or image from another site.
  The fonts are the npm packages `@fontsource/barlow` and `@fontsource/big-shoulders-display`,
  imported in `frontend/src/styles.scss:10-13` and bundled by the build. `frontend/public`
  holds only `favicon.svg`.
- A search of `frontend/src` (not specs) finds no `document.cookie`, `localStorage`,
  `sessionStorage`, `indexedDB`, service worker, beacon, analytics or tracking code.
- **Checked on 16 December 2026** with the built site in headless Chrome (invented API
  answers, no database): Home, How it works, Rules, Log in, Sign up (player and scout),
  Forgot password, a profile page and the not-found page made no request to another site,
  set no cookie and used no browser storage. The cookie `mx_session` appears only at
  log-in (the one `set_cookie` in `backend/app`); a live log-in was not made, because it
  writes a session row.
- **External links a person can follow:** the clip links on a profile open YouTube,
  Instagram, TikTok or Vimeo in a new tab. The server never opens them. The sites'
  own privacy rules apply there.
- The old design files in `design/` (`*.dc.html`) load Google Fonts. They are not part of
  the site.

### Is anything stored beyond the table?

- **Tables:** `grep CREATE TABLE` over migrations 001 to 011 lists: `users`, `sessions`,
  `email_tokens`, `auth_attempts`, `admin_log`, `consents` (accounts); `profiles`, `signals`,
  `clip_links`, `quiz_answers`, `profile_reports`, `contact_requests`, `request_contacts`,
  `request_reports`, `shadow_xis`, `shadow_saves` (talents). `saved_twins` was dropped by 010.
  Every one is in the table above (rows 1 to 15, and `consents` is row 19). Nothing else is stored.
- **Counters per account:** besides the sign-in counters, there are counters keyed by a
  hashed account number for profile writes, publishing, clip writes, reports, requests (and
  the daily "new request" email) and Shadow XI saves and reads (`talents/limits.py`). They
  record only how many times in a window, and expire. They are inside row 5.
- **"Last login":** `last_login_at` is on the account (row 1). No log-in history is kept.
- **Files:** the backend writes no files, apart from what the owner's backup command makes.

## What I could not verify

- What a host or Docker keeps of the window where the server runs: not examined.
- What Postgres itself logs inside its container, and how long Docker keeps container logs.
  Not examined.
- Whether the text of `main.py:71` ("Database unavailable: %s") can ever carry personal data in
  a particular database error. It prints the error as the database driver words it. Not tested.
- Anything about how the site will be hosted, backed up or mailed once it is public: none of
  that is decided in the repository.

## Open points for the lawyer

These come out of the table. Each has a question in [lawyer-questions.md](lawyer-questions.md).

- O1. Ended sessions of someone who never logs in again stay in `accounts.sessions` (row 2).
- O2. Report copies (row 12), contact requests (row 10) and the admin log (row 15) have no retention rule.
- O3. Hidden Shadow XI saves are kept (row 14).
- O4. Reports and request copies can be erased by deleting an account.
- O5. The Gmail inbox (row 17).
- O6. Hosting, mail provider and backups (rows 16 and 18).

# Questions for the lawyer

For the owner to take to a lawyer **before any real person signs up**. Nothing here is
an answer or an opinion: each question says what the site does today, why the answer
matters, and where to look in the code. The facts behind them are in
[data-inventory.md](data-inventory.md).

The only point taken from the lawyer so far: the 18+ rule must be clear in the Rules
(done, `design/APPROVED-DIFFERENCES.md` R4, H1, W2, W11). Nothing else has been answered, so
no page may claim compliance, a declaration with the INPDP, a retention period or a hosting
place until these are.

The site is for use in Tunisia for now (owner's decision, 15 December 2026). It is not
geo-blocked.

How to use this file: write the answer in the box under each question, with the date and
who said it. A question with an empty box is still open.

---

## 1. The law and the declaration

### L1. Does the site need a declaration to the INPDP before any real person signs up, and who makes it?

- **Why it matters:** The pre-launch list (item 9a) notes that Law 2004-63, article 7, asks for a declaration before personal data is processed, and article 90 punishes processing without one. The site stores emails, names and dates of birth.
- **Where in the code:** `backend/db/migrations/001_accounts.sql:10` (what an account holds). The full list is rows 1 to 15 of `docs/data-inventory.md`.
- **Answer:** [ ]

### L2. What must the privacy notice say, and where must it be shown?

- **Why it matters:** The notice is built only from what the code does (`docs/data-inventory.md`). The lawyer has to say whether anything else is required, and whether it has to be shown on the sign-up page itself, or only linked.
- **Where in the code:** Sign-up consent line `frontend/src/app/pages/register/register.html:162`. A first notice exists since 16 December 2026: `docs/legal/privacy-2026-12-16.md`, shown at `/privacy`, with its sources in `docs/legal/sources/2026-12-16.md`. No lawyer has seen it.
- **Answer:** [ ]

### L3. Does the notice have to exist in French or Arabic, or only English?

- **Why it matters:** The whole site is in English. Arabic would also need right-to-left layouts, which the design does not have.
- **Where in the code:** `frontend/src/index.html:2` (`lang="en"`). No other language exists.
- **Answer:** [ ]

---

## 2. Hosting, email and the mailbox

### L4. Hosting outside Tunisia, including a mail provider: what is needed?

- **Why it matters:** Pre-launch item 9b notes that articles 51 and 52 ask for an adequate level of protection and the INPDP's authorisation for a transfer abroad. Nothing is hosted yet and no provider is chosen. The notice may not name a place until one is decided.
- **Where in the code:** `backend/app/settings.py:74` (`mail_settings`), `backend/app/settings.py:88` (`mail_is_local`). Mail goes today only to a server on the owner's computer.
- **Answer:** [ ]

### L5. May people write to a Gmail inbox for scout verification and reports?

- **Why it matters:** "Report a problem" and "ask to be verified" open an email to `metrikxi.contact@gmail.com`. What people write, and their address, then sits at Google, outside the app and outside the owner's control. A report can include a person's name and, under the Rules, whether someone is under 18. The notice does not name the inbox until this is answered.
- **Where in the code:** `frontend/src/app/site-config.ts:8` and `:14`, `pages/rules/rules.ts` (`problemLink`), `talent/scout-verify/scout-verify.ts`.
- **Answer:** [ ]

### L6. What consent, if any, is needed before the site sends email, and which emails?

- **Why it matters:** Today the "new request" email goes only when mail stays on the owner's computer, so no one receives it. Reset, confirmation and deletion emails go through whatever mail server is set. Before a real mail server is chosen the lawyer should say what a person must agree to for each kind.
- **Where in the code:** `backend/app/talents/request_router.py:163-176` (`address_to_tell`), `backend/app/services/mailer.py:88,101,113,126`.
- **Answer:** [ ]

---

## 3. Keeping data: how long

### L7. How long may accounts, reports, report copies, requests, backups and the admin log be kept?

- **Why it matters:** None has a time limit in the code. The admin log keeps account numbers for ever, and email addresses until the account is deleted. A backup keeps everything in it, and a restore brings deleted accounts back. Retention is pre-launch item 9c.
- **Where in the code:** `accounts.admin_log` (`004_scout_verification.sql:15`, `006`, `010`), `talents.profile_reports.profile_copy` (`005`), `talents.contact_requests` (`007:21`, which says "There is no timer"), `backend/README.md:42-114` (backups).
- **Answer:** [ ]

### L8. Report copies and the admin log have no retention rule: what may be kept, and what must be deleted?

- **Why it matters:** A report keeps a copy of the reported profile (name, city, club, about text, clip links) until the owner purges it or an account is deleted. The admin log keeps the email address of each account the owner acted on, and the owner's own log lines about Shadow XI. Neither has a rule for how long.
- **Where in the code:** `talents.profile_reports.profile_copy` (migration 005), `repositories/accounts.py:259` (`blank_log_emails`), `cli.py:262` (`show_log`).
- **Answer:** [ ]

### L9. Ended sessions are kept until that person's next log-in. Is that acceptable?

- **Why it matters:** A session row (a hash and times, no IP) is removed when the person logs in again, or on logout, a password change or account deletion. Someone who never returns, and never logs out, keeps an expired row indefinitely.
- **Where in the code:** `backend/app/repositories/accounts.py:62` (`delete_ended_sessions`, called only from the log-in), `backend/app/routers/auth.py:162`.
- **Answer:** [ ]

### L10. May an account be deleted while a report about it is open?

- **Why it matters:** Deleting an account also deletes the reports about it, with their profile copies, so a reported person can remove them. A reported scout can erase the evidence the same way, and the block on them disappears. Pre-launch item 10.
- **Where in the code:** `backend/app/services/account_deletion.py`, `002_talents.sql:200` (cascade), `007:21` and `009:13`.
- **Answer:** [ ]

---

## 4. Shadow XI

### L11. Is it allowed for a scout to keep a private list of saved players that the player is never told about?

- **Why it matters:** The player gets no email, no count and no way to see who saved them. No other scout sees a list. The owner can see how a list is made up (profile IDs and dates, no names) and can clear it, to moderate, and the notice will say so. Pre-launch item 17.
- **Where in the code:** `010_shadow_xi.sql:38,48`, `cli.py:574` (`list_shadow_xi`), `cli.py:601` (`clear_shadow_xi`).
- **Answer:** [ ]

### L12. May a player ask who saved them?

- **Why it matters:** Today the answer is no, and the site has no way to find out. If the lawyer says a player may ask, the owner would need a way to answer.
- **Where in the code:** `talents/shadow_repository.py` (no read path for the saved player).
- **Answer:** [ ]

### L13. How long may saves and the formations be kept, and must hidden saves be deleted?

- **Why it matters:** Saves have no time limit. When a player unpublishes or is disabled, saves of them stay, hidden, and return with them. If the lawyer says they must go, one setting changes. Pre-launch items 18 and 19.
- **Where in the code:** `backend/app/talents/shadow_repository.py:18` (`HIDDEN_SAVES = "keep"`), `010_shadow_xi.sql` (retention comment).
- **Answer:** [ ]

---

## 5. People

### L14. What may the notice say about scouts' own data, and what may be asked of them?

- **Why it matters:** A scout's email, name and (by email, outside the app) their club, academy or agency are held. The owner verifies each by hand and records the date. Whether the verification email and a note kept about it are covered is not decided. Pre-launch items 2 and 14.
- **Where in the code:** `004_scout_verification.sql` (`scout_verified_at`), `cli.py:130` (`verify_scout`), `frontend/src/app/talent/scout-verify/scout-verify.ts`.
- **Answer:** [ ]

### L15. What must a changed notice require from people who already agreed?

- **Why it matters:** The plan stores the version, the time and "18 or over" for each sign-up. Whether a new version needs a new agreement, or only a notice, decides what the site must do at the next log-in. Old accounts are not given a consent they never gave.
- **Where in the code:** Migration 011 does not exist yet (planned).
- **Answer:** [ ]

---

## 6. Tunisia only, and the Signal wording

### L16. "Tunisia only for now" against Signal's "players are from anywhere".

- **Why it matters:** The owner decided on 15 December 2026 that the site is for use in Tunisia, with no geo-blocking. But the approved Signal wording (`design/APPROVED-DIFFERENCES.md`, "Your signal", differences 6 and 7) says players are from anywhere, and the country list has about 250 countries. The two do not agree. The owner chose to leave both as they are. The lawyer should say whether a person outside Tunisia using the site changes any answer above.
- **Where in the code:** `frontend/src/app/talent/countries.ts` and `backend/app/talents/countries.py` (the list), `frontend/src/app/talent/signal/` (the Signal wording and the places).
- **Answer:** [ ]


---

## 7. What the notice leaves out (owner's decisions of 16 December 2026)

### L17. Must the notice say how long records are kept, even if the answer is "no limit"?

- **Why it matters:** The notice says nothing about how long anything is kept. In the code most records have no timer: contact requests (inventory row 10), Shadow XI saves (row 14), the admin log (row 15), report copies (row 12). The sentence "most records have no timer, they stay until the account is deleted" is true, and was left out on purpose until L7 and L8 are answered.
- **Where in the code:** `docs/data-inventory.md` rows 10, 12, 14 and 15; `docs/legal/privacy-2026-12-16.md` (no such sentence).
- **Answer:** [ ]

### L18. Must the notice give a way to contact the owner?

- **Why it matters:** The notice has no address, no form and no Contact page, because the only inbox is the Gmail one (L5) and there is no Contact page yet. A person who reads the notice cannot ask a question about it, or ask for their data, from the notice itself.
- **Where in the code:** `docs/legal/privacy-2026-12-16.md` (no contact line); `frontend/src/app/site-config.ts:8,14`; the Rules page "Report a problem".
- **Answer:** [ ]

### L19. The web server prints the visitor's address for each request. Does that need to be in the notice?

- **Why it matters:** The notice does not mention it. Checked on 16 December 2026: the API was started with `python -m uvicorn app.main:app --port 8011` (as in `dev.cmd`, without `--reload` and on another port), one request `GET /health?name=ziad-secret-query` was made, and the terminal printed exactly this line (standard output):

  ```
  INFO:     127.0.0.1:50102 - "GET /health?name=ziad-secret-query HTTP/1.1" 200 OK
  ```

  That is the client address and port, the method, the path **with its query string**, the HTTP version and the status. There is no time and no browser name in that line. Nothing in the repository writes it to a file: it stays in the window where the server runs. What a host or Docker keeps of that window was not examined. Behind a proxy the address would be the proxy's unless `TRUSTED_PROXIES` is set (`settings.py`). Four other lines, on the error output, only say that the server started. The check made no database call (`/health` does not use it), so nothing was written.
- **Where in the code:** `backend/dev.cmd` (last line), `backend/README.md:400`, `docs/data-inventory.md` ("Are client IP addresses logged by uvicorn").
- **Answer:** [ ]

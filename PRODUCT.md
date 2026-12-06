# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Angular (frontend), FastAPI (backend), PostgreSQL (database), as set in CLAUDE.md. The application code is in `frontend/` and `backend/`. Only free tools; new dependencies need approval first.

## Users

Two sides of football recruitment:

- **Open talent players**: unsigned or amateur players who create self-reported profiles so scouts can find them. Under-18 players are planned, but only with guardian approval; until then, adults only (see Build order).
- **Scouts and recruiters** at clubs, who search, evaluate, compare and shortlist players and write scouting reports.

## Product Purpose

MetrikXI is a football scouting platform that gives players outside the professional system a way to be discovered, and helps scouts find, evaluate and compare players. Open talent is the main focus (decided, 6 December 2026). The Pro database, with real performance data and statistical similarity, supports it. Tagline: "Clarity for every scouting decision."

Success: a scout can go from a name or a need to a defensible shortlist backed by real data, and an Open talent player can be seen without exposing their personal contacts.

## Positioning

Two clearly separated pools in one scouting workflow: **Open talent**, a self-reported pool of players outside the professional data (the main focus), and a **Pro database** built from Transfermarkt data with a transparent similarity model (supporting). Scouts always know which kind of data they are looking at.

## Build order (decided, 6 December 2026)

| Phase | Focus |
|---|---|
| Done, now supporting | Pro database: import, Scout, Player profile, Orbit, Face-off, Shadow XI. Maintenance only. |
| 1. Accounts | Sign-up, log-in, sessions, password reset, roles. Adults only. |
| 2. Open talent profiles | Adult self-reported profile, publish and unpublish, Talents list and profile. Always labelled self-reported; contacts never exposed. |
| 3. Trust and contact | Admin verifies scouts, contact requests, inbox, reports and moderation. |
| 4. Minors | Under-18 profiles, guardian approval, and the date-of-birth handling they need. |
| 5. Scout tools | Account-backed shortlists (Shadow XI is browser-only today) and Reports. |
| 6. Before going public | Privacy page, Transfermarkt data-use check, hosting, backups, mail provider, admin 2FA. |

Phase 1 is built on one branch, `feature/accounts`, one commit per step:

1. Record this order (this document).
2. Migration runner, `accounts` schema, write connection.
3. Password hashing.
4. Register, log-in, log-out, `/auth/me`, sessions, CSRF defence.
5. Rate limiting.
6. Password reset and email verification, with an email sender.
7. Admin role guard and the `make_admin` command.
8. Frontend: Log in, Sign up, Forgot and Reset pages, auth service, interceptor, guards.
9. Home and navigation changes (see Names and Navigation).

## Operating Context

- Scouts work in a search → profile → similar players → compare → shortlist → report loop.
- Open talent players build and maintain their own profile; guardians approve under-18 profiles.
- Users must be able to work on phones as well as desktop.

## Capabilities and Constraints

Modules in scope:

- **Discover**: search and filter players (accent-insensitive name search).
- **Player Profiles**: player information and performance statistics.
- **Similar Players**: statistically comparable players.
- **Compare**: several players side by side.
- **Shortlists**: organise recruitment targets.
- **Reports**: structured scouting reports.
- **Open talent**: self-reported player profiles, separate from the Pro database.

Pro database source: the `dcaribou/transfermarkt-datasets` dataset. Its updates are paused. Cut-off dates differ: games 6 July 2026; appearances 28 June 2026 (World Cup only after 24 May 2026); market valuations 12 June 2026. Coverage before those dates is not complete. The imported club matches end on **24 May 2026**, and the app labels them with that date. The repository states CC0-1.0, but the data is scraped from Transfermarkt; verify that public use is allowed before shipping or showing the data publicly. Details: `backend/docs/data-notes.md`.

Similarity model: start from the old model (goals per appearance and assists per appearance, `similarity = 1 / (1 + Euclidean distance)`), to improve later. Decided: only club matches count (no national team matches); goalkeepers are excluded; players are compared only within the same position; a player needs at least 100 recorded club appearances. It is a ranking measure, not a probability or a full assessment of playing style; richer, position-specific features are planned. Goals and assists are not scaled for now.

Similarity display (decided): the UI shows each result's rank and raw rates (goals and assists per appearance). It never shows the score as a percentage match.

Face-off (decided, 5 December 2026): compares Pro database players at `/pro/compare`.

- Two players for now; more can be added later. The address holds the choice (`?a=` and `?b=`), and a player cannot be compared with themselves.
- Players are chosen by name search. Players not listed for 2025 are left out unless ticked. "Change" removes that player from the address.
- Different positions and goalkeepers are allowed, with a note. The same-position and minimum-appearance rules belong to similarity, not to Face-off.
- Under 100 club appearances shows a "few appearances" warning. It blocks nothing.
- It shows facts and club-match numbers, with goals and assists per appearance to three decimals. No per-90 rates.
- No similarity score, percentage match, total score or winner highlight.
- Only the two rates have bars, and a full bar is the higher of the two. If either rate is Unknown, that row has no bars. A real 0 stays 0.
- It is labelled "Club matches to 24 May 2026" (the same line as Scout, Player and Orbit, from one constant), and says what the numbers leave out.
- It is reached from the navigation, from a player profile (fills the first player) and from the Orbit comparison panel (fills both). The Orbit panel link is not shown on phones.
- It uses the existing player and search endpoints; no API change.

Shadow XI (decided, 5 December 2026): one board of Pro database targets at `/pro/shortlists`.

- It is saved in this browser only, and the page says so. Only the formation and player IDs are kept; details are fetched each time (`GET /players/batch`).
- At most 50 players, each on the board once.
- Formations: 4-3-3 (the default), 4-4-2, 4-2-3-1 and 3-5-2. On a change, players keep a slot the new formation also has; the others move to Unplaced. Nobody is removed.
- Changing the Formation list alone changes nothing. The page says how many players would move to Unplaced, and "Apply" makes the change, so that arrow keys cannot move anybody.
- A slot holds an ordered list: first choice, then backups.
- Any player can go in any slot. A listed position that does not suit the slot gets a note.
- No drag and drop: buttons and lists, for keyboard, touch and screen readers. The last removal can be undone.
- A saved board that cannot be read, or comes from a newer version, is locked and not overwritten until the person confirms deleting it. If the browser will not save, the page says so.
- A saved player the API no longer returns shows "This player is no longer available", with no reason given.
- Players are added on the Shadow XI page (search within a slot), or with "Add to Shadow XI" on Scout and player profiles, which always adds to Unplaced.
- On short desktop windows (600 to 664px tall), Scout's rows get extra room so that the add button does not cover text, at the cost of more scrolling.
- Deferred: add buttons on Orbit and Face-off.

Profile statistics (decided): for now they cover club matches only and are labelled "Club matches only", because national team matches are not imported.

Search (decided): by default only players listed for the 2025 season are shown. Others can be included, and are tagged with the season they were last listed. Similar Players includes them by default (`active_only` is off; turning it on leaves them out).

Listed season (decided, 5 December 2026): the data and the API call a player "active" when the source's `last_season` is 2025 or later. The app never shows "Active" or "Inactive", because that says nothing about matches or the current club.

- Face-off's Status row reads "Season 2025" or, for example, "Last listed 2022". Elsewhere only players outside Season 2025 are tagged "Last listed …".
- The toggles read "Include players outside Season 2025" and, on Orbit, "Season 2025 only".
- Address parameters keep their old names (`inactive`, `active`), so old links still work.

Missing match records (decided, 5 December 2026): a player with no recorded club match since 1 January 2024 is flagged, whether or not they are listed for 2025.

- Profiles and the Face-off comparison say: "No club match on record since January 2024. Our data may be incomplete."
- Scout, Orbit's list and panel, Face-off's panels and its search results show the tag "No match on record since 2024".
- Matches are never rebuilt from lineups.

Club (decided, 5 December 2026):

- "Listed club": the source lists the club and the player is listed for 2025.
- "Last known club": the source lists the club but the player is not listed for 2025, or the name was recovered from other source tables.
- "Club: Unknown": neither.
- In the Face-off table, one title serves both players when their labels allow it; otherwise the row is titled "Club" and each cell carries its own label.
- A name is recovered only when it is unambiguous (rule in `backend/docs/data-notes.md`). Source names are shown as they are, including notes such as "(- 2020)".

Minors in the Pro database (decided): players under 18 are excluded from the public Pro database for now. Players with no date of birth are excluded too, since they could be minors.

Missing data (decided): missing or impossible values show as "Unknown". Never guess them.

Age (decided): the API and UI show age, never full birth date.

Accounts (decided, 6 December 2026; built in Phase 1):

- Email and password, with three roles: scout, player and admin. People can self-register only as scout or player. Nobody can self-register as admin; the project owner assigns that role with a local command, and no endpoint changes a role.
- Adults only for now. Sign-up asks for the full date of birth, stores it privately and never returns it; under-18s are turned away and nothing about them is kept. Guardian approval comes in Phase 4.
- Sign-up fields: email, password, role, display name, date of birth. A scout's club, academy or agency is asked in Phase 3, with the verification request.
- Passwords: Argon2id (`argon2-cffi`); at least 10 characters, at most 128, no composition rules, checked against a common-passwords list from SecLists (MIT).
- Sessions: stored in the database, not JWT. The browser holds a random token in an HttpOnly, SameSite cookie (Secure in production); only its hash is stored. Lifetime: 7 days idle, 30 days absolute. A password change or reset ends all sessions.
- Sign-up with an email that already exists gets the same generic "check your email" message as a new one.
- Email verification: a person can log in straight away, but cannot publish a profile or send a contact request until the email is verified. Phase 1 records the status; Phase 2 and 3 enforce it.
- Password reset: a single-use link, valid for 30 minutes, with the same reply whether or not the account exists. Email is sent through standard SMTP; Mailpit (a local mail inbox) is for development only. The production mail provider is decided in Phase 6.
- Rate limits are kept in the database. Starting values: 5 failed log-ins per email and IP, and 20 per IP, per 15 minutes; 5 sign-ups per IP per hour; 3 reset requests per email and 10 per IP per hour.
- The Pro API stays open (no log-in) for now. Whether it should require one is decided with the data-use check in Phase 6.
- The email address appears in no response except the person's own.

Contact (decided): a verified scout sends a contact request; the player accepts, declines or reports it. For under-18 players, the guardian decides instead of the player. No live chat at first. Contact details are not shown in the app at any point.

Scout verification (decided): an admin verifies each scout manually by checking their club, academy or agency. Only verified scouts can send contact requests.

Open talent moderation (decided): Open talent data always stays marked as self-reported. Reported profiles are reviewed by an admin.

Rules:

- Pro database data and self-reported Open talent data are stored and shown separately; never merged or presented as the same kind of evidence.
- Under-18 Open talent profiles require guardian approval (Phase 4; until then adults only). Player contact details are never exposed.
- Never invent player statistics.

Open decisions: whether the dataset may be used publicly; positional or tracking data (not available, so no heatmaps).

## Names and Navigation (decided)

The interface uses these names. The module names above describe what each one does.

| Group | Label in the app | Module | Route |
|---|---|---|---|
| Open talent | Talents | Open talent browsing | `/open-talent` |
| Open talent | Join as player (logged-in player: My profile) | Own player profile | `/open-talent/profile` |
| Pro database | Scout | Discover | `/pro/players` |
| Pro database | Face-off | Compare | `/pro/compare` |
| Pro database | Shadow XI | Shortlists | `/pro/shortlists` |
| Pro database | Reports | Reports | `/pro/reports` |
| Pro database | Orbit (not in the nav) | Similar Players | `/pro/players/:id/similar` |
| Account | Log in | Sign-in | `/login` |
| Account | Sign up (coral) | Registration | `/register` |
| Account | not in the nav | Forgot password | `/forgot-password` |
| Account | not in the nav | Reset password | `/reset-password` |
| Account | not in the nav | Verify email | `/verify-email` |

- The Open talent group comes first in the nav, then Pro database. Both names stay as written.
- Logged out: Log in and Sign up sit on the right of the nav.
- Logged in: they are replaced by an account menu with the person's role and Log out, inside the existing Menu button. The account area waits for `/auth/me` before it is drawn, so it does not flicker. Admins also get an Admin link.
- "Join as player" is hidden from scouts. For a logged-in player it reads "My profile".
- Shortlists and Reports sit under Pro database for now.
- Home headline: bold, football-themed, uppercase, starting with "Get seen." Any further wording is settled when the Home step is built. Two large entry points, "I play" first and primary, then "I scout", both linking to `/register`; a `?role=` value may preselect the role, and the server still checks it. The Pro database is the supporting line: back every scouting decision with real data.
- "About this data" (`/about-data`, linked from the footer and from the Orbit, Face-off and player warning panels) holds the methodology: sources, Season, the Orbit formula, bar scaling and minutes and league limits, with Pro database and Open talent in separate sections. The panels keep one short warning each.
- Home shows no counts, sample players or testimonials, since none exist. Until Phase 2 it says that Talents is opening soon.
- Logged in, Home replaces the sign-up doors with "My profile" for a player and "Talents" for a scout. The API-status widget does not belong on the public Home.
- Shipping Home and the nav in Phase 1 (step 9) changes only these items; the Pro pages stay as they are.

## Copy Guide (decided, 6 December 2026)

How the interface talks. The Names and Navigation table above fixes the names; this fixes the voice.

**Voice rule.** Football-themed and confident in headlines, empty states and the 404. Plain and literal in warnings, errors, data limits, privacy text and buttons.

- Themed headlines stay: "Offside", "Pick your side", "Back in the tunnel", "A fresh start" and "Lost the ball?". Each one has a plain line beneath that says what the page does ("Page not found.", "Create your account.", "Log in to continue.", "Choose a new password.", "Reset your password.").
- Buttons and links say exactly what they do: "Log in", "Create account", "Send reset link", "Save password". No themed button labels (so not "Walk out").
- Never theme data wording. "Unknown", "Last known club", "Listed club", "No match on record since 2024" and the other missing-data labels always stay literal.

**Honesty about data.**

- A missing value reads "Unknown", never 0. Gaps are gaps in our data ("not on record", "not covered"), never a claim about the player.
- A short warning stays at the point of use: unknown or missing stats, no recent match, a board that is not saved, what the numbers leave out.
- Methodology moves to one "About this data" page, linked from the warnings: the similarity formula, how bars are scaled, the dataset start date, what "listed" means, and the minutes and league limits. Pro database and Open talent get separate sections there.
- One wording per fact on every page, for example "Club matches to 24 May 2026" and "Listed in 2025".

**Words to avoid.** Developer terms (API, server, endpoint, model, Euclidean, "not built yet"); tutorial phrases ("Tap…", "Go and watch…"); promises ("real data", "your next signing" as a guarantee); internal rules ("stays limited", "newer version", "cannot be read"). Use "Coming soon" for pages that are not ready.

Not yet applied to the app. The first audit of current wording is the starting list; the Orbit model text and the auth messages come from the API and need a decision before they change.

## Brand Commitments

- Name: MetrikXI. Tagline: "Clarity for every scouting decision."
- The visual identity is defined in the `metrikxi-brand` skill (`.claude/skills/metrikxi-brand/SKILL.md`) and is binding. It replaces the older palette described in README.md.
- "Pro database" and "Open talent" are fixed product terms and must stay visibly separate.
- Football language: shirts, pitch, orbit. Not a generic analytics dashboard.

## Evidence on Hand

- `dcaribou/transfermarkt-datasets`, games to 6 July 2026, appearances to 28 June 2026 (updates paused; stated license CC0-1.0, public use not yet verified). The database is local only and not in the repository.
- No real Open talent profiles, testimonials, club customers, partners, pricing or usage numbers exist. Future work must not fabricate any of them.

## Product Principles

1. Real data only: every number traces back to a source; missing data is shown as missing.
2. Know the source: Pro database and Open talent are never blurred together.
3. Explain the score: similarity results say what they measure and what they don't.
4. Protect players: minors need guardian approval, and contacts stay private.
5. Built for the scout's loop: search, profile, compare, shortlist and report flow into each other.

## Accessibility & Inclusion

Must work on phones. Motion is short and disabled when the user prefers reduced motion. Profiles of minors carry extra privacy protection.

One motion exception (decided): on Orbit, the decorative dashed rings may spin very slowly. Players and text stay still, a pause button stops the spin, and it is off when the user prefers reduced motion.

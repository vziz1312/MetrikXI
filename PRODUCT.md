# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Angular (frontend), FastAPI (backend), PostgreSQL (database), as set in CLAUDE.md. The application code is in `frontend/` and `backend/`. Only free tools; new dependencies need approval first.

## Users

Two sides of football recruitment:

- **Open talent players**: unsigned or amateur players who create self-reported profiles so scouts can find them. Adults only (18 and over). Under-18 players are paused until a lawyer has advised (see Build order).
- **Scouts and recruiters** at clubs, academies and agencies, who search, evaluate and shortlist players and write scouting reports.

## Product Purpose

MetrikXI is a football scouting platform that gives players outside the professional system a way to be discovered, and helps scouts find and evaluate them. Tagline: "Clarity for every scouting decision."

Success: a scout can go from a name or a need to a defensible shortlist, knowing what each player says about themselves, and a player can be seen without exposing their personal contacts.

## Positioning

One pool: **Open talent**, players outside the professional system, who describe themselves. Nothing in a profile is measured or checked by MetrikXI, and scouts are always told it is self-reported.

MetrikXI also had a **Pro database** of professional players, with a similarity model. It was removed to focus on Open talent, and is archived under the tag `archive/pro-database`.

## Build order (decided 6 December 2026, updated after the Pro database was removed)

| Phase | Focus | State |
|---|---|---|
| 1. Accounts | Sign-up, log-in, sessions, password reset, email confirmation, roles. Adults only. | Built |
| 2. Open talent profiles | Self-reported profile, publish and unpublish, Talents list and profile, signal, one-question quiz. Always labelled self-reported; contacts never exposed. | Built |
| 3. Trust and contact | Owner verifies scouts, reports and moderation, contact requests, inbox. | Scout verification and profile reports built, by command. Requests, inbox and an admin page are not. |
| 4. Minors | Under-18 profiles, guardian approval, and the date-of-birth handling they need. | **Paused: not to be built before legal advice** |
| 5. Scout tools | Saved shortlists and scouting reports. | Not started |
| 6. Before going public | Privacy review, legal questions, hosting, backups, mail provider, admin 2FA. | Not started |

**Phase 4 is paused (decided 10 December 2026).** Tunisian Law 2004-63, article 28, requires the guardian's consent and the family judge's authorisation to process a child's data, and article 87 makes breaking that rule a criminal offence. Nothing for minors or guardians is to be built until a lawyer has advised. The site stays adults only. The plan, its open decisions and the legal questions are in [docs/phase-4-minors-guardian-plan.md](docs/phase-4-minors-guardian-plan.md).

## Operating Context

- Scouts work in a search → profile → shortlist → report loop.
- Open talent players build and maintain their own profile; guardians approve under-18 profiles.
- Users must be able to work on phones as well as desktop.

## Capabilities and Constraints

Built:

- **Talents list**: search published profiles by name (accent-insensitive), position, foot, age, place and open to trials.
- **Player profile**: what the player says about themselves, up to three highlight links, and "Report profile".
- **My profile and editor**: build, publish and unpublish; turn the public link on or off.
- **Signal** and **Pick your side** (a quiz that suggests a position).
- **Talent twins**: players with close self-rated skills, for scouts and admins.

Planned:

- **Contact requests and inbox**.
- **Saving a twin**: postponed until Shadow XI exists.
- **Shortlists** (Shadow XI) and **scouting reports**.

Data source: what players report about themselves. There is no outside dataset.

Missing data (decided): missing values show as "Unknown". Never guess them, and never show 0 for a gap.

Age (decided): the API and UI show age, never full birth date.

Accounts (decided, 6 December 2026; built in Phase 1):

- Email and password, with three roles: scout, player and admin. People can self-register only as scout or player. Nobody can self-register as admin; the project owner assigns that role with a local command, and no endpoint changes a role.
- Adults only for now. Sign-up asks for the full date of birth, stores it privately and never returns it; under-18s are turned away and nothing about them is kept. Guardian approval comes in Phase 4.
- Sign-up fields: email, password, role, display name, date of birth. A scout's club, academy or agency is given with the verification request, by email.
- Passwords: Argon2id (`argon2-cffi`); at least 10 characters, at most 128, no composition rules, checked against a common-passwords list from SecLists (MIT).
- Sessions: stored in the database, not JWT. The browser holds a random token in an HttpOnly, SameSite cookie (Secure in production); only its hash is stored. Lifetime: 7 days idle, 30 days absolute. A password change or reset ends all sessions.
- Sign-up with an email that already exists gets the same generic "check your email" message as a new one.
- Email verification: a person can log in straight away, but cannot publish a profile or send a contact request until the email is verified.
- Password reset: a single-use link, valid for 30 minutes, with the same reply whether or not the account exists. Email is sent through standard SMTP; Mailpit (a local mail inbox) is for development only. The production mail provider is decided in Phase 6.
- Rate limits are kept in the database. Starting values: 5 failed log-ins per email and IP, and 20 per IP, per 15 minutes; 5 sign-ups per IP per hour; 3 reset requests per email and 10 per IP per hour.
- The email address appears in no response except the person's own.

Contact (decided, not built): a verified scout sends a contact request; the player accepts, declines or reports it. For under-18 players, the guardian decides instead of the player. No live chat at first. Contact details are not shown in the app at any point.

Scout verification (decided; built as a local command): the owner verifies each scout by hand by checking their club, academy or agency. Only verified scouts can search players and, later, send contact requests.

Open talent moderation (decided): Open talent data always stays marked as self-reported. Reported profiles are reviewed by an admin.

Rules:

- Self-reported data is always labelled so, and never mixed with data from another source or presented as measured.
- Adults only. Under-18 Open talent profiles are paused until a lawyer has advised (Phase 4); guardian approval alone would not be enough. Player contact details are never exposed.
- Never invent player statistics.

Talent twins (decided): similarity is 100 minus twice the average gap between the skills both players have rated (3 at least), rounded down, and a twin is above 80% similar. Same position group; goalkeepers have none.

Open decisions: whether players can be compared side by side.

## Names and Navigation

The interface uses these names.

| Label in the app | Page | Route |
|---|---|---|
| Talents (visitor), Discover (scout) | Talents list | `/open-talent` |
| (from the list) | Player profile | `/open-talent/:id` |
| My profile | Own profile | `/open-talent/profile` |
| (from My profile) | Editor, quiz, signal | `/open-talent/profile/edit`, `/quiz`, `/signal` |
| (from a profile, scouts and admins) | Talent twins | `/open-talent/:id/twins` |
| How it works | | `/how-it-works` |
| Rules, "Privacy and rules" | | `/rules` |
| Log in | Sign-in | `/login` |
| Sign up | Registration | `/register` |
| not in the nav | Forgot password, reset password, verify email | `/forgot-password`, `/reset-password`, `/verify-email` |
| (account menu) | Admin placeholder | `/admin` |

- A visitor sees How it works, Talents and Rules, with Log in and Sign up. A player sees My profile; a scout sees Discover. A link is not shown until its page works.
- Signed in, the name chip opens an account menu: role, Confirm your email, Admin (admins only), Log out.
- A `?role=` value on `/register` may preselect the role, and the server still checks it.
- Home shows no counts or testimonials, since none exist. Its example player is labelled as invented.

## Copy Guide (decided, 6 December 2026)

How the interface talks. The Names and Navigation table above fixes the names; this fixes the voice.

**Voice rule.** Football-themed and confident in headlines, empty states and the 404. Plain and literal in warnings, errors, data limits, privacy text and buttons.

- Themed headlines stay: "Offside", "Pick your side", "Back in the tunnel", "A fresh start" and "Lost the ball?". Each one has a plain line beneath that says what the page does ("Page not found.", "Create your account.", "Log in to continue.", "Choose a new password.", "Reset your password.").
- Buttons and links say exactly what they do: "Log in", "Create account", "Send reset link", "Save password". No themed button labels (so not "Walk out").
- Never theme data wording. "Unknown" and "self-reported" always stay literal.

**Honesty about data.**

- A missing value reads "Unknown", never 0. A gap is never a claim about the player.
- A short warning stays at the point of use.

**Words to avoid.** Developer terms (API, server, endpoint, model, "not built yet"); tutorial phrases ("Tap…", "Go and watch…"); promises ("real data", "your next signing" as a guarantee); internal rules ("stays limited", "newer version", "cannot be read"). Use "Coming soon" for pages that are not ready.

## Brand Commitments

- Name: MetrikXI. Tagline: "Clarity for every scouting decision."
- The visual identity is defined in the `metrikxi-brand` skill (`.claude/skills/metrikxi-brand/SKILL.md`) and is binding.
- "Open talent" is a fixed product term, and its data is always labelled self-reported.
- Football language: shirts and pitch. Not a generic analytics dashboard.

## Evidence on Hand

- No real Open talent profiles, testimonials, club customers, partners, pricing or usage numbers exist. Future work must not fabricate any of them.

## Product Principles

1. Honest data: self-reported is said to be self-reported, and missing data is shown as missing.
2. Never invent a number, and never present a claim as a measurement.
3. Protect players: minors need guardian approval, and contacts stay private.
4. Built for the scout's loop: search, profile, shortlist and report flow into each other.

## Accessibility & Inclusion

Must work on phones. Motion is short and disabled when the user prefers reduced motion. Profiles of minors carry extra privacy protection.

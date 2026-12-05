# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Angular (frontend), FastAPI (backend), PostgreSQL (database), as set in CLAUDE.md. The application code is in `frontend/` and `backend/`. Only free tools; new dependencies need approval first.

## Users

Two sides of football recruitment:

- **Scouts and recruiters** at clubs, who search, evaluate, compare and shortlist players and write scouting reports.
- **Open talent players**: unsigned or amateur players who create self-reported profiles so scouts can find them. Under-18 players are included, but only with guardian approval.

## Product Purpose

MetrikXI is a football scouting platform that helps scouts find, evaluate and compare players using real performance data and statistical similarity, and gives players outside the professional system a way to be discovered. Tagline: "Clarity for every scouting decision."

Success: a scout can go from a name or a need to a defensible shortlist backed by real data, and an Open talent player can be seen without exposing their personal contacts.

## Positioning

Two clearly separated pools in one scouting workflow: a **Pro database** built from Transfermarkt data with a transparent similarity model, and **Open talent**, a self-reported pool of players outside the professional data. Scouts always know which kind of data they are looking at.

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
- It is labelled "Club matches only" with the cut-off date, and says what the numbers leave out.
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

- Face-off's Status row reads "Listed season: 2025" or, for example, "Last listed: 2022". Elsewhere only players not listed for 2025 are tagged "Last listed: …".
- The toggles read "Include players not listed for 2025" and, on Orbit, "Only players listed for 2025".
- Address parameters keep their old names (`inactive`, `active`), so old links still work.

Missing match records (decided, 5 December 2026): a player with no recorded club match since 1 January 2024 is flagged, whether or not they are listed for 2025.

- Profiles and the Face-off comparison say: "No club match recorded since 1 January 2024. Our data may be incomplete: the player may still have played."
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

Sign-in (planned): email and password, with three roles: scout, player and admin. People can self-register only as scout or player. Nobody can self-register as admin; the project owner assigns that role manually.

Contact (decided): a verified scout sends a contact request; the player accepts, declines or reports it. For under-18 players, the guardian decides instead of the player. No live chat at first. Contact details are not shown in the app at any point.

Scout verification (decided): an admin verifies each scout manually by checking their club, academy or agency. Only verified scouts can send contact requests.

Open talent moderation (decided): Open talent data always stays marked as self-reported. Reported profiles are reviewed by an admin.

Rules:

- Pro database data and self-reported Open talent data are stored and shown separately; never merged or presented as the same kind of evidence.
- Under-18 Open talent profiles require guardian approval. Player contact details are never exposed.
- Never invent player statistics.

Open decisions: whether the dataset may be used publicly; positional or tracking data (not available, so no heatmaps).

## Names and Navigation (decided)

The interface uses these names. The module names above describe what each one does.

| Group | Label in the app | Module | Route |
|---|---|---|---|
| Pro database | Scout | Discover | `/pro/players` |
| Pro database | Face-off | Compare | `/pro/compare` |
| Pro database | Shadow XI | Shortlists | `/pro/shortlists` |
| Pro database | Reports | Reports | `/pro/reports` |
| Pro database | Orbit (not in the nav) | Similar Players | `/pro/players/:id/similar` |
| Open talent | Talents | Open talent browsing | `/open-talent` |
| Open talent | Join as player | Own player profile | `/open-talent/profile` |
| Account | Log in | Sign-in | `/login` |
| Account | Sign up (coral) | Registration | `/register` |

- Log in and Sign up sit on the right of the nav.
- Shortlists and Reports sit under Pro database for now.
- Home headline: bold, football-themed, uppercase. Two large entry points, "I scout" and "I play", both linking to `/register`.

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

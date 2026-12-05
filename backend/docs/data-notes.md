# Pro database: data notes

Inspected on 4 December 2026, read-only, and imported into the local PostgreSQL database the same day (see "First import" at the end). The figures in the other sections describe the source file.

## Source

| | |
|---|---|
| Project | https://github.com/dcaribou/transfermarkt-datasets |
| File | https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/data/transfermarkt-datasets.duckdb |
| Local copy | `data/transfermarkt-datasets.duckdb` (ignored by Git) |
| Size | 210,776,064 bytes (about 201 MiB) |
| Server "Last-Modified" | 5 September 2026 |
| SHA-256 | `ba1eff7337b8ca78cb533df0b6eba0d6fc58218e0767460f6770e0b37f5a2113` |
| `version.commit_hash` | `e44f186d6f06dd8452aaf54c7921ba66c961f637` |

## License

- The repository states **CC0-1.0** and has a `LICENSE` file with the CC0 1.0 text.
- The data is built from Transfermarkt. The README says "built from Transfermarkt data"; it is gathered by a scraper.
- CC0 only covers what the publisher can give away. The CC0 text itself disclaims clearing other people's rights.
- **Public use is still to be verified** (Transfermarkt's terms, database rights, personal data, player images). This is not legal advice.

## Cut-off dates

The repository says: "Updates are paused. The dataset is current to 6 July 2026." The tables end on different dates.

| Data | Latest date | Comment |
|---|---|---|
| `games`, `game_events`, `game_lineups` | 6 July 2026 | Every game has a score |
| `appearances` (all) | 28 June 2026 | World Cup matches; the tournament is not complete |
| `appearances` (without World Cup and Africa Cup of Nations) | 24 May 2026 | End of the covered club matches |
| `player_valuations` | 12 June 2026 | |
| `transfers` | no clean cut-off | See below |
| `players`, `clubs`, `national_teams` | no update date | Latest `last_season` is 2025 (`national_teams`: all 2025) |
| `club_games` | no date column | Join to `games` on `game_id` |
| `competitions`, `countries`, `version` | no date column | |

**Club-match cut-off: 24 May 2026.** The imported database holds club matches only, and both `appearances` and `games` end on that date (checked read-only on 4 December 2026; first appearance 3 July 2012). The later appearances up to 28 June 2026 are World Cup matches, which are not imported. The app shows "Club matches up to 24 May 2026". The date is a constant (`CLUB_MATCHES_CUTOFF` in `frontend/src/app/pro/pro-api.ts`): check and update it after every new import.

Dates that are **not** cut-offs:

- `transfers.transfer_date` goes to 30 June 2030. These are future-dated entries. 520 rows are dated after 6 July 2026; the latest on or before it is 2 July 2026.
- `players.contract_expiration_date` goes to 30 June 2035 (contract ends).
- `players.date_of_birth` goes to 23 February 2011.

Coverage starts: `appearances` 3 July 2012, `game_lineups` 2 July 2013, `games` and `game_events` 9 June 2006, `player_valuations` 20 January 2000, `transfers` 1 July 1993.

## Tables

| Table | Rows | Columns |
|---|---:|---|
| `appearances` | 1,894,350 | appearance_id, game_id, player_id, player_club_id, player_current_club_id, date, player_name, competition_id, yellow_cards, red_cards, goals, assists, minutes_played |
| `club_games` | 177,916 | game_id, club_id, own_goals, own_position, own_manager_name, opponent_id, opponent_goals, opponent_position, opponent_manager_name, hosting, is_win |
| `clubs` | 796 | club_id, club_code, name, domestic_competition_id, total_market_value, squad_size, average_age, foreigners_number, foreigners_percentage, national_team_players, stadium_name, stadium_seats, net_transfer_record, coach_name, last_season, filename, url |
| `competitions` | 65 | competition_id, competition_code, name, sub_type, type, country_id, country_name, domestic_league_code, confederation, total_clubs, url |
| `countries` | 124 | country_id, country_name, country_code, confederation, total_clubs, total_players, average_age, url |
| `game_events` | 1,274,469 | game_event_id, date, game_id, minute, type, club_id, club_name, player_id, description, player_in_id, player_assist_id |
| `game_lineups` | 3,179,016 | game_lineups_id, date, game_id, player_id, club_id, player_name, type, position, number, team_captain |
| `games` | 88,958 | game_id, competition_id, season, round, date, home_club_id, away_club_id, home_club_goals, away_club_goals, home_club_position, away_club_position, home_club_manager_name, away_club_manager_name, stadium, attendance, referee, url, home_club_formation, away_club_formation, home_club_name, away_club_name, aggregate, competition_type |
| `national_teams` | 124 | national_team_id, name, team_code, country_id, country_name, country_code, confederation, team_image_url, squad_size, average_age, foreigners_number, foreigners_percentage, total_market_value, coach_name, fifa_ranking, last_season, url |
| `player_valuations` | 656,301 | player_id, date, market_value_in_eur, current_club_name, current_club_id, player_club_domestic_competition_id |
| `players` | 50,149 | player_id, first_name, last_name, name, last_season, current_club_id, player_code, country_of_birth, city_of_birth, country_of_citizenship, date_of_birth, sub_position, position, foot, height_in_cm, contract_expiration_date, agent_name, image_url, international_caps, international_goals, current_national_team_id, url, current_club_domestic_competition_id, current_club_name, market_value_in_eur, highest_market_value_in_eur |
| `transfers` | 175,165 | player_id, transfer_date, transfer_season, from_club_id, to_club_id, from_club_name, to_club_name, transfer_fee, market_value_in_eur, player_name |
| `version` | 1 | commit_hash |

## What we need

| Feature | Table | Columns |
|---|---|---|
| Search | `players` | player_id, name, first_name, last_name, position, sub_position, date_of_birth, country_of_citizenship, current_club_id, current_club_name, last_season |
| Search filters | `clubs` | club_id, name, domestic_competition_id |
| Search filters | `competitions` | competition_id, name, type, country_name |
| Profile (basics) | `players` | the search columns, plus foot, height_in_cm |
| Profile (statistics) | `appearances` | appearance_id, player_id, game_id, date, competition_id, goals, assists, minutes_played, yellow_cards, red_cards |
| Similarity | `appearances` | player_id, goals, assists (one row = one appearance) |
| Similarity filter | `players` | player_id, position |

Per player: goals per appearance = `sum(goals) / count(*)`; assists per appearance = `sum(assists) / count(*)`.

Optional later: `player_valuations` and `transfers` for profile history.

Leave out unless there is a clear reason: `agent_name`, `city_of_birth` (personal details we do not need), `image_url` (image rights not checked).

## Data problems

### Duplicate IDs

None found. Checked: `player_id`, `appearance_id`, (`game_id`, `player_id`) in appearances, `club_id`, `competition_id`, `game_id`, `game_event_id`, `game_lineups_id`, `country_id`, `national_team_id`, (`game_id`, `club_id`) in club_games, (`player_id`, `date`) in valuations, and (`player_id`, `transfer_date`, `from_club_id`, `to_club_id`) in transfers.

Names are not unique: 939 names are shared by 2,265 players (ignoring case, accents not folded). Always identify players by `player_id`.

### Missing values in `players` (50,149 rows)

| Column | Missing | Share |
|---|---:|---:|
| player_id, name, last_name, current_club_id, last_season | 0 | 0% |
| date_of_birth | 49 | 0.10% |
| country_of_citizenship | 269 | 0.54% |
| position (stored as the text `Missing`) | 586 | 1.17% |
| sub_position | 586 | 1.17% |
| current_club_name | 2,986 | 5.95% |
| first_name | 3,164 | 6.31% |
| height_in_cm | 4,365 | 8.70% |
| foot | 5,893 | 11.75% |
| market_value_in_eur | 8,621 | 17.19% |

One `last_name` is "Na"; this is treated as a real surname, not a missing value.

### Missing values elsewhere

- `appearances`: no nulls in player_id, game_id, competition_id, date, goals, assists, minutes_played or cards.
- `clubs`: none in club_id, name, domestic_competition_id.
- `competitions`: none in competition_id, name, type; country_name is null in 12 of 65.

No nulls does not prove completeness: an unrecorded assist would look like 0.

### Other problems

- **Missing matches.** 15,532 of 88,958 games have no appearance rows. In season 2025, many leagues have none at all (for example BRA1, ARG1, MLS1, PL1, SA1).
- **Partial matches.** 11,514 of 73,426 games that have appearances have fewer than 22 rows.
- **Careers are cut off.** Appearances start in July 2012. These totals are not full careers.
- **Many players have no statistics.** 20,619 players have no appearance rows.
- **Broken links.** 2,986 players have a `current_club_id` not found in `clubs`. 2 appearance rows (1 player) have no matching player. 4 competition IDs in appearances (CGB, KLUB, POCP, UKRS; 14,200 rows) are not in `competitions`.
- **ID types differ** between tables: `game_id` and `club_id` are text in some and integers in others, as is `current_club_id`. The import must convert them.
- **Bad heights.** 13 values are 17 to 19 cm. The maximum is 210.
- **Goal totals.** In 10 games, player goals add up to more than the score.
- 3 appearance rows have 0 or fewer minutes (the minimum is 0).

## Players with at least 100 appearances

**6,564** players (all competitions in `appearances`, July 2012 to June 2026). All of them exist in `players`.

| Position | Players |
|---|---:|
| Defender | 2,299 |
| Midfield | 2,005 |
| Attack | 1,823 |
| Goalkeeper | 432 |
| Missing | 5 |

- Outfield players with a known position: 6,127.
- Without World Cup and Africa Cup of Nations rows: 6,555.
- With `last_season` 2025: 3,314. Earlier: 3,250.
- 3,959 were born before July 1994, so part of their career may predate the data.

## Decisions (4 December 2026)

- **Similarity:** club matches only, no goalkeepers, same position only, minimum 100 appearances.
- **Search:** "active only" is the default. Inactive players can be shown, with a label.
- **Minors:** players under 18 are excluded from the public Pro database for now.
- **Missing or impossible values:** show as "Unknown". Never guess.
- **Profile statistics:** club matches only for now, labelled "Club matches only".
- **Inactive:** `last_season` before 2025. Similar Players includes inactive players, with the label.
- **Unknown date of birth:** excluded.
- **Later step:** market values and transfers are not imported yet.

### What the decisions mean in this file

- National team competitions (`competitions.type = 'national_team_competition'`): AFAC, AFCN, COPA, EURO, FIWC. All other appearances are club matches, including the four IDs not listed in `competitions` (CGB, KLUB, POCP, UKRS; their games are between clubs).
- 305 players are under 18 on 4 December 2026. Another 49 have no date of birth, so their age cannot be confirmed.
- **6,116** players qualify for similarity: aged 18 or over, at least 100 club appearances, and position Defender (2,297), Midfield (2,003) or Attack (1,816).

## First import (4 December 2026)

| Table | Rows |
|---|---:|
| `competitions` | 64 |
| `clubs` | 796 |
| `players` | 49,795 |
| `games` | 73,301 |
| `appearances` | 1,890,175 |
| `player_stats` | 29,246 |

- Similarity-eligible: 6,116 (Defender 2,297, Midfield 2,003, Attack 1,816).
- Database size: 216 MB. Appearances take 184 MB, including 74 MB of indexes.
- Duration: 38.1 s the first time, 12.7 s the second (nothing written or deleted).
- Players left out: 354 (305 under 18, 49 with no date of birth).
- `games` holds only matches with an imported appearance: 14,915 other club games are left out.
- Unknown values among imported players: position 558, height 4,214, foot 5,720, current club 2,974. Minutes are unknown in 3 appearances.
- 20,549 imported players have no club appearances, so no statistics.

## Data investigation (5 December 2026)

Read-only queries on the same source file (SHA-256 above), the PostgreSQL database from the first import, and the API. It started from players 569961 and 175014: both show "Active" with an Unknown club.

**Result: gaps in the source, not an import bug.** For all 49,795 imported players, the number of club appearances, goals, assists, first date and last date match the source (0 mismatches). Current club matches the importer's rule (0 mismatches). Minutes and cards were not compared.

### What "Active" really means

The app calls a player active when `last_season` is 2025 or later. It does not look at matches or at the current club. How the source sets `last_season` was not checked.

### Counts

Adults on 5 December 2026. "Since 2024" means a recorded club appearance dated 1 January 2024 or later.

| Active players | Number |
|---|---:|
| All | 22,025 |
| No current club | 2,974 |
| No club appearance since 2024 | 12,194 |
| of which no club appearance at all | 11,139 |
| of which the last one is before 2024 | 1,055 |
| Both: no club and none since 2024 | 2,465 |
| Either | 12,703 |

### Missing clubs

- All 2,974 imported players without a club have a `current_club_id` in the source that is not in the source's `clubs` table (796 clubs). None is missing the ID. The importer then stores the club as Unknown.
- Some other tables name such clubs. ID 819 is Club Africain (`transfers`, `player_valuations`). ID 3342 is Espérance Tunis (`games`, `transfers`).
- Names in `player_valuations` are not safe for this: rows with ID 3342 also carry the names of other clubs.
- Not checked: how many of the missing clubs could be named from `games` or `transfers`.

### Missing appearances

- Of the 12,194 active players with no club appearance since 2024, 6,252 are in a starting lineup of a club match in that period (`game_lineups`). Their appearance rows are missing.
- Of 21,034 club games since 2024 that have lineups, 7,884 have no appearance rows and another 1,793 have fewer rows than starters.
- The source's `competitions` table lists no Tunisian competition.
- Lineups are not imported.

### The two players

| | 569961 | 175014 |
|---|---|---|
| Source club ID | 819, not in `clubs` | 3342, not in `clubs` |
| `last_season` | 2025 | 2025 |
| Club appearances | None | 36, from 6 February 2022 to 23 April 2023 |
| Lineups | None | Up to 20 June 2025 |
| Match events | None | Up to 20 June 2025 |

175014 started for Espérance Tunis on 17 and 20 June 2025 (competition `KLUB`) and has a goal event on 20 June. Neither game has an appearance row for this player.

# Differences from design/canvas-spec

The rule is zero differences. This is the complete list of exceptions. Add to it
every time, and only call something approved once the owner has said so.

## Approved by the owner

| # | Difference | Detail |
|---|---|---|
| 1 | No Pro database link anywhere | Includes the scout header. Pro pages stay as they are, unlinked, until the later cleanup branch (tag `archive/pro-database` first). |
| 2 | A header link is hidden until its feature works | Includes the bell. With no links, the link group is left out; the header keeps its drawn height (83px at 1280). Turn a link on in `frontend/src/app/layout/nav/header-view.ts`. |
| 3 | TalentEdit's player header on every player page | Replaces the other player headers, such as those on the features artboards. |
| 4 | "Concept, fictional data" is not on the real site | The design build still shows it, so it can be compared. |
| 5 | Barlow 500 where 600 was used before | Only the 400, 500 and 700 files are loaded. |
| 6 | Account menu under the name chip | Not drawn. Role, Confirm your email, Admin, Log out. |
| 7 | A very long first name is cut off with "…" | So it cannot stretch the header. |
| 8 | The footer shows only links whose pages exist | None of the drawn links has a page yet. No Instagram link until the owner gives the real address. |
| 9 | The real not-found page has no "Match-day states" strip | The strip in `features/Offside` shows every state side by side. On a real 404 it would say "Goal!" and "Red card." to anyone. The design build still draws it, so it is compared. |
| 10 | "Search talents" is hidden on the not-found page | Until searching works (step 11). |
| 11 | An error card, which no artboard draws | Same card, with a "Try again" button. |
| 12 | "Session ended" is a card on the Log in page | The artboard draws the card, not where it goes. It replaces the old line "You were signed out. Log in again to continue." |

## Approved wording

| # | Card | Drawn | Used instead | Why |
|---|---|---|---|---|
| 1 | Empty search | No one fits yet. Widen the age or the area, or save this as a radar. | No one fits yet. Widen the age or the area. | There is no radar. |
| 2 | Loading | Grabbing your profile from the dressing room. | Grabbing it from the dressing room. | Also shown for other people's profiles and the list. |
| 3 | Error | (not drawn) | Error / Injury break. / We could not load this page. Try again in a moment. | No artboard has an error state. |
| 4 | Verification | We are reviewing your coach endorsement. Usually under a day. | We are reviewing your account. | No endorsements, and no review time to promise. |
| 5 | Profile published | Your profile is live. Share your trial card to get the first views. | Your profile is live. Scouts can now find you. | There is no trial card. |
| 6 | Account banned | This account broke the rules on fake profiles and is off the pitch. | This account broke the rules and is off the pitch. | An account could be blocked for another reason. |

## Pre-launch list

Left as drawn for now. Look at each one again before launch.

| # | Item | Detail |
|---|---|---|
| 1 | Log in: low contrast on the coral panel | The chalk "XI" of the wordmark on coral is 2.3:1 (3:1 is the minimum for large text; logos are exempt from that rule). |

## Narrow screens (there is no mobile design)

Only to avoid sideways scrolling or a broken row:

- Header: wraps as the artboard's own flex row does. "Log in" and "Sign up" wrap together.
- Offside: below about 880px wide the 150px headline shrinks with the window, and the
  drawing moves under the text and shrinks to fit.
- `core/Home` has no narrow-screen stacking yet. It is only in the design build;
  its three and four column rows must stack before it goes on the real site.

## Noted, nothing changed

- FormGuide: the artboard content is 1460px high, its board 1260px.
- Talent twins: the artboard content is 1178px high, its board 1150px.

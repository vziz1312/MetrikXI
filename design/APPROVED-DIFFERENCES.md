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

## Editor and own profile (step 13)

Approved by the owner. "Editor" is `core/TalentEdit`; "own view" is `core/TalentProfile`
as the signed-in player sees it at `/open-talent/profile`. The design build still draws
both artboards as they are, so they are compared with 0 differences.

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| 1 | Editor | Only the Position step | Basics (name, city, country, about you), Skills, Highlights (three links) and Review (summary, public link, publish) are designed from the drawn card, boxes, chips and buttons. Review's rows are `core/Settings`' rows | The API needs these |
| 2 | Editor | Six steps, Signal fifth | Five steps ("2 of 5") until the Signal page exists | Step 15 |
| 3 | Editor | DM, AM | Shown as drawn, sent as CDM and CAM | The API's codes |
| 4 | Editor | Two CB and two CM spots | Both light up together | No side is stored |
| 5 | Editor | No LWB, RWB, LM, RM, CF | Not added. A saved one is named under the pitch and kept until another is tapped | |
| 6 | Editor | One second position | One. Extra saved ones are kept unless it is changed | The API holds three |
| 7 | Editor | RW, AM, ST for a left winger | A fixed list per main position (`SECOND` in `talent-labels.ts`), plus None | |
| 8 | Editor | "45% profile complete" | 10% each: name, city, country, position, strong foot, height, club, all five skills, a clip, about you | No such value in the API |
| 9 | Editor | No country box | A country list, copied from `countries.py` and checked by a test | Needed to publish |
| 10 | Own view | "Talent · coach endorsed" | "Talent · self-reported" | No endorsements |
| 11 | Own view | First name, coral surname and full stop | Last word in coral; no second full stop | One name field |
| 12 | Own view | Request contact, Save to Shadow XI | "Edit profile" | Neither exists |
| 13 | Own view | Four clip tiles | Up to three, each opening its site in a new tab. Only https links on the sites the API allows | No thumbnails |
| 14 | Own view | "2 of 5 confirmed by coach" | "Self-rated" | |
| 15 | Own view | Form guide, Coach's word | Left out | No data |
| 16 | Own view | Every value filled | An empty skill says "Unknown"; an empty height or club has no chip | Never 0 |
| 17 | Own view | No bio, country or second position | Left out, as drawn | |
| 18 | Own view | No draft state | "Draft: only you can see this", where "Open to trials" sits | |
| 19 | Own view | Visitor header | The player header | Difference 3 above |
| 20 | Editor, Review | `core/Settings`: "Anyone with your link can see your profile." | "Once published, anyone with your link can see your profile. Turned off, only signed-in scouts and MetrikXI admins can." | True for a draft and with the link off |
| 21 | Player header | "My profile" | Opens the profile view. Highlighted on the editor, as drawn, and on its undrawn steps | |
| 22 | Editor, Review, once published | (undrawn) | The line under "You are live." follows the public link. On: "Your profile is public." Off: "Only signed-in scouts and MetrikXI admins can see your profile." | It must be true |
| 23 | Editor | A tick on Basics | A tick means the step is saved and valid; optional values may be empty. "Profile complete" still counts skills only when all five are filled | |
| 24 | Editor, Review | (undrawn) | Rows for height, current club and about you too, each with "Change" | |
| 25 | Editor, first step | (undrawn) | "Back" opens My profile, or "No profile yet." if nothing was saved | |

## Waiting for the owner's approval (step 13)

Added while building. Not approved yet.

| # | Where | What |
|---|---|---|
| 1 | Editor, undrawn steps | Headlines: "Who are you?", "Rate your game.", "Show your best.", "Ready to go live?", and "You are live." once published, each with one line under it |
| 2 | Editor | Errors in the brand's error colour on a chalk box under the field; "Send the link again"; the lines about a saved position the pitch does not draw |
| 3 | Editor, Review | The "Goal!" card from `features/Offside` appears above the steps after publishing |
| 4 | Own view | "No profile yet." with "Build your profile"; a "No clips yet" tile |
| 5 | Own view | The country is shown in the place chip only when there is no city |
| 6 | Own view, header | "My profile" is highlighted. The artboard highlights "Talents", which a player's header does not have |
| 7 | Editor, ticks | Skills and Highlights need at least one saved value for a tick |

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
- Editor and own view, below 600px: smaller headlines, the step list takes the full
  width and the card has less padding. Below 420px the pitch spots are 44px, so that
  they do not overlap.
- `core/Home` has no narrow-screen stacking yet. It is only in the design build;
  its three and four column rows must stack before it goes on the real site.

## Noted, nothing changed

- FormGuide: the artboard content is 1460px high, its board 1260px.
- Talent twins: the artboard content is 1178px high, its board 1150px.

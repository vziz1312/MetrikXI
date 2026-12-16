# Differences from design/canvas-spec

The rule is zero differences. This is the complete list of exceptions. Add to it
every time, and only call something approved once the owner has said so.

## Approved by the owner

| # | Difference | Detail |
|---|---|---|
| 1 | No Pro database link anywhere | Includes the scout header. The Pro database and its pages were removed; they are archived under the tag `archive/pro-database`. |
| 2 | A header link is hidden until its feature works | Includes the bell. With no links, the link group is left out; the header keeps its drawn height (83px at 1280). Turn a link on in `frontend/src/app/layout/nav/header-view.ts`. |
| 3 | TalentEdit's player header on every player page | Replaces the other player headers, such as those on the features artboards. |
| 4 | "Concept, fictional data" is not on the real site | The design build still shows it, so it can be compared. |
| 5 | Barlow 500 where 600 was used before | Only the 400, 500 and 700 files are loaded. |
| 6 | Account menu under the name chip | Not drawn. Role, Confirm your email, Account (players and scouts), Admin, Log out. |
| 7 | A very long first name is cut off with "…" | So it cannot stretch the header. |
| 8 | The footer shows only links whose pages exist | "How it works", "Rules" and "Privacy notice" (changed on 16 December 2026, see "Privacy notice (PR 4)", rows 4). No Contact page yet, and no Instagram link until the owner gives the real address. |
| 9 | The real not-found page has no "Match-day states" strip | The strip in `features/Offside` shows every state side by side. On a real 404 it would say "Goal!" and "Red card." to anyone. The design build still draws it, so it is compared. |
| 10 | "Search talents" on the not-found page is for scouts and admins only | A visitor would only reach Log in, and a player has no list. |
| 11 | An error card, which no artboard draws | Same card, with a "Try again" button. |
| 12 | "Session ended" is a card on the Log in page | The artboard draws the card, not where it goes. It replaces the old line "You were signed out. Log in again to continue." |
| 13 | Desktop scale: 75% from 1440px wide | At 1440px and wider the page is scaled to 75% by CSS `zoom` (`--mx-zoom` in `frontend/src/styles/_tokens.scss`, rules in `_base.scss` and `app.scss`), so 100% browser zoom looks like 75% did. Below 1440px it is drawn as the artboard, so `design:check` at 1280 stays at 0 differences. A single step, no ramp. `100vh` and `100dvh` are divided by the same variable. Text under 14px on desktop is accepted (pre-launch 25). |

## Editor and own profile (step 13)

Approved by the owner. "Editor" is `core/TalentEdit`; "own view" is `core/TalentProfile`
as the signed-in player sees it at `/open-talent/profile`. The design build still draws
both artboards as they are, so they are compared with 0 differences.

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| 1 | Editor | Only the Position step | Basics (name, city, country, about you), Skills, Highlights (three links) and Review (summary, public link, publish) are designed from the drawn card, boxes, chips and buttons. Review's rows are `core/Settings`' rows | The API needs these |
| 2 | Editor | Six steps, Signal fifth | As drawn since step 15 (resolved) | |
| 3 | Editor | DM, AM | Shown as drawn, sent as CDM and CAM | The API's codes |
| 4 | Editor | Two CB and two CM spots | Both light up together | No side is stored |
| 5 | Editor | No LWB, RWB, LM, RM, CF | Not added. A saved one is named under the pitch and kept until another is tapped | |
| 6 | Editor | One second position | One. Extra saved ones are kept unless it is changed | The API holds three |
| 7 | Editor | RW, AM, ST for a left winger | A fixed list per main position (`SECOND` in `talent-labels.ts`), plus None | |
| 8 | Editor | "45% profile complete" | 10% each: name, city, country, position, strong foot, height, club, all five skills, a clip, about you | No such value in the API |
| 9 | Editor | No country box | A country list, copied from `countries.py` and checked by a test | Needed to publish |
| 10 | Own view | "Talent · coach endorsed" | "Talent · self-reported" | No endorsements |
| 11 | Own view | First name, coral surname and full stop | Last word in coral; no second full stop | One name field |
| 12 | Own view | Request contact, Save to Shadow XI | "Edit profile" | Nobody contacts or saves themselves |
| 13 | Own view | Four clip tiles | Up to three, each opening its site in a new tab. Only https links on the sites the API allows | No thumbnails |
| 14 | Own view | "2 of 5 confirmed by coach" | "Self-rated" | |
| 15 | Own view | Form guide, Coach's word | Left out | No data |
| 16 | Own view | Every value filled | An empty skill says "Unknown"; an empty height or club has no chip | Never 0 |
| 17 | Own view | No bio, country or second position | An "About" card with them (steps 11 and 12, difference 14) | |
| 18 | Own view | No draft state | "Draft: only you can see this", where "Open to trials" sits | |
| 19 | Own view | Visitor header | The player header | Difference 3 above |
| 20 | Editor, Review | `core/Settings`: "Anyone with your link can see your profile." | "Once published, anyone with your link can see your profile. Turned off, only signed-in scouts and MetrikXI admins can." | True for a draft and with the link off |
| 21 | Player header | "My profile" | Opens the profile view. Highlighted on the editor, as drawn, and on its undrawn steps | |
| 22 | Editor, Review, once published | (undrawn) | The line under "You are live." follows the public link. On: "Your profile is public." Off: "Only signed-in scouts and MetrikXI admins can see your profile." | It must be true |
| 23 | Editor | A tick on Basics | A tick means the step is saved and valid; optional values may be empty. "Profile complete" still counts skills only when all five are filled | |
| 24 | Editor, Review | (undrawn) | Rows for height, current club and about you too, each with "Change" | |
| 25 | Editor, first step | (undrawn) | "Back" opens My profile, or "No profile yet." if nothing was saved | |
| 26 | Editor, undrawn steps | (undrawn) | Headlines: "Who are you?", "Rate your game.", "Show your best.", "Ready to go live?", and "You are live." once published, each with one line under it | |
| 27 | Editor | (undrawn) | Errors in the brand's error colour on a chalk box under the field; "Ask for a new link" (B2); the lines about a saved position the pitch does not draw | |
| 28 | Editor, Review | (undrawn) | The "Goal!" card from `features/Offside` appears above the steps after publishing | |
| 29 | Own view | (undrawn) | "No profile yet." with "Build your profile"; a "No clips yet" tile | |
| 30 | Own view | (undrawn) | The country is shown in the place chip only when there is no city | |
| 31 | Own view, header | "Talents" highlighted | "My profile" is highlighted | A player's header does not have "Talents" |
| 32 | Editor, ticks | (undrawn) | Skills and Highlights need at least one saved value for a tick | |

## Your signal (step 15)

Approved by the owner. "Signal" is `features/Signal` at `/open-talent/profile/signal`.
The design check draws all three of its states.

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| 1 | Signal | Three choices, one picked | Stored as `status` (migration 003). `open_to_trials` follows it | The API only had yes or no |
| 2 | Signal | "Open to clubs abroad" | Counts as open to trials: in the filter, with the "Trials" chip | |
| 3 | Signal | "Open to trials" picked | Nothing picked and no badge until the player chooses | No one is opted in by default |
| 4 | Signal, third card | Keep my profile visible, but no requests for now. | Keep my profile visible, but no new requests for now. | "New", because older requests stay and can still be answered |
| 5 | Signal, first card and lead | "Invite me to a trial or a training session." / "…so the right ones reach out at the right time." | "I want a trial or a training session." / "Tell scouts where you stand. You can change it any day." | A signal invites no one, and no one is promised to reach out |
| 6 | Signal, second card | "outside Tunisia too" | The player's country, with "the" where English needs it, or "your country". The "Anywhere in" chip too | Players are from anywhere |
| 7 | Signal, places | Sfax, Anywhere in Tunisia, North Africa, Europe, Gulf | From the profile. A chip with no value is hidden, and the region chip when it is already Europe or Gulf | |
| 8 | Signal, "Available from" | A text box | An English month and year. Empty means not set | The API takes a month |
| 9 | Signal | (undrawn) | A passed month opens as an empty box with a line saying so, and others never see it | The API would refuse every save |
| 10 | Signal, "Current club" | On this page | Saved to the profile, not the signal | One club field |
| 11 | Signal | No buttons | "Back" and "Next: review", which save | Like the other steps |
| 12 | Editor, Signal step | Listed as step 5 | Opens the Signal page, which has no step list or counter, as drawn | |
| 13 | Profile and own view | "Open to trials" badge | The chosen card's title; no badge until chosen | |
| 14 | Profile and own view | (undrawn) | "Can play in" and "Available from" in About, not for "Not right now" | Players would fill in what no one sees |
| 15 | Editor, Review | (undrawn) | A "Signal" row with "Change", like the other rows | |
| 16 | Signal | (undrawn) | "Enter a month like January 2027." and "<month> has passed. Choose a new month or leave it empty." | |
| 17 | Profile and own view | (undrawn) | "Not right now" has a periwinkle badge, as on the Signal page | |
| 18 | API | (undrawn) | For "Not right now" and a passed month, others are not sent the hidden values at all | |

The list keeps the drawn "Trials" chip only. "Abroad" stays out of the filters.

## Pick your side (steps 8 and 14)

Approved by the owner. "Quiz" is `features/Quiz` at `/open-talent/profile/quiz`. The
design check draws it with each of the four cards picked, progress row and "Next
question" included.

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| 1 | Quiz | "QUESTION 2 OF 5" and five bars | Left out. One question: "Where do you feel alive?" | The other four are not drawn |
| 2 | Quiz | "Next question" | "Save answer" | There is no next question |
| 3 | Quiz | "On the wing" picked | Nothing picked, and "Save answer" is off until a card is tapped | No answer is chosen for anyone |
| 4 | Quiz, lead | …place you on the pitch and fill in your profile for you. | …place you on the pitch and help you fill in your position. | Only the position is filled, and only after a tap |
| 5 | Quiz, after saving | (undrawn) | The answer, positions to tap, "Change answer" and "Not now". The profile changes only on a tap | A result is needed; there is no score or type |
| 6 | Editor, Position step | (nothing) | "Not sure? Pick your side", under the pitch. It saves the step first | No artboard links to the quiz |
| 7 | Quiz, buttons | "Back", "Skip quiz" (no destinations) | "Back" opens My profile. "Skip quiz" opens the editor's Position step and saves nothing | |
| 8 | Quiz header | Visitor-style links | The player header | Difference 3 above |

The answer is private: only the player is ever sent it.

### Words and choices made while building

Approved by the owner.

| # | Where | What |
|---|---|---|
| 1 | Rules, rule 01 | "Not your quiz answer, which only you see." The card is titled "What scouts see", so the approved words needed "Not" in front to stay true |
| 2 | Quiz, after saving | Headline "You picked on the wing." (or the other three), "Tap the position you play. Nothing changes on your profile until you do.", and "Positions to choose from" |
| 3 | Quiz, after saving | "Your profile says: Striker." when a position is saved, and "Your profile is public, so a new position shows at once." when published |
| 4 | Quiz, suggestions | In the box: ST. On the wing: LW, RW. In the middle: CM, DM, AM. At the back: CB, LB, RB. No card for a goalkeeper |
| 5 | Quiz, after saving | A tapped position, and "Not now", open the editor's Position step |
| 6 | Quiz | There is no button to remove a saved answer; it can be changed. The API can remove it |

## Public pages (step 10b)

Approved by the owner. `core/Home` is `/`, `core/HowItWorks` is `/how-it-works` and
`core/Rules` is `/rules`. The design build draws the real pages with the hidden pieces
switched on (`drawn`), so everything is still compared with 0 differences. Changed
sentences are in "Public pages wording" below.

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| 1 | Home | "More than a profile", its four cards and "See every feature" | Hidden. Each card returns when its feature works | None exists |
| 2 | Home | "New scout request" card | Hidden | Built before contact requests. They work now; showing the card is the owner's decision |
| 3 | Home, player card | "Coach endorsed" | Left out | No endorsements |
| 4 | Home, player card | No label | "Example card · invented player" above it, in the page's small label style | The player is invented |
| 5 | Home buttons | Buttons and links that go nowhere | Talent buttons open `/register?role=player`, scout buttons `/register?role=scout` | |
| 6 | Home, signed in | (undrawn) | A player sees one "My profile" button; a scout or admin none. "Pick your side." is left out for all three. Nothing is drawn until the API says who it is | Sign up would send them back to Home |
| 7 | Rules | "Something wrong?" and "Report a problem" | Shown since step 7 (resolved). The button opens a ready-made email; the line is reworded (R7) | See "Reports (step 7)" |
| 8 | Header, visitor | How it works, Talents, Rules | As drawn since step 11. "Talents" opens the public explainer at `/talents` (changed on 16 December 2026, see "Talents explainer", TX4) | |
| 9 | Sign up (no artboard yet) | "Search pros, discover new talent and build your shadow XI." | "Discover new talent." | No Pro. There was no Shadow XI then |
| 10 | Older footer | "About this data" under every older page | No link: only the MetrikXI name. The About this data page was removed with the Pro database | Difference 1 above |
| 11 | Home, player card | The play picture is named "Amine Trabelsi clip" for screen readers | No name | There is no clip |

## Talents list and profile (steps 11 and 12)

Approved by the owner. `core/Discover` is `/open-talent`; "profile" is `core/TalentProfile`
at `/open-talent/:id`. The design build still draws both artboards as they are.

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| 1 | Discover | "37 talents fit" | "Talents that fit" | The API gives no total |
| 2 | Discover | Best fit, Newest, Most viewed | "Newest" only | The one order the API has |
| 3 | Discover | Match scores; coral border and avatar on the first card | Left out | No score |
| 4 | Discover | "Search", "Fast left winger" | "Search by name" | Only names are searched |
| 5 | Discover | Seven positions, two chosen | Ten (RB, DM, AM added), one at a time | The API takes one main position |
| 6 | Discover | Ages 16 to 19 | Empty; a message outside 18 to 60 | Adults only |
| 7 | Discover | "City or region", "Sfax + 80 km" | "City", a country list and "Whole region" | No distance search |
| 8 | Discover | Coach endorsed, Form logged, Abroad | Left out | Not in the API |
| 9 | Discover | "Open to trials" filter | As drawn since step 15 (resolved) | |
| 10 | Discover | "Save as radar" | Left out | No radar |
| 11 | Discover cards | A clip picture; "Coach" chip | The picture, or "No clip yet"; "Trials" only | The list has no clip links |
| 12 | Discover | No paging; no "self-reported" | Previous and Next; "Discover · self-reported" | |
| 13 | Profile | Coach, contact, Shadow XI, form guide; four clips | As on the own view (step 13, differences 10 to 16); contact and Shadow XI have since been added (Contact requests 11) | Coach and form guide do not exist |
| 14 | Profile and own view | No About | An "About" card: country, other positions and the player's words, as plain text with their line breaks | Scouts would never see them |
| 15 | Header | Scout "Discover", visitor "Talents" | Shown, and highlighted on a profile. A visitor's "Talents" opens `/talents` (TX4) and is highlighted there and on a profile; a scout's "Discover" opens `/open-talent`. No admin link, as drawn | |
| 16 | Header, visitor on a profile | "Log in" | Comes back to that profile after logging in. Only a path of this site | A scout may be sent a profile whose public link is off |
| 17 | Discover | The "to" age box runs out of the filter column, under the cards | It fits inside, at the drawn column width | The drawn box is covered by the cards |

### A scout whose email is not confirmed

Approved by the owner: a scout must confirm their email, and since the scout
verification step also be verified by MetrikXI, before searching or opening a profile
whose public link is off (`can_discover` in `backend/app/talents/access.py`). Admins are
not asked. A profile whose public link is on stays open to everyone.

No artboard draws this. In place of the list, or of "Offside." on a profile address, the
scout sees: "Email not confirmed" / "Confirm your email." / "Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Searching also needs MetrikXI to verify you." with "Ask for a new link" (rows B1 and B2, below).

The title is not "VAR check.": that would suggest a process we do not promise.

### A scout MetrikXI has not verified yet

Approved by the owner. The email is confirmed, but `scout_verified_at` is empty. The
owner verifies a scout by hand, on this computer, with `python -m app.cli verify_scout`
(see `backend/README.md`). The card (`frontend/src/app/talent/scout-verify`) takes the
place of the list on Discover, and of "Offside." on every profile address for which the
API says 404 (hidden, missing, unpublished). It is one and the same card for all of them,
so it tells nothing about which profiles exist. If the email is also unconfirmed, the
email card comes first.

| # | Where | Drawn (core/ScoutVerify) | Built | Why |
|---|---|---|---|---|
| S1 | Headline | VAR check. | Waiting for verification. | "VAR check" suggests a process and a promise |
| S2 | Lead | Every scout is checked before talents can see a request from them. It usually takes under a day. | MetrikXI checks each scout by hand before they can search players and open their profiles. There is no set time for it. | No requests exist yet, and no time is promised |
| S3 | Eyebrow | Scout account · 2 of 3 | Scout account | The steps are not "2 of 3" any more |
| S4 | Form | Role chips, club, title, official email, proof link, "What do you scout for?", "Submit for VAR check" | Left out. Instead "Ask to be verified": an email link with a ready-made message (name, club, academy or agency, role, a public page that shows it) | Nothing receives a form. An email is the simplest honest way |
| S5 | Status | Account created / Role and club (In progress) / Review by MetrikXI (Under a day) | Account created (Done) / Email confirmed (Done) / Review by MetrikXI (Waiting) | The club is not asked at sign-up. No time is promised |
| S6 | Header | Dashboard, Shadow XI, Briefs, Messages, bell, "Concept, fictional data" | The real header. A verified scout's has Shadow XI; this card is for one who is not | The other pages do not exist |
| S7 | Button | (none) | "Check again" asks the API whether the scout is verified now | So a verified scout does not have to reload |
| S8 | Link | (none) | "Email MetrikXI" opens a ready-made email to `VERIFICATION_ADDRESS` in `frontend/src/app/site-config.ts`. The owner has set it, so the card says "Email us your name, the club, academy or agency you work for, your role there and a public page that shows it. Write from the address you signed up with." above the link. Were it empty, the card would say "Requests for verification are not open yet." and show no link | The address is the owner's to choose |
| S9 | Route | /scout/verify | None: the card appears in place | Decided by the owner |

### Small choices made while building

Approved by the owner.

| # | Where | What |
|---|---|---|
| 1 | Unconfirmed email card | A second button, "I’ve confirmed it", and "Your email is not confirmed yet." |
| 2 | Unconfirmed email, profile | The card replaces every "not found" for that scout, so it says nothing about the profile |
| 3 | Discover | Loading, empty and error cards sit where the results go, so the filters stay |
| 4 | Discover | "Whole region" appears once a country is chosen; "Any country" is the empty choice; "Page 1" between Previous and Next |
| 5 | Discover | A filter change replaces the address; each page is its own step back |

## Talents explainer

Approved by the owner on 16 December 2026. `pages/talents` is `/talents`, the page behind a visitor's "Talents" link. No
artboard draws it. It is built from the look of `core/LogIn` (a card on the page, pill buttons) and `core/Rules` (the headline and
its coral last word), so there is nothing to compare it with: the design check does not draw it.

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| TX1 | `/talents` | (no artboard) | One `card` (`#111A4C`, radius 22px, padding 44px, at most 760px wide). Headline in Big Shoulders Display 900, 80px, line height 92px, "scouts." in coral. Lines in Barlow 19px, periwinkle. Buttons: 48px high, pill, "Join as a talent" coral, the other two outlined periwinkle. Values are the canvas tokens only | A visitor's "Talents" led to a login wall with no explanation |
| TX2 | `/talents`, words | (no artboard) | Headline: "Talent search is for scouts." Lines: "Players publish their profile on MetrikXI." "Scouts who are logged in and verified can search them." "Want to be found? Join as a talent." "Are you a scout? Create your account. MetrikXI checks each scout by hand before you can search." Buttons: "Join as a talent", "I’m a scout", "Log in" | "Checked by hand" is the wording of Rules (rule 03) and How it works. "Search", not "profiles": anyone with a profile's public link can still open it |
| TX3 | `/talents`, links | (no artboard) | "Join as a talent" opens `/register?role=player`, "I’m a scout" `/register?role=scout`, "Log in" `/login` | The same addresses Home uses |
| TX4 | Header, visitor | "Talents" opens the login wall; a scout's "Discover" and a visitor's "Talents" share `/open-talent` | A visitor's "Talents" opens `/talents` and is highlighted there and on a public profile (as in Talents list, 15). A scout's "Discover" still opens `/open-talent` | |
| TX5 | `/talents`, signed in | (no artboard) | A scout or an admin who opens it goes to `/open-talent` (Discover). A player goes to `/open-talent/profile` (My profile). Only a visitor stays. Like Log in, the page opens for a visitor after 1.5 seconds if the API has not answered, and a later answer is not acted on | A signed-in person has no use for it. A slow API must not hold a public page |
| TX6 | `/talents`, narrow screens | (no phone design) | Below 600px a 56px headline, 24px padding and the three buttons one across (same as Log in, B5). The card fills the width down to 320px | No sideways scrolling |
| TX7 | `/talents`, not visible | (nothing) | Search engines are asked not to list it (`noindex`). No footer, as on Log in | Owner's decision |
| TX8 | `/talents`, data | (nothing) | Text only. It never calls the profiles API and shows no profile, number or picture, real or invented. A test checks that no request is made | Nothing here may look like a profile |

## Reports (step 7)

Approved by the owner. No artboard draws a way to report a profile, a report form or
a list of reasons. The design check still compares `core/TalentProfile` and
`core/Rules` with 0 differences.

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| 1 | Profile, other people's | No report link | "Report profile", underlined, below About. It opens the form in place | There must be a way to report |
| 2 | Report form | (undrawn) | One box, "What is wrong?", up to 300 characters, and "The player is not told who reported." | The design draws no reasons |
| 3 | After sending | (undrawn) | "Report sent. MetrikXI will review this profile." | |
| 4 | Report, signed out or unconfirmed email | (undrawn) | Log in and back, or the confirm-email card | Only a confirmed email may report |
| 5 | Rules, "Report a problem" | A button that leads nowhere | Opens an email to `REPORT_ADDRESS` in `frontend/src/app/site-config.ts` | Scouts, and anything but a profile, have no form |
| 6 | Admin | `core/Admin`, the moderation desk, its queue and Approve, Ask more, Red card | Not built; its header links stay hidden. The owner uses `app.cli` (see `backend/README.md`) | No web admin in this step |
| 7 | Report form | (undrawn) | The heading "Report this profile" and the buttons "Send report" and "Cancel" | |
| 8 | Confirm-email card, from Report profile | (undrawn) | "Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Once your email is confirmed, you can report a profile." | The scout line speaks of searching |
| 9 | Report form errors | (undrawn) | "Say what is wrong." and "This profile is no longer available." | |
| 10 | Report email | (undrawn) | Subject "Report a problem"; it asks what is wrong, where it was seen, and whether the person is under 18 | An under-18 report must be handled first |

## Approved wording

Approved by the owner.

| # | Card | Drawn | Used instead | Why |
|---|---|---|---|---|
| 1 | Empty search | No one fits yet. Widen the age or the area, or save this as a radar. | No one fits yet. Widen the age or the area. | There is no radar. |
| 2 | Loading | Grabbing your profile from the dressing room. | Grabbing it from the dressing room. | Also shown for other people's profiles and the list. |
| 3 | Error | (not drawn) | Error / Injury break. / We could not load this page. Try again in a moment. | No artboard has an error state. |
| 4 | Verification | We are reviewing your coach endorsement. Usually under a day. | We are reviewing your account. | No endorsements, and no review time to promise. |
| 5 | Profile published | Your profile is live. Share your trial card to get the first views. | Your profile is live. Scouts can now find you. | There is no trial card. |
| 6 | Account banned | This account broke the rules on fake profiles and is off the pitch. | This account broke the rules and is off the pitch. | An account could be blocked for another reason. |
| 7 | Scout, email not confirmed | (not drawn) | Email not confirmed / Confirm your email. / Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Searching also needs MetrikXI to verify you. | A confirmed email is no longer enough. Email is off, so no link was sent (W1 to W4). |
| 8 | About this data (no artboard) | (not drawn) | No longer used: the page was removed with the Pro database. | Kept so the numbers below do not change. |
| 9 | Scout not yet verified (core/ScoutVerify) | See "A scout MetrikXI has not verified yet", S1 to S9 | Waiting for verification. / MetrikXI checks each scout by hand before they can search players and open their profiles. There is no set time for it. | No promise about time. |

### Public pages wording

The exact sentences the design check uses are in "What the design check applies", below.

H1, W2, W11 and R4 were changed, and approved by the owner, on 13 December 2026: one sentence for the
age rule everywhere, and Rules 04 says how the age is given and what happens to an under-18 account.
R8 was added, approved by the owner, on 13 December 2026.

| # | Where | Drawn | Used instead |
|---|---|---|---|
| H1 | Home, lead | Post your profile, your skills and your best clips. Verified scouts search, find and reach out. Free for every player, at every level. | Post your profile, your skills and links to your best clips. Free for every player, at every level. You must be 18 or over to use MetrikXI. |
| H2 | Home, step 1 | Position, foot, skills and highlight links in ten minutes. | Position, foot, skills and highlight links, all in one place. |
| H4 | Home, step 3 | Accept a request, chat safely, book your trial. | Accept a request, then choose what to share. (P33, since contact requests) |
| H6 | Footer | Scout the pros. Or get scouted. | Scout talent. Or get scouted. |
| W1 | How it works, lead | Two sides, one pitch. Talents show what they can do; verified scouts find them. | As drawn, since scout verification exists. |
| W2 | Talents, step 1 | Sign up as a talent. Under 18? A parent says yes first. | Sign up as a talent. You must be 18 or over to use MetrikXI. |
| W3 | Talents, step 3 | Set your signal and share your trial card. | Set your signal, confirm your email, then publish. |
| W4 | Talents, step 4 | Accept or decline. Chat stays inside MetrikXI. | Accept or decline. Share a contact only if you choose to. (P31, since contact requests) |
| W5 | Scouts, step 1 | Get verified / Tell us your club or academy. VAR check takes under a day. | Sign up / Create a scout account. MetrikXI checks each scout by hand before they can search. |
| W7 | Scouts, step 3 | Drop talents into your Shadow XI. | Drop talents into your Shadow XI. Your list is private. (The drawn sentence, then one more, approved on 14 December 2026 with Shadow XI step 10b) |
| W8 | Scouts, step 4 | Send a request with a clear reason, like a trial invite. | As drawn (P32, since contact requests) |
| W9 | Is it free? | Yes, for every talent. No fees to post, share or receive requests. | Yes, for every talent. No fees to build or publish your profile. |
| W10 | Who can see my profile? | Verified scouts, and anyone with your link if you share it. You choose what is visible. | Nobody until you publish. Then verified scouts, MetrikXI admins and anyone with your link. You can turn the link off. |
| W11 | I'm under 18 | Yes. A parent or guardian approves your account and is copied on every scout request. | No. You must be 18 or over to use MetrikXI. |
| W12 | How are scouts checked? | Every scout goes through a VAR check: club or academy, role and an official contact. | MetrikXI checks each scout by hand: the club, academy or agency they say they work for. Until then they cannot search. |
| R1 | Rule 01 | Name, position, foot, age, city, skills, clips and your signal. Nothing else. | Your name, age, city, country, positions, foot, height, club, skills, clips, signal and what you write about yourself. Not your quiz answer, which only you see. |
| R2 | Rule 02 | Your phone number, email and exact address. Contact happens inside MetrikXI. | Your email and date of birth. A scout sees contact details only if you share them after accepting their request. (P30, since contact requests) |
| R3 | Rule 03 | Scouts are checked / Every scout passes a VAR check: club or academy, role and official contact. | Scouts are checked by hand / MetrikXI checks each scout before they can search. A check is not a guarantee: be careful with anyone who contacts you. |
| R4 | Rule 04 | A guardian approves the account and is copied on every request. | You must be 18 or over to use MetrikXI. You give your date of birth when you sign up, and we do not check it against an ID. If we find out that an account belongs to someone under 18, we remove it. Backup copies made earlier may still hold its data. If you think someone here is under 18, use “Report a problem” below. |
| R5 | Rule 05 | No scout may ask you for money. Report it and they get a red card. | No scout may ask you for money. If one does, do not pay, and report it. |
| R6 | Rule 06 | Fake profiles, harassment or money requests mean a permanent ban. | Fake profiles, harassment or money requests are not allowed and can get an account closed. |
| R7 | "Something wrong?" | Report a profile or a message. We review every report within 24 hours. | Report a profile or a problem. |
| R8 | Rules, the six cards | Cards in a row stretch to the tallest | Each card keeps its own height (`align-items:start`), so a long rule does not leave its neighbours mostly empty |

## Talent twins (steps 16 and 17)

Approved by the owner. "Twins" is `features/Main-TalentTwins` at `/open-talent/:id/twins`.

**Save.** The artboard draws "Save" on every twin. It was left out until there was a
place to see what was saved. Approved by the owner on 14 December 2026: it returned with
Shadow XI step 9 (see "Shadow XI", D17, D19 and D20). It saves to the Shadow XI;
the table `talents.saved_twins` stays, unused.

**% similar** is 100 minus twice the average gap between the skills both players have
rated (3 at least), rounded down. A twin is above 80% similar, in the same position
group; goalkeepers have none (`backend/app/talents/twin_rules.py`).

The design build draws the artboard with its mock data (invented people, some under 18),
its "Save" buttons (with nothing behind them) and without the sentence of difference 6, so it is compared with
0 differences, the sentences under "Approved wording" aside. The real page never has an
under-18 profile.

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| 1 | Eyebrow | Scout view · built on the Orbit similarity model | Scout view · self-rated skills | The Orbit model was removed |
| 2 | Lead | Like one player? Find the ones who play like him. We compare skills, position, foot and form across every talent profile on MetrikXI. | Like one player? Find others with close ratings. We compare self-rated skills between players in the same position group. | No form data, and nothing measures how anyone plays |
| 3 | Left card | You liked | Compared with | There is no "like" |
| 4 | Right card | His talent twins | Their talent twins | No gender is stored |
| 5 | Player chips | Open to trials, Coach endorsed, 2 clips | The signal's title (none until chosen) and the number of clips | No endorsements |
| 6 | Right card, bottom | (nothing) | "% similar shows how close two players' self-rated skills are." | So the number means what it says |
| 7 | Twin tags | Includes "Crossing" | Up to two of the five skills (5 points apart or less), then the foot if it is the same | Crossing is not a skill |
| 8 | Twin, fewer than five skills compared | (undrawn) | "Compared on 4 of 5 skills" | An unknown skill is left out, never 0 |
| 9 | Every twin | View profile, Save | As drawn; "Save" turns into "Saved" (Shadow XI, D20). Over the list, once, the sentence of D17 when it is full | It saves to the Shadow XI |
| 10 | Filter chips | Plain labels, "Any region" filled | Buttons, filled when on. "Any region" stays filled and turns into "Same region". The choice is kept in the address | |
| 11 | Summary card | 4 twins, 94% ring | Every twin counted; the ring is the closest one's score. "1 twin"; an empty ring for "0 twins"; no card for a goalkeeper or too few skills | |
| 12 | Twin list | Four rows, no paging | The closest 12, then "Showing the 12 closest." | No paging is drawn |
| 13 | States | (undrawn) | "No twins yet. No one in this position group is above 80% similar.", "No twins with these filters. Turn one off to see more.", "Goalkeepers have no twins: the five skills say little about keeping.", "Twins need at least 3 rated skills. This player has not rated enough yet.", and the loading, error, not-found, confirm-email and verification cards | |
| 14 | Another player's profile (`core/TalentProfile`) | No way to the twins | A "Talent twins" button, for verified scouts and admins, never on a goalkeeper | No artboard links to Talent twins |
| 15 | Header | "Talents" highlighted | A scout's "Discover" is highlighted | As on a profile |
| 16 | Narrow screens | (no phone design) | Below 600px: a smaller headline, less padding in the cards, full-width cards | No sideways scrolling |

Approved by the owner after building: the exact sentences in rows 8, 12 and 13, the empty-ring summary in row 11 and the phone sizes in row 16.

`canvas.json` lists this board as `Main.dc.html`, so `design-diff.mjs` names it for this
screen.

## Delete your account

Approved by the owner. The artboard is `core/Settings`, card "Danger zone". The page is
`/account`, for players and scouts. `design:check` does not compare it: the card differs on
purpose (rows 2 and 4), and there is no design build of the page.

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| 1 | When it happens | "Delete removes everything for good after 14 days." | At once | Nothing in the app can run a deletion on a timer |
| 2 | Pause | "Pause hides your profile until you come back." and "Pause my profile" | Left out | Unpublishing the profile already does that |
| 3 | The page | A Settings page with four cards | `/account`, with the "Danger zone" card only, reached from the name menu | The other cards have no feature behind them |
| 4 | Card text | "Pause hides your profile until you come back. Delete removes everything for good after 14 days." | "Delete removes your account and profile for good, at once. This cannot be undone. Backup copies made earlier may still hold your data." | "Removes everything" would be untrue: see `backend/README.md` |
| 5 | After "Delete account" | (undrawn) | "Type your password to confirm", then "Delete my account" or "Cancel" | So a borrowed session cannot delete the account |
| 6 | Afterwards | (undrawn) | Signed out, "Your account was deleted.", and a confirmation email | |

Approved by the owner, the words of that email (`account_deleted_mail` in
`backend/app/services/mailer.py`). Subject: "Your MetrikXI account was deleted". Text: "The
MetrikXI account for this address was deleted. Backup copies made earlier may still hold your
data. If you did not do this, someone knew your password. If you use it anywhere else, change
it there."

Approved by the owner, the choices made while building the page:

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| 7 | Card heading | An `h2` under the page title "Settings." | The same look, as the page's `h1`. No page title | The card is all there is on the page |
| 8 | Card width | Half the page, beside "Notifications" | At most 596px, the same width, on the left. The full width on a phone | Alone it would stretch across the page |
| 9 | Name menu | (undrawn) | A link "Account", for players and scouts only | The way to the page |
| 10 | After deleting | (undrawn) | In the same card: "Your account was deleted." and "Go to the home page" | |
| 11 | Empty box | (undrawn) | "Type your password." | |
| 12 | Wrong password | (undrawn) | "Wrong password." under the box | The API's words |
| 13 | After 5 wrong tries | (undrawn) | "Too many wrong passwords. Try again in about 15 minutes." (the real time left) | |
| 14 | 409 | (undrawn) | "Something changed while we were deleting, so nothing was deleted. Reload the page and try again." | |
| 15 | Account made an admin meanwhile | (undrawn) | "This account cannot be deleted here." | |

## Log in and Sign up

Approved by the owner on 11 December 2026. Both pages are built, and the design check compares them. "Log in" is `core/LogIn` at
`/login`; "Sign up" is `core/SignUp` at `/register`. Header: differences 2 and 4 above
apply. The box stores which version of the privacy notice was accepted (SU10, pre-launch 11).

SU2, SU7 and SU9 were changed and SU10 added, approved by the owner, on 13 December 2026.
SU10 was changed again on 16 December 2026 (PR 5), as the owner decided (Q1 a): it names the Rules and the Privacy notice, each with its own link.

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| LI1 | Log in | "Keep me logged in" checkbox | Removed. "Forgot password?" stays on the right (`justify-content:flex-end`), in a row of the same 44px height (`min-height:44px`) | Owner's decision. A session already lasts up to 30 days, or 7 unused |
| LI2 | Log in, coral panel | Your profile, your requests and this week’s challenge are waiting. | Log in to pick up where you left off. | No requests or challenges exist |
| LI3 | Log in | Boxes filled in | Empty, no placeholders | The values are mock data |
| LI4 | Log in | `h2` "Log in", no `h1` | The same look, as the page's `h1` | A page needs one main heading |
| LI5 | Log in | (undrawn) | Under the heading: the "Session ended" card, "Your request was received. You can log in now. Email is not switched on yet, so no confirmation link was sent." (M8), "Password changed. Log in with your new password." | Existing behaviour |
| SU1 | Sign up | "Step 1 of 3" | Removed | There is no step 2 or 3 for adults |
| SU2 | Sign up | Under 18? We will ask a parent or guardian to approve your account on the next step. (Talent only) | On both sides: "You must be 18 or over to use MetrikXI." Hidden while the under-18 date error shows, which says the same sentence | Adults only, no guardian |
| SU3 | Sign up | No name box | A "Full name" box (a label and its `<input>`), first in the row of boxes, drawn like the others | The account cannot be created without a name |
| SU4 | Sign up | "Talent" picked | Nothing picked unless the link has `?role=` | No side is chosen for anyone |
| SU5 | Sign up | Privacy box ticked | Unticked (`checked` removed) and required | Consent that is ticked in advance is not consent |
| SU6 | Sign up | Boxes filled in | Empty. Only "DD/MM/YYYY" as the date's placeholder | The values are mock data |
| SU7 | Sign up | (undrawn) | Under Password: "At least 10 characters. Avoid common passwords." Under Date of birth: "Private. We use it to check you are 18 or over and to show a player’s age. Format: DD/MM/YYYY." | The rules should be known before a try |
| SU8 | Sign up, Talent card | Show your skills and get found. Free, always. | Show your skills and get found. Free. | No promise about the future |
| SU9 | Sign up, date errors | (undrawn) | Not typed as DD/MM/YYYY: "Write the date as DD/MM/YYYY, for example 14/03/2007." Impossible, future or too old: "Enter a valid date of birth." Under 18: "You must be 18 or over to use MetrikXI." Empty: "Enter your date of birth." | The format and the age are different mistakes |
| SU10 | Sign up, consent box | I agree to the Privacy and rules | I am 18 or over and I agree to the Rules and the Privacy notice. "Rules" links to `/rules` and "Privacy notice" to `/privacy`, each in a new tab. The words and both links are in one `<span>`, so they flow as one sentence. The request sends `consent_version`, the notice's version (`PRIVACY_VERSION`) | The person says their age when they agree, and the version they accepted is stored. "Privacy and rules" no longer exists: the two have their own pages |
| SU11 | Sign up | (undrawn) | An alert above the button: "The privacy notice has changed since this page opened. Reload the page, then try again." It exists only when the API answers 422 for an unknown notice version (`consent_version`). Nothing typed is lost and no box is marked wrong | The canvas has no such state |
| B1 | Both | No "Show password" | Kept, as a small text button under Password: `align-self:flex-start;min-height:44px;padding:0;border:0;background:transparent;color:#B7C0F2;font:700 15px Barlow,sans-serif;text-decoration:underline;text-underline-offset:4px` | Existing behaviour |
| B2 | Both | (undrawn) | Errors under their box and above the button, "Working…" on the button | Existing behaviour |
| B3 | Both | No footer | No footer (the older one goes) | As drawn; listed because the page changes |
| B4 | Both | Titles "Log in", "Sign up · Pick your side" | "Log in · MetrikXI", "Sign up · MetrikXI" | Every page is titled this way |
| B5 | Both, narrow screens | (no phone design) | Smaller headlines and less padding below 600px; boxes and cards one across | No sideways scrolling |
| B6 | Both, not visible | (nothing) | Search engines are asked not to list them (`noindex`) | Owner's decision |

Kept as drawn: "Find players who fit. Verified accounts only."

## Forgot password, Reset password and Confirm email

Approved by the owner on 15 December 2026: rows a to e and M1 to M9, as proposed. These three pages have no artboard. They use the Log in and Sign up layout, so the design check does not compare them. M8, LI5 and Approved wording 7 were approved on 16 December 2026 (see the last part).

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| a | Forgot, Reset and Confirm pages: frame | No artboard. The nearest is `core/LogIn`. Before, they used the older navy panel with a shirt | The Log in and Sign up layout: a themed `h1` and a plain line, one card, the same boxes, buttons and error styles, no footer | Pre-launch 12. The old frame was the only place that still looked like the old design |
| b | The same three pages: search engines | (undrawn) They set no layout data before | `noindex`, as Log in and Sign up (B6) | A link page has no reason to be listed, and it carries a one-time token |
| c | Forgot and Reset: boxes | Boxes filled in on the artboards | Empty. No `name@example.com` and no "At least 10 characters" placeholder. The "At least 10 characters. Avoid common passwords." hint stays under the box | Same reason as LI3 and SU6: the values are mock data |
| d | The three pages: headings | An `h2` inside the card under the shell's `h1` | One themed `h1`. The plain lines stay: "Reset your password.", "Choose a new password.", "Confirm your email address." | Same reason as LI4 |
| e | The three pages: mail wording | "We'll send you a reset link", "Check your inbox" | The sentences below | Real email is not on. The pages must not promise it |

Choices made while building, not in the proposal: each page has a "Back to Log in" link under its card; below 600px a 56px headline and 24px padding (B5), and the card and boxes one across down to 320px; the three pages share one stylesheet (`shared/account-page/account-page.scss`).

### Mail sentences

Today, mail goes only to a server on the owner's computer, so a real person gets nothing. These sentences are true today. M3, M6 and M7 are constants in the API and are the same for every address, so they still reveal nothing about whether an account exists. When real email works, they change back (pre-launch 24).

| # | Where | Before | Now |
|---|---|---|---|
| M1 | Forgot, lead | Enter your email and we'll send you a reset link. | Enter your email address. MetrikXI does not send real email yet, so no link will reach your inbox. |
| M2 | Forgot, button | Send reset link | Ask for a reset link |
| M3 | Forgot, after sending (`RESET_REQUESTED`) | If that address has an account, a reset link is on its way. | Request received. Email is not switched on yet, so no link was sent to your inbox. |
| M4 | Forgot, under it | The link expires in 30 minutes. It can take a minute to arrive. | A link, once there is one, works once and lasts 30 minutes. |
| M5 | Confirm, default line | Check your inbox to confirm your email. | Email is not switched on yet, so MetrikXI cannot send you a confirmation link. |
| M6 | Confirm, resend (`VERIFICATION_REQUESTED`) and button | If the address still needs confirming, a link is on its way. / Resend email | Request received. Email is not switched on yet, so no link was sent to your inbox. / Ask for a new link |
| M7 | Sign-up reply (`ACCOUNT_REQUEST_RECEIVED`) | If this address can be used, check your inbox to confirm it. You can log in now. | Your request was received. Email is not switched on yet, so no confirmation link was sent. You can log in now. |
| M8 | Log in, card (the LI5 line) | Check your inbox to confirm your email, then log in. | Your request was received. You can log in now. Email is not switched on yet, so no confirmation link was sent. |
| M9 | Confirm, headline | Check your inbox. | One more step. (the plain line stays "Confirm your email address.") |

### The four confirm-email cards, and the buttons: LI5 and Approved wording 7

Approved by the owner on 16 December 2026, as proposed. LI5 (Log in and Sign up) now shows M8. Each card says only what is true today: email is not switched on yet. None names or points to the Gmail inbox. When real email works they change back (pre-launch 24).

| # | Where | File | Before | Now |
|---|---|---|---|---|
| W1 | Request contact, email not confirmed | `requests/send/request-page.ts` | Open the link we sent you. Then you can send a request. | Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Once your email is confirmed, you can send a request. |
| W2 | Your requests, email not confirmed | `requests/sent/sent-page.ts` | Open the link we sent you. Then you can send a request. | Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Once your email is confirmed, you can send a request. |
| W3 | Report a profile, email not confirmed | `talent/report-profile/report-profile.ts` | Open the link we sent you. Then you can report a profile. | Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Once your email is confirmed, you can report a profile. |
| W4 | Scout, email not confirmed (Approved wording 7; also the default of Discover, Shadow XI, Talent twins and a profile) | `talent/confirm-email/confirm-email.ts` | Open the link we sent you. Searching also needs MetrikXI to verify you. | Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Searching also needs MetrikXI to verify you. |
| B1 | The card's button (`confirm-email.ts`) | | Send the link again | Ask for a new link (as M6) |
| B2 | The profile editor's button (`editor-view.html`) | | Send the link again | Ask for a new link (as M6) |
| B3 | The card's second button | | I’ve confirmed it | Unchanged: it still asks the API whether the address is confirmed, which stays true |

## Contact requests

Approved by the owner on 12 December 2026. The boards are `core/ContactRequest`,
`core/TalentInbox`, `core/TalentProfile` and the "Your requests" rows of
`core/ScoutHome`. Each screen joins the design check with the step that builds it.

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| 1 | ContactRequest | The under-18 notice inside the player card: "U18" and "Ziad is under 18. His guardian is copied on this request and the chat." | Removed; the player card stays | Adults only |
| 2 | ContactRequest | Date, Time and Place boxes; the written message "Hi Ziad, we liked your weak foot challenge. We would like to invite you to a trial with our U19 squad. Your guardian is welcome to come too." | Removed; the message starts empty | The scout writes the details in the message |
| 3 | ContactRequest, lead | Talents accept faster… | P1 | It cannot be proved |
| 4 | ContactRequest | "Trial invite" picked | Nothing picked | No reason is chosen for anyone |
| 5 | ContactRequest | (undrawn) | Under the message: "Write dates in words, like 14 March, not 14/03/2027." and "Do not include email addresses, phone numbers, links or social media names. They are refused.". Also errors and the sent state (P4, P6 to P10) | |
| 6 | TalentInbox, lead | Accept to open a chat… | P11 | There is no chat, and no message is sent on Decline |
| 7 | TalentInbox | "Accept and chat"; a title under the scout's name | "Accept"; P12 | No chat; the name is as the scout gave it |
| 8 | TalentInbox | Count chips | Filter buttons with real counts; "New" first, as drawn | |
| 9 | TalentInbox, footer card | …report it and they get a red card. | P14 | It promised a penalty |
| 10 | TalentInbox | (undrawn) | Confirmations, accepted and declined cards, sharing, report form, empty states: inline in the card, no pop-up. Screenshots at 1280px and 375px before they are approved for good | |
| 11 | TalentProfile | Request contact, Save to Shadow XI | "Request contact" for verified scouts only; "Save to Shadow XI" / "Saved" (Shadow XI, D17, D19, D20) for verified scouts and admins; "Talent twins" below them | |
| 12 | ScoutHome | The whole dashboard | Only the "Your requests" card, at `/scout/requests`; no "All" link | The dashboard does not exist |
| 13 | ScoutHome rows | A trial time; "guardian copied"; three states | Date sent; no guardian; "Expired" added. A scout sees a reported request as "Declined" | |
| 14 | ScoutHome rows | (nothing) | Rows do not link to the profile | The list has no profile ID |
| 15 | Headers | No scout "Requests" | Player "Requests" turned on; scout "Requests" after "Discover" | |
| 16 | TalentProfile, "Not right now" | (undrawn; "Request contact" is drawn) | The badge stays and "Request contact" is hidden. Nothing replaces it | A new request would be refused |

Also approved: contact values shown to a scout are plain selectable text, not kept after
"Hide contact" or on leaving the page; an https link opens in a new tab with
`rel="noopener noreferrer"`. The new routes and `/account` are `noindex`.

### Contact request wording

Approved by the owner on 12 December 2026. There is no P5.

| # | Where | Words |
|---|---|---|
| P1 | Form, lead | Be clear and kind. Say exactly why you are reaching out. |
| P2 | Under the message | Write dates in words, like 14 March, not 14/03/2027. |
| P3 | Under that | Do not include email addresses, phone numbers, links or social media names. They are refused. |
| P4 | Sent | "Request sent." / "If it is not answered within 30 days, it expires." / "Your requests" |
| P6 | Confirm-email card | Email is not switched on yet, so MetrikXI cannot send you a confirmation link. Once your email is confirmed, you can send a request. |
| P7 | 404 when sending | This profile is no longer available. |
| P8 | No reason chosen | Choose why you are reaching out. |
| P9 | 429 | Too many attempts. Try again in about {N minutes / N hours}. |
| P10 | 404 on a request | This request is no longer available. |
| P11 | Inbox, lead | Accept, then choose what to share. Decline and the scout sees “Declined”. A scout sees a contact only if you share it. |
| P12 | Under the scout's name | Name as given by the scout · Verified scout |
| P13 | Reason chips on a request | "Trial invite", "Watch a match", "More clips", "Say hello" |
| P14 | Footer card | MetrikXI never asks you for money. If anyone asks for money, travel fees or private photos, do not pay or send anything, and report it. |
| P15 | Empty inbox | "No new requests." / "No accepted requests." / "No declined requests." With none at all, the headline is "Scout requests." |
| P16 | Decline confirmation | "Decline this request?" / "This scout account cannot send you a new request for 90 days. You cannot undo this." / "Yes, decline" / "Cancel" |
| P17 | Report form | "Report this request" / "What is wrong?" / "The scout will see this request as declined." / "Send report" / "Cancel" |
| P18 | Report confirmation | "Report and block?" / "This scout account can never send you another request. Contacts you shared with this scout are removed. You cannot undo this." / "Yes, report" / "Cancel" |
| P19 | Report sent | Report sent. MetrikXI will review this request. |
| P20 | Share step | "Share a contact" / "We show it to this scout only. We do not email it." |
| P21 | Share step | They can see it only while your profile is published and their account stays verified. |
| P22 | Share step | "Email", "Phone", "Link", "Other", "Add another", "Remove", "Use my account email", "Share contact", "Skip for now" |
| P23 | Shared | "You are sharing a contact with this scout." / "Change" / "Stop sharing" |
| P24 | Changing | Saving replaces what you shared before. |
| P25 | Stopped | Sharing stopped. A scout who already saw it may have kept a copy. |
| P26 | Scout's list | "Your requests." / "You have not sent a request yet." |
| P27 | Status | "Waiting", "Accepted", "Declined", "Expired" |
| P28 | Row | "Trial invite · sent 14 March"; without a name, "Profile not available" |
| P29 | Contact | "Show contact", "Hide contact", "Contact not available now" |
| P30 | Rules 02 | Your email and date of birth. A scout sees contact details only if you share them after accepting their request. |
| P31 | How it works, talent step 4 | Accept or decline. Share a contact only if you choose to. |
| P32 | How it works, scout step 4 | Send a request with a clear reason, like a trial invite. |
| P33 | Home, step 3 | Accept a request, then choose what to share. |
| P34 | Rules 02, title | What stays private |

### Inbox choices

Approved by the owner on 12 December 2026.

| # | Where | What |
|---|---|---|
| IN1 | An answered card | The status words of P27, "Accepted" or "Declined", where the buttons were |
| IN2 | Browser tab | "Scout requests · MetrikXI", the artboard's own title |
| IN3 | Initials in every round badge | Accents are left off Latin letters, as the artboard writes "ES" for "Étoile Sahel" |
| IN4 | "Cancel" on "Report and block?" | Back to the box, with what was written. "Cancel" on the box closes it |
| IN5 | A reported card, after the filter changes | "Report" shows again: the API does not say a request was reported. A second report changes nothing while the first is open |

### Sharing step, undrawn

Approved by the owner on 12 December 2026. No artboard draws what follows an Accept.
The chips and the box are those of core/ContactRequest, the buttons those of the
inbox. Words: P20 to P25.

| # | Where | What |
|---|---|---|
| SH1 | Accepted card, nothing shared | A "Share contact" button. The form is open only on a card just accepted on this page, where "Skip for now" folds it back |
| SH2 | Accepted card, something shared | "You are sharing a contact with this scout.", "Change" and "Stop sharing" |
| SH3 | After "Stop sharing" | The stopped sentence and a "Share contact" button |
| SH4 | Kind of a new box | "Email" is picked |
| SH5 | The second button while changing | "Cancel" in place of "Skip for now": it goes back to SH2 and nothing is changed |
| SH6 | "Stop sharing" | No question first |

### The scout's page

Approved by the owner on 12 December 2026. The line under an accepted row is not
drawn, so the design build leaves it out: the screenshots show it.

| # | Where | What |
|---|---|---|
| SR1 | The card, alone on its page | The drawn width, on the left. The full width on a phone |
| SR2 | The page's headline | The card's own title, "Your requests.", as drawn. No second heading above it |
| SR3 | Shared values | Each under its kind: "Email", "Phone", "Link" or "Other" |
| SR4 | Confirm-email card | P6, as on the request form |
| SR5 | Browser tab | "Your requests · MetrikXI" |
| SR6 | "Expired" | The drawn look of "Declined" |

### Rules 02 card

Approved by the owner on 12 December 2026. P30 was approved for good after screenshots
of the Rules card in context. P34 replaces the drawn title: a talent can share their
account email with a scout, so "nobody" said too much.

## Shadow XI

Approved by the owner on 14 December 2026: D1 to D24 and the two rules under the table.
The board is `features/ShadowXI`; the page is `/scout/shadow-xi`, for verified scouts and
admins (`can_discover`). Every row is built (steps 6 to 10).

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| D1 | Top right | "Share with my club" | The button is removed | Nothing is shared with anyone |
| D2 | Number boxes | "7 COACH ENDORSED" | The box "7" / "COACH ENDORSED" is removed. The other three share the row | No endorsements |
| D3 | Eyebrow | Scout · Sfax region · U21 squad | Scout · self-reported | No region or squad is stored, and the data is self-reported |
| D4 | Header | The feature boards' header | The real scout header (difference 3 at the top). The design build keeps the drawn one | |
| D5 | Under "Suggested for …" | (nothing) | "% is the average of three self-rated skills for this position." in `color:#B7C0F2;font-size:14px`, the rows' small line. Hidden when there is no percentage, as for a goalkeeper | So the number means what it says |
| D6 | A placed player's % | None on the pitch | None on the pitch. The tapped card says "74% for LB" with the caption of D5 and the player's own position, or "Unknown" for LB if one of the three skills is unrated. Nothing for a goalkeeper | |
| D7 | Tapped card | (undrawn) | A block at the top of the right panel, not a pop-up: "View profile", "Move", "To shortlist", "Remove". A tapped shortlist row has "View profile" and "Remove" | |
| D8 | Move | (undrawn) | "Choose a position on the pitch." and "Cancel" | |
| D9 | Selected slot | (not marked) | `outline:3px solid #F5F3EE` and `outline-offset:3px` round the circle; the heading follows it. It starts on the first empty slot. With 11 of 11 none is selected: "Choose a position on the pitch to see suggestions." | So it is clear where "+" puts a player |
| D10 | "+" on a row | "Place on pitch" | Places the player in the selected slot; whoever was there goes to the shortlist. Hidden when no slot is selected | |
| D11 | Slot labels | LB, ST | LCB and RCB read "CB", LCM and RCM "CM", LST and RST "ST" | |
| D12 | Names | "Nour A." | The same short form on the pitch and the rows; the full name in the block of D7 and for screen readers | |
| D13 | Average age, empty pitch | (undrawn) | "—", never 0 | |
| D14 | Formation chips | Plain chips | Buttons with the drawn look and a 44px touch area | They change the formation |
| D15 | Empty squad | (undrawn) | "No one saved yet. Save a talent from a profile, or add one from the suggestions." and "Discover talents" | |
| D16 | No suggestions | (undrawn) | "No one to suggest for this position yet." | |
| D17 | List full (50 or more) | (undrawn) | "Your Shadow XI is full. Remove a player to save another." Saving someone new is off; moving saved players still works. On a profile that is not saved, "Save to Shadow XI" is disabled, with the same sentence | |
| D18 | After a formation change | (undrawn) | "2 players moved to your shortlist.", counting only visible players | |
| D19 | Errors | (undrawn) | "Too many attempts. Try again in about {N minutes / N hours}.", "This profile is no longer available.", "Something went wrong. Try again." | |
| D20 | Saved buttons | "Save to Shadow XI" (profile), "Save" (twins) | Becomes "Saved", filled periwinkle with navy text. Tapping it removes at once if the player is only on the shortlist, and asks first if they are on the pitch | |
| D21 | Below 600px | (no phone design) | The pitch first and the panel below; a pitch about 560px tall with 44px circles; long names cut with "…"; a smaller headline and less padding; the number boxes wrap. Tapping a slot moves focus to the panel | No sideways scrolling |
| D22 | 4-4-2 and 3-5-2 | Only 4-3-3 | The places in the table below | |
| D23 | A tapped suggestion | (nothing) | The block of D7 with "View profile" | A scout may look before saving |
| D24 | "Remove" in the block of D7 | (undrawn) | Asks first for a player on the pitch, and removes at once for one on the shortlist | As "Saved" does (D20) |

The places of D22, left and top in %:

| Formation | Places |
|---|---|
| 4-4-2 | GK 50,90 · LB 14,68 · LCB 37,74 · RCB 63,74 · RB 86,68 · LM 14,44 · LCM 37,50 · RCM 63,50 · RM 86,44 · LST 35,16 · RST 65,16 |
| 3-5-2 | GK 50,90 · LCB 26,73 · CB 50,77 · RCB 74,73 · LWB 12,55 · LCM 31,43 · CM 50,58 · RCM 69,43 · RWB 88,55 · LST 35,16 · RST 65,16 |

Two rules for every word and screen:

- **Nothing may suggest that a talent is told, or that anyone else sees a scout's list.**
- **How it works says that the list is private:** "Your list is private." (step 10b, row W7).

Also approved: admins use the page and the Save buttons, with no header link for them.

## Privacy notice (PR 4)

Approved by the owner on 16 December 2026. The notice is the text of
`docs/legal/privacy-2026-12-16.md`, shown by `/privacy`. Its sources, sentence by
sentence, are in `docs/legal/sources/2026-12-16.md`. The design build draws the Rules
page as its artboard does, so the "Your data" card is left out there and everything is
still compared with 0 differences, apart from row 2.

| # | Where | Drawn | Built | Why |
|---|---|---|---|---|
| 1 | `/privacy` | No artboard. `design/Privacy.dc.html` is the old Pro database concept ("House rules", a guardian approves under-18s) | A page in the Rules style: a headline, a lead, "Version 2026-12-16", and nine numbered cards (01 to 09) with the text of the notice | Nothing drawn fits, and the old page says things that are no longer true |
| 2 | Rules, headline | Privacy and rules. | Rules. | The privacy part has its own page (Q1 a). The whole word is coral, like the other headlines |
| 3 | Rules, browser title | Privacy and rules · MetrikXI | Rules · MetrikXI | As row 2 |
| 4 | Footer | How it works, Privacy and rules | How it works, Rules, Privacy notice | The new page needs a link, and "Privacy and rules" no longer exists |
| 5 | Rules, a card after the six rules | (undrawn) | "Your data", "What MetrikXI keeps, and who sees it.", and an outlined button "Read the privacy notice" to `/privacy`. Not in the design build | A reader of the Rules must be able to reach the notice |
| 6 | Privacy page, layout (changed on 16 December 2026, after the owner's test) | The Rules grid: three columns, each card keeping its own height (Rules R8) | On `/privacy` only: three columns where the cards of a row have the same height, the tallest of the row decides, the text stays at the top and the extra space is at the bottom. One column below 900px, where nothing changes, and less card padding below 600px. Rules keeps its own heights | A regular grid for a long page of text |
| 7 | Privacy page, version | (undrawn) | "Version 2026-12-16" under the lead | The reader sees which text they accepted |

Choices made while building (approved on 16 December 2026):

- The page is indexed by search engines (no `noindex`).
- The notice says nothing about how long records are kept, nothing about a way to contact
  the owner, and does not name the Gmail inbox. Each is a question for the lawyer (L17, L18,
  L5 in `docs/lawyer-questions.md`).
- "The MetrikXI app never shows another user a date of birth, a password hash or a session token."
  replaces the first wording of that line.
- A changed notice is a new file and a new version name; a version that was live is never edited.
  Sign-up (PR 5) stores the name.

## What the design check applies

Approved by the owner. `design:check` reads this section and changes its own copy of an
artboard with it, then compares as strictly as ever. **Nothing outside this section is
applied**: any other difference fails. The artboard files are never edited.

Add an entry only once the owner has approved it. "Row" is the section it was approved in
(the start of its heading) and the row's number there; the check refuses a row that is
missing or not approved. A sentence must be a whole piece of text, found exactly once.
For HTML, the cited row must also say what changes: the words of anything removed or
added, and every changed attribute and style. An added element may instead copy a style
the artboard already draws.
To remove or add an element, write under the artboard:

    Markup, row SU1:

followed by a ```drawn block (the artboard's exact HTML, found once) and a ```built block
(what replaces it, empty to remove it).

### core/Home

| Row | Drawn | Used instead |
|---|---|---|
| Public pages wording H1 | Post your profile, your skills and your best clips. Verified scouts search, find and reach out. Free for every player, at every level. | Post your profile, your skills and links to your best clips. Free for every player, at every level. You must be 18 or over to use MetrikXI. |
| Public pages wording H2 | Position, foot, skills and highlight links in ten minutes. | Position, foot, skills and highlight links, all in one place. |
| Contact request wording P33 | Accept a request, chat safely, book your trial. | Accept a request, then choose what to share. |
| Public pages wording H6 | Scout the pros. Or get scouted. | Scout talent. Or get scouted. |

### core/HowItWorks

| Row | Drawn | Used instead |
|---|---|---|
| Public pages wording W2 | Sign up as a talent. Under 18? A parent says yes first. | Sign up as a talent. You must be 18 or over to use MetrikXI. |
| Public pages wording W3 | Set your signal and share your trial card. | Set your signal, confirm your email, then publish. |
| Contact request wording P31 | Accept or decline. Chat stays inside MetrikXI. | Accept or decline. Share a contact only if you choose to. |
| Public pages wording W5 | Get verified | Sign up |
| Public pages wording W5 | Tell us your club or academy. VAR check takes under a day. | Create a scout account. MetrikXI checks each scout by hand before they can search. |
| Public pages wording W7 | Drop talents into your Shadow XI. | Drop talents into your Shadow XI. Your list is private. |
| Public pages wording W9 | Yes, for every talent. No fees to post, share or receive requests. | Yes, for every talent. No fees to build or publish your profile. |
| Public pages wording W10 | Verified scouts, and anyone with your link if you share it. You choose what is visible. | Nobody until you publish. Then verified scouts, MetrikXI admins and anyone with your link. You can turn the link off. |
| Public pages wording W11 | Yes. A parent or guardian approves your account and is copied on every scout request. | No. You must be 18 or over to use MetrikXI. |
| Public pages wording W12 | Every scout goes through a VAR check: club or academy, role and an official contact. | MetrikXI checks each scout by hand: the club, academy or agency they say they work for. Until then they cannot search. |
| Public pages wording H6 | Scout the pros. Or get scouted. | Scout talent. Or get scouted. |

### core/Rules

| Row | Drawn | Used instead |
|---|---|---|
| Public pages wording R1 | Name, position, foot, age, city, skills, clips and your signal. Nothing else. | Your name, age, city, country, positions, foot, height, club, skills, clips, signal and what you write about yourself. Not your quiz answer, which only you see. |
| Contact request wording P34 | What nobody sees | What stays private |
| Contact request wording P30 | Your phone number, email and exact address. Contact happens inside MetrikXI. | Your email and date of birth. A scout sees contact details only if you share them after accepting their request. |
| Public pages wording R3 | Scouts are checked | Scouts are checked by hand |
| Public pages wording R3 | Every scout passes a VAR check: club or academy, role and official contact. | MetrikXI checks each scout before they can search. A check is not a guarantee: be careful with anyone who contacts you. |
| Public pages wording R4 | A guardian approves the account and is copied on every request. | You must be 18 or over to use MetrikXI. You give your date of birth when you sign up, and we do not check it against an ID. If we find out that an account belongs to someone under 18, we remove it. Backup copies made earlier may still hold its data. If you think someone here is under 18, use “Report a problem” below. |
| Public pages wording R5 | No scout may ask you for money. Report it and they get a red card. | No scout may ask you for money. If one does, do not pay, and report it. |
| Public pages wording R6 | Fake profiles, harassment or money requests mean a permanent ban. | Fake profiles, harassment or money requests are not allowed and can get an account closed. |
| Public pages wording R7 | Report a profile or a message. We review every report within 24 hours. | Report a profile or a problem. |
| Public pages wording H6 | Scout the pros. Or get scouted. | Scout talent. Or get scouted. |

Markup, row Privacy notice 2:

```drawn
<h1 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:80px;line-height:.92;margin:0;text-wrap:balance">Privacy and <span style="color:#FF7A59">rules.</span></h1>
```

```built
<h1 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:80px;line-height:.92;margin:0;text-wrap:balance"><span style="color:#FF7A59">Rules.</span></h1>
```

Markup, row Public pages wording R8:

```drawn
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px"><section style="background:#111A4C;border-radius:22px;padding:28px;display:flex;flex-direction:column;gap:18px;"><div style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:40px;color:#FF7A59">01</div><h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:32px;line-height:1;margin:0">What scouts see</h2><p style="margin:0;color:#B7C0F2;line-height:1.55">Name, position, foot, age, city, skills, clips and your signal. Nothing else.</p></section><section style="background:#111A4C;border-radius:22px;padding:28px;display:flex;flex-direction:column;gap:18px;"><div style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:40px;color:#FF7A59">02</div><h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:32px;line-height:1;margin:0">What nobody sees</h2><p style="margin:0;color:#B7C0F2;line-height:1.55">Your phone number, email and exact address. Contact happens inside MetrikXI.</p></section><section style="background:#111A4C;border-radius:22px;padding:28px;display:flex;flex-direction:column;gap:18px;"><div style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:40px;color:#FF7A59">03</div><h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:32px;line-height:1;margin:0">Scouts are checked</h2><p style="margin:0;color:#B7C0F2;line-height:1.55">Every scout passes a VAR check: club or academy, role and official contact.</p></section><section style="background:#111A4C;border-radius:22px;padding:28px;display:flex;flex-direction:column;gap:18px;"><div style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:40px;color:#FF7A59">04</div><h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:32px;line-height:1;margin:0">Under 18</h2><p style="margin:0;color:#B7C0F2;line-height:1.55">A guardian approves the account and is copied on every request.</p></section><section style="background:#111A4C;border-radius:22px;padding:28px;display:flex;flex-direction:column;gap:18px;"><div style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:40px;color:#FF7A59">05</div><h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:32px;line-height:1;margin:0">Never pay to play</h2><p style="margin:0;color:#B7C0F2;line-height:1.55">No scout may ask you for money. Report it and they get a red card.</p></section><section style="background:#111A4C;border-radius:22px;padding:28px;display:flex;flex-direction:column;gap:18px;"><div style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:40px;color:#FF7A59">06</div><h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:32px;line-height:1;margin:0">Red card rules</h2><p style="margin:0;color:#B7C0F2;line-height:1.55">Fake profiles, harassment or money requests mean a permanent ban.</p></section></div>
```

```built
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;align-items:start"><section style="background:#111A4C;border-radius:22px;padding:28px;display:flex;flex-direction:column;gap:18px;"><div style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:40px;color:#FF7A59">01</div><h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:32px;line-height:1;margin:0">What scouts see</h2><p style="margin:0;color:#B7C0F2;line-height:1.55">Name, position, foot, age, city, skills, clips and your signal. Nothing else.</p></section><section style="background:#111A4C;border-radius:22px;padding:28px;display:flex;flex-direction:column;gap:18px;"><div style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:40px;color:#FF7A59">02</div><h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:32px;line-height:1;margin:0">What nobody sees</h2><p style="margin:0;color:#B7C0F2;line-height:1.55">Your phone number, email and exact address. Contact happens inside MetrikXI.</p></section><section style="background:#111A4C;border-radius:22px;padding:28px;display:flex;flex-direction:column;gap:18px;"><div style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:40px;color:#FF7A59">03</div><h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:32px;line-height:1;margin:0">Scouts are checked</h2><p style="margin:0;color:#B7C0F2;line-height:1.55">Every scout passes a VAR check: club or academy, role and official contact.</p></section><section style="background:#111A4C;border-radius:22px;padding:28px;display:flex;flex-direction:column;gap:18px;"><div style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:40px;color:#FF7A59">04</div><h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:32px;line-height:1;margin:0">Under 18</h2><p style="margin:0;color:#B7C0F2;line-height:1.55">A guardian approves the account and is copied on every request.</p></section><section style="background:#111A4C;border-radius:22px;padding:28px;display:flex;flex-direction:column;gap:18px;"><div style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:40px;color:#FF7A59">05</div><h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:32px;line-height:1;margin:0">Never pay to play</h2><p style="margin:0;color:#B7C0F2;line-height:1.55">No scout may ask you for money. Report it and they get a red card.</p></section><section style="background:#111A4C;border-radius:22px;padding:28px;display:flex;flex-direction:column;gap:18px;"><div style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:40px;color:#FF7A59">06</div><h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:32px;line-height:1;margin:0">Red card rules</h2><p style="margin:0;color:#B7C0F2;line-height:1.55">Fake profiles, harassment or money requests mean a permanent ban.</p></section></div>
```

### features/ShadowXI

| Row | Drawn | Used instead |
|---|---|---|
| Shadow XI D3 | Scout · Sfax region · U21 squad | Scout · self-reported |

Markup, row Shadow XI D1:

```drawn
<button style="display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:24px;font:700 15px Barlow,sans-serif;text-decoration:none;background:transparent;color:#F5F3EE;border:2px solid #B7C0F2">Share with my club</button>
```

```built
```

Markup, row Shadow XI D2:

```drawn
<div style="flex:1 1 110px;background:#0C1237;border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:4px"><div style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:48px;line-height:1;color:#F5F3EE">7</div><div style="font:700 12px Barlow,sans-serif;letter-spacing:.14em;color:#B7C0F2">COACH ENDORSED</div></div>
```

```built
```

Markup, row Shadow XI D5:

```drawn
<h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:34px;line-height:1;margin:0">Suggested for LB</h2>
```

```built
<h2 style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:34px;line-height:1;margin:0">Suggested for LB</h2><div style="color:#B7C0F2;font-size:14px">% is the average of three self-rated skills for this position.</div>
```

Markup, row Shadow XI D9:

```drawn
<button aria-label="Empty LB slot" style="width:66px;height:66px;border-radius:50%;background:rgba(255,122,89,.12);color:#FF7A59;border:3px dashed #FF7A59;font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:34px">+</button>
```

```built
<button aria-label="Empty LB slot" style="width:66px;height:66px;border-radius:50%;background:rgba(255,122,89,.12);color:#FF7A59;border:3px dashed #FF7A59;font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:34px;outline:3px solid #F5F3EE;outline-offset:3px">+</button>
```

### features/Main-TalentTwins

| Row | Drawn | Used instead |
|---|---|---|
| Talent twins 1 | Scout view · built on the Orbit similarity model | Scout view · self-rated skills |
| Talent twins 2 | Like one player? Find the ones who play like him. We compare skills, position, foot and form across every talent profile on MetrikXI. | Like one player? Find others with close ratings. We compare self-rated skills between players in the same position group. |
| Talent twins 3 | You liked | Compared with |
| Talent twins 4 | His talent twins | Their talent twins |

### features/Quiz

| Row | Drawn | Used instead |
|---|---|---|
| Pick your side 4 | No wrong answers. We use this to place you on the pitch and fill in your profile for you. | No wrong answers. We use this to place you on the pitch and help you fill in your position. |

### features/Signal

| Row | Drawn | Used instead |
|---|---|---|
| Your signal 5 | Tell scouts where you stand, so the right ones reach out at the right time. You can change it any day. | Tell scouts where you stand. You can change it any day. |
| Your signal 5 | Invite me to a trial or a training session. | I want a trial or a training session. |
| Your signal 4 | Keep my profile visible, but no requests for now. | Keep my profile visible, but no new requests for now. |

### features/Offside

| Row | Drawn | Used instead |
|---|---|---|
| Approved wording 1 | No one fits yet. Widen the age or the area, or save this as a radar. | No one fits yet. Widen the age or the area. |
| Approved wording 2 | Grabbing your profile from the dressing room. | Grabbing it from the dressing room. |
| Approved wording 4 | We are reviewing your coach endorsement. Usually under a day. | We are reviewing your account. |
| Approved wording 5 | Your profile is live. Share your trial card to get the first views. | Your profile is live. Scouts can now find you. |
| Approved wording 6 | This account broke the rules on fake profiles and is off the pitch. | This account broke the rules and is off the pitch. |

### core/ContactRequest

| Row | Drawn | Used instead |
|---|---|---|
| Contact requests 3 | Be clear and kind. Talents accept faster when they know exactly why you are reaching out. | Be clear and kind. Say exactly why you are reaching out. |

Markup, row Contact requests 1:

```drawn
<div style="background:#0C1237;border-radius:16px;padding:16px;display:flex;gap:12px;align-items:center"><span style="font-family:'Big Shoulders Display',sans-serif;font-weight:900;text-transform:uppercase;font-size:22px;color:#FF7A59">U18</span><span style="color:#B7C0F2">Ziad is under 18. His guardian is copied on this request and the chat.</span></div>
```

```built
```

Markup, row Contact requests 2:

```drawn
<div style="display:flex;flex-wrap:wrap;gap:16px"><label style="display:flex;flex-direction:column;gap:6px;flex:1 1 180px"><div style="font:700 12px Barlow,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#B7C0F2">Date</div><input type="text" value="Sat 14 Dec" style="min-height:48px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:0 14px;font:500 16px Barlow"></label><label style="display:flex;flex-direction:column;gap:6px;flex:1 1 120px"><div style="font:700 12px Barlow,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#B7C0F2">Time</div><input type="text" value="10:00" style="min-height:48px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:0 14px;font:500 16px Barlow"></label><label style="display:flex;flex-direction:column;gap:6px;flex:1 1 240px"><div style="font:700 12px Barlow,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#B7C0F2">Place</div><input type="text" value="Sousse academy ground" style="min-height:48px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:0 14px;font:500 16px Barlow"></label></div>
```

```built
```

Markup, row Contact requests 2:

```drawn
<textarea style="min-height:140px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:14px;font:500 16px/1.5 Barlow;resize:vertical">Hi Ziad, we liked your weak foot challenge. We would like to invite you to a trial with our U19 squad. Your guardian is welcome to come too.</textarea>
```

```built
<textarea style="min-height:140px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:14px;font:500 16px/1.5 Barlow;resize:vertical"></textarea>
```

Markup, row Contact requests 5:

```drawn
<textarea style="min-height:140px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:14px;font:500 16px/1.5 Barlow;resize:vertical"></textarea>
```

```built
<textarea style="min-height:140px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:14px;font:500 16px/1.5 Barlow;resize:vertical"></textarea><span style="color:#B7C0F2">Write dates in words, like 14 March, not 14/03/2027.</span><span style="color:#B7C0F2">Do not include email addresses, phone numbers, links or social media names. They are refused.</span>
```

### core/TalentInbox

| Row | Drawn | Used instead |
|---|---|---|
| Contact requests 6 | Accept to open a chat. Decline and the scout is told politely. Your contact details stay hidden either way. | Accept, then choose what to share. Decline and the scout sees “Declined”. A scout sees a contact only if you share it. |
| Contact requests 7 | U19 recruitment · verified scout | Name as given by the scout · Verified scout |
| Contact requests 7 | Regional scout, south · verified scout | Name as given by the scout · Verified scout |
| Contact requests 9 | A real scout never asks for money, travel fees or private photos. If anyone does, report it and they get a red card. | MetrikXI never asks you for money. If anyone asks for money, travel fees or private photos, do not pay or send anything, and report it. |

Markup, row Contact requests 7:

```drawn
<p style="margin:0;font-size:18px;line-height:1.5">“We liked your weak foot challenge. Can you join a trial session on Saturday 14 Dec at 10:00 in Sousse?”</p><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center"><button style="display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:24px;font:700 15px Barlow,sans-serif;text-decoration:none;background:#FF7A59;color:#0C1237;border:0">Accept and chat</button><button style="display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:24px;font:700 15px Barlow,sans-serif;text-decoration:none;background:transparent;color:#F5F3EE;border:2px solid #B7C0F2">Decline</button><a href="#" style="margin-left:auto">Report</a></div>
```

```built
<p style="margin:0;font-size:18px;line-height:1.5">“We liked your weak foot challenge. Can you join a trial session on Saturday 14 Dec at 10:00 in Sousse?”</p><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center"><button style="display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:24px;font:700 15px Barlow,sans-serif;text-decoration:none;background:#FF7A59;color:#0C1237;border:0">Accept</button><button style="display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:24px;font:700 15px Barlow,sans-serif;text-decoration:none;background:transparent;color:#F5F3EE;border:2px solid #B7C0F2">Decline</button><a href="#" style="margin-left:auto">Report</a></div>
```

Markup, row Contact requests 7:

```drawn
<p style="margin:0;font-size:18px;line-height:1.5">“Strong 1v1 clip. Could you add a full half of a recent match so we see your work without the ball?”</p><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center"><button style="display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:24px;font:700 15px Barlow,sans-serif;text-decoration:none;background:#FF7A59;color:#0C1237;border:0">Accept and chat</button><button style="display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:24px;font:700 15px Barlow,sans-serif;text-decoration:none;background:transparent;color:#F5F3EE;border:2px solid #B7C0F2">Decline</button><a href="#" style="margin-left:auto">Report</a></div>
```

```built
<p style="margin:0;font-size:18px;line-height:1.5">“Strong 1v1 clip. Could you add a full half of a recent match so we see your work without the ball?”</p><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center"><button style="display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:24px;font:700 15px Barlow,sans-serif;text-decoration:none;background:#FF7A59;color:#0C1237;border:0">Accept</button><button style="display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:24px;font:700 15px Barlow,sans-serif;text-decoration:none;background:transparent;color:#F5F3EE;border:2px solid #B7C0F2">Decline</button><a href="#" style="margin-left:auto">Report</a></div>
```

### core/ScoutHome

| Row | Drawn | Used instead |
|---|---|---|
| Contact request wording P26 | Your requests | Your requests. |
| Contact request wording P28 | Trial invite · Sat 10:00 | Trial invite · sent 14 March |
| Contact request wording P28 | Trial invite · guardian copied | Trial invite · sent 12 March |
| Contact request wording P28 | More clips | More clips · sent 10 March |
| Contact request wording P28 | Watch a match | Watch a match · sent 2 March |

Markup, row Contact requests 12:

```drawn
<a href="#">All</a>
```

```built
```

### core/LogIn

| Row | Drawn | Used instead |
|---|---|---|
| Log in and Sign up LI2 | Your profile, your requests and this week’s challenge are waiting. | Log in to pick up where you left off. |

Markup, row Log in and Sign up LI1:

```drawn
<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;align-items:center"><label style="display:flex;gap:10px;align-items:center;min-height:44px"><input type="checkbox" style="width:22px;height:22px;accent-color:#FF7A59">Keep me logged in</label><a href="#">Forgot password?</a></div>
```

```built
<div style="display:flex;justify-content:flex-end;flex-wrap:wrap;gap:12px;align-items:center;min-height:44px"><a href="#">Forgot password?</a></div>
```

Markup, row Log in and Sign up B1:

```drawn
<input type="password" value="············" style="min-height:48px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:0 14px;font:500 16px Barlow">
```

```built
<input type="password" value="············" style="min-height:48px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:0 14px;font:500 16px Barlow"><button style="align-self:flex-start;min-height:44px;padding:0;border:0;background:transparent;color:#B7C0F2;font:700 15px Barlow,sans-serif;text-decoration:underline;text-underline-offset:4px">Show password</button>
```

### core/SignUp

| Row | Drawn | Used instead |
|---|---|---|
| Log in and Sign up SU8 | Show your skills and get found. Free, always. | Show your skills and get found. Free. |

Markup, row Log in and Sign up SU1:

```drawn
<div style="font:700 12px Barlow,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#B7C0F2">Step 1 of 3</div>
```

```built
```

Markup, row Log in and Sign up SU2:

```drawn
<sc-if value="{{isTalent}}" hint-placeholder-val="{{true}}"><p style="margin:0;color:#B7C0F2">Under 18? We will ask a parent or guardian to approve your account on the next step.</p></sc-if>
```

```built
<p style="margin:0;color:#B7C0F2">You must be 18 or over to use MetrikXI.</p>
```

Markup, row Log in and Sign up SU3:

```drawn
<label style="display:flex;flex-direction:column;gap:6px;flex:1 1 260px"><div style="font:700 12px Barlow,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#B7C0F2">Email</div><input type="email" value="amine@mail.com" style="min-height:48px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:0 14px;font:500 16px Barlow"></label>
```

```built
<label style="display:flex;flex-direction:column;gap:6px;flex:1 1 260px"><div style="font:700 12px Barlow,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#B7C0F2">Full name</div><input type="text" style="min-height:48px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:0 14px;font:500 16px Barlow"></label><label style="display:flex;flex-direction:column;gap:6px;flex:1 1 260px"><div style="font:700 12px Barlow,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#B7C0F2">Email</div><input type="email" value="amine@mail.com" style="min-height:48px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:0 14px;font:500 16px Barlow"></label>
```

Markup, row Log in and Sign up SU5:

```drawn
<input type="checkbox" checked style="width:22px;height:22px;accent-color:#FF7A59">
```

```built
<input type="checkbox" style="width:22px;height:22px;accent-color:#FF7A59">
```

Markup, row Log in and Sign up SU7:

```drawn
<input type="password" value="············" style="min-height:48px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:0 14px;font:500 16px Barlow">
```

```built
<input type="password" value="············" style="min-height:48px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:0 14px;font:500 16px Barlow"><p style="margin:0;color:#B7C0F2">At least 10 characters. Avoid common passwords.</p>
```

Markup, row Log in and Sign up SU7:

```drawn
<input type="text" value="14/03/2007" style="min-height:48px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:0 14px;font:500 16px Barlow">
```

```built
<input type="text" value="14/03/2007" style="min-height:48px;border-radius:12px;border:1px solid rgba(183,192,242,.45);background:#0C1237;color:#F5F3EE;padding:0 14px;font:500 16px Barlow"><p style="margin:0;color:#B7C0F2">Private. We use it to check you are 18 or over and to show a player’s age. Format: DD/MM/YYYY.</p>
```

Markup, row Log in and Sign up B1:

```drawn
<p style="margin:0;color:#B7C0F2">At least 10 characters. Avoid common passwords.</p>
```

```built
<p style="margin:0;color:#B7C0F2">At least 10 characters. Avoid common passwords.</p><button style="align-self:flex-start;min-height:44px;padding:0;border:0;background:transparent;color:#B7C0F2;font:700 15px Barlow,sans-serif;text-decoration:underline;text-underline-offset:4px">Show password</button>
```

Markup, row Log in and Sign up SU10:

```drawn
I agree to the <a href="#">Privacy and rules</a>
```

```built
<span>I am 18 or over and I agree to the <a href="#">Rules</a> and the <a href="#">Privacy notice</a></span>
```

## Pre-launch list

Look at each one again before launch.

| # | Item | Detail |
|---|---|---|
| 1 | Log in: low contrast on the coral panel | The chalk "XI" of the wordmark on coral is 2.3:1 (3:1 is the minimum for large text; logos are exempt from that rule). |
| 2 | Scout verification is by hand | How it works (W1, W5, W10, W12) and Rules 03 say scouts are checked by hand. True only while the owner really does it with `app.cli verify_scout` before inviting players. `VERIFICATION_ADDRESS` in `frontend/src/app/site-config.ts` is set: before launch, send a test email from the scout's card and check that someone reads that inbox. Check that the one-line "A check is not a guarantee" is still the right promise. There is no admin page yet, and no way for a scout to see why they were un-verified. |
| 3 | Check list_reports every day; there is no email alert | A new report from a profile reaches nobody until `python -m app.cli list_reports` is run. "Report a problem" sends an email to `REPORT_ADDRESS`: send a test one before launch and read that inbox daily too. A report never hides a profile by itself; closing the account is `python -m app.cli disable`. |
| 4 | Hidden until the features exist | Home: "More than a profile" (with its "Your signal" card), "See every feature", the scout request card and "Coach endorsed". Footer: Contact and Instagram. Discover: coach, form and abroad filters, "Save as radar", other sorts, match scores. Profile: Form guide, Coach's word. Talent twins: "Coach endorsed". |
| 5 | Done: no "Coming later" lines | How it works, scout step 3 was rewritten in step 10b: "Drop talents into your Shadow XI. Your list is private." (W7). |
| 6 | Signal wording | Done: looked at again with item 15. The third card now says "no new requests" (step 15, difference 4); the lead and first card are still true. |
| 7 | Under-18 reports come first | A report that says the person is under 18 must be handled before any other. There are no reasons to sort by, so read each note; the list shows the start of it. Rules 04 promises that such an account is removed once we find out: remove it with `python -m app.cli delete_account`, not `disable`, which keeps all their data. The promise holds only while the owner really reads the reports and the report inbox. |
| 8 | Quiz answer: add a remove button | A player can change a saved answer but not remove it on screen. The API already removes it: `PUT /talents/me/quiz` with `{"answers": {}}`. |
| 9 | Legal advice on personal data, before any real person signs up | Ask a lawyer about Tunisian Law 2004-63, for adults too. (a) **INPDP declaration:** article 7 requires one before personal data is processed, and article 90 punishes processing without it. (b) **Hosting outside Tunisia**, a mail provider included: articles 51 and 52 require an adequate level of protection and the INPDP's authorisation for a transfer. (c) **Retention:** how long accounts, reports, backups and `accounts.admin_log` may be kept. The log keeps email addresses with no time limit until the account is deleted, and a backup keeps everything in it. Under-18s are a separate question and Phase 4 is paused: `../docs/phase-4-minors-guardian-plan.md`. What is stored, who sees it and how it goes: `../docs/data-inventory.md`. The questions, with empty answers: `../docs/lawyer-questions.md` (L1, L4, L7, L8). |
| 10 | Ask the lawyer about deleting while a report is open | Deleting an account also deletes the open reports about it, with their profile copies, so a reported person can remove them. Ask whether that is allowed, or whether a report must be kept for a time. A reported scout can erase the evidence by deleting their account (report and block disappear). Ask the lawyer what to keep and for how long. Question L10 in `../docs/lawyer-questions.md`. |
| 11 | Store consent | Stored since PR 3 and PR 5 (16 December 2026): the box now says which two pages it means, and each new account gets one `accounts.consents` row with the notice version, the time and `age_confirmed`. Still open: the lawyer has not checked the wording of the box or of the notice (13, L2). |
| 12 | Done: Forgot password, Reset password and Confirm email match the new look | Rebuilt on 15 December 2026 (rows a to e). `shared/account-shell` was removed (it was no longer used). |
| 13 | A real privacy notice | **Written on 16 December 2026 (PR 4), not yet checked by a lawyer:** `../docs/legal/privacy-2026-12-16.md`, shown at `/privacy`, with its sources in `../docs/legal/sources/2026-12-16.md`. It says only what `../docs/data-inventory.md` shows the site does, and that verified scouts and admins keep private lists of saved talents (17). Still to ask the lawyer: what it must say and where it is shown (L2), and the open points L17 and L18 (how long records are kept, and a way to contact the owner, which the notice leaves out). A change to the text is a new file and a new version name (L15). |
| 14 | Scout names and dates in requests | Read each scout's name before verifying; the request form must say how to write dates (14 March, not 14/03/2027). |
| 15 | Done: "Not right now" blocks new requests | The API refuses a new request with the same answer as its other refusals, and "Request contact" is hidden on that profile. Older requests can still be answered. |
| 16 | Done: consent box and a privacy page | Done in PR 5 (16 December 2026). The box reads "I am 18 or over and I agree to the Rules and the Privacy notice", each a link to its own page (`/rules`, `/privacy`) in a new tab (SU10), and sign-up stores the notice version `PRIVACY_VERSION` (`2026-12-16`). The placeholder version was removed from the API's list. |
| 17 | Shadow XI: saves are private | A verified scout or admin keeps a list of talents, and the player is never told or shown it: no email, no count. Ask the lawyer whether that is allowed, whether a player may ask who saved them, and add it to the privacy notice (13) and the INPDP declaration (9). "Private" means that no talent and no other scout sees a list: the owner can see how one is made up with `list_shadow_xi` (profile IDs, no names) and can clear it, and the notice must say so. Questions L11 and L12 in `../docs/lawyer-questions.md`. **A decision is needed before real users.** |
| 18 | Shadow XI: retention | Saves and formations have no time limit. `accounts.admin_log` lines of `list_shadow_xi` and `clear_shadow_xi` (scout's account and address, a count) have none either. Ask the lawyer how long each may be kept, with item 9 (c). Question L13 in `../docs/lawyer-questions.md`. **A decision is needed before real users.** |
| 19 | Shadow XI: hidden saves are kept | When a player unpublishes or is disabled, saves of them stay, unseen, and return with them (`HIDDEN_SAVES = "keep"` in `backend/app/talents/shadow_repository.py`). If the lawyer says they must be deleted, change it to `"delete"` and remove the ones already hidden (the SQL is beside it). Question L13 in `../docs/lawyer-questions.md`. **A decision is needed before real users.** |
| 20 | "Tunisia only for now" against "players are from anywhere" | The owner decided on 15 December 2026 that the site is for use in Tunisia, with no geo-blocking. The approved Signal wording (Your signal, differences 6 and 7) still says players are from anywhere, "Europe" and "Gulf" are signal places, and the country list has about 250 countries. The owner chose to leave all three as they are. Nothing is changed; the lawyer is asked (L16 in `../docs/lawyer-questions.md`). Check these again if the lawyer's answer changes who may use the site. |
| 21 | The Gmail inbox for scouts and reports | "Report a problem" and the scout's "ask to be verified" write to `metrikxi.contact@gmail.com` (`site-config.ts`). What people write sits at Google. The privacy notice does not name this inbox until the lawyer answers (L5). |
| 22 | Expired sessions are kept until the next log-in | `delete_ended_sessions` runs only at that person's log-in, so a session row of someone who never returns stays (a hash and times, no IP). Ask the lawyer (L9), or add a clean-up later. `../docs/data-inventory.md`, row 2. |
| 23 | Report copies, requests and the admin log have no retention rule | A report keeps a copy of the reported profile; requests have no timer; the admin log keeps account numbers for ever and addresses until the account is deleted. Together with items 9 (c), 10 and 18. Questions L7 and L8. |
| 24 | Real email must work before any real user, and these sentences change back | Today MetrikXI sends no real email. Before any real person signs up, a mail server must be chosen (after the lawyer's answer, item 9 (b)) and tested, and then every sentence that says email is off must be changed back, together: M1 to M9 (Forgot, Confirm, Sign up, Log in), the three API constants (`RESET_REQUESTED`, `VERIFICATION_REQUESTED` in `backend/app/routers/recovery.py`, `ACCOUNT_REQUEST_RECEIVED` in `backend/app/routers/auth.py`) with their tests, and the four confirm-email cards (W1 to W4) and the two "Ask for a new link" buttons (B1, B2), and the Email section of the privacy notice, which says "Email is not switched on yet" (a new file and a new version name in `docs/legal`). Until then no real person can confirm an email, so none can publish a profile or send a request: only the owner's `verify_link` and `reset_link` commands work. Do not point those pages to the Gmail inbox. |
| 25 | Re-check text size on desktop before real users | From 1440px wide the page is scaled to 75% (difference 13), so text drawn at 11 to 18px shows at about 8 to 13.5px. The owner accepted this on 16 December 2026 with no floor. Look at it again with real people before launch. |

## Narrow screens (there is no mobile design)

Only to avoid sideways scrolling or a broken row:

- Header: wraps as the artboard's own flex row does. "Log in" and "Sign up" wrap together.
- Offside: below about 880px wide the 150px headline shrinks with the window, and the
  drawing moves under the text and shrinks to fit.
- Editor and own view, below 600px: smaller headlines, the step list takes the full
  width and the card has less padding. Below 420px the pitch spots are 44px, so that
  they do not overlap.
- Home, How it works, Rules and the Privacy notice: below 900px the three columns of Home's steps, of the
  rules and of the notice's cards stack into one. How it works' two sides wrap as the artboard's own row does.
- The same pages, below 600px (the notice's cards also have less padding): smaller headlines (Home 64px, the others 56px,
  "Pick your side." 56px with 28px padding) and no fixed height on Home's top block.

Quiz (steps 8 and 14): below 760px the four cards are one across; below 600px a
smaller headline; below 480px a smaller pitch and title in each card.

Signal (step 15): below 900px the three cards and the two panels stack; below 600px a
smaller headline and less padding.

Discover (steps 11 and 12): below 900px the cards are two across and the filter column
takes the full width; below 600px one across and a smaller headline.

Log in (B5): below 600px a 56px headline, 24px padding in both panels and no 640px
minimum height.

Sign up (B5): below 600px a 56px headline and 24px padding in the two cards and the form.

Forgot password, Reset password and Confirm email: below 600px a 56px headline and 24px padding in the card. The card and boxes are one across down to 320px.

## Noted, nothing changed

- Accepted by the owner on 14 December 2026: an admin who was a player before, and still
  has a published profile, sees "Save to Shadow XI" on their own page. The page cannot
  tell that it is theirs without a change to the API.
- Accepted by the owner on 14 December 2026: the Talent twins page is 1px wider than the
  screen at 320px. It is the same without the Save buttons.
- FormGuide: the artboard content is 1460px high, its board 1260px.
- Talent twins: the artboard content is 1178px high, its board 1150px.

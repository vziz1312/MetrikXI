# MetrikXI design canvas: source of truth for the Open talent build

Canvas: https://claude.ai/artifact/BKQck7aJ3DaJVPnv3CNRsF  (artboards saved here on 2026-12-07; canvas.json lists boards and sizes)
Each .dc.html file is plain HTML with inline styles. It opens directly in a browser (ignore the support.js tag).
Three artboards change with state: features/Quiz, features/Signal and core/SignUp. Their options, texts and colours per state are in the
<script type="text/x-dc"> block at the bottom: read it. Quiz shows question 2 selected = "On the wing"; Signal shows "Open to trials";
SignUp shows "Talent". Build every state listed in the script.

## The rule: zero differences
The built page must be identical to its artboard in: colour palette, font families, font weights, font sizes, line heights,
letter spacing, spacing, sizes, radii, positions, order, words, punctuation and capitalisation. No rounding, no "close enough",
no rewording, no improvements. If something in the artboard looks wrong, build it as drawn and tell the owner.

## How to build (mandatory)
1. Tokens first. Scan every artboard and list every colour, font family, weight, size, line height, radius and spacing value that appears.
   Put them in one tokens file (SCSS variables). The app may only use values from that list.
2. Port the markup 1:1: same element structure, same text, same inline-style values moved to component SCSS classes with the SAME numbers
   in px as the artboard. Do not convert units, do not "clean up" values.
3. Fonts: Big Shoulders Display and Barlow, self-hosted with the same weights the artboards use.
4. Artboards are drawn at their own width (see canvas.json, mostly 1280). Match them exactly at those widths. The canvas has no mobile or tablet
   design: do not invent one silently; stack columns only where needed to avoid horizontal scroll, and list every such place for the owner.
5. Proof, not opinion. For each screen compare it with its artboard:
   a) screenshot both at the artboard width (artboard file opened directly in the browser, the Angular route with the artboard's own text
      loaded as a dev-only fixture) and run a pixel diff;
   b) compare the box (x, y, width, height) and computed font/colour of every text element.
   Report the numbers. A screen is finished only at 0 differences (anti-aliasing noise under 0.05% may be reported separately).
   If a tool is needed (for example Playwright as a dev dependency), ask the owner first.
6. End each screen's report with a fidelity note: artboard name, diff result, and every difference left (should be none).

## Rendering the artboards correctly (reference screenshots)
An artboard file is only a valid reference when it is rendered like in the canvas:
- Viewport width = the artboard width from canvas.json (1280 for almost all). Never a phone or a narrow window.
- The fonts must be loaded before the screenshot: Big Shoulders Display and Barlow, same weights as in the file (check the font link in the file's <helmet>).
  Install them locally (the project's self-hosted font packages) and wait for document.fonts.ready. If the font is missing, the page falls back to
  Roboto or Arial and the reference is WRONG.
- Do not open the files with a phone file viewer or a viewer that blocks external fonts: it shows fallback fonts and a stacked layout. That is not the design.
- Reference and app screenshots must use the same browser, the same width, the same device pixel ratio and the same fonts.
- Before any comparison, take one reference screenshot of core/Home at 1280 and show it to the owner to confirm it matches the canvas.

## Differences that cannot be avoided (the only ones allowed)
- Data: names, ages, cities, clubs, quotes, dates and counts come from real data, not the artboard's mock data. Layout and text styling stay identical.
- Under-18 accounts and anything needing a guardian: not available before the guardian phase. The sign-up screen, the guardian screen and the
  "Under 18?" lines ship together, exactly as drawn, when that phase is built. Until then Sign up is built from its artboard for
  adults only, with the differences in ../APPROVED-DIFFERENCES.md.
- Features that do not exist yet: a dashboard or other feature page is linked publicly only when that feature works. Home, How it works
  and Rules are public already (step 10b), with approved wording and hidden pieces so that every word is true today. Each change is in
  ../APPROVED-DIFFERENCES.md; the drawn words and pieces come back as the features arrive.
- Contact details of anyone are never shown publicly (the artboards respect this already).

## Owner decisions (build as drawn unless ../APPROVED-DIFFERENCES.md says otherwise; never change silently)
1. Percent fit and "% similar" values: build as drawn, using one simple documented formula proposed in the plan and approved by the owner.
2. "Full profiles get three times more scout views." and similar claims: built as drawn; to be backed by data or removed before public launch.
3. Promises such as "VAR check takes under a day" and "we review every report within 24 hours": not on the public pages (step 10b).
   Bring one back only when the feature exists and the owner confirms they can keep it.
4. "Concept, fictional data" is not on the real site. The footer tagline reads "Scout talent. Or get scouted.".

## Screen to route map
| Artboard | Route | Phase |
|---|---|---|
| core/SignUp | /register | built for adults |
| core/Guardian | /register/guardian | 4 |
| core/LogIn | /login | adapt existing |
| core/TalentEdit | /open-talent/profile/edit | 2a |
| core/TalentProfile | /open-talent/:id | 2a |
| core/Discover | /open-talent (scouts) | 2a |
| features/Quiz | /open-talent/profile/quiz | 2a |
| features/Signal | /open-talent/profile/signal | 2a |
| features/Main-TalentTwins | /open-talent/:id/twins | 2a |
| features/Offside | match-day states | 2a |
| core/Home, HowItWorks, Rules | /, /how-it-works, /rules | built (10b); full wording when their features exist |
| core/TalentHome | /open-talent/dashboard | 2b |
| core/ScoutHome, ScoutVerify | /scout/dashboard, /scout/verify | 3 |
| core/ContactRequest, TalentInbox, Messages, Notifications, Settings, Admin | request flow, /open-talent/requests, /messages, /notifications, /account, /admin | 3 |
| features/CoachWord, FormGuide | endorsements, match log | 3 |
| features/TrialCard, ShadowXI, Challenges, TalentMap, GemRadar, ScoutBrief | later | later |

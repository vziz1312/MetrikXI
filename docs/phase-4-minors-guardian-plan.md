# PAUSED: do not build any of this before a lawyer has advised

**Status: paused by the owner on 10 December 2026. Nothing here is built. MetrikXI stays for people aged 18 and over.**

This is the plan as proposed, kept for later. It is not approved, and none of its open decisions is answered.

## Why it is paused

Tunisian Organic Law 2004-63 on personal data ([French text](https://www.ins.tn/sites/default/files/2020-04/Loi%2063-2004%20Fr.pdf)):

- **Article 28:** a child's personal data may be processed only with the guardian's consent **and the family judge's authorisation**. The judge may also order processing without the guardian's consent in the child's interest, and may withdraw the authorisation at any time.
- **Article 87:** breaking the first paragraph of article 28 is punished by two years' imprisonment and a fine of 10,000 dinars.

An emailed approval link, as the design draws it, gives at most the first of the two. The text was read from one published copy; later amendments were not checked, and this is not legal advice.

## 0. What the design draws

| Artboard in `design/canvas-spec` | What it draws |
|---|---|
| `core/SignUp` | "Step 1 of 3", "Pick your side.", Talent and Scout cards, Email, Password, Date of birth, a Privacy and rules checkbox, "Create my account". For talents: "Under 18? We will ask a parent or guardian to approve your account on the next step." No name field |
| `core/Guardian` | "Step 2 of 3 · under 18", "A yes from home.", "You are 17, so a parent or guardian approves your account. They are also copied on every scout request until you turn 18.", full name, "Phone or email", Mother / Father / Legal guardian, "Send approval link", four ticks under "What they will see", "Waiting for approval", "Sent to Leila · reminder in 24 h" |
| `core/HowItWorks` | "Sign up as a talent. Under 18? A parent says yes first." and "Yes. A parent or guardian approves your account and is copied on every scout request." |
| `core/Rules`, 04 | "A guardian approves the account and is copied on every request." |
| `core/ContactRequest`, `core/Messages`, `core/ScoutHome` | "U18" badge, "Ziad is under 18. His guardian is copied on this request and the chat.", "guardian copied" |

Not drawn: step 3, the page the guardian opens, any email, withdrawal, declined or expired states. The older `design/Guardian.dc.html` shows a guardian approving a scout's request; it is reference only.

Ages: no artboard states a minimum. Players shown are 16 and 17, and one later feature (`features/GemRadar`) has a "15–18" search. Proposed: 16 to 17, with under-16s refused and nothing kept.

## 1. What a 16 or 17 year old could do

| Step | Before approval | After approval |
|---|---|---|
| Sign up | Talent only. Scouts and admins must be 18 or over | |
| Log in, confirm email | Yes | Yes |
| Ask a guardian | Yes, once their own email is confirmed | |
| Profile, quiz, signal, clips | No, so no profile data is collected | Yes, with the limits below |
| Publish | No | Yes |
| Be found | No: absent everywhere | Verified scouts and admins only |
| Public link | Off | Forced off until 18 |
| Be contacted | No | No: contact requests do not exist yet |
| Report a profile | Yes (safety is never gated) | Yes |

Having no inbox does not guarantee "no contact". A scout could reach a child through a linked Instagram or TikTok account. The text filter blocks email addresses, links and phone numbers, but not "@name". Proposed for under-18s: YouTube and Vimeo clips only, and no "About you" text. Even then, a video channel can lead to the child.

## 2. The guardian

1. Sign-up ends at Log in, as today, so it never reveals whether an address is taken. A signed-in minor then lands on the Guardian screen.
2. The guardian gets an email with the child's name and a link, valid 7 days. The address must differ from the child's. Sends are rate limited.
3. The page shows what MetrikXI is, who could see the profile, what is stored, and that the check is limited. Approving needs a tick ("I am the parent or legal guardian") and a button press, so an email scanner opening the link approves nothing.
4. After approval they get a manage link: see the profile as scouts see it, withdraw approval, or delete the account. If lost, they type their email and get a new one, with the same reply whether or not the address is known.
5. Withdrawal hides the profile at once and returns it to a draft.
6. They never see the password or the quiz answer.

**What cannot be checked:** that the person is the parent, that the address is not the child's second one, or that the date of birth is true. A child can claim to be 18. The site and emails must never say "verified guardian".

## 3. Data model

A new numbered migration (the next free number) with a table `accounts.guardian_consents`, one row per minor:

- `user_id` (deleted with the account)
- `guardian_name`, `guardian_email`, `relationship`
- `status`: `pending`, `approved`, `declined`, `withdrawn` ("expired" is worked out from the date)
- `requested_at`, `link_hash` (hash only), `link_expires_at`, `decided_at`, `withdrawn_at`
- `decided_by` (`guardian` or `owner`), `owner_note`, `terms_version`

It also adds the new `accounts.admin_log` actions. No "is a minor" flag is stored; it comes from the date of birth.

### Retention (proposed, not decided)

| Case | Proposed retention |
|---|---|
| Never approved, or declined | Whole account deleted after 14 days |
| Withdrawn | Hidden at once, account deleted after 30 days |
| Turns 18 | Guardian's data deleted; public link stays off until the player turns it on |
| Account deleted | Profile, consent, sessions, emailed links and reports on it are deleted too |

- There is no scheduler, so cleanup would run when someone signs up or logs in, plus an owner command. On a quiet site, "14 days" can run late.
- No account deletion exists yet.
- `accounts.admin_log` keeps the email address after deletion, and backups keep everything.

## 4. API and rules

**One visibility rule:** published, not disabled, and either 18 or over, or 16 to 17 with an approved consent. Anyone who is not a verified scout or an admin also needs 18 or over and the public link on. The list, profile, twins and reports all use it, with the same 404 as now.

Endpoints:

- `POST /auth/register` accepts players of 16 and 17.
- `POST /auth/login` and `GET /auth/me` add a guardian state.
- Writes under `/talents/me/*` need approval; unpublish always works.
- New: the minor's request and resend; the guardian's view, approve, decline, withdraw, delete and new link.

**Off switch:** a setting `ALLOW_MINORS`, off by default. Off means no minor can sign up and none is visible.

Code that assumes adults only today:

| Part | Files |
|---|---|
| Age rules | `app/services/auth.py`, `app/talents/age.py`, `app/routers/auth.py` |
| Visibility | `app/talents/public_repository.py` (`VISIBLE`, detail, twins), `app/talents/report_repository.py` (its own public-link clause) |
| Routes | `app/talents/public.py` (age filter minimum, list, profile), `twins.py`, `reports.py`, `router.py` (publish), `errors.py` ("18 or over") |
| Sessions | `app/security.py`, `app/repositories/accounts.py` |
| Owner tools | `app/cli.py` (`make_admin` has no age check), `scripts/seed_dev.py` |
| Frontend | `auth/age.ts`, `pages/register/*`, `talent/discover/filters.ts` (youngest 18), `talent/profile-editor/profile-editor.ts`, `pages/home/home.html`, `pages/how-it-works/how-it-works.ts`, `pages/rules/rules.ts`, `tools/approved-wording.mjs` |
| Tests and docs | the age tests, `backend/README.md`, `PRODUCT.md` |

## 5. Frontend

Screens: the drawn Sign up and Guardian screens; waiting, declined, expired and withdrawn states; the guardian's page; the restricted editor; Discover ages from 16.

Proposed differences from the design (none approved):

| Drawn | Proposed | Why |
|---|---|---|
| No name field | Keep "Full name" | The API needs it |
| "Step 1 of 3" for everyone | Show steps only to under-18s | Adults have no step 2 |
| "Phone or email" | "Their email" | Only email is sent |
| "reminder in 24 h" | Removed; a "Send again" button | Nothing can send it on a timer |
| "your phone and address are never shown" | "your email and date of birth are never shown" | The others are not asked for |
| "pause or delete your account" | "hide the profile or delete the account" | Matches what would be built |
| "copied on every scout request" | "Scout requests are not available yet." | None exist |
| "anyone with your link" | Under 18: verified scouts and admins only | Safer |

Profiles stay labelled self-reported. Wording about scouts keeps "A check is not a guarantee".

## 6. Owner commands

`list_guardians`, `show_guardian`, `approve_guardian --note "how I confirmed it"`, `revoke_guardian`, `delete_account`, `purge_unapproved`. All keep the local-database guard and are logged. `list_reports` puts reports on under-18 accounts first.

## 7. Legal and safety questions (for the owner or a lawyer; none is decided)

1. Tunisia: the family judge's authorisation (article 28), how to get and record it, and the declaration to the data protection authority, the INPDP (article 7).
2. The minimum age and who counts as a child, in Tunisia and in each country where players live (the EU, Morocco, Algeria, Egypt, the Gulf).
3. Whether emailed consent is enough, or written or identity-checked consent is needed.
4. Whether a child's name, email and date of birth may be held before consent.
5. Sending data abroad (hosting, mail provider). Article 52 requires the INPDP's authorisation for a transfer, and for a child's data the request goes to the family judge.
6. Retention, including the admin log, backups and proof of consent after deletion.
7. FIFA and national rules on scouts and agents approaching minors.
8. The owner's duties when a report suggests a child is at risk, and who to contact.

## 8. Build steps (not to be started)

One commit each, on `feature/minors-guardian`:

1. Migration, age rules, off switch
2. Visibility rules, built before any minor can be created
3. Account deletion and cleanup
4. Sign-up and the approval gates
5. Guardian request and email
6. Guardian approve, withdraw and delete
7. Owner commands
8. Sign up screen
9. Guardian screen and waiting states
10. Guardian's page
11. Editor and Discover changes
12. Public wording, only after the owner approves the whole phase

Account deletion for adults (step 3) is planned separately and does not depend on this phase.

**Tests:** backend on `metrikxi_test` only, covering every age, consent state and viewer on the list, profile, twins and reports; identical 404s; 16th, 18th and leap-day birthdays; used and expired links; limits; deletion; the off switch. Frontend unit tests, and the design check at 0 differences for the two drawn screens apart from approved ones.

**Not part of it:** SMS, identity checks or paid services; contact requests or chat; new dependencies without asking. Real guardians could not be emailed until a mail provider is chosen (Phase 6).

## Open decisions (unanswered)

| # | Question | Recommendation made |
|---|---|---|
| 1 | Minimum age | 16 |
| 2 | May a minor build a draft before approval? | No |
| 3 | Public link for under-18s | Forced off |
| 4 | Clips for under-18s | YouTube and Vimeo only (safest: none) |
| 5 | "About you" for under-18s | Off |
| 6 | Must the owner also approve each minor before they are visible? | Yes at first, since email proves little |
| 7 | Retention of 14 and 30 days | Yes, subject to legal advice |
| 8 | Email the guardian when the profile is published? | Yes |
| 9 | The differences in section 5 | Approve |
| 10 | Build behind the off switch before legal advice? | Answered: **no**. The owner paused the phase |

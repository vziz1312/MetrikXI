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

## Pre-launch list

Left as drawn for now. Look at each one again before launch.

| # | Item | Detail |
|---|---|---|
| 1 | Log in: low contrast on the coral panel | The chalk "XI" of the wordmark on coral is 2.3:1 (3:1 is the minimum for large text; logos are exempt from that rule). |

## Narrow screens (there is no mobile design)

Only to avoid sideways scrolling or a broken row:

- Header: wraps as the artboard's own flex row does. "Log in" and "Sign up" wrap together.
- `core/Home` has no narrow-screen stacking yet. It is only in the design build;
  its three and four column rows must stack before it goes on the real site.

## Noted, nothing changed

- FormGuide: the artboard content is 1460px high, its board 1260px.
- Talent twins: the artboard content is 1178px high, its board 1150px.

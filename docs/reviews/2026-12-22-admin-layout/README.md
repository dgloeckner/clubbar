# Admin layout review — 2026-12-22

The visual record behind [#1094](https://github.com/dgloeckner/clubbar/issues/1094):
what the admin panel's navigation and list pages looked like when they were
reviewed, what was measured, and the target the owner approved.

There is no plan file and no ADR for this work. The epic is the status record;
this folder is what its issues point at.

## What was measured

All figures are from a 1280 × 800 window — a 13-inch laptop, and the reference
size for this rework — against a database of 64 members, 38 products and 230
bookings. Every name in the screenshots is generated.

| Finding | Measurement |
|---------|-------------|
| The list starts below the fold | Header 93 px, scheduler notice 166 px and footer 51 px are pinned. 490 of 800 px scroll. On Members the table starts 547 px into that area, so no row is visible on arrival — with or without the notice |
| The menu has no labels | At or below 1500 px the header shows eleven icons with a `title` and no `aria-label`, next to 480 px of empty header. Above 1500 px the labels appear and two sections move behind "Mehr" |
| Four list pages, four filter bars | Members, Products, Journal and Audit log each place search, filters and the result count differently, with four different controls for "one of several" |
| Pagination only at the end | 1546 px of scrolling on Members before the pager. Journal loads 20 rows while its page-size select reads 10: the select offers 10/25/50/100 and the page's default is 20 |
| Tall, inconsistent tables | Rows are 57 to 70 px for one line of text. Sortable headers are left-aligned, plain ones centred over left-aligned data. Three styles for row actions |
| Phone: notice and tiles before the list | The scheduler notice takes 304 of 844 px and does not scroll. The first member appears after about 500 px |

## Files

| File | What it shows |
|------|---------------|
| `01-before-members-1280.png` | Members on arrival. Header, notice, three stat cards, the missing-data box and the top edge of the filter card; no table row |
| `02-before-nav-1280.png`, `03-before-nav-1600.png` | The header at both sides of the 1500 px breakpoint |
| `04-before-filter-bars.png` | The filter bars of Members, Products, Journal and Audit log, top to bottom |
| `05-before-pagination.png` | Journal (page size reads 10, 20 rows loaded) above Members (no page-size control) |
| `06-before-members-table.png` | Header alignment and row height in the members table |
| `07-before-row-actions.png` | Row actions on Members, Products and Journal, left to right |
| `08-before-mobile-members.png` | Members on a 390 × 844 phone |
| `10-target-desktop-members.png` | **The approved target** at 1280 × 800: grouped sidebar, no header or footer bar, one-line notice, stats beside the tabs, missing data as quick filters, one filter bar, 44 px rows, pinned pagination. Ten full rows where there were none |
| `11-target-drawer-1024.png` | 769 to about 1100 px: a 48 px bar with a burger that opens the same sidebar as a drawer |
| `12-target-filter-bar.png` | The one filter bar, as each list page would fill it. The journal row shows a set filter |
| `13-target-pagination.png` | The pagination bar on its own |
| `14-target-scheduler-notices.png` | The two scheduler notices: one line each, the second one expanded |
| `15-target-mobile-members.png` | Members on a phone: 50 px header, two stat tiles, compact cards with both actions visible |
| `16-target-mobile-more-sheet.png` | "Mehr" on a phone: the grouped navigation as a bottom sheet, profile and sign-out at the end |
| `prototype.html` | The source of the `1x-target-*` images. Open it in a browser from this folder; it loads the logo from `admin-frontend/public/` by relative path |

The `1x-target-*` images are sketches in the panel's own colours
(`admin-frontend/src/styles/design-system.ts`), not screenshots of an
implementation. Where a number in them is not from the demo data — the journal
row's "187 von 230" — it is an example.

## Decisions

Taken by the owner on 2026-12-22, in this order, so that each could build on
the ones before it.

| # | Decision |
|---|----------|
| 1 | A 1280 × 800 laptop is the reference every page is measured against. A phone comes second. A tablet has to work and is not optimised for |
| 2 | All six findings are one piece of work, in this order: shell with sidebar, table density and pagination, the members page header, the shared filter bar, phone. Three small fixes go first on their own |
| 3 | Navigation has three stages: a fixed sidebar from about 1100 px, a burger with the same sidebar as a drawer from 769 px, and the bottom tab bar up to 768 px, where "Mehr" opens the grouped list as a bottom sheet |
| 4 | Three groups, Dashboard above them on its own: **Stammdaten** (Mitglieder, Anmeldungen, Produkte), **Kasse** (Buchungsjournal, Abrechnungen, Berichte), **System** (Einstellungen, Benachrichtigungen, Datensicherungen, Audit-Log) |
| 5 | On a desktop only the sidebar is pinned. No header bar; brand at the top of the sidebar, user and version at the bottom. The footer bar goes |
| 6 | Tracked as a GitHub epic with linked issues and these images as the reference. No plan file, no ADR; `plans/INDEX.md` carries one line pointing at the epic. A layout pattern is added to `admin-frontend/patterns/` |
| 7 | The sidebar does not collapse: 212 px, always open from the desktop breakpoint. Content stays capped at 1400 px |
| 8 | Sign-out is one click: an always-visible icon beside the name, neutral rather than red. The name links to the profile. On a phone both sit at the end of the "Mehr" sheet |
| 9 | The scheduler notice stays first on every page (#405) but scrolls with the content and is one line; the instructions open on demand. The mail-drain notice and the backup notice stay separate lines |
| 10 | Desktop rows are 44 px. Headers align the way their data does, amounts right. The header row stays put while the list scrolls |
| 11 | Page size defaults to 25 on every list; the audit log keeps 50. Every list offers 10/25/50/100, and the choice is remembered per list in the browser |
| 12 | The pagination bar is pinned to the bottom of the list: range and page size left, page numbers with one arrow each right. No first/last double arrows |
| 13 | Row actions stay visible, no overflow menu: 32 px icon buttons without a frame, each with a tooltip and an `aria-label`. Storno in the journal stays a text button at the same height |
| 14 | Members: the three stat cards become one line beside the tabs, the missing-data box becomes one line with two quick filters, and the "Daten" column becomes "Fehlt" and shows gaps only |
| 15 | One filter bar on every list: search left, each filter a select button showing its value, result count right, "Zurücksetzen" only while a filter is set. Date ranges become a select with fixed spans and a custom range |
| 16 | In the burger stage the bar is 48 px with the burger and the club name. The drawer dims the page and closes on navigation, Escape and an outside click. Tables stay tables |
| 17 | The phone header is 50 px with logo and club name only. The five bottom tabs stay as they are |
| 18 | Phone cards keep both actions visible, as two icon buttons with a 44 px touch target inside the card rather than a button row below it |
| 19 | On a phone two stat tiles sit side by side and "Letzte Abrechnung" is dropped. Pagination stays at the end of the list, unpinned |
| 20 | Journal's "Abrechnungsdatum" column becomes "Status". The package icon before every product name goes. A zero tab reads as a dash. Settings gets a gear, the audit log a list icon |

Colours and the dark theme are out of scope, and so is the role model:
`permitsPath` keeps deciding what a session may see, and a group with no
permitted entry is not rendered.

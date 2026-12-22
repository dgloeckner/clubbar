# Shell: Sidebar, Drawer and Phone Bar

**Status**: Active (#1097 and #1103, epic #1094)

The frame every page sits in. One navigation table, three placements, and as
little pinned to the screen as possible: the list a page exists for should
start above the fold.

## Three modes, by window width

| Width | Mode (`data-shell-mode`) | What renders |
|-------|--------------------------|--------------|
| ≥ 1100 px | `fixed` | `Sidebar`, 212 px, pinned on the left. Nothing else is pinned |
| 769–1099 px | `drawer` | A 48 px bar (burger + club name); the same `Sidebar` opens as a 248 px drawer over a dimmed page |
| ≤ 768 px | `phone` | A 50 px header (logo + club name), `BottomTabBar`, and `MoreSheet` behind its "Mehr" tab — see [The phone](#the-phone) |

`shellModeFor(width)` in `src/components/layout/shellMode.ts` is the one place
the thresholds live; `useShellMode()` follows the window. 1100 px is where a
212 px sidebar still leaves the content column ~840 px after the gutter — the
members table, the widest list, has to fit there (#1099 sizes its columns
accordingly).

## Rules

1. **No header bar, no footer bar from 769 px.** The brand is the sidebar's
   head; its foot is the admin's name (→ `/profile`) on a row of its own, then
   the version and an always-visible neutral sign-out icon button.
   **Names wrap, they are not cut**: a club name carries its environment at the
   end ("… (INT)") and an account without a display name shows its address. The
   version goes through `shortBuildVersion()` (`dev-<7 characters>`, the full
   commit in the tooltip), and the sidebar never scrolls sideways.
2. **Only the sidebar is pinned.** The content column (`<main>`) scrolls; its
   1400 px cap and gutter live on the inner `page-content` wrapper. Anything
   that used to sit between header and content — the scheduler notice — is
   inside the scrolling column and scrolls away with the page.
3. **Entries come from `NAV_SECTIONS` only**, through `sidebarBlocks(roles)`:
   Dashboard ungrouped, then *Stammdaten*, *Kasse*, *System*. Role filtering is
   `permitsPath` (see [role-visibility.md](./role-visibility.md)); a group with
   no permitted entry is not rendered. `Sidebar.tsx` names no `path:` of its
   own — `navSections.test.ts` fails if it does.
4. **Every entry shows its label** at every width from 769 px. There is no
   icon-only variant and no measured overflow menu (the `DesktopNav` of #742 is
   gone).
5. **The drawer** (`SidebarDrawer`) opens from the burger, moves focus to its
   first link, keeps Tab inside while open, and closes on navigation, Escape and
   a click on the scrim — focus returns to the burger. Closed, it is not
   rendered at all.

## The phone

Up to 768 px (#1103). The same idea as the sidebar — as little pinned as
possible, one navigation table — in a phone's shape.

1. **The header is 50 px and holds the brand only**: logo and club name, a link
   home. No sign-out button, no user badge, no subtitle. It was 76 px for a
   60 px logo and a sign-out button.
2. **The tab bar is unchanged**: the sections marked `mobile: 'primary'` in
   `NAV_SECTIONS`, the registrations badge on its tab, and "Mehr". "Mehr" is
   always rendered, whatever the session may open, because sign-out is behind
   it.
3. **"Mehr" opens `MoreSheet`**, a bottom sheet above the tab bar with the
   *whole* navigation — `sidebarBlocks(roles)`, so the same groups, the same
   role filter and the same "no heading over nothing" as the sidebar — then a
   rule, then **Profil** and **Abmelden**. Every row is 44 px.
4. **It closes** when a row is followed, on a tap on the dimmed page, on Escape
   and on "Mehr" again; focus moves into it on open and back to "Mehr" on
   close. Closed, it is not rendered. While it is open "Mehr" is the lit tab.
5. **Nothing else is pinned.** A list's pagination is at the end of the list,
   not stuck to the screen ([table-implementation.md](./table-implementation.md)).

Budget, for a list page at 390 × 844: the header (50) and the tab bar (56)
leave 738 px. The members page starts its first card 279 px below the top of
its own content and shows four 89 px cards under a one-line notice — see
`MemberCard` in [components.md](./components.md) and
`tests/admin-mobile/phone-shell.spec.ts`.

## Test ids

| Element | Test id |
|---------|---------|
| Shell root (carries `data-shell-mode`) | `app-shell` |
| Sidebar / its nav | `sidebar` / `desktop-nav` |
| Entry | `nav-<id>` (unchanged) |
| Group heading | `sidebar-group-<master-data\|cash\|system>` — deliberately not `nav-…`, which the E2E suite enumerates as sections |
| Brand | `header-logo-link`, `header-logo`, `header-brand-name` (old header ids, kept) |
| Name → profile / sign-out | `header-user-badge` / `header-logout-button` (kept) |
| The name itself | `header-user-name` |
| Version | `app-version` |
| Burger / drawer / scrim | `shell-burger` / `sidebar-drawer` / `sidebar-scrim` |

On a phone:

| Element | Test id |
|---------|---------|
| Header | `phone-header` (with `header-logo-link`, `header-logo`, `header-brand-name`) |
| Tab bar / a tab / "Mehr" | `bottom-tab-bar` / `tab-<id>` / `tab-more` (unchanged) |
| Sheet / dimmed page | `more-sheet` (was `tab-more-popup`) / `more-sheet-scrim` |
| Sheet row, section with no tab | `tab-<id>` (unchanged from the old popup — `tab-settlements`, `tab-profile`, …) |
| Sheet row, section that also has a tab | `more-sheet-<id>` — so `tab-<id>` still names one element |
| Sheet heading | `more-sheet-group-<master-data\|cash\|system>` |
| Registration count in the sheet | `more-sheet-registrations-count` |
| Sign-out | `more-sheet-logout` (`header-logout-button-mobile` is gone) |

In E2E, go through `MainLayoutPage` (`getVisibleNavTestIds`,
`getVisibleNavGroupTestIds`, `openNavItem`): they open the drawer first when
the viewport puts the nav behind the burger. For a phone it has
`openMoreSheet`, `getMoreSheetEntryTestIds`, `getMoreSheetGroupTestIds`,
`openMoreSheetEntry`, and `clickLogout` signs out through the sheet.

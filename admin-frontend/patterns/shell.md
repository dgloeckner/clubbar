# Shell: Sidebar, Drawer and Phone Bar

**Status**: Active (#1097, epic #1094)

The frame every page sits in. One navigation table, three placements, and as
little pinned to the screen as possible: the list a page exists for should
start above the fold.

## Three modes, by window width

| Width | Mode (`data-shell-mode`) | What renders |
|-------|--------------------------|--------------|
| ≥ 1100 px | `fixed` | `Sidebar`, 212 px, pinned on the left. Nothing else is pinned |
| 769–1099 px | `drawer` | A 48 px bar (burger + club name); the same `Sidebar` opens as a 248 px drawer over a dimmed page |
| ≤ 768 px | `phone` | The phone header and `BottomTabBar` |

`shellModeFor(width)` in `src/components/layout/shellMode.ts` is the one place
the thresholds live; `useShellMode()` follows the window. 1100 px is where a
212 px sidebar still leaves the content column ~840 px after the gutter — the
members table, the widest list, has to fit there (#1099 sizes its columns
accordingly).

## Rules

1. **No header bar, no footer bar from 769 px.** The brand is the sidebar's
   head; the admin's name (→ `/profile`), an always-visible neutral sign-out
   icon button and the version are its foot.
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

## Test ids

| Element | Test id |
|---------|---------|
| Shell root (carries `data-shell-mode`) | `app-shell` |
| Sidebar / its nav | `sidebar` / `desktop-nav` |
| Entry | `nav-<id>` (unchanged) |
| Group heading | `sidebar-group-<master-data\|cash\|system>` — deliberately not `nav-…`, which the E2E suite enumerates as sections |
| Brand | `header-logo-link`, `header-logo`, `header-brand-name` (old header ids, kept) |
| Name → profile / sign-out | `header-user-badge` / `header-logout-button` (kept) |
| Version | `app-version` |
| Burger / drawer / scrim | `shell-burger` / `sidebar-drawer` / `sidebar-scrim` |

In E2E, go through `MainLayoutPage` (`getVisibleNavTestIds`,
`getVisibleNavGroupTestIds`, `openNavItem`): they open the drawer first when
the viewport puts the nav behind the burger.

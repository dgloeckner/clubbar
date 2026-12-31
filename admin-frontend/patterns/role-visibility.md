# Role-Aware Navigation and Page Access

**Purpose**: show each admin office only the panel it can use, land it
somewhere it can work, and name the refusal when it reaches a page it may not
open.

**Design**: [ADR-0044](../../adr/0044-tiered-admin-roles.md) · issue
[#516](https://github.com/dgloeckner/clubbar/issues/516)

---

## The one rule

**This is not enforcement.** The backend's `RouteRoleMap` refuses every request
on its own, and it would still refuse them if this whole file were deleted.
What lives here is the panel not showing doors that answer 403 — a courtesy and
a usability decision, never the control.

That is why hiding is safe to do casually and why *relying* on it never is: any
page may still receive a 403 for reasons the client cannot predict (a role
revoked while the tab was open), which is what the refusal screen is for.

---

## Where the table lives

`src/utils/adminRoles.ts` maps a section path to the roles that may open it:

```typescript
export const SECTION_ROLES: Record<string, AdminRole[]> = {
  '/dashboard': TREASURY,
  '/products': BAR,
  '/audit-log': ADMIN_ONLY,
  // ...
}
```

Two rules, both taken from the server-side map:

1. **Default-deny** — a path with no entry is `admin`-only. A section added
   without a classification is invisible to the lesser roles until somebody
   grants it in a diff a reviewer sees.
2. **Grants are additive** — holding several roles is the union of them. There
   are no deny rules.

Sub-routes inherit their section: `/members/excluded` is covered by
`/members`, so only section roots appear in the table.

---

## Adding a page

1. Add the route in `App.tsx` inside a `ProtectedRoute` — that is what renders
   the refusal screen for a caller whose roles do not cover it.
2. **Add one entry to `NAV_SECTIONS`** in
   `src/components/layout/navSections.tsx`. Both navigations render that table
   — `Sidebar` from 769px (fixed or as a drawer), `BottomTabBar` and its
   `MoreSheet` on a phone —
   so a section
   cannot arrive on one surface and be missing from the other. It used to be
   two literal lists, and `/registrations` reached the header alone: classified,
   routed, permitted, and on a phone reachable by nothing but typing the URL.
   Neither component may name a `path:` of its own; `navSections.test.ts` fails
   if one does.
   - `group` puts it under a sidebar heading (`masterData`, `cash`,
     `system`); only Dashboard and the profile are `null`, and the test fails
     for any other section without one. A heading with nothing permitted
     under it is not rendered (`sidebarBlocks`), so an office never sees an
     empty "System". See [shell.md](./shell.md).
   - `mobile: 'primary'` is a tab in the bar, `'more'` is its popup. The bar
     holds a handful of icons; everything else is one tap further in.
   - `shortLabelKey` is for the bar's 9px labels — an abbreviation beats an
     ellipsis in the middle of a German compound.
   - `desktop: false` is for `/profile` only: the sidebar reaches it through
     the admin's name at its foot, and a nav entry would be a second door to the same page.
3. **Add the path to `SECTION_ROLES`.** `navSections.test.ts` and
   `adminRoles.test.ts` check the table both ways — a section in `NAV_SECTIONS`
   that nothing classifies, and a classified section no navigation reaches —
   so step 2 without step 3 is a red build rather than a silently `admin`-only
   entry, and step 3 without step 2 is a red build rather than a section only a
   URL can open.
4. Pick the roles from what the *page's endpoints* are granted in
   `backend/src/Modules/Auth/Domain/RouteRoleMap.php`. A page that fans out to
   several endpoints takes the intersection: showing a page whose sidebar panel
   answers 403 is worse than not showing the page.

## One level further in: the Settings tabs

`/settings` is the one page whose content is not all one office's: the limits
are the Kassenwart's, everything else is `admin`-only. So the same two rules —
default-deny, additive — are applied once more inside the page, by two tables
in `src/utils/adminRoles.ts`:

| Table | Answers | Keyed by |
|-------|---------|----------|
| `SETTINGS_SECTION_ROLES` | Who may see a *section* — one self-contained panel (the SEPA form, the key list) | Section id, published as `settings-section-<id>` |
| `SETTINGS_TABS` | Which sections a *tab* carries, and the order of the tabs | Tab id, which is the URL (`/settings/<id>`) and `settings-tab-<id>` |

**A tab is a heading, not a grant.** It is shown when the caller may see at
least one of its sections, and it shows only those. That is what lets Limits
and the SEPA form share the Payments tab without sharing a grant: a Kassenwart
opens Payments and finds Limits.

| Tab | Sections |
|-----|----------|
| `terminals` | `terminals` |
| `club` | `instance`, `self-registration` |
| `payments` | `sepa`, `limits` |
| `mail` | `mail` |
| `admin-users` | `admin-users` |
| `security` | `security`, `credentials` |

The open tab is the URL, never component state. `/settings` and a tab the
caller holds no section of both redirect (`replace`) to `firstSettingsTab()`,
so a forwarded link cannot render a refused panel or strand anybody on an
empty page.

### Adding a section

1. Render it in `SettingsPage.tsx` inside `<SettingsSection id="…">`, guarded
   by `shows('…')`. Pass `title` only when the panel has no heading of its own.
2. Classify it in `SETTINGS_SECTION_ROLES`, from what its endpoints are
   granted in `RouteRoleMap` — the same rule as step 4 above.
3. Put it on exactly one tab in `SETTINGS_TABS`. Prefer an existing tab; a new
   one needs an entry in `TAB_PRESENTATION` and `settings.tabs.<id>` in both
   locale files.

`adminRoles.test.ts` fails when a rendered section is not classified, when a
classified one is not rendered, and when a section sits on no tab or on two.

### Linking into Settings

Link to the section, not to the page: `settingsPathFor('credentials')` returns
`/settings/security`. A bare `/settings` opens whichever tab is first, which is
how three dashboard warnings about three different things once all opened the
admin accounts. The path follows the section if it is ever moved to another
tab.

## Landing

`landingPath(roles)` answers where "home" is for a session: the first page the
caller may actually open. `LoginPage` navigates there after login, MFA and TOTP
enrolment, `/` redirects there, and so does the 404 fallback.

The roles come off the `AuthResult` those calls return, **not** off
`useAuth().roles` — the navigation happens in the same tick the state is set,
so the context value in scope is still the previous render's.

## Refusing

`ProtectedRoute` renders `InsufficientRolePage` in place of the page when
`permitsPath()` says no. It renders *inside* the layout rather than
redirecting: a redirect leaves the caller on a working page with no explanation
of why the one they asked for vanished, and makes a stale bookmark
unfixable.

## When the roles change mid-session

A 403 carrying `insufficient_role` is not a broken request — it is the server
disagreeing with what the panel believes. `src/api/client.ts` reports those to
a handler `AuthProvider` registers, which re-reads the profile and updates the
roles. The navigation and the route guard then correct themselves; nobody is
logged out, because the session is perfectly alive.

The refresh is single-flight: the profile call is itself role-gated, so a
role-less account's refresh would 403 and ask for another one.

## Testing

- Pure logic (the table, parsing, landing, the completeness property):
  `src/utils/adminRoles.test.ts`.
- Behaviour: `e2etests/tests/admin/role-navigation.spec.ts` mints an admin per
  office via `createIsolatedAdmin(playwright, prefix, roles)` and asserts the
  whole visible nav set, not one entry at a time — a per-entry assertion
  quietly misses an entry that should *not* be there.
- The Settings tabs: the same spec asserts the whole tab set *and* the whole
  section set per office; `settings-tabs.spec.ts` holds the addresses (deep
  link, reload, back button, unknown tab).

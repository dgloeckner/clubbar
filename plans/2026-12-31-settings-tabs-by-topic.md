# Settings: Six Tabs by Topic, Each With an Address

**Status**: Implemented (M1–M5 done and each verified — see the result lines)
**Requested by**: the owner, 2026-12-26 (proposal) and 2026-12-31 (go-ahead); no issue
**Scope**: admin frontend, plus the copy that names a tab (two mails, one error
message, docs, use cases). No API, schema or grant change.

## Why

The Settings page had eight tabs in the order they were built:
Admin Users · SEPA Configuration · Terminals · Security · Keys · Instance · Mail · Limits.

| Finding | Consequence |
|---------|-------------|
| "Keys" carried three unrelated things: the IBAN encryption keys, the terminal tokens, and the self-registration switch with its poster | Nobody asking "is registration switched on?" looks under Keys |
| The terminals were listed twice — on Terminals and again under Keys — both with the same rotate action (`POST /terminals/{id}/rotate-token`) and the same anomaly panel | Two places to keep in step, and only one of them said a rotation was still pending |
| "Instance" was a tab for a single field | A tab that is one input |
| The open tab was component state | Three dashboard warnings (key expiring, SEPA incomplete, terminal anomaly) all linked to `/settings` and opened Admin Users; a reload went back to the first tab |
| The mail form was fourteen fields in one column | The scheduler interval sat between the reply-to address and the logo |

## Decision

Six tabs, grouped by what an admin is trying to do. The grants do not move.

| Tab (`/settings/<id>`) | Sections | Came from |
|------------------------|----------|-----------|
| `terminals` | `terminals` | Terminals + the "Terminal tokens" block of Keys |
| `club` | `instance`, `self-registration` | Instance + the self-registration block of Keys |
| `payments` | `sepa`, `limits` | SEPA Configuration + Limits |
| `mail` | `mail` | Mail, with two headings inside the form |
| `admin-users` | `admin-users` | Admin Users |
| `security` | `security`, `credentials` | Security + the key list of Keys |

Decisions the owner confirmed with the proposal:

1. **Limits goes on Payments**, not on a tab of its own. So a tab can carry
   sections with different grants, and the grant therefore lives on the
   *section*: `SETTINGS_SECTION_ROLES` keeps the keys the old tab table had
   (plus `self-registration`, `admin`-only, which was a block inside
   `credentials`), and `SETTINGS_TABS` is a grouping laid over it that grants
   nothing. A Kassenwart opens Payments and finds Limits alone.
2. **Terminals is the first tab** — the only one with live state. A Kassenwart
   lands on Payments.

Not done, deliberately:

- **The sidebar is unchanged.** Renaming "Benachrichtigungen" (it is the mail
  outbox) was offered as a separate decision and not taken up here.
- **No field moved between endpoints.** The mail footer's club name, address
  and logo stay in the mail form; moving them to Club would make one form save
  to two endpoints.
- **No ADR's wording was changed.** ADR-0007, 0011, 0034, 0036, 0041, 0047 and
  0052 still say "Settings → SEPA Configuration", "Settings → Instance",
  "Security & Credentials" and "Settings → Limits" where they describe the
  screen as it was when decided. The owner's decision of 2026-12-31: leave
  that text as written and add one dated note per ADR naming the tab it is on
  now. ADR-0036's note also records the one sentence the regrouping
  contradicts — terminal tokens are no longer managed from the same page as
  the IBAN keys.

## Milestones

- [x] **M1 — The tables.** `SETTINGS_SECTION_ROLES`, `SETTINGS_TABS`,
  `settingsSectionsFor`, `settingsTabsFor`, `firstSettingsTab`,
  `settingsPathFor` in `admin-frontend/src/utils/adminRoles.ts`.
  *Result*: `adminRoles.test.ts` 47/47 — incl. every classified section on
  exactly one tab, every rendered section classified and vice versa, the
  Kassenwart's Payments tab showing `limits` and not `sepa`.
- [x] **M2 — The page.** `SettingsPage.tsx` renders six tabs from
  `SETTINGS_TABS`, the open tab is `/settings/:tab?`, each section sits in a
  `SettingsSection` (`settings-section-<id>`), `/settings` and a tab the caller
  holds no section of redirect to their first tab. Limits got its own `saving`
  flag now that it shares a tab with the SEPA form.
  *Result*: `tsc --noEmit` clean, `eslint src` 0 errors, vitest 946/946.
- [x] **M3 — One list of terminals.** The Terminals table shows the
  pending-rotation marker (`has_pending_token`) and the days left; the
  duplicate `TerminalCredentials` list and its locale keys are deleted.
  *Result*: `settings-terminals.spec.ts` 16/16, incl. the marker appearing on a
  row after a rotation and the step-up gate on the rotate button.
- [x] **M4 — Links and copy.** The three dashboard warnings link through
  `settingsPathFor()`; the credential-expiry and key-event mails, the
  "no active key" error and `tools/keypair-generator.html` name
  "Settings → Security"; docs and use cases name the new tabs.
  *Result*: backend Unit 3537/3537 (6 skipped, as before); the unit suite fails
  on a dashboard link to a bare `/settings`.
- [x] **M5 — End to end.** Page object and specs follow the new tabs;
  `settings-tabs.spec.ts` is new (deep link loads its section from the API,
  reload stays, back button walks the tabs, unknown tab lands on the first,
  self-registration is on Club and nowhere else); `role-navigation.spec.ts`
  asserts the tab set *and* the section set per office, and that a Kassenwart
  following a link to an admin-only tab is taken to their own.
  *Result*: `admin-chromium` + `admin-mobile` 474/474, 0 flaky (4 workers).

## Test commands

```bash
cd admin-frontend && npx tsc --noEmit && npx eslint src && npx vitest run
cd backend && php8.3 vendor/bin/phpunit -c phpunit.xml --testsuite Unit
cd e2etests && npx playwright test --project=admin-chromium --project=admin-mobile --trace off
```

## References

- `admin-frontend/patterns/role-visibility.md` — "One level further in: the Settings tabs"
- ADR-0044 (roles), ADR-0047 (the Kassenwart's slice of Settings)
- UC-A54, UC-A64, UC-A65, UC-A69, UC-A70, uc-sepa-01, uc-sepa-02

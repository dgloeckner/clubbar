# Curated Reports Page

**Use case**: [UC-A50](../use-cases/admin/UC-A50-reports.md) · **PR**: [#1093](https://github.com/dgloeckner/clubbar/pull/1093)

The reports page was a report builder: tabs, a group-by, filters and an Apply
button in front of two bar charts. For a club of about thirty members with a
handful of bookings a month that is a tool to operate and nothing to look at. It
becomes one page with one choice — 6, 12 or 24 months — and seven fixed views,
drawn from one response.

## Decisions

- **One endpoint, one response.** `GET /api/admin/reports/overview` takes a period
  and nothing else, so the views cannot disagree with each other
- **Treasury only.** The page shows takings and participation, so it takes the
  dashboard's roles; the Getränkewart loses the section (ADR-0044)
- **No names or ids of members or transactions** in the response (ADR-0029)
- **Hand-built SVG, no chart library.** Recharts is removed
- **Absolute changes**, because percentages of small numbers mislead
- **Colour follows the category**, by a position that does not depend on the
  period
- **Terminal activity leaves the page**; its endpoint and grants stay (UC-A52)

## Milestones

- [x] **M1 — Overview endpoint.** Period, comparison, timelines, products,
  categories, hours, days, bookings, members.
  *Test*: `ReportPeriodTest`, `ReportsServiceTest`, the repository Feature
  tests, `reports-overview.spec.ts`
- [x] **M2 — Grants.** Endpoint `TREASURY`, the panel's section likewise.
  *Test*: `role-access-matrix.spec.ts`, `adminRoles.test.ts`,
  `navSections.test.ts`, `role-navigation.spec.ts`
- [x] **M3 — Calculations.** Periods, scales, bubble packing, view models as pure
  functions.
  *Test*: `reportPeriod.test.ts`, `chartScales.test.ts`, `bubblePacking.test.ts`,
  `reportViews.test.ts`
- [x] **M4 — The page.** Seven views, loading, empty and error states, both
  languages, reduced motion; Recharts and the tab machinery removed.
  *Test*: `reports.spec.ts` — a purchase made at a terminal appears as a point, as
  a bubble and as a day of use
- [~] **M5 — On a phone.** One column, no sideways scrolling, the calendar opened
  on the newest weeks.
  *Test*: `reports-mobile.spec.ts`. The `admin-mobile` project needs WebKit, which
  could not be downloaded in the session that built this; CI is the check

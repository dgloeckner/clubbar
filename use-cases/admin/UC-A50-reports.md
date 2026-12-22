# UC-A50: Reports

**Implementation Status**: Implemented

## Actor
Admin, Kassenwart

The page shows the club's takings and how its members take part, so it follows
the treasury ([ADR-0044](../../adr/0044-tiered-admin-roles.md)). A Getränkewart
has no Reports entry in the navigation and gets the named refusal on the URL.

## Preconditions
- Admin or Kassenwart is logged in

## Trigger
Admin opens the Reports section

## Overview

One curated page, not a report builder. There is one choice to make — how far
back to look — and a fixed set of views that answer the questions a small club
actually has: what came in, what was drunk, when the bar is busy, and how many
members take part. Every view has to read well with a handful of bookings a
month and two product categories.

## Main Flow
1. Admin opens Reports; the page shows the last **12 months**
2. Admin may switch to **6** or **24 months**
3. Every view redraws for the chosen period
4. Pointing at (or tapping) a mark shows what is behind it

A period is whole calendar months: from the first day of the month *n* − 1
months ago until today. It is compared with the stretch of the same length
directly before it.

## Views

In this order:

| View | Question it answers |
|------|---------------------|
| **Four figures** — revenue, bookings, active members ("21 of 30"), days of use | How are we doing? Each with its months as a line, and the change against the period before |
| **Product bubbles** | What is drunk? One bubble per product, sized by units, coloured by category. The twenty best sellers; the rest is counted |
| **Busy hours** | When is the bar busy? Weekday by hour, the number in each cell, the peak marked |
| **Every booking a point of light** | What does the year look like? Date across, time of day down |
| **Usage calendar** | On which days was the bar used? The last 12 months, or the period if shorter |
| **Revenue race** | Are we ahead? Cumulative revenue against the period before, the lead in euros |
| **Participation** | How many take part? One dot per member, lit for those who bought something; the count before, how many are new, and the average number of bookings |

## Business Rules
- **Changes are absolute, never percentages.** With a handful of bookings,
  4 → 6 is "2 more", not "+50 %"
- **No comparison before the records begin.** A change is shown only when the
  records cover the period before from its first day. Before the earliest
  transaction a zero is not a quiet stretch but one nobody recorded, so the
  figures say "no comparison — records only since …" instead of a change, the
  revenue race draws no previous line and no lead, and participation names
  neither the count before nor newcomers
- **Unrecorded months are set apart.** Within the period, a month (week, day)
  that ends before the earliest transaction is drawn grey and dashed in the
  figures' lines and in a grey band in the revenue race, whose tooltip says
  "not recorded" instead of "0 €". Its zero was never measured and must not
  read as a quiet month. The month in which the records begin counts as
  recorded
- **No names.** The page never shows, and its response never carries, a member's
  name or id, nor a transaction id
  ([ADR-0029](../../adr/0029-two-tier-retention-and-erasure.md))
- **A stornoed booking does not count**, and neither does its storno
- **A category keeps its colour** whatever its rank or the period. Six categories
  have a colour of their own, further ones share a neutral one
- **The evening belongs together**: a sale between midnight and 5:00 is drawn
  with the evening before it in the busy hours. The usage calendar keeps the
  calendar day
- All times are the club's own (`CLUB_TIMEZONE`)
- At most the 1,000 newest bookings are drawn as points; the page says so when
  there are more
- Animations respect the reader's reduced-motion setting

## API Mapping
- `GET /api/admin/reports/overview?date_from&date_to` — everything the page shows,
  in one response

`GET /api/admin/reports/{reportType}` remains available with its grouping and
its own grants; the page does not use it.

## Error Cases

### E1: No bookings in the period
The page says so in place of the views; the period switch stays usable.

### E2: The figures could not be loaded
The page says why, in the reader's language, and offers to try again.

## Deliberately not part of it
- Choosing report types, groupings, filters or chart types; drill-down; saved
  reports. All were specified or built once and made the page a tool to operate
  rather than something to read
- CSV export — removed earlier: a plain, largely unused download
- Terminal activity — see [UC-A52](./UC-A52-terminal-activity.md)

## Test Derivation
- A purchase made at a terminal appears as a point, as a bubble and as a day of use
- The tooltip of a booking names product, category and amount, and no member
- Each period asks for whole calendar months and keeps every view
- A Kassenwart reads the page; a Getränkewart has no entry and is refused by name
- A failed load is shown and can be repeated
- A period whose predecessor lies (even partly) before the first transaction
  is not compared; one whose predecessor starts on or after that day is
- The months before the first transaction are set apart in every timeline,
  and pointing at one says it was not recorded
- On a phone: one column, no sideways scrolling, the calendar opened on the newest weeks

## Related

- [UC-A52: Terminal Activity](./UC-A52-terminal-activity.md)
- [UC-A40: List Products](./UC-A40-list-products.md)

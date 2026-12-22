# UC-A52: Terminal Activity

**Implementation Status**: API only — no longer shown in the panel

The Reports page ([UC-A50](./UC-A50-reports.md)) became one curated page and
does not carry this view. `GET /api/admin/reports/terminal-activity` stays, with
its grants unchanged. What follows describes the report the endpoint serves; the
steps in the panel are kept as a record and are not to be built.

## Actor
Admin, Kassenwart

The report is till sessions and per-terminal takings — money rather than stock —
so it follows the treasury (ADR-0044):
`GET /api/admin/reports/terminal-activity` answers a Getränkewart 403 `insufficient_role`.

## Preconditions
- Admin or Kassenwart is logged in

## Trigger
Admin opens Reports → Terminal Activity

## Main Flow
1. Admin clicks "Terminal Activity" in Reports
2. Admin selects date range
3. System displays terminal usage:
   - Sessions (periods of activity)
   - Transactions per session
   - Peak hours
4. Admin can drill down into details

## Report Elements

### Session List

| Column | Content |
|--------|---------|
| Date | Session date |
| Start | First transaction time |
| End | Last transaction time |
| Transactions | Count |
| Revenue | Total amount |

### Activity Chart
- Transactions by hour of day
- Shows peak usage times

### Terminal List
- If multiple terminals configured
- Activity per terminal

## Session Definition
- Gap of 30+ minutes = new session
- Groups continuous activity periods

## Filters
- Date range (required)
- Terminal (optional, if multiple)

## Postconditions
- Activity report displayed

## Use Cases
- Understand peak hours
- Plan staffing
- Monitor terminal usage

## Test Derivation
- Role: a Kassenwart reads it; a Getränkewart is refused
- Session grouping: 30min gap = new session
- Date range: only activity in range
- Peak hours: chart shows correct distribution
- Multiple terminals: separate tracking
- Empty period: "No activity" message

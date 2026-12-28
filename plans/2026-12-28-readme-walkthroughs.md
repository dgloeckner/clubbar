# README Walkthroughs: Short Stories Instead of Two Reels

**Status:** In progress — M1 (pipeline) implemented and tested; no clip recorded yet. M2 is next.
**Date:** 2026-12-28
**Scope:** the walkthrough media on the repository's landing page (`README.md`), for the Terminal App and the Admin Panel.

## Why

The README carries two recordings. Measured on 2026-12-28:

| | Terminal | Admin |
|---|---|---|
| File | `docs/media/terminal-walkthrough.{gif,mp4}` | `docs/media/admin-walkthrough.{gif,mp4}` |
| Length | 27 s, 9 stills | 120 s, 40 stills |
| Size (gif + mp4) | 2.5 MB + 1.4 MB | 6.2 MB + 7.7 MB |
| Last recorded | 2026-12-24 (#1134) | 2026-10-22 (#1001) |
| Source | `terminal-frontend/integration_test/walkthrough_test.dart` | `e2etests/tests/walkthrough/admin-walkthrough.spec.ts` |

What is wrong with them:

1. **The admin recording shows a panel that no longer exists.** It has the header navigation that
   the sidebar shell replaced (#1104), and the report builder that the curated reports page
   replaced (#1093). The spec was kept working through both changes; the media was not re-recorded.
2. **The terminal recording is one change behind.** Its receipt frame shows the printed tally on
   the Bierdeckel that #1136 removed a day after the recording.
3. **The captions sit on the interface.** They are burned in with `drawtext` near the bottom edge,
   which on the terminal is the cart bar — the caption covers the running total.
4. **The captions mix languages** ("Dashboard — Deutsch", "Members Overview", "Profil — Sprache wählen").
5. **One reel per component buries the point.** A visitor watching the admin GIF waits 75 seconds
   for the settlement run, which is what the product is for. Nobody watches a two-minute GIF.
6. **The README's own claims are not shown.** Offline-first, Jugendschutz at checkout, credit
   limits, stornos, the three offices, self-registration and the phone layout are all in *Key
   Features* and in neither recording.
7. **Nothing notices when the media goes stale.** Neither capture runs in CI
   (`check-ci-lanes.mjs` lists both Playwright projects under `NOT_IN_CI`; the Flutter job runs
   `--exclude-tags=walkthrough`), and recording is a manual step on a laptop.

Leftovers found on the way: `e2etests/walkthrough-subtitles.json` is tracked, lists nine clips
that no longer exist and holds absolute paths from another machine; `scripts/build-walkthrough-video.sh`
and the `walkthrough` Playwright project (real video capture) are not what the README uses.

## Approach

Replace the two reels with **short, single-topic clips** — 15 to 30 seconds, five to eight
stills each, one sentence of caption per still. Each clip answers one question a club would ask.

- The README shows **one hero clip per component** and a table naming the others.
- A new `docs/walkthroughs.md` shows every clip with two or three lines on what it demonstrates,
  and links the use case or ADR behind it.
- Every clip is generated from code, as today: one Playwright spec or one Flutter `testWidgets`
  per clip, each writing its own manifest, built by the existing slideshow scripts.

### Terminal clips

1280×800, the terminal's real resolution. German interface — it is what a member sees.

| Id | Title | Stills | Shows |
|----|-------|--------|-------|
| **T1** (hero) | Tap, pick, pay | idle screen → card scan → three-column products → two drinks and a snack → pay → Bierdeckel receipt with the new strokes | The whole buying loop, and that it takes seconds |
| **T2** | My Deckel | member sheet: open tab, bookings grouped by day → switch German → English → sheet closes, products in English | Personal tab at the terminal; member language |
| **T3** | When the bar says no | under-age member and a beer → refusal at checkout; member near the limit → credit-limit banner; network gone → offline indicator, the sale still books | Jugendschutz offline (ADR-0045), credit limits (ADR-0047), offline-first |
| **T4** (optional) | Sauna token | token product → dispensing progress → dispensed → receipt; the jam dialog | The dispenser integration the README gives a whole section to |

T1 and T2 are today's single test split in two and re-recorded. T3 and T4 are new; the states
they need already have capture harnesses in `tool/screenshots/surfaces_screenshot_test.dart`
(banners, alerts, dispensing, status), so the fixtures exist and only the story is new.

### Admin clips

Desktop clips at the current 1920×1038 capture, scaled down for the GIF. German interface.

| Id | Title | Stills | Shows |
|----|-------|--------|-------|
| **A1** (hero) | The panel in 25 seconds | dashboard → sidebar groups → members → products → journal → reports | What there is, and the sidebar shell |
| **A2** | From Deckel to direct debit | new settlement → pick members → run summary → finalised → SEPA export unlocked with the club key → excluded from collection | The Kassenwart's main job, end to end |
| **A3** | A new member | public registration form → inbox with its badge → accept → mandates printed in bulk → signed later → welcome | Self-registration and accept-then-print (#1032) |
| **A4** | Corrections are stornos | journal → a booking → storno from the row → the negating row beside it | No amount is ever typed (ADR-0028) |
| **A5** | Three offices | the same panel as admin, Kassenwart and Getränkewart → the refusal screen | Role-aware navigation (ADR-0044) |
| **A6** | On the phone | iPhone viewport: bottom tabs → "Mehr" sheet → member dialog → date field as bottom sheet | The mobile shell |

A1 and A2 are scenes 01–11 of today's spec, cut down and regrouped. A3–A6 are new. A5 uses the
role fixtures (E2E Pattern 011), A6 the `admin-mobile` device.

**Deliberately not planned:** settings tabs, audit log, backups, notifications, login and 2FA.
They are configuration screens; a still of a form explains less than the sentence in the README.
Scenes 12–14 of today's spec are dropped with the reel.

### Captions

One language, **English**, to match the README; the interface stays German. Captions move
**out of the picture** into a band below the frame (`pad` before `drawtext`), so no caption can
cover a total again.

### Size budget

Today's media is 17.7 MB (8.7 MB of it GIF) and every re-recording adds that much to the history
again. More clips means more stills: at today's ratio — about 150 kB per admin still and 280 kB
per terminal still in the GIFs — all ten clips at seven stills each come to roughly 14 MB of GIF
and 12 MB of MP4, about half as much again as today. The first round (six clips) is close to
today's total.

So the build script enforces a budget per clip (proposed: 2 MB per GIF, 3 MB for a hero) and
fails when one is over. A terminal clip of seven stills sits right at that line at today's
settings, which is intended: the answer to a clip over budget is a narrower GIF or one still
fewer, decided in M1, not a larger repository.

## Decisions

Accepted as recommended on 2026-12-28.

| # | Decision | Decided |
|---|----------|---------|
| D1 | Which clips are in scope | T1–T3 and A1–A3 first (M1–M4); A4–A6 and T4 as a second round (M5) |
| D2 | Where "the project page" is | The README. GitHub Pages is not enabled for the repository; a Pages site would be its own plan |
| D3 | Interface and caption language | German interface, English captions |
| D4 | Stills with crossfade, or real motion | Keep stills: small, deterministic, readable. The terminal's animations (cart flight, counting total, pencil on the mat) are lost; a frame-sequence capture for T1 alone is possible later and is not planned here |
| D5 | Media in the repository, or outside it | In the repository, with the size budget. Release assets or an orphan branch keep the history small but break offline clones and forks |
| D6 | A recording workflow in CI (M6) | Yes, manual trigger only — it is what stops the next two months of drift |

## Milestones

Each is one pull request. `[ ]` not started · `[~]` in progress · `[x]` passed · `[!]` failed.

### M1 — Pipeline: one clip per story, captions below the frame
- [x] `scripts/walkthrough-clip.sh` builds one clip from a directory of stills and writes `docs/media/walkthroughs/<id>.{gif,mp4}`; both capture scripts call it once per clip and take clip ids as arguments. The GIF is now built by the script — until here it was made by hand — *verified:* `scripts/test/walkthrough-clip.sh` 25/25, including "writes exactly `<id>.gif` and `<id>.mp4`" and "leaves other clips untouched"
- [x] Caption band below the frame — *verified:* the picture's bottom 100 rows match the source still (PSNR 46 dB) and the band holds the caption. Checked against a builder altered to draw the caption on the picture: both cases fail (PSNR 27 dB)
- [x] Size budget enforced: 2 MB per GIF, 3 MB for `a1` and `t1`, `--budget-kb 0` to switch it off — *verified:* an over-budget build exits 3, names the file and leaves the previous clip in place. Today's nine terminal stills come to 2804 kB and are refused, which is the budget doing its job
- [x] Leftovers removed: `e2etests/walkthrough-subtitles.json`, `scripts/build-walkthrough-video.sh`, the `walkthrough` Playwright project and its `subtitle-reporter` (which was loaded on every local run to feed a pipeline with no captions left in it) — *verified:* `npm run test:lint-rules` 155/155, `tsc --noEmit` and `eslint` clean, `playwright test --project=walkthrough-screenshots --list` finds the 14 scenes
- [~] The two captures, end to end. Each now writes into `walkthrough-screenshots/<clip>/` (the admin clip id is the spec's file name; the terminal's is set in the test). **Neither capture was run for M1:** the admin one resets and seeds the database of whatever stack is on `localhost:8080`, and the terminal one needs Flutter 3.50.4 where the machine this was built on has 3.47.3. The build half was run against nine stills cut from the current terminal recording. Both captures run for the first time in M2 and M3, which is where a mistake in the two small capture changes would show

Not done here, on purpose: the cursor and pause fixtures in `fixtures/walkthrough.ts` existed for the removed video capture and go when M3 replaces the spec that still calls them; `scripts/test/walkthrough-clip.sh` needs ffmpeg and is not in CI until M6 gives it a runner that has it.

### M2 — Terminal T1, T2 (re-record), T3 (new)
- [ ] `walkthrough_test.dart` split into one `testWidgets` per clip, tagged `walkthrough` — *test:* `flutter test integration_test/walkthrough_test.dart --tags walkthrough` green; each writes its own manifest
- [ ] T3 fixtures: under-age member, member near limit, offline sync state — *test:* the clip's test asserts the refusal, the banner and the offline indicator before each capture
- [ ] Three clips built within budget and looked at frame by frame

### M3 — Admin A1, A2 (regroup), A3 (new)
- [ ] `admin-walkthrough.spec.ts` replaced by one spec per clip; seed extended for A3 (a pending registration) — *test:* `npx playwright test --project=walkthrough-screenshots --workers=1` green
- [ ] Every capture is preceded by an assertion on what the caption claims (E2E Pattern 008) — a clip must not be able to record an error state
- [ ] Three clips built within budget and looked at frame by frame

### M4 — README and `docs/walkthroughs.md`
- [ ] README: two hero clips and the table; old `docs/media/*-walkthrough.*` removed — *test:* every media path in `README.md` and `docs/walkthroughs.md` resolves to a tracked file (link check in the PR)
- [ ] `docs/walkthroughs.md` added and indexed in `docs/README.md`
- [ ] The recording instructions in the README footnote match the new commands

### M5 — Second round: A4, A5, A6, T4
- [ ] One spec or test per clip, same rules as M2/M3
- [ ] Added to `docs/walkthroughs.md` and the README table

### M6 — Recording in CI (manual)
- [ ] `record-walkthroughs.yaml`, `workflow_dispatch` only: starts the stack, records every clip, uploads the media as an artifact — *test:* a run on the branch produces all clips within budget
- [ ] `scripts/test/walkthrough-clip.sh` runs in CI on a runner with ffmpeg — *test:* the job is green, and red when the builder draws on the picture
- [ ] The walkthrough specs run as ordinary tests somewhere CI reaches, so a UI change that breaks a clip fails a pull request rather than the next recording — *decide in the PR:* which lane, and what it costs in minutes

## Out of scope

- A GitHub Pages site (D2).
- Narration, music, or screen recordings with real motion (D4).
- Any change to the product. A clip that needs a state the product cannot reach is dropped, not built for.

## References

- Previous plan: [`2026-03-08-admin-walkthrough.md`](./2026-03-08-admin-walkthrough.md)
- Last re-recording: #1001; terminal redesign: #1134, #1136; admin shell: #1104; reports: #1093; accept-then-print: #1032
- [ADR-0022](../adr/0022-test-strategy-and-automation.md) (test strategy), `e2etests/patterns/` 008 and 011

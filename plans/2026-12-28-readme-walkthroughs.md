# README Walkthroughs: Short Stories Instead of Two Reels

**Status:** In progress — M1 (pipeline), M2 (terminal clips T1–T3) and M3 (admin clips A1–A3) done and recorded. M4 (README and `docs/walkthroughs.md`) is next.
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
| **T2** | My Deckel | open tab in the member bar → member sheet with the bookings grouped by day → light palette → switch German → English, sheet closes, products in English | Personal tab at the terminal; palette and member language |
| **T3** | When the bar says no | under-age member: the beers greyed out, "Erst ab 16 Jahren"; member near the limit → warning banner; over it → checkout disabled; network gone → offline indicator, the sale still books | Jugendschutz offline (ADR-0045), credit limits (ADR-0047), offline-first |
| **T4** (optional) | Sauna token | token product → dispensing progress → dispensed → receipt; the jam dialog | The dispenser integration the README gives a whole section to |

T1 and T2 are today's single test split in two and re-recorded. T3 and T4 are new; the states
they need already have capture harnesses in `tool/screenshots/surfaces_screenshot_test.dart`
(banners, alerts, dispensing, status), so the fixtures exist and only the story is new.

**As built (M2):** the clips are no longer an integration test on a desktop window. They are
`terminal-frontend/test/walkthrough/walkthrough_test.dart`, an ordinary `flutter test` that drives
the real app (router, providers, database) off screen at 1280×800 with the shipped fonts. Run
plainly it only asserts; run with `WALKTHROUGH_SCREENSHOTS` set it also writes the stills. The
reason is practical — a desktop integration test needs Xcode on a Mac and a display server on
Linux, and the machine M2 was built on had neither — and the gain is that the clips now run in
the unit suite on every pull request, which is the terminal half of what M6 asked for.

### Admin clips

Desktop clips at the current 1920×1038 capture, scaled down for the GIF. German interface.

| Id | Title | Stills | Shows |
|----|-------|--------|-------|
| **A1** (hero) | The panel in 25 seconds | dashboard → sidebar groups → members → products → journal → reports | What there is, and the sidebar shell |
| **A2** | From Deckel to direct debit | new settlement with its run summary → created, members announced to → SEPA export unlocked with the club key → exported → excluded from collection | The Kassenwart's main job, end to end |
| **A3** | A new member | Settings → Club: registration on, the poster → public registration form → sent → inbox with its badge → accept → mandates printed in bulk → signed later | Self-registration and accept-then-print (#1032) |
| **A4** | Corrections are stornos | journal → a booking → storno from the row → the negating row beside it | No amount is ever typed (ADR-0028) |
| **A5** | Three offices | the same panel as admin, Kassenwart and Getränkewart → the Settings page with each office's own tabs (the Kassenwart lands on Payments and finds only Limits) → the refusal screen | Role-aware navigation (ADR-0044), down to the Settings tabs of #1147 |
| **A6** | On the phone | iPhone viewport: bottom tabs → "Mehr" sheet → member dialog → date field as bottom sheet | The mobile shell |

A1 and A2 are scenes 01–11 of the old spec, cut down and regrouped. A3–A6 are new. A5 uses the
role fixtures (E2E Pattern 011), A6 the `admin-mobile` device.

Two changes to this table since it was first written. **A3 opens on Settings → Club** rather than
on the form: the poster is where the story starts, and since #1147 it has an address of its own
(`/settings/club`). It ends at "SEPA valid" rather than at a welcome — the welcome is a mail, sent
once the member also has a card, and not a screen of the panel. **A5 gains a Settings still**:
#1147 made the tabs a per-office matter, which is the most visible thing role-aware navigation
does.

**Deliberately not planned:** settings tabs, audit log, backups, notifications, login and 2FA.
They are configuration screens; a still of a form explains less than the sentence in the README.
Scenes 12–14 of the old spec are dropped with the reel. The one settings screen that does appear is
the self-registration section that opens A3, because there it is the first step of a story.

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
- [x] The two captures, end to end. Each writes into `walkthrough-screenshots/<clip>/` (the admin clip id is the spec's file name; the terminal's is set in the test). **Terminal: passed in M2** — `scripts/build-terminal-walkthrough.sh` ran capture and build in one go. **Admin: passed in M3** — `scripts/build-walkthrough-slideshow.sh` reset, seeded, captured and built `a1`–`a3` in one go

Not done here, on purpose: the cursor and pause fixtures in `fixtures/walkthrough.ts` existed for the removed video capture and go when M3 replaces the spec that still calls them; `scripts/test/walkthrough-clip.sh` needs ffmpeg and is not in CI until M6 gives it a runner that has it.

### M2 — Terminal T1, T2 (re-record), T3 (new)
- [x] One `testWidgets` per clip in `test/walkthrough/walkthrough_test.dart`, each writing its own manifest; `integration_test/walkthrough_test.dart` removed — *verified:* `flutter test test/walkthrough/` 3/3 on Flutter 3.50.4 (Linux container); the whole unit suite 1642/1642 with the two shared helpers changed (`FakeNetworkService.healthy` and `.history`, `RealApp.start(database:)`)
- [x] T3 fixtures: Tim (fifteen today), Max (82 € of 100 €), a backend that stops answering — *verified:* before each still the test asserts what the caption claims: three "Erst ab 16 Jahren" tiles and a tap on Pils that leaves the cart at 0,00 €; the warning banner; the limit banner and a checkout tap that does not leave the screen; `ConnectionStatus.offline` and the "Offline" pill; the receipt, and exactly one unsynced booking held locally
- [x] Three clips built within budget and looked at frame by frame — `t1` 6 stills, 18 s, GIF 1458 kB of 3072; `t2` 4 stills, 12 s, 1242 kB of 2048; `t3` 5 stills, 15 s, 1259 kB of 2048. Each still was read in the built MP4, caption included
- [x] Found on the way and fixed in the builder: **ffmpeg 6.1 (Ubuntu 24.04) cuts a caption short** by one character per byte its UTF-8 is longer than its character count — "…own language" was drawn as "…own langua", silently. The builder asks the ffmpeg it runs on whether it cuts and pads the line by exactly what will be taken — *verified:* new case in `scripts/test/walkthrough-clip.sh`, red on 6.1.1 before the fix (72 px against 135 px), 26/26 on both 6.1.1 and 7.1.1 after, same width on both
- [x] Captions are set in the terminal's own Barlow from `terminal-frontend/assets/fonts/`, not in whatever font the building machine has — a clip looks the same wherever it is built

Not done here, on purpose: the old `docs/media/terminal-walkthrough.*` stays until M4 swaps the README over. `receipt_screenshot_test.dart` and `transaction_history_screenshot_test.dart` keep their `walkthrough` tag, so `--exclude-tags=walkthrough` in CI still means something.

### M3 — Admin A1, A2 (regroup), A3 (new)
- [x] `admin-walkthrough.spec.ts` replaced by `a1.spec.ts`, `a2.spec.ts` and `a3.spec.ts`, one flow test each. The seed gives the member without a mandate three evenings on her tab, so a run has somebody to leave out; A3 submits its own applications through the public endpoint, two waiting and one typed on screen — *verified:* `npx playwright test --project=walkthrough-screenshots --workers=1` 5/5 (two setup steps, three clips), on a stack reset by `scripts/reset-db.sh`
- [x] Every capture is preceded by an assertion on what the caption claims (E2E Pattern 008), and `capture()` itself now refuses a caption over 64 characters and waits for the screen to stop fetching *and* stop moving — *verified:* the first recording had two stills taken while a list reloaded after a save, an empty table under a caption about the row in it. Both passed, because "the missing-mandate chip is hidden" is also true of a table with no rows. Each now waits for the row first
- [x] Three clips built within budget and looked at frame by frame — `a1` 6 stills, 18 s, GIF 1796 kB of 3072; `a2` 5 stills, 15 s, 806 kB of 2048; `a3` 8 stills, 24 s, 1350 kB of 2048. Each still was read in the built MP4, caption included
- [x] The cursor and pause fixtures of the removed video capture are gone from `fixtures/walkthrough.ts`. The one fixed wait that was left — for the report charts to draw themselves in — is replaced by waiting until no finite animation is running, which every still now gets — *verified:* `npm run lint` (the `no-wait-for-timeout` rule of #1076 refused the timer), `npm run typecheck`, `npm run test:lint-rules` 155/155, `scripts/test/walkthrough-clip.sh` 26/26, `shellcheck` clean
- [x] Found on the way and fixed: **`scripts/reset-db.sh` left the registration inbox alone.** `reset_test_data.sql` deleted the encryption keys and not the applications sealed to them, so a stack "reset to a known state" kept rows nobody could open again and a sidebar badge counting them. It now clears `pending_registrations` and `registration_attempts` — *verified:* the inbox badge reads 3 in A3 on a stack that had nine leftovers before the reset

Not done here, on purpose — three things the recording turned up and did not fix:

- **The dev stack cannot fill a mandate PDF on an Apple Silicon Mac.** `PHP_OPCACHE_ENABLE: "0"` in `docker-compose.yml` ("Disabled for development") is not a variable the `webdevops/php-apache` image reads, so the opcode cache is on; with it on, under the amd64 emulation, any `iconv()` call in a PHP-FPM worker ends in `SIGSEGV` and the request in a 503 with nothing in the application log. `MandateDocumentFiller` calls it for every value it draws, so a public registration, the bulk print and the poster all fail locally. On the command line the same code passes (34/34 filler tests), and in CI, which runs amd64 natively, it never shows. For this recording the cache was switched off inside the container (`opcache.enable=0`, gone with the container); the compose file is unchanged.
- **The run screen's per-member detail prints a dash where the product belongs.** `NewSettlementPage` reads `tx.product_name`, which the transactions endpoint does not send — the journal builds the name from `product_names`. A still of that list was planned for A2 and dropped; the existing E2E test only counts the rows.
- **The club document address in A3's first still is `http://localhost/e2e-club-anmeldung.pdf`**, the fixture the suite serves from the backend's own web root. It is honest and it reads like a test. A nicer address needs a second served fixture; M4 can decide whether the still is worth it.

The old `docs/media/admin-walkthrough.*` stays until M4 swaps the README over; after #1147 it is one more step behind the panel it shows.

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
- [ ] The admin walkthrough specs run as ordinary tests somewhere CI reaches, so a UI change that breaks a clip fails a pull request rather than the next recording — *decide in the PR:* which lane, and what it costs in minutes. (The terminal clips already do since M2: they are part of `flutter test`.)

## Out of scope

- A GitHub Pages site (D2).
- Narration, music, or screen recordings with real motion (D4).
- Any change to the product. A clip that needs a state the product cannot reach is dropped, not built for.

## References

- Previous plan: [`2026-03-08-admin-walkthrough.md`](./2026-03-08-admin-walkthrough.md)
- Last re-recording: #1001; terminal redesign: #1134, #1136; admin shell: #1104; reports: #1093; accept-then-print: #1032
- [ADR-0022](../adr/0022-test-strategy-and-automation.md) (test strategy), `e2etests/patterns/` 008 and 011

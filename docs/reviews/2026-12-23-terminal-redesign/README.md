# Terminal redesign review — 2026-12-23

The visual record behind [#1123](https://github.com/dgloeckner/clubbar/issues/1123):
what the terminal's four main screens looked like when they were reviewed, what
was measured, and the target the owner approved.

There is no plan file and no ADR for this work. The epic is the status record;
this folder is what its issues point at.

## What was measured

All figures are from the real app, rendered at 1280 × 800 — the resolution of
the panel in service (10.1″, 220 × 130 mm, about 5.8 px per mm; see
[`docs/terminal-hardware.md`](../../terminal-hardware.md)) — with the type scale
the production terminal runs (`xs` 20, `sm` 23, `base` 21, `lg` 23, `xl` 25,
`xxl` 27, `xxxl` 31, no `productNameMin`). The member and the products in the
screenshots are fixtures.

| Finding | Measurement |
|---------|-------------|
| Half of a category is below the fold | Twelve drinks, one of them "Alkoholfreies Weizen": the grid settles on 3 columns and about 2.4 rows. 6 of 12 products are fully visible |
| The name is the floor, the size is smaller still | Product name 31 px, price 27.9 px (0.9 × the name), volume 18.6 px (0.6 × the name) — the volume is 3.2 mm tall on this panel |
| Two bars before the first product | Header 56 px and member bar about 90 px. The grid viewport is about 495 px of 800 |
| Blue on blue | Ground, cards, the active category, the in-cart tile, the purchases button and the count badge are all shades of one blue. Seven further accent colours (cyan prices, green, amber, red, teal, beer gold, orange) share the screen |
| Cart controls are small and alarming | Quantity buttons are 44 px, dark red and dark green; a red delete button sits 100 px to the right of the red minus |
| A line nobody asked for | The cart shows "Neuer offener Betrag" under "Gesamt". The summary bar on the product screen dropped the same line earlier because it was ellipsised there |
| The receipt's Bierdeckel is small | 260 px on an 800 px tall screen. It is the one picture on the receipt, with a pencil that draws tonight's strokes, and it takes a third of the height |
| The panel cannot dim | The panel has no brightness control and runs at 100 %. A light theme lights the room in the evening, which is when a club bar is used — the reason dark stays the default |

## Files

| File | What it shows |
|------|---------------|
| `01-before-idle.png` | The start screen today |
| `02-before-products.png` | Product selection today, two products in the cart. The fixture carries sizes in the names (`Pils 0,5l`), so the price pill shows no volume |
| `03-before-cart.png` | The cart today |
| `04-before-receipt.png` | The receipt today |
| `10-target-idle.png` | Target: start screen |
| `11-target-products.png` | **The approved target** for product selection: one bar instead of two, three columns, name 40 px, price 33 px, volume 27 px, three full rows and the fourth showing under the fade |
| `12-target-cart.png` | Target: cart, without "Neuer offener Betrag". Drawn before decision 2, so its line type is still at the old sizes |
| `13-target-receipt.png` | Target: receipt, with the Bierdeckel at 470 px (decision 12) |
| `14-target-light-products.png` | The light palette on the same product screen (decision 11). The switch is not on this screen: it is in the member sheet behind the name |
| `15-target-light-cart.png`, `16-target-light-receipt.png` | Cart and receipt in the light palette |

The `1x-target-*` images are sketches, not screenshots of an implementation.
They were drawn in a browser with web fonts; the product icons are the app's
own (`terminal-frontend/assets/icons/products/`).

## Decisions

Taken by the owner on 2026-12-23.

| # | Decision |
|---|----------|
| 1 | **Direction B, the dark one, is the default.** The user flow stays as it is: scan, pick, pay, receipt |
| 2 | **Product selection has three columns**, so that name, size and price can be read with declining eyesight: name 40 px, price 33 px, volume 27 px on the 1280 × 800 panel. Scrolling for the fourth row is accepted |
| 3 | **"Neuer offener Betrag" goes** (and its credit twin "Neues Guthaben"). The cart shows "Gesamt" and the total |
| 4 | **Barlow Semi Condensed and Barlow are bundled** (SIL OFL 1.1). The condensed cut is what lets "Alkoholfreies Weizen" stand on one line at 40 px in a third of the screen; in Roboto that name fits only up to about 33 px |
| 5 | **The name size arrives with the update.** Where `fontSizes.productNameMin` is absent the floor becomes 40 instead of `xxxl`. A value a club has set still wins. The production config does not set the key |
| 6 | **The whole direction is built**, not the product screen alone: colours and type, the frame, product selection, cart, start/login/receipt, the remaining surfaces, documentation |
| 7 | **Surfaces without a mockup** — the login animation, dialogs, banners, the status sheet, the purchases list — are derived from the tokens and reviewed on before/after screenshots of the real app in the pull request |
| 8 | **One device check, at the end.** The owner looks at the result on the panel and the Pi once, before release |
| 9 | **Epic and issues, no plan file** — as for the admin layout (#1094) |
| 10 | **An integration branch, `feat/terminal-redesign`.** Releases contain the terminal and are cut every week or two, so milestones merged to `main` one by one would reach the Pi half done. Every milestone merges into the integration branch; it reaches `main` in one piece after decision 8's check |
| 11 | **The light palette is a trial, opt-in and for one session.** A member switches to it in the member sheet — the one that opens on a tap on their name — and deliberately not with a button in the top bar; it lasts until that session ends and the next member starts dark. Nothing is stored. The start screen, with nobody signed in, is always dark. The code says in a comment that this is a trial phase; if the light palette is liked, the choice becomes a member setting kept in the backend — a separate piece of work with its own data-model decision |
| 12 | **The Bierdeckel on the receipt gets bigger, animation included** — about 470 px where it is 260 px today, so that it is the picture of the screen rather than a thumbnail beside the lines |
| 13 | **The Bierdeckel animation is tested thoroughly at its new size.** One pencil, one stroke after another, finished inside the receipt's dwell at the fifteen-stroke cap, no frame produced once it is done, finished on the first frame under reduced motion, dismissible by a tap at any point of the draw |

Stated to the owner with the plan and not objected to:

- **Three columns is a ceiling, not a fixed count.** A sparse category — three
  snacks — keeps getting fewer, larger tiles, as it does today.
- **The limit banner in the cart stays** (UC-T12), and so does "Offener Betrag"
  on the receipt, which is the tab after the booking rather than a preview.
- **The club's display name is on the start screen only.** The header bar it
  sits in today merges with the member bar once somebody is signed in.
- **[ADR-0042](../../../adr/0042-colour-semantics-for-monetary-values.md) is untouched.**
  Emerald is the colour of actions; amounts are neutral; credit stays green.

## The target in numbers

### Colour

One accent instead of seven, in two palettes with the same roles. Values are
the mockups'; milestone 1 puts each text/surface pair of **both** palettes
through `contrast_test.dart` and adjusts a value that fails.

| Role | Dark (default) | Light (opt-in) | Used for |
|------|----------------|----------------|----------|
| Ground | `#0A101B` | `#EEF1F4` | Screen background |
| Surface | `#18233A` | `#FFFFFF` | Tiles, cart lines, secondary buttons |
| Well | `#0F1828` | `#F3F5F8` | Price pill, quantity field |
| Bar | `#111A2B` | `#FFFFFF` | Bottom bar |
| Border | `#2B3A55` | `#D3D9E0` | Edges of surfaces and buttons |
| Ink | `#F3F5F8` | `#0C1425` | Names, prices, totals |
| Secondary text | `#A9B5C6` | `#4B586B` | Labels, unit prices |
| Volume text | `#D3DAE5` | `#4B586B` | The size in the price pill — quieter than the price, still read at a glance |
| Accent | `#34D399` | `#0A7D57` | Pay button, in-cart tile border, count badge, online dot |
| On accent | `#06281C` | `#FFFFFF` | Text on the accent |
| Accent tint | `#143530` | `#E4F4EC` | Fill of an in-cart tile |
| Active chip | `#F3F5F8`, text `#0C1425` | `#0C1425`, text `#FFFFFF` | The selected category |
| Danger | `#F87171` | to be set in milestone 1 | Delete, errors |
| Coaster discs | `#F3E2B3` / `#BFE5DD` / `#F0D2BF` | `#FBEBC2` / `#CFEDE6` / `#F6DCCB` | Drinks / sauna / snacks: the round disc a product icon sits on |

The Bierdeckel is cardboard in both palettes and keeps its own colours.

Prices are ink, not cyan. Warning amber and the credit green keep their
meaning from ADR-0042 and are not part of the accent.

### Type

Barlow Semi Condensed 600/700 for names and numbers, Barlow 500/600 for labels.

| Element | Today | Target |
|---------|-------|--------|
| Product name | 31 px | 40 px, one line |
| Price on the tile | 27.9 px | 33 px |
| Volume on the tile | 18.6 px | 27 px |
| Total in the bottom bar | 36 px | 52 px |
| Cart line: name, quantity, line total | 25–27 px | 34 px (proposed; the mockup predates decision 2) |
| Cart line: unit price | 21 px | 24 px (proposed) |

### Layout at 1280 × 800

| Element | Target |
|---------|--------|
| Top bar, signed in | 80 px: avatar, name and tab, Buchungen, Abmelden, status, clock |
| Category row | 60 px chips |
| Grid viewport | about 548 px |
| Product tile | 3 columns, about 397 × 162 px, 12 px gaps: three full rows and about 38 px of the fourth under a fade with a chevron |
| Bottom bar | 96 px, buttons 72 px |
| Cart quantity buttons | 64 × 64 px, neutral; delete set apart from minus |
| Receipt | Bierdeckel about 470 px on the left; greeting, lines, total and the tab after the booking on the right |
| Theme switch | In the member sheet, not in the top bar: a labelled control, "Hell" / "Dunkel", at least 64 px tall |

## Follow-up, 2026-12-24: the Bierdeckel on the receipt (#1135)

After the redesign landed, the checkout was played on `main` in a real window
and recorded. The owner's two observations, and what the recording showed:

- **Strokes are on the mat before the pencil starts.** Confirmed. The printed
  motif is itself a tally of eight; at 470 px it is the largest thing on the
  mat and reads as strokes already kept.
- **Odd squares during the animation.** Not reproduced in a software-rendered
  window. Left to the device check (#1133).

Owner decisions:

14. The printed tally goes. A mat without strokes is cardboard, rings and the
    club's name.
15. The pencil gets the whole inner ring, fitted to the circle and centred,
    with the pencil's width following the scale.
16. The pencil starts once the mat has landed; no stroke stands as a lone dot;
    the drawing takes five seconds at most.

![Bierdeckel today and target, 0 to 15 strokes](20-target-deckel.png)

Top row today, bottom row target. The numbers are in #1135.

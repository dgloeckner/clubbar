# Font Size Reference

The type scale lives in `AppFontSizes` (`lib/utils/design_tokens.dart`). A
terminal overrides single steps with the `fontSizes` key of its `config.json`
(see [INSTALL.md](../INSTALL.md#key-descriptions)).

Two families are bundled, so no terminal depends on what its system has
installed: **Barlow** for labels and running text, **Barlow Semi Condensed** for
names, headlines and every amount of money. Amounts, counters and the clock use
tabular figures, so they do not move when a digit changes.

The panel this is sized for is the one in service: 10.1″, 1280 × 800
([terminal hardware](../../docs/terminal-hardware.md)).

## The steps

*Production* is what the club's own terminals run: `xs` 20, `sm` 23, `base` 21,
`lg` 23, `xl` 25, `xxl` 27, `xxxl` 31, nothing else set.

| Step | Shipped | Production | Sets |
|------|--------:|-----------:|------|
| `xxxl` | 26 | 31 | Member's name in the top bar, dialog and sheet titles, "Gesamt" in the cart, the text of the loading and timeout overlays |
| `xxl` | 22 | 27 | "Gesamt" in the summary bar, amounts and the member's name in the member sheet, "Gesamt" on the receipt; the smallest a price on a tile gets |
| `xl` | 20 | 25 | Category names, the pay button, the clock, product names in the member sheet, captions on the receipt |
| `lg` | 18 | 23 | Balance under the member's name, club name in the brand bar, the cart button, alert pills, banners, dialog text and buttons |
| `base` | 16 | 21 | "Buchungen" and "Abmelden", the status when all is well, labels in the member sheet |
| `sm` | 14 | 23 | Rows of the status sheet, unit prices and dates in the member sheet, the note on a product that cannot be sold right now |
| `xs` | 13 | 20 | Version number on the start screen, small labels in the status sheet |
| `display` | 55 | 55 | "Noch da?" of the session timeout; the base of the start screen and of the login greeting |

## By screen, at the production scale

| Screen | Element | From | px |
|--------|---------|------|---:|
| Start | Headline "Durstig?" | `display` × 2.75 | 151 |
| Start | Headline when the reader is offline | `display` × 1.75 | 96 |
| Start | Line under it | `display` × 0.73 | 40 |
| Login | Greeting | `display` × 0.8 | 44 |
| Products | Product name | `productNameMin` to `productNameMax` | 40 – 60 |
| Products | Price | name × 0.825, at least `xxl` | 33 – 49.5 |
| Products | Volume | name × 0.675 | 27 – 40.5 |
| Cart | Name, quantity and total of a line | the larger of 34 and `xxxl` | 34 |
| Cart | Price per unit | the larger of 24 and `base` | 24 |
| Cart | Total | the larger of 60 and `display` | 60 |
| Receipt | Greeting | `xxxl` × 2.3 | 71 |
| Receipt | Line | `xxl` × 1.2 | 32 |
| Receipt | Total | `xxl` × 1.75 | 47 |
| Receipt | New balance | `xxxl` × 1.55 | 48 |

## The product name

The product name is the loudest text of the product screen: a member picks by
name and reads the price second. It has its own two keys because it is not a
step of the scale but a range.

- **`productNameMin`** is the floor. Unset, it is the larger of 40 and `xxxl`.
  A terminal that never set it therefore shows larger names after the update to
  the redesign, without an edit on the device.
- **`productNameMax`** is the ceiling, 1.5 × the floor unless set.
- Each category is set at **one** size: the largest in that range at which every
  name fits its tile on one line, in at most three columns
  (`ProductGridLayout`). A full category sits at the floor and scrolls; one with
  three products grows.
- Price, volume and the disc behind the icon follow the name, so a category
  scales as one thing.

## Rendered

All at 1280 × 800, by the harnesses in `tool/screenshots/`:

- `out/01-product-grid.png` to `out/04-long-name-with-banner.png` at the shipped
  scale, `out/11-` to `out/14-` at the production scale:
  `flutter test tool/screenshots/product_screen_screenshot_test.dart --update-goldens`
- `out/01-normal.png` to `out/05-throttling-and-undervoltage.png`, the status
  sheet: `flutter test tool/screenshots/status_health_screenshot_test.dart --update-goldens`
- every other surface, dark and light:
  `tool/screenshots/surfaces_screenshot_test.dart` (the command is in its header)

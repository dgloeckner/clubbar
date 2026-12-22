/**
 * Sizing for `/logo.svg` wherever the shell shows the brand.
 *
 * The artwork is an app icon: a rounded tile of 432 units centred on a
 * 512-unit transparent canvas. Sized as a plain square, a sixth of the box is
 * therefore empty margin, and a "48px logo" shows a 40px tile. This draws the
 * image larger and pulls the transparent rim back in with a negative margin,
 * so the tile itself is `tile` pixels and the layout still sees `tile` pixels.
 */
const CANVAS = 512
const TILE = 432

export function brandLogoStyle(tile: number) {
  const rim = Math.ceil((tile * (CANVAS - TILE)) / TILE / 2)
  return {
    width: tile + 2 * rim,
    height: tile + 2 * rim,
    margin: -rim,
    flexShrink: 0,
  }
}

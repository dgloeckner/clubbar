/**
 * Walkthrough fixtures: what a README clip needs on top of the page objects.
 *
 * One spec file is one clip (`a1.spec.ts` → `docs/media/walkthroughs/a1.*`),
 * and each spec is one flow test that drives the panel through a short story.
 * `capture(caption)` takes a still and records its caption; the stills and
 * their manifest are what `scripts/walkthrough-clip.sh` builds the clip from.
 *
 * A still is never captured before the assertion on what its caption claims
 * (Pattern 008): a clip must not be able to record a screen that shows
 * something else, an error least of all.
 */

import { expect as baseExpect, type Locator, type Page } from '@playwright/test'
import { test as pomTest } from './pageObjects'
import * as fs from 'fs'
import * as path from 'path'

export { expect } from '@playwright/test'

/** Manifest entry for one still */
export interface ScreenshotEntry {
  index: number
  file: string
  subtitle: string
}

/** The manifest `scripts/walkthrough-clip.sh` reads */
export interface ScreenshotManifest {
  screenshots: ScreenshotEntry[]
}

const SCREENSHOTS_DIR = path.join(process.cwd(), 'walkthrough-screenshots')

/** One line of the caption band; `scripts/walkthrough-clip.sh` refuses more. */
export const MAX_CAPTION_CHARS = 64

/**
 * One spec file is one README clip: `a1.spec.ts` captures into
 * `walkthrough-screenshots/a1/`, and `scripts/walkthrough-clip.sh` builds
 * `docs/media/walkthroughs/a1.{gif,mp4}` from it. The id becomes a directory
 * and a file name, so it is a plain name and nothing else.
 */
export function clipIdOf(specFile: string): string {
  const id = path.basename(specFile).replace(/\.spec\.ts$/, '')
  if (!/^[a-z][a-z0-9-]*$/.test(id)) {
    throw new Error(
      `${path.basename(specFile)} cannot name a clip: a walkthrough spec is ` +
        '`<id>.spec.ts`, the id in lower-case letters, digits and hyphens.'
    )
  }
  return id
}

/**
 * The id a row carries at the end of its test id (`members-table-row-<id>`).
 *
 * A clip finds its people by name, on a database that was just reset for it,
 * and then hands the id to the page objects, which address rows by id.
 */
export async function idFromTestId(row: Locator, prefix: string): Promise<string> {
  await baseExpect(row).toHaveCount(1)
  const testId = (await row.getAttribute('data-testid')) ?? ''
  baseExpect(testId.startsWith(prefix), `"${testId}" starts with "${prefix}"`).toBe(true)
  return testId.slice(prefix.length)
}

export const test = pomTest.extend<{
  steadyPictures: void
  capture: (caption: string, target?: Page) => Promise<void>
}>({
  /**
   * Fixture: steadyPictures (auto)
   *
   * Hides what would make two recordings of the same screen differ: loading
   * indicators caught mid-fade, and the dashboard's timezone warning, which
   * depends on the machine doing the recording rather than on the product.
   *
   * The UI language is not set here: the panel takes it from the admin's
   * profile on every session restore, so a localStorage value would be
   * overwritten before the first render. The seed step resets the profile to
   * German.
   */
  steadyPictures: [async ({ context }, use) => {
    await context.addInitScript(() => {
      const setup = () => {
        if (document.getElementById('walkthrough-steady')) return
        const style = document.createElement('style')
        style.id = 'walkthrough-steady'
        style.textContent = [
          '[data-testid$="-loading"], [data-testid$="-loading-indicator"] {',
          '  display: none !important;',
          '}',
          '[data-testid="dashboard-timezone-warning"] {',
          '  display: none !important;',
          '}',
        ].join('\n')
        document.head.appendChild(style)
      }

      if (document.head) {
        setup()
      } else {
        document.addEventListener('DOMContentLoaded', setup)
      }
    })
    await use()
  }, { auto: true }],

  /**
   * Fixture: capture
   *
   * Takes a still of the viewport and adds it, with its caption, to the
   * clip's manifest. Pass `target` for a still of another page than the
   * admin's — the applicant's browser in the registration clip.
   *
   * The clip's directory is emptied when the test starts: a spec is one test,
   * so a re-run replaces the clip instead of appending a second copy of it.
   */
  capture: [async ({ page }, use, testInfo) => {
    const entries: ScreenshotEntry[] = []
    // A validated name under this checkout's own output directory.
    const clipDir = path.join(SCREENSHOTS_DIR, clipIdOf(testInfo.file))
    fs.rmSync(clipDir, { recursive: true, force: true })
    fs.mkdirSync(clipDir, { recursive: true })
    const manifestPath = path.join(clipDir, 'manifest.json')

    await use(async (caption: string, target: Page = page) => {
      if (caption.trim() === '' || [...caption].length > MAX_CAPTION_CHARS) {
        throw new Error(
          `A caption is one line of at most ${MAX_CAPTION_CHARS} characters, got ${[...caption].length}: "${caption}"`
        )
      }

      const index = entries.length + 1
      const file = `screenshot-${String(index).padStart(3, '0')}.png`

      // Let the screen finish fetching, and then finish moving: a chart that
      // is still drawing itself in, or a dialog halfway through its fade, is
      // a different picture on every run. Animations that never end — a
      // pulsing status dot — are not waited for.
      await target.waitForLoadState('networkidle')
      await baseExpect
        .poll(
          () =>
            target.evaluate(
              () =>
                document.getAnimations().filter((animation) => {
                  const end = animation.effect?.getComputedTiming().endTime
                  return animation.playState === 'running' && Number.isFinite(Number(end))
                }).length,
            ),
          { message: 'animations still running before a still', timeout: 15_000 },
        )
        .toBe(0)
      await target.screenshot({ path: path.join(clipDir, file), fullPage: false })

      entries.push({ index, file, subtitle: caption })
      const manifest: ScreenshotManifest = { screenshots: entries }
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
    })
  }, { scope: 'test' }],
})

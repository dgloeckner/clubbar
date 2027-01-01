/**
 * Walkthrough Demo Fixtures
 *
 * Extends Page Object Fixtures with:
 * - Timing helpers (pause, narrationPause, quickPause) for demo pacing
 * - Click cursor indicator (yellow dot visible in video recordings)
 * - Screenshot capture (capture) for slideshow-based walkthroughs
 * - Overridden POM fixtures that wait for data loading to complete
 *   (so the video/screenshots never show "Laden..." loading states)
 */

import { test as pomTest } from './pageObjects'
import { MembersPage, ProductsPage, CategoriesPage, JournalPage, SettlementsPage, SettingsPage, AuditLogPage, DashboardPage } from '../pages'
import { ProfilePage } from '../pages/ProfilePage'
import * as fs from 'fs'
import * as path from 'path'

export { expect } from '@playwright/test'

/** Manifest entry for one screenshot */
export interface ScreenshotEntry {
  index: number
  file: string
  subtitle: string
}

/** Full manifest written to disk */
export interface ScreenshotManifest {
  screenshots: ScreenshotEntry[]
}

const SCREENSHOTS_DIR = path.join(process.cwd(), 'walkthrough-screenshots')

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

export const test = pomTest.extend<{
  showClicks: void
  showCursor: (target: import('@playwright/test').Locator) => Promise<void>
  capture: (subtitle: string) => Promise<void>
  pause: (ms?: number) => Promise<void>
  narrationPause: () => Promise<void>
  quickPause: () => Promise<void>
}>({
  /**
   * Fixture: showClicks (auto)
   *
   * Shows a persistent yellow cursor dot that follows mouse movement and
   * pulses on click.
   *
   * The UI language is not set here: the panel takes it from the admin's
   * profile on every session restore, so a localStorage value would be
   * overwritten before the first render. The seed step resets the profile to
   * German and scene 02 switches it to English through the Profile page.
   */
  showClicks: [async ({ context }, use) => {
    await context.addInitScript(() => {
      const setup = () => {
        if (document.getElementById('walkthrough-cursor')) return;

        const style = document.createElement('style');
        style.textContent = [
          // Hide loading indicators so video never shows "Laden..."
          '[data-testid$="-loading"], [data-testid$="-loading-indicator"] {',
          '  display: none !important;',
          '}',
          // The dev stack leaves CLUB_TIMEZONE unset on purpose, so the
          // dashboard warns about it. A club's deployment states its zone;
          // the warning is about the dev stack, not the product being shown.
          '[data-testid="dashboard-timezone-warning"] {',
          '  display: none !important;',
          '}',
          '#walkthrough-cursor {',
          '  position: fixed;',
          '  pointer-events: none;',
          '  z-index: 2147483647;',
          '  width: 40px;',
          '  height: 40px;',
          '  margin-left: -20px;',
          '  margin-top: -20px;',
          '  border-radius: 50%;',
          '  background: rgba(250, 204, 21, 0.45);',
          '  border: 3px solid rgba(250, 204, 21, 0.9);',
          '  box-shadow: 0 0 16px 4px rgba(250, 204, 21, 0.5);',
          '  transition: transform 100ms ease-out, background 100ms ease-out;',
          '  display: none;',
          '}',
          '#walkthrough-cursor.clicking {',
          '  transform: scale(2);',
          '  background: rgba(250, 204, 21, 0.7);',
          '  border-color: rgba(234, 179, 8, 1);',
          '  box-shadow: 0 0 30px 8px rgba(250, 204, 21, 0.6);',
          '}',
        ].join('\n');
        document.head.appendChild(style);

        const cursor = document.createElement('div');
        cursor.id = 'walkthrough-cursor';
        document.body.appendChild(cursor);

        document.addEventListener('mousemove', (e: MouseEvent) => {
          cursor.style.left = e.clientX + 'px';
          cursor.style.top = e.clientY + 'px';
          cursor.style.display = 'block';
        }, true);

        document.addEventListener('mousedown', () => {
          cursor.classList.add('clicking');
        }, true);

        document.addEventListener('mouseup', () => {
          setTimeout(() => cursor.classList.remove('clicking'), 300);
        }, true);
      };

      if (document.body) {
        setup();
      } else {
        document.addEventListener('DOMContentLoaded', setup);
      }
    });
    await use();
  }, { auto: true }],

  /**
   * Fixture: showCursor
   *
   * Moves the mouse cursor to a target element and pauses briefly so the
   * yellow dot is visible in the video BEFORE the actual click happens.
   * Call this before .click() on important interactive elements.
   */
  showCursor: async ({ page, pause }, use) => {
    await use(async (target) => {
      await target.scrollIntoViewIfNeeded();
      const box = await target.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await pause(300);
      }
    });
  },

  /**
   * Fixture: capture
   *
   * Takes a numbered PNG screenshot and records its caption.
   * Screenshots are saved to walkthrough-screenshots/<clip>/, the clip being
   * the spec file the test is in, with a manifest JSON beside them.
   */
  capture: [async ({ page }, use, testInfo) => {
    const entries: ScreenshotEntry[] = []
    let counter = 0
    const clipDir = path.join(SCREENSHOTS_DIR, clipIdOf(testInfo.file))

    // Load existing manifest to continue numbering across the clip's tests
    const manifestPath = path.join(clipDir, 'manifest.json')
    if (fs.existsSync(manifestPath)) {
      try {
        const existing: ScreenshotManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'))
        counter = existing.screenshots.length
        entries.push(...existing.screenshots)
      } catch { /* start fresh */ }
    }

    fs.mkdirSync(clipDir, { recursive: true })

    await use(async (subtitle: string) => {
      counter++
      const filename = `screenshot-${String(counter).padStart(3, '0')}.png`
      const filepath = path.join(clipDir, filename)

      // Never capture a screen still waiting for its data
      await page.waitForLoadState('networkidle')

      // Hide the walkthrough cursor dot before capturing
      await page.evaluate(() => {
        const cursor = document.getElementById('walkthrough-cursor')
        if (cursor) cursor.style.display = 'none'
      })

      await page.screenshot({ path: filepath, fullPage: false })

      entries.push({ index: counter, file: filename, subtitle })

      // Write manifest after each capture (crash-safe)
      const manifest: ScreenshotManifest = { screenshots: entries }
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
    })
  }, { scope: 'test' }],

  // ─── Overridden POM fixtures: networkidle ensures all API data is loaded ───
  // Regular POM fixtures use 'domcontentloaded' (fast but shows loading states).
  // Walkthrough overrides use 'networkidle' so video never shows "Laden...".

  authenticatedDashboardPage: async ({ page }, use) => {
    await page.goto('/dashboard', { waitUntil: 'networkidle' })
    await use(new DashboardPage(page))
  },

  authenticatedMembersPage: async ({ page }, use) => {
    await page.goto('/members', { waitUntil: 'networkidle' })
    await use(new MembersPage(page))
  },

  authenticatedProductsPage: async ({ page }, use) => {
    await page.goto('/products', { waitUntil: 'networkidle' })
    await use(new ProductsPage(page))
  },

  authenticatedCategoriesPage: async ({ page }, use) => {
    await page.goto('/products/categories', { waitUntil: 'networkidle' })
    await use(new CategoriesPage(page))
  },

  authenticatedJournalPage: async ({ page }, use) => {
    await page.goto('/journal', { waitUntil: 'networkidle' })
    await use(new JournalPage(page))
  },

  authenticatedSettlementsPage: async ({ page }, use) => {
    await page.goto('/settlements', { waitUntil: 'networkidle' })
    await use(new SettlementsPage(page))
  },

  authenticatedSettingsPage: async ({ page }, use) => {
    await page.goto('/settings', { waitUntil: 'networkidle' })
    await use(new SettingsPage(page))
  },

  authenticatedAuditLogPage: async ({ page }, use) => {
    await page.goto('/audit-log', { waitUntil: 'networkidle' })
    await use(new AuditLogPage(page))
  },

  authenticatedProfilePage: async ({ page }, use) => {
    await page.goto('/profile', { waitUntil: 'networkidle' })
    await use(new ProfilePage(page))
  },

  // ─── Timing fixtures ───
  // Dwell time for whoever watches the recording: a scene held long enough to
  // read, a chart that has finished drawing itself in. The walkthrough records a
  // demo rather than asserting on the app, so these are the one place in the
  // suite where waiting for time itself is the point. Anything that waits for
  // the *app* — a response, a row, a closed modal — waits on that condition
  // instead, as everywhere else (#1076).

  pause: async ({ page }, use) => {
    await use(async (ms = 600) => {
      // eslint-disable-next-line clubbar/no-wait-for-timeout -- on-camera dwell time for the recording's viewer, not a wait for the app
      await page.waitForTimeout(ms)
    })
  },

  narrationPause: async ({ pause }, use) => {
    await use(async () => {
      await pause(1200)
    })
  },

  quickPause: async ({ pause }, use) => {
    await use(async () => {
      await pause(300)
    })
  },
})

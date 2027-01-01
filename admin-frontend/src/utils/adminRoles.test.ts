import { describe, it, expect } from 'vitest'
// Imported as text (Vite's `?raw`) rather than through Node's fs, so the test
// needs no filesystem types and breaks loudly if a file is ever renamed.
import { NAV_SECTIONS } from '../components/layout/navSections'
import settingsPageSource from '../pages/SettingsPage.tsx?raw'
import dashboardPageSource from '../pages/DashboardPage.tsx?raw'
import {
  parseRoles,
  rolesForPath,
  permitsPath,
  landingPath,
  toggleRole,
  sameRoleSet,
  holdsAnyRole,
  SECTION_ROLES,
  SCHEDULER_BANNER_ROLES,
  SETTINGS_SECTION_ROLES,
  SETTINGS_TABS,
  settingsTabsFor,
  settingsSectionsFor,
  maySeeSettingsSection,
  firstSettingsTab,
  settingsTabOf,
  settingsPathFor,
} from './adminRoles'

describe('parseRoles', () => {
  it('keeps the roles the API knows about', () => {
    expect(parseRoles(['admin'])).toEqual(['admin'])
    expect(parseRoles(['kassenwart', 'getraenkewart'])).toEqual(['kassenwart', 'getraenkewart'])
  })

  // Fail closed: a role this build has never heard of grants nothing, rather
  // than being carried around as a string that no comparison matches but that
  // makes `roles.length` look reassuring.
  it('drops anything that is not a role', () => {
    expect(parseRoles(['admin', 'vorstand', 42, null])).toEqual(['admin'])
  })

  it('answers with an empty list for a missing or malformed field', () => {
    expect(parseRoles(undefined)).toEqual([])
    expect(parseRoles(null)).toEqual([])
    expect(parseRoles('admin')).toEqual([])
  })

  it('deduplicates', () => {
    expect(parseRoles(['admin', 'admin'])).toEqual(['admin'])
  })
})

describe('rolesForPath', () => {
  it('classifies a section by its own entry', () => {
    expect(rolesForPath('/products')).toEqual(SECTION_ROLES['/products'])
  })

  // The sub-route rule the sidebar already follows: /members/excluded is a tab
  // of Members and inherits its grant rather than falling through to the
  // default.
  it('gives a sub-route its parent section grant', () => {
    expect(rolesForPath('/members/excluded')).toEqual(SECTION_ROLES['/members'])
    expect(rolesForPath('/products/categories')).toEqual(SECTION_ROLES['/products'])
    expect(rolesForPath('/settlements/new')).toEqual(SECTION_ROLES['/settlements'])
  })

  // Default-deny, the frontend half of RouteRoleMap's first rule. A page added
  // without a classification is invisible and unreachable for the lesser
  // roles until somebody grants it deliberately.
  it('treats an unclassified path as admin-only', () => {
    expect(rolesForPath('/some-new-page')).toEqual(['admin'])
    expect(rolesForPath('/')).toEqual(['admin'])
  })

  // A prefix must end at a path segment: /productsomething is not a sub-route
  // of /products.
  it('does not match a section on a partial segment', () => {
    expect(rolesForPath('/productsomething')).toEqual(['admin'])
  })
})

describe('permitsPath', () => {
  it('lets admin reach every section', () => {
    for (const path of Object.keys(SECTION_ROLES)) {
      expect(permitsPath(['admin'], path), path).toBe(true)
    }
  })

  it('keeps the Getränkewart on the drinks list and the shared surfaces', () => {
    expect(permitsPath(['getraenkewart'], '/products')).toBe(true)
    expect(permitsPath(['getraenkewart'], '/products/categories')).toBe(true)
    expect(permitsPath(['getraenkewart'], '/profile')).toBe(true)

    expect(permitsPath(['getraenkewart'], '/members')).toBe(false)
    expect(permitsPath(['getraenkewart'], '/dashboard')).toBe(false)
    expect(permitsPath(['getraenkewart'], '/settlements')).toBe(false)
    expect(permitsPath(['getraenkewart'], '/journal')).toBe(false)
    expect(permitsPath(['getraenkewart'], '/reports')).toBe(false)
    expect(permitsPath(['getraenkewart'], '/notifications')).toBe(false)
    expect(permitsPath(['getraenkewart'], '/settings')).toBe(false)
    expect(permitsPath(['getraenkewart'], '/audit-log')).toBe(false)
  })

  it('keeps the Kassenwart out of the operator surfaces', () => {
    expect(permitsPath(['kassenwart'], '/members')).toBe(true)
    expect(permitsPath(['kassenwart'], '/settlements')).toBe(true)
    expect(permitsPath(['kassenwart'], '/journal')).toBe(true)
    expect(permitsPath(['kassenwart'], '/notifications')).toBe(true)
    expect(permitsPath(['kassenwart'], '/reports')).toBe(true)

    // The treasurer's own slice of Settings exists now (ADR-0047, #562): the
    // club's credit ceiling is theirs to set, so the door is open — and
    // SETTINGS_TAB_ROLES is what keeps the rest of the page shut.
    expect(permitsPath(['kassenwart'], '/settings')).toBe(true)

    expect(permitsPath(['kassenwart'], '/audit-log')).toBe(false)
    expect(permitsPath(['kassenwart'], '/products')).toBe(false)
  })

  // Grants are additive (ADR-0044 rule 2) — holding both lesser roles is the
  // union of them and still not `admin`.
  it('unions the grants of several roles held at once', () => {
    const both = ['kassenwart', 'getraenkewart'] as const
    expect(permitsPath([...both], '/members')).toBe(true)
    expect(permitsPath([...both], '/products')).toBe(true)
    expect(permitsPath([...both], '/audit-log')).toBe(false)
  })

  it('grants nothing at all to an account holding no role', () => {
    for (const path of Object.keys(SECTION_ROLES)) {
      expect(permitsPath([], path), path).toBe(false)
    }
  })
})

describe('landingPath', () => {
  it('sends the offices that can see the club position to the dashboard', () => {
    expect(landingPath(['admin'])).toBe('/dashboard')
    expect(landingPath(['kassenwart'])).toBe('/dashboard')
    expect(landingPath(['kassenwart', 'getraenkewart'])).toBe('/dashboard')
  })

  // The Getränkewart's dashboard would be a 403 — it carries named members and
  // their Deckel. Products is the page they actually came for.
  it('sends the Getränkewart to the drinks list', () => {
    expect(landingPath(['getraenkewart'])).toBe('/products')
  })

  // No role reaches nothing, so there is no landing page to choose. It lands
  // where the guard will name the refusal rather than bouncing between
  // redirects.
  it('lands a role-less account somewhere the refusal is shown', () => {
    const path = landingPath([])
    expect(permitsPath([], path)).toBe(false)
    expect(Object.keys(SECTION_ROLES)).toContain(path)
  })
})

/**
 * Admin-exclusivity (CONTEXT.md's Role entry): a role set is either `admin`
 * alone, or a non-empty combination of the two lesser roles. `toggleRole` is
 * what the checkbox group in the create/edit admin modals calls on click, so
 * the exclusivity rule has to live here rather than being re-derived per
 * checkbox handler.
 */
describe('toggleRole', () => {
  it('checking a lesser role from empty just adds it', () => {
    expect(toggleRole([], 'kassenwart')).toEqual(['kassenwart'])
  })

  it('the two lesser roles freely combine', () => {
    expect(toggleRole(['kassenwart'], 'getraenkewart')).toEqual(['kassenwart', 'getraenkewart'])
  })

  it('unchecking a lesser role removes only that one', () => {
    expect(toggleRole(['kassenwart', 'getraenkewart'], 'kassenwart')).toEqual(['getraenkewart'])
  })

  it('checking admin replaces whatever lesser roles were selected', () => {
    expect(toggleRole(['kassenwart', 'getraenkewart'], 'admin')).toEqual(['admin'])
  })

  it('checking a lesser role while admin is selected drops admin', () => {
    expect(toggleRole(['admin'], 'kassenwart')).toEqual(['kassenwart'])
  })

  it('unchecking admin clears the set — it has no lesser-role fallback', () => {
    expect(toggleRole(['admin'], 'admin')).toEqual([])
  })

  it('result never mixes admin with a lesser role, for any starting point', () => {
    const starts: Array<Array<'admin' | 'kassenwart' | 'getraenkewart'>> = [
      [],
      ['admin'],
      ['kassenwart'],
      ['getraenkewart'],
      ['kassenwart', 'getraenkewart'],
    ]
    const roles: Array<'admin' | 'kassenwart' | 'getraenkewart'> = ['admin', 'kassenwart', 'getraenkewart']

    for (const start of starts) {
      for (const role of roles) {
        const result = toggleRole(start, role)
        const hasAdmin = result.includes('admin')
        const hasLesser = result.includes('kassenwart') || result.includes('getraenkewart')
        expect(hasAdmin && hasLesser, `toggleRole(${JSON.stringify(start)}, '${role}') = ${JSON.stringify(result)}`).toBe(false)
      }
    }
  })
})

/**
 * The Edit modal's step-up gate reads this to decide whether the account's
 * roles were actually touched — order must not count as a change, since
 * `toggleRole` appends rather than re-sorting.
 */
describe('sameRoleSet', () => {
  it('is order-insensitive', () => {
    expect(sameRoleSet(['getraenkewart', 'kassenwart'], ['kassenwart', 'getraenkewart'])).toBe(true)
  })

  it('is false when the sets differ', () => {
    expect(sameRoleSet(['kassenwart'], ['kassenwart', 'getraenkewart'])).toBe(false)
  })

  it('two empty sets are the same set', () => {
    expect(sameRoleSet([], [])).toBe(true)
  })
})

/**
 * The Settings page's own table (ADR-0047, #562).
 *
 * `/settings` is one screen carrying several `admin`-only surfaces, so opening
 * the section to the treasury moves the boundary rather than removing it: this
 * table is where it now lives, under the same two rules as `SECTION_ROLES`.
 */
describe('SETTINGS_SECTION_ROLES', () => {
  it('gives the Kassenwart the Limits section and nothing else', () => {
    const visible = Object.keys(SETTINGS_SECTION_ROLES).filter((section) =>
      maySeeSettingsSection(['kassenwart'], section)
    )

    expect(visible).toEqual(['limits'])
  })

  it('leaves every section open to an admin', () => {
    for (const section of Object.keys(SETTINGS_SECTION_ROLES)) {
      expect(maySeeSettingsSection(['admin'], section), section).toBe(true)
    }
  })

  it('shows the Getränkewart nothing, because the page is shut to them', () => {
    for (const section of Object.keys(SETTINGS_SECTION_ROLES)) {
      expect(maySeeSettingsSection(['getraenkewart'], section), section).toBe(false)
    }
  })

  /** Default-deny: an unclassified section is invisible, to an admin as well. */
  it('refuses a section it has never heard of', () => {
    expect(maySeeSettingsSection(['kassenwart'], 'invented-later')).toBe(false)
    expect(maySeeSettingsSection(['admin'], 'invented-later')).toBe(false)
  })
})

/**
 * The grouping laid over that table. A tab grants nothing: it is shown when
 * one of its sections is, and shows only those.
 */
describe('SETTINGS_TABS', () => {
  it('shows an admin every tab, in render order', () => {
    expect(settingsTabsFor(['admin'])).toEqual([
      'terminals',
      'club',
      'payments',
      'mail',
      'admin-users',
      'security',
    ])
  })

  it('gives the Kassenwart the Payments tab alone', () => {
    expect(settingsTabsFor(['kassenwart'])).toEqual(['payments'])
  })

  /**
   * The SEPA section stays shut for the treasurer even though `GET
   * /sepa-config` is TREASURY: `PATCH` is not, so showing it means building a
   * read-only mode. Sharing a tab with Limits must not have opened it.
   */
  it('shows the Kassenwart Limits on that tab, and not the SEPA form beside it', () => {
    expect(settingsSectionsFor(['kassenwart'], 'payments')).toEqual(['limits'])
    expect(settingsSectionsFor(['admin'], 'payments')).toEqual(['sepa', 'limits'])
  })

  it('shows the Getränkewart no tab at all', () => {
    expect(settingsTabsFor(['getraenkewart'])).toEqual([])
  })

  it('unions the sections of several roles held at once', () => {
    expect(settingsTabsFor(['kassenwart', 'getraenkewart'])).toEqual(['payments'])
  })

  it('opens the first tab the caller may actually see', () => {
    expect(firstSettingsTab(['admin'])).toBe('terminals')
    expect(firstSettingsTab(['kassenwart'])).toBe('payments')
    expect(firstSettingsTab(['getraenkewart'])).toBeUndefined()
  })

  it('has nothing to show on a tab it has never heard of', () => {
    expect(settingsSectionsFor(['admin'], 'invented-later')).toEqual([])
  })

  /**
   * A section on no tab is unreachable; one on two tabs is the duplication the
   * regrouping removed (the terminals were listed under two headings).
   */
  it('puts every classified section on exactly one tab', () => {
    const placed = SETTINGS_TABS.flatMap((tab) => tab.sections)

    expect([...placed].sort()).toEqual(Object.keys(SETTINGS_SECTION_ROLES).sort())
    expect(new Set(placed).size).toBe(placed.length)
  })

  it('names the tab a link to a section has to open', () => {
    expect(settingsTabOf('credentials')).toBe('security')
    expect(settingsTabOf('sepa')).toBe('payments')
    expect(settingsPathFor('credentials')).toBe('/settings/security')
    expect(settingsPathFor('terminals')).toBe('/settings/terminals')
    expect(settingsPathFor('invented-later')).toBe('/settings')
  })
})

/**
 * The same completeness property the section table has: a section rendered by
 * the page but missing from the table is invisible by default, which is safe —
 * but one in the table that no longer exists is a grant that reads as live,
 * and the next person to change this reasons from it.
 */
describe('every Settings section is classified', () => {
  it('covers every section the page renders, and names none it does not', () => {
    const rendered = [...settingsPageSource.matchAll(/<SettingsSection\s+id="([a-z-]+)"/g)].map((m) => m[1])

    expect(rendered.length).toBeGreaterThan(0)
    for (const section of rendered) {
      expect(Object.keys(SETTINGS_SECTION_ROLES), `${section} is not classified`).toContain(section)
    }
    for (const section of Object.keys(SETTINGS_SECTION_ROLES)) {
      expect(rendered, `${section} is classified but never rendered`).toContain(section)
    }
  })
})

/**
 * A dashboard warning is about one thing — a key about to expire, a terminal
 * token seen on two devices — and its button has to open the tab that thing is
 * on. A bare `/settings` opens whichever tab happens to be first, which is how
 * all three used to land on the admin accounts.
 */
describe('dashboard links into Settings', () => {
  it('name the section they are about, never the bare page', () => {
    expect(dashboardPageSource).not.toMatch(/to="\/settings"/)

    const linked = [...dashboardPageSource.matchAll(/settingsPathFor\('([a-z-]+)'\)/g)].map((m) => m[1])

    expect(linked.sort()).toEqual(['credentials', 'sepa', 'terminals'])
    for (const section of linked) {
      expect(settingsTabOf(section), `${section} is on no tab`).toBeDefined()
    }
  })
})

/**
 * The completeness property, borrowed from `RouteRoleMapCompletenessTest`:
 * adding a navigation entry is what makes this fail, so a new section cannot
 * ship unclassified.
 *
 * It reads `NAV_SECTIONS` — the one table both navigations render — rather than
 * the components' source, which is what it had to do while each surface carried
 * its own literal list.
 */
describe('every navigable section is classified', () => {
  it('covers every path in the nav table', () => {
    expect(NAV_SECTIONS.length).toBeGreaterThan(0)
    for (const section of NAV_SECTIONS) {
      expect(Object.keys(SECTION_ROLES), `${section.path} is not classified`).toContain(section.path)
    }
  })

  // The other direction, and the one that was missing when `/registrations`
  // shipped: a section can be classified, routed and permitted and still be in
  // no navigation at all. On a phone that is the difference between a section
  // and no section.
  it('navigates to every classified section', () => {
    for (const path of Object.keys(SECTION_ROLES)) {
      expect(
        NAV_SECTIONS.map((section) => section.path),
        `${path} is classified but no navigation reaches it`
      ).toContain(path)
    }
  })
})

/**
 * The scheduler banner's audience (#677).
 *
 * This is what decides whether `SchedulerBanner` fetches at all, so it is the
 * client half of two separate promises: the Kassenwart is warned before the
 * finalize button refuses them, and no office fires a request whose only
 * possible answer is 403.
 */
describe('SCHEDULER_BANNER_ROLES', () => {
  it('includes the office the scheduler gate actually blocks', () => {
    expect(holdsAnyRole(['kassenwart'], SCHEDULER_BANNER_ROLES)).toBe(true)
    expect(holdsAnyRole(['admin'], SCHEDULER_BANNER_ROLES)).toBe(true)
  })

  /**
   * Deliberate, not an oversight: the gate blocks nothing a Getränkewart can
   * do, and the route refuses them — so asking would be a guaranteed 403 on
   * every page they open, which is the second half of what #677 was about.
   */
  it('leaves out the office the gate never blocks', () => {
    expect(holdsAnyRole(['getraenkewart'], SCHEDULER_BANNER_ROLES)).toBe(false)
  })

  /** Grants are additive, so covering both lesser offices includes it. */
  it('follows the union when both lesser offices are held', () => {
    expect(holdsAnyRole(['kassenwart', 'getraenkewart'], SCHEDULER_BANNER_ROLES)).toBe(true)
  })

  /** A session whose profile has not loaded holds nothing, and asks nothing. */
  it('grants nothing to a session holding no role', () => {
    expect(holdsAnyRole([], SCHEDULER_BANNER_ROLES)).toBe(false)
  })
})

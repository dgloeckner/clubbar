import { describe, it, expect } from 'vitest'
// Imported as text (Vite's `?raw`) rather than through Node's fs, so the test
// needs no filesystem types and breaks loudly if a file is ever renamed.
import mainLayoutSource from './MainLayout.tsx?raw'
import bottomTabBarSource from './BottomTabBar.tsx?raw'
import sidebarSource from './Sidebar.tsx?raw'
import moreSheetSource from './MoreSheet.tsx?raw'
import de from '../../../public/locales/de.json'
import en from '../../../public/locales/en.json'
import {
  NAV_SECTIONS,
  NAV_GROUPS,
  desktopSections,
  sidebarBlocks,
  mobilePrimarySections,
  mobileMoreSections,
  permittedSections,
} from './navSections'
import { SECTION_ROLES } from '../../utils/adminRoles'
import type { AdminRole } from '../../api/generated/model/adminRole'

const ALL_ROLES: AdminRole[][] = [['admin'], ['kassenwart'], ['getraenkewart'], ['kassenwart', 'getraenkewart']]

describe('NAV_SECTIONS', () => {
  it('has a unique path and a unique id per section', () => {
    expect(new Set(NAV_SECTIONS.map((s) => s.path)).size).toBe(NAV_SECTIONS.length)
    expect(new Set(NAV_SECTIONS.map((s) => s.id)).size).toBe(NAV_SECTIONS.length)
  })

  /**
   * The property #782 shipped without: a section can be classified, routed and
   * permitted, and still be listed by no navigation. That is invisible on a
   * desktop, where the header nav happened to have it, and total on a phone,
   * where the bar is the only way in.
   */
  it('reaches every classified section from the bottom tab bar', () => {
    const mobilePaths = NAV_SECTIONS.map((section) => section.path)

    for (const path of Object.keys(SECTION_ROLES)) {
      expect(mobilePaths, `${path} is unreachable on mobile`).toContain(path)
    }
  })

  // #1097: the sidebar is grouped, and a section added without a group would
  // land in the ungrouped head beside Dashboard without anybody deciding so.
  it('names a group for every section except Dashboard and the profile', () => {
    const ungrouped = NAV_SECTIONS.filter((section) => section.group === null).map((s) => s.path)

    expect(ungrouped).toEqual(['/dashboard', '/profile'])
    for (const section of NAV_SECTIONS.filter((s) => s.group !== null)) {
      expect(NAV_GROUPS.map((g) => g.key), section.path).toContain(section.group)
    }
  })

  it('groups the sections as the layout review decided', () => {
    const inGroup = (key: string) => NAV_SECTIONS.filter((s) => s.group === key).map((s) => s.id)

    expect(inGroup('masterData')).toEqual(['members', 'registrations', 'products'])
    expect(inGroup('cash')).toEqual(['journal', 'settlements', 'reports'])
    expect(inGroup('system')).toEqual(['settings', 'notifications', 'backups', 'audit-log'])
  })

  // /profile is the one deliberate exception, and the sidebar reaches it through
  // the admin's name at its foot instead — asserting the exception by name is what keeps a
  // second one from being added silently.
  it('lists every section in the header nav except the profile', () => {
    const missing = NAV_SECTIONS.filter((section) => !section.desktop).map((s) => s.path)

    expect(missing).toEqual(['/profile'])
  })

  it('has a translation for every label it names, in both languages', () => {
    const lookup = (bundle: Record<string, unknown>, key: string) =>
      key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], bundle)

    for (const section of NAV_SECTIONS) {
      for (const key of [section.labelKey, section.shortLabelKey].filter(Boolean) as string[]) {
        expect(lookup(de, key), `${key} missing from de.json`).toBeTruthy()
        expect(lookup(en, key), `${key} missing from en.json`).toBeTruthy()
      }
    }
    for (const group of NAV_GROUPS) {
      for (const key of [group.labelKey]) {
        expect(lookup(de, key), `${key} missing from de.json`).toBeTruthy()
        expect(lookup(en, key), `${key} missing from en.json`).toBeTruthy()
      }
    }
  })
})

/**
 * The surfaces render this table and nothing else. A literal `path: '/…'` back
 * in either component would be a second list, which is exactly the arrangement
 * that lost `/registrations` on mobile.
 */
describe('the navigation components hold no list of their own', () => {
  for (const [name, source] of Object.entries({
    'MainLayout.tsx': mainLayoutSource,
    'BottomTabBar.tsx': bottomTabBarSource,
    'Sidebar.tsx': sidebarSource,
    'MoreSheet.tsx': moreSheetSource,
  })) {
    it(`${name} names no section path`, () => {
      expect([...source.matchAll(/path: '(\/[^']*)'/g)].map((m) => m[1])).toEqual([])
    })
  }
})

describe('role filtering', () => {
  it('shows a section only to the roles that may open it', () => {
    for (const roles of ALL_ROLES) {
      for (const section of permittedSections(roles)) {
        expect(
          SECTION_ROLES[section.path].some((role) => roles.includes(role)),
          `${section.path} shown to ${roles.join('+')}`
        ).toBe(true)
      }
    }
  })

  it('keeps the registration inbox for the treasury offices only', () => {
    const paths = (roles: AdminRole[]) => mobilePrimarySections(roles).map((s) => s.path)

    expect(paths(['admin'])).toContain('/registrations')
    expect(paths(['kassenwart'])).toContain('/registrations')
    expect(paths(['getraenkewart'])).not.toContain('/registrations')
  })

  // Every permitted section is in the bar or in its More popup, never in
  // neither: the split is a layout decision, not a second filter.
  it('splits the permitted sections between the bar and its More popup', () => {
    for (const roles of ALL_ROLES) {
      const split = [...mobilePrimarySections(roles), ...mobileMoreSections(roles)].map((s) => s.path)

      expect(split.sort()).toEqual(permittedSections(roles).map((s) => s.path).sort())
    }
  })

  it('gives every role a header nav and a tab bar with something in them', () => {
    for (const roles of ALL_ROLES) {
      expect(desktopSections(roles).length, roles.join('+')).toBeGreaterThan(0)
      expect(mobilePrimarySections(roles).length, roles.join('+')).toBeGreaterThan(0)
    }
  })

  it('renders a group only when something under it is permitted', () => {
    const groupsOf = (roles: AdminRole[]) => sidebarBlocks(roles).map((b) => b.group?.key ?? null)

    expect(groupsOf(['admin'])).toEqual([null, 'masterData', 'cash', 'system'])
    // Products and Reports only: no Dashboard head, no System heading.
    expect(groupsOf(['getraenkewart'])).toEqual(['masterData', 'cash'])
    for (const roles of ALL_ROLES) {
      for (const block of sidebarBlocks(roles)) {
        expect(block.sections.length, roles.join('+')).toBeGreaterThan(0)
      }
      // Every entry the sidebar shows is exactly the permitted desktop set.
      expect(sidebarBlocks(roles).flatMap((b) => b.sections).map((s) => s.path).sort()).toEqual(
        desktopSections(roles).map((s) => s.path).sort()
      )
    }
  })

  it('shows nothing at all to an account holding no role', () => {
    expect(permittedSections([])).toEqual([])
    expect(permittedSections(undefined)).toEqual([])
  })
})

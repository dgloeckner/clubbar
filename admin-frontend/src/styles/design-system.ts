/**
 * Design System & Theme Configuration
 * Based on prototypes/frgs-admin.html specifications
 */

import { getClubTimeZone } from '../utils/clubTimeZone'
import { isDateOnly, parseApiDate } from '../utils/dates'

/**
 * Compose a hex color with an alpha channel into a canonical `rgba()` string.
 * Derive new tint/border/backdrop tokens with this instead of hand-writing an
 * `rgba()` literal, so every consumer gets identical comma-spacing — hand-written
 * literals for the same color have drifted into two spellings before (#289).
 */
export function withAlpha(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '')
  const r = parseInt(normalized.slice(0, 2), 16)
  const g = parseInt(normalized.slice(2, 4), 16)
  const b = parseInt(normalized.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export const theme = {
  colors: {
    // Background colors
    bg: {
      primary: '#0a1628',    // Main background
      secondary: '#0f1d32',  // Cards, panels
      tertiary: '#11233a',   // Tertiary background (for disabled states)
      card: '#1a2744',       // Content cards
      input: '#0d1829',      // Form fields
      inputAlt: '#1e293b',   // Form fields on a card/modal background
      hover: '#15213f',      // Hover states
      gradientStart: '#1e3a5f', // Hero/summary card gradient start (paired with bg.input as the end stop)
      tooltip: '#1f2937',    // Tooltip surface
      // Faint white surface fill used for the mobile search input, toolbar
      // container/panel backgrounds, and an idle filter-pill background —
      // distinct from mobileCard.bg (0.03) and pillButton.idleBg (0.06) —
      // reimplemented identically at every call site (#289).
      surfaceSubtle: withAlpha('#ffffff', 0.04),
    },

    // Semantic colors
    semantic: {
      primary: '#3b82f6',      // Blue - primary action, info
      primaryHover: '#2563eb', // Blue - primary hover state
      success: '#22c55e',      // Green - success
      warning: '#f97316',      // Orange - warning, balance
      warningLight: '#fdba74', // Orange - warning text on dark backgrounds
      danger: '#ef4444',       // Red - danger, errors
      dangerHover: '#dc2626',  // Red - danger hover state / error text
      info: '#0ea5e9',         // Cyan - informational
      emerald: '#10b981',      // Green - secondary success action (e.g. CSV export)
      emeraldHover: '#059669', // Green - emerald hover state
      purple: '#8b5cf6',       // Purple - secondary action (e.g. detailed export)
      purpleHover: '#7c3aed',  // Purple - purple hover state
      neutral: '#6b7280',      // Gray - disabled/neutral action
      blocked: '#78716c',      // Stone - action the backend gate refuses (not merely disabled)
      blockedHover: '#57534e', // Stone - blocked hover state
      violet: '#a855f7',       // Violet - a third category alongside primary/purple (e.g. payout transactions)
      amber: '#f59e0b',        // Amber - a third warning-adjacent category, distinct from `warning`
      amberHover: '#d97706',   // Amber - amber hover state
      infoLight: '#38bdf8',    // Sky - the terminal's price text on its own tint (AppColors.infoOnTint)
    },

    // Text colors
    text: {
      primary: '#f1f5f9',    // Primary text
      secondary: '#94a3b8',  // Secondary text
      subtle: '#a0aec0',     // Idle text, slightly lighter than secondary (e.g. dot-variant pill filters)
      muted: '#64748b',      // Muted text
      dark: '#0f172a',       // Dark text on light bg
      // Uppercase filter/section group label text (e.g. "Status", "SEPA",
      // journal filter labels) — reimplemented identically at every call
      // site (#289).
      label: withAlpha('#ffffff', 0.35),
    },

    // Border & divider colors
    border: {
      light: '#334155',      // Light border
      dark: '#1e293b',       // Dark border
      focus: '#3b82f6',      // Focus border
      input: '#2d3748',      // Input field border
      muted: '#4b5563',      // Muted input/control border
      // Subtle white tint used for borders and vertical dividers on dark-mode
      // toolbars (search input, filter group dividers, clear-filters button,
      // mobile toolbar) — reimplemented identically at every call site (#289).
      subtle: withAlpha('#ffffff', 0.08),
      // A translucent slate border used on empty-state panels (dashed) and
      // preview/idle-pill borders (solid) — reimplemented identically at
      // every call site (#289).
      slate: withAlpha('#475569', 0.4),
    },

    // Alert/banner colors (opaque, for banners over the dark background)
    alert: {
      dangerBg: '#fee2e2',   // Error banner background
    },

    // Full-width status banners (dark bg, light text on the dark theme)
    banner: {
      dangerBg: '#7f1d1d',
      dangerText: '#fca5a5',
      warningBg: '#78350f',
      warningText: '#fcd34d',
      successBg: '#064e3b',
      successText: '#6ee7b7',
    },

    // Light, saturated text on a translucent tinted background — small badges
    // and highlighted text (e.g. the exclusion-reason badges on
    // ExcludedFromCollectionPage), distinct from the `banner` family's
    // full-width bars.
    pastel: {
      green: '#86efac',
      yellow: '#fde047',
      purple: '#c4b5fd',
      blue: '#93c5fd',
      cyan: '#7dd3fc',
    },
  },

  typography: {
    fontFamily: {
      base: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Roboto", "Helvetica Neue", sans-serif',
      mono: '"Monaco", "Menlo", "Ubuntu Mono", monospace'
    },
    fontSize: {
      xs: '12px',
      sm: '13px',
      base: '14px',
      lg: '16px',
      xl: '18px',
      '2xl': '20px',
      '3xl': '24px',
    },
    fontWeight: {
      normal: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
    },
    lineHeight: {
      tight: 1.2,
      normal: 1.5,
      relaxed: 1.75,
    }
  },

  spacing: {
    xs: '4px',
    sm: '8px',
    md: '12px',
    lg: '16px',
    xl: '20px',
    '2xl': '24px',
    '3xl': '32px',
  },

  borderRadius: {
    sm: '8px',
    md: '12px',
    lg: '16px',
    xl: '20px',
    full: '9999px',
  },

  shadows: {
    none: 'none',
    sm: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
    md: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
    lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
    xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
    modal: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
    // A second, more common modal/dialog shadow shape (no negative spread,
    // double the alpha of `modal` above) — reimplemented identically
    // (sometimes with drifted comma spacing) at 6 modal/dialog call sites.
    // Deliberately distinct from `modal`, which has its own call site (#289).
    modalStrong: '0 25px 50px rgba(0, 0, 0, 0.5)',
    // Dropdown/popover shadow — reimplemented identically (with drifted
    // comma spacing) at every open-state dropdown call site (#289).
    dropdown: '0 10px 40px rgba(0, 0, 0, 0.4)',
    // A sheet rising from the bottom of a phone (#1103): the shadow falls upwards.
    sheet: '0 -4px 20px rgba(0, 0, 0, 0.4)',
  },

  transitions: {
    default: '150ms ease-in-out',
    fast: '100ms ease-in-out',
    slow: '200ms ease-in-out',
  },

  // Avatar gradients (5 color schemes)
  avatars: {
    gradients: {
      blue: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)',
      green: 'linear-gradient(135deg, #22c55e 0%, #10b981 100%)',
      orange: 'linear-gradient(135deg, #f97316 0%, #fb923c 100%)',
      pink: 'linear-gradient(135deg, #ec4899 0%, #f472b6 100%)',
      gray: 'linear-gradient(135deg, #64748b 0%, #94a3b8 100%)',
    },
    sizes: {
      sm: '32px',
      md: '40px',
      lg: '48px',
    },
  },

  // Status badge styles
  badges: {
    success: {
      bg: 'rgba(34, 197, 94, 0.1)',
      // Border tint for success banners/panels (success messages, valid-SEPA
      // legend) — mirrors theme.badges.danger.border (#289).
      border: withAlpha('#22c55e', 0.3),
      text: '#22c55e',
      dot: '#22c55e',
    },
    warning: {
      bg: 'rgba(251, 146, 60, 0.1)',
      // Border tint for warning pills/panels — mirrors theme.badges.danger.border,
      // used by the form requirement markers (#629).
      border: withAlpha('#f97316', 0.3),
      text: '#f97316',
      dot: '#f97316',
    },
    danger: {
      bg: 'rgba(239, 68, 68, 0.1)',
      // Border tint for danger banners/panels (error messages, logout button,
      // low-balance SEPA legend) — the bg pairs with this border at every
      // call site that has a border at all (#289).
      border: withAlpha('#ef4444', 0.3),
      // A stronger background variant — audit-log delete/login-failed action
      // badges, and hover backgrounds (MainLayout's logout button,
      // TerminalsTab's delete action) — reimplemented identically at every
      // call site (#289).
      strong: withAlpha('#ef4444', 0.2),
      text: '#ef4444',
      dot: '#ef4444',
    },
    info: {
      bg: 'rgba(59, 130, 246, 0.1)',
      border: withAlpha('#3b82f6', 0.3),
      text: '#3b82f6',
      dot: '#3b82f6',
    },
    neutral: {
      bg: 'rgba(107, 114, 128, 0.1)',
      border: withAlpha('#6b7280', 0.3),
      text: '#64748b',
      dot: '#64748b',
    },
  },

  // Full-screen overlays. Every modal needs an identical dimming backdrop;
  // add further (color, opacity) tints here via withAlpha() as they're
  // migrated off raw rgba() literals (#289).
  overlay: {
    backdrop: withAlpha('#000000', 0.5),
    // The dimmed page behind the sidebar drawer (#1097) and the phone's
    // "Mehr" sheet (#1103): the page stays readable enough to know where
    // a tap outside lands.
    scrim: withAlpha('#030810', 0.62),
  },

  // Mobile card container: the subtle white tint used as background + border
  // on narrow-viewport card rows (audit log, settlements, members, products,
  // categories, journal, admin users, terminals) — the same pair reimplemented
  // identically at every call site (#289).
  mobileCard: {
    bg: withAlpha('#ffffff', 0.03),
    border: withAlpha('#ffffff', 0.06),
  },

  // Idle (unselected) state of dark-mode pill/toggle filter buttons — the
  // same background+text tint pair reimplemented at every filter pill in
  // MembersPage.tsx (#289).
  pillButton: {
    idleBg: withAlpha('#ffffff', 0.06),
    idleText: withAlpha('#ffffff', 0.55),
  },

  // Translucent primary-blue background for the "active/selected" state of
  // nav items, filter pills, sort/language toggles, and the blue StatCard
  // variant — the same tint reimplemented at every call site (#289).
  activeTint: {
    primary: withAlpha('#3b82f6', 0.15),
    // A stronger variant at a different alpha — audit-log action badges,
    // the selected mobile filter row, hover backgrounds, and the sidebar's
    // active nav item — reimplemented identically (sometimes with drifted
    // comma spacing) at every call site (#289).
    primaryStrong: withAlpha('#3b82f6', 0.2),
    // A third, even stronger variant used as the open/hover-state border on
    // dropdowns and toggles (ReportsPage, CategoryFilter, LanguageSelector,
    // and hover handlers in ProductsPage/JournalPage) — reimplemented
    // identically (sometimes with drifted comma spacing) at every call site
    // (#289).
    primaryBorder: withAlpha('#3b82f6', 0.5),
    // The Profile nav item's active/hover background in MainLayout — a
    // stronger tint than `primaryStrong`'s general active-nav background —
    // also reused (likely coincidentally, same numeric value) as
    // ListLoadingOverlay's spinner border. Reimplemented identically at
    // every call site (#289).
    profileActive: withAlpha('#3b82f6', 0.25),
    // The sidebar entries' hover background: the secondary text colour at a tenth,
    // so hovering an inactive entry reads as neutral rather than as a second
    // kind of "active" beside the blue tints above. Was the last raw `rgba()`
    // literal in the layout (#289; the sidebar since #1097).
    neutralHover: withAlpha('#94a3b8', 0.1),
  },

  // Soft, translucent color-coded backgrounds at a shared 0.15 alpha —
  // completes the same visual language as `activeTint.primary` (the blue
  // member of this family, already reused as StatCard's blue variant) for
  // green/orange/red. Used by StatCard's other variants, credit/held/ok
  // status chips, and severity-tinted panels — reimplemented identically
  // (sometimes with drifted comma spacing) at every call site (#289).
  softTint: {
    success: withAlpha('#22c55e', 0.15),
    warning: withAlpha('#f97316', 0.15),
    danger: withAlpha('#ef4444', 0.15),
  },
}

/**
 * Responsive Breakpoints (Phase 5)
 * Used by useBreakpoint hook for responsive behavior
 */
export const breakpoints = {
  smallMobile: 480,   // iPhone SE and smaller
  mobile: 768,        // iPad portrait
  tablet: 1500,       // iPad landscape / narrow desktop — nav labels need ~1500px
  desktop: 1440,      // Large screens
}

/**
 * Media Query Utilities (for styled-components or emotion)
 * Usage: const Button = styled.button`${mediaQuery.mobile} { ... }`
 */
export const mediaQuery = {
  smallMobile: `@media (max-width: ${breakpoints.smallMobile}px)`,
  mobile: `@media (max-width: ${breakpoints.mobile}px)`,
  tablet: `@media (max-width: ${breakpoints.tablet}px)`,
  desktop: `@media (min-width: ${breakpoints.tablet + 1}px)`,
}

/**
 * Utility function to format prices (EUR with German locale)
 */
export function formatPrice(centAmount: number, locale: string = 'de-DE'): string {
  const euros = centAmount / 100
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(euros)
}

/**
 * Below this, litres stop reading as a size: at 100 ml the litre value gains a
 * non-zero first decimal, and below 5 ml two decimals of a litre round to zero
 * outright. See `api/fixtures/volume-format.json`.
 */
const VOLUME_MILLILITRE_THRESHOLD = 100

/** A NO-BREAK SPACE, so a size never wraps between its number and its unit. */
const VOLUME_UNIT_SEPARATOR = '\u00A0'

/**
 * A size written in whole millilitres, for choosing one rather than reading one.
 *
 * `formatVolume()` is what a *reader* sees — litres from 100 ml up, because that
 * is how a member reads a drink's size. The product form's picker is the other
 * direction: a Getränkewart buys `330 ml` bottles and picks the size off the
 * crate, so the option is labelled in the unit it was bought in and the preview
 * beside it shows what the member will read (ADR-0056).
 *
 * The unit separator is the same NO-BREAK SPACE, kept here rather than in the
 * picker so one module owns how a size and its unit are held together.
 */
export function formatMillilitres(millilitres: number): string {
  return `${millilitres}${VOLUME_UNIT_SEPARATOR}ml`
}

/**
 * A product's size, written the way the reader's language writes it.
 *
 * `500` becomes `0,5 l` for a German admin and `0.5 l` for an English one, from
 * one language-neutral number — the size is data, not part of the translated
 * name (ADR-0056).
 *
 * The rule, and its vectors, live in `api/fixtures/volume-format.json`. PHP,
 * TypeScript and Dart each implement it and each language's suite reads that
 * file, so the three cannot drift apart unnoticed. A new vector belongs in the
 * fixture, never in one suite.
 *
 * Prefer `useFormatters().formatVolume()` in components — it already knows the
 * panel's language.
 */
export function formatVolume(millilitres: number, locale: string = 'de-DE'): string {
  if (millilitres < VOLUME_MILLILITRE_THRESHOLD) {
    return `${millilitres}${VOLUME_UNIT_SEPARATOR}ml`
  }

  // Half away from zero, decided on integers before any division: `1005 / 1000`
  // is a float whose nearest double sits below 1.005, so leaving the rounding
  // to Intl answers 1,00 where PHP answers 1,01. Rounding first leaves Intl
  // nothing to disagree about — the value it receives already has at most two
  // decimals.
  const hundredths = Math.floor((millilitres + 5) / 10)

  const number = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(hundredths / 100)

  return `${number}${VOLUME_UNIT_SEPARATOR}l`
}

/**
 * Utility function to format IBAN (mask except last 4 digits)
 */
export function formatIban(iban: string): string {
  if (!iban || iban.length < 10) return iban
  return iban.slice(0, -4).replace(/./g, '*') + iban.slice(-4)
}

/**
 * Which zone an API value is rendered in.
 *
 * An **instant** is rendered in the club's zone: the books are the club's, and
 * reading them in whatever zone the reader's laptop happens to be in made the
 * screen disagree with the mail for the same row (#365).
 *
 * A **calendar day** is rendered in none. `parseApiDate` already anchors it at
 * *local* midnight so the day survives the trip, and pushing that instant into
 * another zone is what would move it: local midnight in Tokyo is the previous
 * afternoon in Berlin, which would show `2026-08-05` as the 4th.
 */
function renderingZone(dateString: string): string | undefined {
  return isDateOnly(dateString) ? undefined : getClubTimeZone()
}

/**
 * Utility function to format dates (German DD.MM.YYYY format)
 *
 * Date-only values are parsed as local calendar days (see `parseApiDate`), so a
 * `settlement_date` of 2026-08-05 reads as the 5th in every timezone.
 */
export function formatDate(dateString: string, locale: string = 'de-DE'): string {
  try {
    const date = parseApiDate(dateString)
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: renderingZone(dateString),
    }).format(date)
  } catch {
    return dateString
  }
}

/**
 * Utility function to format datetime (with time)
 */
export function formatDateTime(dateString: string, locale: string = 'de-DE'): string {
  try {
    const date = parseApiDate(dateString)
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: renderingZone(dateString),
    }).format(date)
  } catch {
    return dateString
  }
}

/*
 * There is deliberately no `formatRelativeDate` here. Today/Yesterday/Never are
 * words, not formats, so the relative variant needs the active locale's
 * translations rather than an Intl locale tag: it lives in `useFormatters()`.
 */

/**
 * CSS-in-JS helper for styled components (using template literals)
 */
export const styles = {
  // Layout
  container: `
    max-width: 1400px;
    margin: 0 auto;
    padding: ${theme.spacing.lg};
  `,

  // Flexbox utilities
  flex: `
    display: flex;
    gap: ${theme.spacing.md};
  `,

  flexColumn: `
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing.md};
  `,

  // Grid utilities
  grid2: `
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: ${theme.spacing.lg};
  `,

  grid3: `
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: ${theme.spacing.lg};
  `,

  // Cards
  card: `
    background: ${theme.colors.bg.card};
    border: 1px solid ${theme.colors.border.light};
    border-radius: ${theme.borderRadius.lg};
    padding: ${theme.spacing.lg};
  `,

  cardInteractive: `
    background: ${theme.colors.bg.card};
    border: 1px solid ${theme.colors.border.light};
    border-radius: ${theme.borderRadius.lg};
    padding: ${theme.spacing.lg};
    cursor: pointer;
    transition: all ${theme.transitions.default};

    &:hover {
      background: ${theme.colors.bg.hover};
      border-color: ${theme.colors.border.focus};
    }
  `,

  // Buttons
  button: `
    padding: ${theme.spacing.md} ${theme.spacing.lg};
    border: none;
    border-radius: ${theme.borderRadius.md};
    font-family: ${theme.typography.fontFamily.base};
    font-size: ${theme.typography.fontSize.base};
    font-weight: ${theme.typography.fontWeight.semibold};
    cursor: pointer;
    transition: all ${theme.transitions.default};
  `,

  buttonPrimary: `
    padding: ${theme.spacing.md} ${theme.spacing.lg};
    background: ${theme.colors.semantic.primary};
    color: white;
    border: none;
    border-radius: ${theme.borderRadius.md};
    font-family: ${theme.typography.fontFamily.base};
    font-size: ${theme.typography.fontSize.base};
    font-weight: ${theme.typography.fontWeight.semibold};
    cursor: pointer;
    transition: all ${theme.transitions.default};

    &:hover {
      background: #2563eb;
      box-shadow: 0 4px 12px rgba(59, 130, 246, 0.3);
    }
  `,

  // Inputs
  input: `
    background: ${theme.colors.bg.input};
    border: 1px solid ${theme.colors.border.light};
    border-radius: ${theme.borderRadius.md};
    padding: ${theme.spacing.md} ${theme.spacing.lg};
    color: ${theme.colors.text.primary};
    font-family: ${theme.typography.fontFamily.base};
    font-size: ${theme.typography.fontSize.base};
    transition: all ${theme.transitions.default};

    &:focus {
      outline: none;
      border-color: ${theme.colors.border.focus};
      box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
    }

    &::placeholder {
      color: ${theme.colors.text.muted};
    }
  `,

  // Tables
  table: `
    width: 100%;
    border-collapse: collapse;
    color: ${theme.colors.text.primary};
  `,

  tableRow: `
    border-bottom: 1px solid ${theme.colors.border.light};
    transition: background ${theme.transitions.default};

    &:hover {
      background: ${theme.colors.bg.hover};
    }
  `,

  tableCell: `
    padding: ${theme.spacing.lg} ${theme.spacing.md};
    text-align: left;
  `,

  tableHeader: `
    background: ${theme.colors.bg.secondary};
    padding: ${theme.spacing.lg} ${theme.spacing.md};
    font-weight: ${theme.typography.fontWeight.semibold};
    font-size: ${theme.typography.fontSize.sm};
    text-transform: uppercase;
    color: ${theme.colors.text.secondary};
  `,
}

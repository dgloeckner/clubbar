/**
 * Members Page
 * Member management (list, create, edit, delete)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PageActionButton } from '../components/common/PageActionButton'
import { PageHeader } from '../components/layout/PageHeader'
import { theme } from '../styles/design-system'
import { useBreakpoint } from '../hooks/useBreakpoint'
import { MobileToolbar } from '../components/layout/MobileToolbar'
import { MembersTabs } from '../components/members/MembersTabs'
import { useExcludedFromCollection } from '../hooks/useExcludedFromCollection'
import { useFormatters } from '../hooks/useFormatters'
import { useApiError } from '../hooks/useApiError'
import { EditIcon, PlusIcon, DownloadIcon, ExternalLinkIcon } from '../components/icons'
import { downloadBlob } from '../api/client'
import { getMembers as getMembersFactory } from '../api/generated/members/members'
import { getDashboard } from '../api/generated/dashboard/dashboard'
import { getSepaConfiguration } from '../api/generated/sepa-configuration/sepa-configuration'
import { getCreditLimits } from '../api/generated/credit-limits/credit-limits'
import type { Member, MemberListItem, ListMembersParams, ListMembersStatus, ListMembersSepaStatus, ListMembersHasCardUid, ListMembersHasEmail, ListMembersHasDateOfBirth, ListMembersDataStatus, MemberCreateRequest, MemberUpdateRequest, MemberDataCompleteness } from '../api/generated/model'
// TableSearchToolbar is available but not currently used
// import { TableSearchToolbar } from '../components/tables/TableSearchToolbar'
import { MobileFilterRow } from '../components/tables/MobileFilterRow'
import { PaginationToolbar } from '../components/tables/PaginationToolbar'
import { SortableTableHeader } from '../components/tables/SortableTableHeader'
import { StatusToggleCell } from '../components/tables/StatusToggleCell'
import { Toggle } from '../components/common/Toggle'
import { RowActionButton, RowActions } from '../components/tables/RowActionButton'
import { TableCell } from '../components/tables/TableCell'
import { LanguageSelector } from '../components/forms/LanguageSelector'
import { DateField } from '../components/forms/DateField'
import { MoneyField } from '../components/forms/MoneyField'
import { validateIban } from '../utils/iban'
import {
  creditLimitToInput,
  creditLimitFromInput,
  isValidCreditLimitInput,
  MAX_CREDIT_LIMIT_CENTS,
} from '../utils/creditLimit'
import { toIsoDate } from '../utils/dates'
import { buildMemberSortBy, type MemberSortKey } from '../utils/memberSort'
import { getBalanceColor } from '../utils/transactions'
// The card UID a chip is filed under has one canonical spelling; the module
// says which, and why the field is more forgiving about what may be typed into
// it than about what may be stored (ADR-0055).
import {
  CARD_UID_PATTERN,
  canonicalizeCardUid,
  cardUidFromDecimal,
  looksLikeDecimalCardUid,
  sanitizeCardUidInput,
} from '../utils/cardUid'
import { useLatestRequest } from '../hooks/useLatestRequest'
import { useListQuery } from '../hooks/useListQuery'
import { MemberIbanField } from '../components/members/MemberIbanField'
import { ClearedValueNotice } from '../components/members/ClearedValueNotice'
import { MemberDataQualityPanel } from '../components/members/MemberDataQualityPanel'
import { PrintOpenMandatesDialog, type MandatePrintOutcome } from '../components/members/PrintOpenMandatesDialog'
import { MemberGapChips } from '../components/members/MemberGapChips'
import { MemberStatsLine } from '../components/members/MemberStatsLine'
import { MEMBER_GAPS, type MemberGap } from '../utils/memberCompleteness'
import {
  MemberStatusStrip,
  MemberStatusSummaryLine,
} from '../components/members/MemberStatusStrip'
import { FieldLabel } from '../components/forms/FieldLabel'
import {
  clearedFields,
  isPlausibleEmail,
  missingRequiredFields,
  type MemberClearableField,
  type MemberRequiredField,
} from '../utils/memberFormRequirements'
import { MemberMandateReferenceField } from '../components/members/MemberMandateReferenceField'
import { deriveSepaFormStatus } from '../utils/sepaStatus'
import {
  countChangedFields,
  deriveMemberStatusTiles,
  statusGapFields,
} from '../utils/memberFormStatus'
import { ConfirmDialog } from '../components/modals/ConfirmDialog'
import {
  tableWrapperStyles,
  tableElementStyles,
  headerRowStyle,
  headerCellBaseStyle,
  tableColors,
  tableSpacing,
  getRowStyle,
} from '../styles/tableTokens'


/**
 * The member form's input styling, in one place because ten copies of it is
 * how the danger border came to be applied to four of the fields and not the
 * other six. `invalid` is what a field with a complaint under it looks like;
 * `gap` is the orange border on a field the status strip is naming as the
 * reason a tile is not green (#830), so the two carry different colours and an
 * error is never mistaken for a gap.
 *
 * The two date fields do not use it: they render through `DateField`, which
 * owns its own styling and takes `invalid` as a prop (#631).
 */
function formInputStyle(invalid: boolean, gap = false): React.CSSProperties {
  return {
    width: '100%',
    padding: `${theme.spacing.md} ${theme.spacing.lg}`,
    background: theme.colors.bg.input,
    border: `1px solid ${
      invalid
        ? theme.colors.semantic.danger
        : gap
          ? theme.colors.semantic.warning
          : theme.colors.border.light
    }`,
    borderRadius: theme.borderRadius.md,
    color: theme.colors.text.primary,
    boxSizing: 'border-box',
  }
}

/** A form with nothing in it — the create dialog, and the reset after a save. */
const BLANK_MEMBER_FORM = {
  first_name: '',
  last_name: '',
  email: '',
  date_of_birth: '',
  iban: '',
  account_holder_name: '',
  mandate_reference: '',
  mandate_signed_at: '',
  preferred_language: 'de',
  card_uid: '',
  credit_limit: '',
}

type MemberFormData = typeof BLANK_MEMBER_FORM

const formFieldErrorStyle: React.CSSProperties = {
  color: theme.colors.semantic.danger,
  fontSize: theme.typography.fontSize.sm,
  marginTop: theme.spacing.xs,
  marginBottom: 0,
}

/** A quiet note under a field — what a value will become, not what is wrong. */
const formFieldHintStyle: React.CSSProperties = {
  color: theme.colors.text.secondary,
  fontSize: theme.typography.fontSize.sm,
  fontFamily: 'monospace',
  marginTop: theme.spacing.xs,
  marginBottom: 0,
}

/** A hint the volunteer can act on, rather than only read. */
const formFieldActionStyle: React.CSSProperties = {
  ...formFieldHintStyle,
  // Prose, not a UID: the monospace of the hint above would make the sentence
  // around the value harder to read, not easier.
  fontFamily: 'inherit',
  background: 'none',
  border: 'none',
  padding: 0,
  cursor: 'pointer',
  textAlign: 'left',
  textDecoration: 'underline',
}

/**
 * Floor for the birth-date field. Nobody in a rowing club was born in 1723, so
 * the calendar's year view has somewhere to stop paging and a typo that turns
 * 1979 into 179 is refused by the field rather than by the API.
 */
const EARLIEST_BIRTH_DATE = toIsoDate(new Date(new Date().getFullYear() - 120, 0, 1))

/**
 * Name used to tell one row's actions apart from another's. Icon-only buttons
 * repeat once per row, so "Edit" alone leaves a screen reader with a list of
 * identical controls; the member's name is what makes each one addressable.
 */
function memberName(member: Pick<MemberListItem, 'first_name' | 'last_name'>): string {
  return `${member.first_name ?? ''} ${member.last_name ?? ''}`.trim()
}

interface MemberFilters {
  status: 'all' | 'active' | 'inactive'
  cardUid: 'all' | 'with' | 'without'
  sepaStatus: 'all' | 'valid' | 'invalid'
  email: 'all' | 'with' | 'without'
  /**
   * The two filters the Datenqualität panel drives (#629). They have no pills
   * of their own — the panel is their control surface, and "Filter
   * zurücksetzen" clears them along with the rest.
   */
  dateOfBirth: 'all' | 'with' | 'without'
  dataStatus: 'all' | 'complete' | 'incomplete'
}

/** Every filter back to "all" — the reset button and the panel both need it. */
const NO_MEMBER_FILTERS: MemberFilters = {
  status: 'all',
  cardUid: 'all',
  sepaStatus: 'all',
  email: 'all',
  dateOfBirth: 'all',
  dataStatus: 'all',
}

/** The quick filter (#1101) whose filters exactly match `filters`, if any. */
function quickFilterOf(filters: MemberFilters): MemberGap | 'all' | null {
  const same = (other: MemberFilters) =>
    (Object.keys(NO_MEMBER_FILTERS) as (keyof MemberFilters)[]).every((key) => filters[key] === other[key])
  if (same({ ...NO_MEMBER_FILTERS, status: 'active', dataStatus: 'incomplete' })) return 'all'
  const match = MEMBER_GAPS.find((gap) =>
    same({ ...NO_MEMBER_FILTERS, status: 'active', ...gap.filters } as MemberFilters)
  )
  return match ? match.gap : null
}

export function MembersPage() {
  const { t } = useTranslation()
  const { apiErrorMessage } = useApiError()
  const formatters = useFormatters()
  const breakpoint = useBreakpoint()
  // The dashboard metrics are a second, independent stream, so they get their
  // own abort slot — the member list's lives inside useListQuery (#96).
  const metricsRequest = useLatestRequest()
  // The SEPA-Vorlage link is a third, independent stream for the same reason.
  const sepaConfigRequest = useLatestRequest()
  // The club's credit ceiling is a fifth: it fills the override field's
  // placeholder, so an empty box reads as "inherits €100.00" rather than as
  // nothing at all (ADR-0047).
  const creditLimitConfigRequest = useLatestRequest()
  // The Datenqualität panel's counts are a fourth (#629).
  const completenessRequest = useLatestRequest()
  // The excluded tab's badge is the figure that makes the tab worth clicking,
  // so it has to be readable from the roster — a count only visible once you
  // are already on the page it advertises is no invitation at all. The hook
  // owns its own abort slots, independent of this page's list query.
  const { excludedCount, loading: excludedLoading } = useExcludedFromCollection()
  // Null means "not known", which is not the same as zero: a treasurer reading
  // "0,00 €" concludes nothing is outstanding, so a failed metrics load has to
  // render "—" rather than a number nobody computed (#132).
  const [activeMembersCount, setActiveMembersCount] = useState<number | null>(null)
  const [totalBalance, setTotalBalance] = useState<number | null>(null)
  const [lastSettlementDate, setLastSettlementDate] = useState<string | null>(null)
  const [metricsFailed, setMetricsFailed] = useState(false)
  // The externally hosted registration form's link (#360/#456). Null while
  // loading or genuinely unset — either way the button that opens it stays
  // disabled, since there's nothing to send an admin to.
  const [mandateTemplateUrl, setMandateTemplateUrl] = useState<string | null>(null)
  // Null means "not known" — a failed load hides the panel rather than
  // claiming every member is complete, which is the one wrong answer here.
  const [completeness, setCompleteness] = useState<MemberDataCompleteness | null>(null)
  const [showModal, setShowModal] = useState(false)
  const [editingMember, setEditingMember] = useState<Member | null>(null)
  // "Offene Mandate drucken" (UC-A18). The dialog owns the request and the
  // key; the page only learns what was handed over, so it can say when some
  // sheets of a keyed print came out without their IBAN after all.
  const [printingMandates, setPrintingMandates] = useState(false)
  const [mandatePrintOutcome, setMandatePrintOutcome] = useState<MandatePrintOutcome | null>(null)

  // One query, one fetch path: the loader effect and every post-mutation reload
  // go through the same state, so a reload can no longer drop the filters (#121).
  const list = useListQuery<MemberListItem, MemberFilters, MemberSortKey>({
    pageSizeStorageKey: 'members',
    initialFilters: NO_MEMBER_FILTERS,
    initialSortKey: 'created_at',
    initialSortDirection: 'desc',
    fetcher: async ({ page, pageSize, sortKey, sortDirection, search, filters, signal }) => {
      const params: ListMembersParams = {
        page,
        per_page: pageSize,
        sort_by: buildMemberSortBy(sortKey, sortDirection),
      }
      if (search) params.search = search
      if (filters.status !== 'all') params.status = filters.status as ListMembersStatus
      if (filters.sepaStatus !== 'all') params.sepa_status = filters.sepaStatus as ListMembersSepaStatus
      if (filters.cardUid !== 'all') params.has_card_uid = filters.cardUid as ListMembersHasCardUid
      if (filters.email !== 'all') params.has_email = filters.email as ListMembersHasEmail
      if (filters.dateOfBirth !== 'all') params.has_date_of_birth = filters.dateOfBirth as ListMembersHasDateOfBirth
      if (filters.dataStatus !== 'all') params.data_status = filters.dataStatus as ListMembersDataStatus

      const response = await getMembersFactory().listMembers(params, { signal })
      return { items: response.data ?? [], total: response.pagination?.total ?? 0 }
    },
    parseError: (err) => (err instanceof Error ? err.message : t('members.errors.load')),
  })

  /**
   * Seed the search box from `?search=`, once (#782).
   *
   * The registrations inbox sends an admin here straight after approving a
   * submission, and an unfiltered roster of several hundred members is a poor
   * confirmation that the one person they just created exists. There is no
   * member *detail* route in this app — members are this list plus a modal — so
   * a deep link into the search is the closest true thing.
   *
   * `list.setSearch` and not a re-render loop: the ref guard means typing in the
   * box afterwards is never overwritten by the parameter that put it there.
   *
   * `window.location` rather than `useLocation`: this reads once on mount, and
   * an implicit bare `location` here would be the DOM global by accident rather
   * than by decision.
   */
  const seededSearch = useRef(false)
  useEffect(() => {
    if (seededSearch.current) return
    seededSearch.current = true

    const seed = new URLSearchParams(window.location.search).get('search')
    if (seed) list.setSearch(seed)
    // Deliberately empty: this runs once, on mount, and re-running it when the
    // list identity changes would fight whatever the admin has typed since.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const { items: members, total: totalMembers, totalPages, loading, error, setError, search } = list
  const { status: filterIsActive, cardUid: filterCardUid, sepaStatus: filterSepaStatus, email: filterEmail, dateOfBirth: filterDateOfBirth, dataStatus: filterDataStatus } = list.filters
  // `credit_limit` is euros as typed (ADR-0047). Empty is the ordinary case and
  // means "follow the club default"; see `utils/creditLimit.ts` for why empty
  // and `0` must never collapse.
  const [formData, setFormData] = useState<MemberFormData>(BLANK_MEMBER_FORM)

  /**
   * The form as it was *opened*, for the footer's change count (#830).
   *
   * A snapshot rather than a comparison against `editingMember`: four of the
   * fields are normalised on the way in (both dates, the credit limit, the
   * language default), and diffing a normalised value against the raw API one
   * would report a change on a form nobody has typed into.
   */
  const [initialFormData, setInitialFormData] = useState<MemberFormData | null>(null)

  /** Fills the form and takes the snapshot together, so the two cannot drift. */
  const openForm = useCallback((values: MemberFormData) => {
    setFormData(values)
    setInitialFormData(values)
    setShowModal(true)
  }, [])
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [clubDefaultLimitCents, setClubDefaultLimitCents] = useState<number | null>(null)
  // Removing the stored account is its own act, because a blank IBAN field now
  // means "keep" (#392). Reset wherever the form is opened or cleared.
  const [removeStoredIban, setRemoveStoredIban] = useState(false)
  // Overwrite-only (ADR-0036): for a member who has bank details, the IBAN
  // input appears only on request. While it is hidden `formData.iban` cannot
  // hold anything, which is what makes "leave it alone to keep the account"
  // true by construction rather than by instruction.
  const [isReplacingIban, setIsReplacingIban] = useState(false)
  // The mandate reference is minted by the server (ADR-0006); typing one is
  // the migration case, so it too is opt-in rather than the default state.
  const [isEnteringMandateReference, setIsEnteringMandateReference] = useState(false)

  // Which of its three states each banking field is in. Derived rather than
  // stored, so there is no way for the flags and the rendering to disagree.
  const storedIbanMasked = editingMember?.iban_last4
    ? (editingMember.iban_masked ?? `****${editingMember.iban_last4}`)
    : null
  const ibanFieldMode = removeStoredIban
    ? 'removing'
    : storedIbanMasked && !isReplacingIban
      ? 'stored'
      : 'entry'

  const assignedMandateReference = editingMember?.mandate_reference ?? null
  const mandateReferenceMode = isEnteringMandateReference
    ? 'entry'
    : assignedMandateReference
      ? 'assigned'
      : 'auto'

  const sepaFormStatus = deriveSepaFormStatus({
    savedIsValid: Boolean(editingMember?.is_sepa_valid),
    hasStoredIban: Boolean(storedIbanMasked),
    removalPending: removeStoredIban,
    typedIban: formData.iban,
    mandateReference: formData.mandate_reference,
    mandateSignedAt: formData.mandate_signed_at,
  })

  /** Clears the banking fields' opt-in states — every path that opens or closes the form. */
  const resetBankingFieldModes = () => {
    setRemoveStoredIban(false)
    setIsReplacingIban(false)
    setIsEnteringMandateReference(false)
  }

  // ── What the form still needs, and what it would delete (#629) ───────────
  //
  // A `*` on five labels answered neither question. `submitAttempted` is what
  // turns the summary from a running count into a refusal: until a save has
  // actually been blocked, shouting about an empty field the admin has not
  // reached yet is noise.
  const [submitAttempted, setSubmitAttempted] = useState(false)

  // Focus targets for the summary's "jump to the field" buttons. Callback refs
  // rather than one ref per field: the map is keyed by the same field names the
  // requirement rules use, so a new required field cannot be added to one and
  // forgotten in the other.
  const fieldRefs = useRef<Record<string, HTMLElement | null>>({})
  const registerField = useCallback(
    (field: string) => (element: HTMLElement | null) => {
      fieldRefs.current[field] = element
    },
    [],
  )

  const jumpToField = useCallback((field: string) => {
    const element = fieldRefs.current[field]
    if (!element) return
    element.scrollIntoView({ block: 'center', behavior: 'smooth' })
    // Most fields register the input itself. The two date fields register a
    // wrapper instead, because `DateField` (#631) exposes neither an `id` nor
    // a ref — so descend to the first thing that can actually take the caret.
    const target = element.matches('input, select, textarea, button')
      ? element
      : element.querySelector<HTMLElement>('input, select, textarea, button')
    ;(target ?? element).focus({ preventScroll: true })
  }, [])

  const requiredValues = useMemo(
    () => ({
      first_name: formData.first_name,
      last_name: formData.last_name,
      email: formData.email,
      date_of_birth: formData.date_of_birth,
      preferred_language: formData.preferred_language,
    }),
    [formData.first_name, formData.last_name, formData.email, formData.date_of_birth, formData.preferred_language],
  )

  const missingRequired = missingRequiredFields(requiredValues)
  const isRequiredSatisfied = (field: MemberRequiredField) => !missingRequired.includes(field)

  /** The label each field carries, so the summary names it the way the form does. */
  const requiredFieldLabels: Record<MemberRequiredField, string> = {
    first_name: t('members.firstName'),
    last_name: t('members.lastName'),
    email: t('members.email'),
    date_of_birth: t('members.dateOfBirth'),
    preferred_language: t('members.preferredLanguage'),
  }

  // Stored values this submit would delete. `editingMember` is the member as
  // the API returned it, so this is a comparison against what is actually on
  // file rather than against a copy that could drift.
  const clearedStoredValues = clearedFields(editingMember, {
    card_uid: formData.card_uid,
    account_holder_name: formData.account_holder_name,
    mandate_signed_at: formData.mandate_signed_at,
  })
  const clearedPrevious = Object.fromEntries(
    clearedStoredValues.map((entry) => [entry.field, entry.previous]),
  ) as Partial<Record<MemberClearableField, string>>

  // ── Can this member use the Clubbar? (#830) ─────────────────────────────
  //
  // Three tiles, derived from the form rather than from the loaded member, so
  // the dialog answers the question an admin opened it with instead of listing
  // the fields it happens to contain. `MemberStatusStrip` renders them; the
  // rules are in `utils/memberFormStatus.ts`, where they can be asserted
  // without a browser.
  const statusTiles = deriveMemberStatusTiles({
    cardUid: formData.card_uid,
    dateOfBirth: formData.date_of_birth,
    email: formData.email,
    sepa: sepaFormStatus,
    // Kept as the IBAN field itself reads it: a stored account survives a save
    // unless removal is pending, and a typed one only counts once it checksums
    // (ADR-0036, #392).
    willHaveIban: removeStoredIban
      ? false
      : Boolean(storedIbanMasked) || validateIban(formData.iban),
    mandateSignedAt: formData.mandate_signed_at,
    saved: editingMember
      ? {
          hasCardUid: Boolean(editingMember.card_uid),
          hasDateOfBirth: Boolean(editingMember.date_of_birth),
          hasEmail: Boolean(editingMember.email),
        }
      : null,
  })

  // The fields the strip currently names, so their inputs carry the same
  // orange border. One colour, one meaning: "this field is why a tile is not
  // green" — which is what lets the form be scanned rather than read.
  const gapFields = new Set(statusGapFields(statusTiles))
  const isGapField = (field: string) => gapFields.has(field)

  /** The missing required fields, named the way their labels read. */
  const missingRequirements = missingRequired.map((field) => ({
    field,
    label: requiredFieldLabels[field],
  }))

  // How much this edit has actually changed, for the footer. A replacement
  // IBAN never shows up in the field diff — the input starts blank by design
  // (ADR-0036) — so it and a pending removal are counted separately.
  const changedCount = countChangedFields(
    initialFormData,
    formData,
    (removeStoredIban ? 1 : 0) + (isReplacingIban && formData.iban.trim() !== '' ? 1 : 0),
  )

  /**
   * Whether the status strip is still on screen.
   *
   * Only consulted on a phone, where the form is longer than the viewport and
   * the strip scrolls away: the header then shows its conclusion instead
   * (#830). An `IntersectionObserver` rather than a scroll handler, so nothing
   * runs per frame while a finger is dragging.
   */
  const [statusStripVisible, setStatusStripVisible] = useState(true)
  const statusStripElement = useRef<HTMLDivElement | null>(null)
  const statusStripRef = useCallback((element: HTMLDivElement | null) => {
    statusStripElement.current = element
  }, [])

  useEffect(() => {
    const element = statusStripElement.current
    if (!showModal || !element) {
      // Reopening the dialog must start from "visible": the strip is at the top
      // of a freshly scrolled body, and a stale `false` would show the header
      // summary over a strip that is right there.
      setStatusStripVisible(true)
      return
    }

    const observer = new IntersectionObserver(
      ([entry]) => setStatusStripVisible(entry.isIntersecting),
      { threshold: 0 },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [showModal])

  /**
   * Closes the dialog and puts every opt-in state back.
   *
   * One function because there are three ways out (Cancel, the phone's ✕, a
   * successful save) and a state left set by one of them — a pending IBAN
   * removal, a refused submit — reappears on the *next* member opened.
   */
  const closeForm = useCallback(() => {
    setShowModal(false)
    resetBankingFieldModes()
    setSubmitAttempted(false)
    setStatusStripVisible(true)
  }, [])

  /** Puts a value the admin has just emptied back, from the notice under it. */
  const restoreClearedValue = (field: MemberClearableField) => {
    const previous = clearedPrevious[field]
    if (previous === undefined) return
    setFormData((prev) => ({ ...prev, [field]: previous }))
  }

  const isMobile = breakpoint === 'smallMobile' || breakpoint === 'mobile'
  const [showMobileFilters, setShowMobileFilters] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [anonymizeConfirm, setAnonymizeConfirm] = useState<MemberListItem | null>(null)
  // The member the deactivation dialog is asking about. On the mobile card list
  // the toggle sits beside the name, so a mistap used to cut a member off from
  // the terminal with no way to notice it had happened (#130).
  const [deactivateConfirm, setDeactivateConfirm] = useState<MemberListItem | null>(null)

  const mobileFilterCount = [
    filterIsActive !== 'all' ? 1 : 0,
    filterCardUid !== 'all' ? 1 : 0,
    filterSepaStatus !== 'all' ? 1 : 0,
    filterEmail !== 'all' ? 1 : 0,
  ].reduce((a, b) => a + b, 0)

  const mobileSortOptions = [
    { value: 'last_name_asc', label: t('members.sortName'), direction: 'asc' as const },
    { value: 'last_name_desc', label: t('members.sortNameDesc'), direction: 'desc' as const },
    { value: 'card_uid_asc', label: t('members.sortCard'), direction: 'asc' as const },
    { value: 'balance_desc', label: t('members.sortBalanceDesc'), direction: 'desc' as const },
    { value: 'balance_asc', label: t('members.sortBalanceAsc'), direction: 'asc' as const },
    { value: 'created_at_desc', label: t('members.sortNewest'), direction: 'desc' as const },
    { value: 'created_at_asc', label: t('members.sortOldest'), direction: 'asc' as const },
  ]

  const mobileSortValue = list.sortValue

  // Load dashboard metrics (active members count, outstanding balance, last settlement date)
  const loadDashboardMetrics = useCallback(async (signal: AbortSignal) => {
    try {
      const dashboard = await getDashboard().getDashboardMetrics({ signal })
      if (signal.aborted) return
      setActiveMembersCount(dashboard.metrics?.active_members ?? null)
      setTotalBalance(dashboard.metrics?.outstanding_balance_cents ?? null)
      setLastSettlementDate(dashboard.system_status?.last_settlement_date ?? null)
      setMetricsFailed(false)
    } catch {
      if (signal.aborted) return
      // The cards keep their "—" and say so above; the member list below is a
      // separate stream and stays usable.
      setActiveMembersCount(null)
      setTotalBalance(null)
      setLastSettlementDate(null)
      setMetricsFailed(true)
    }
  }, [])

  useEffect(() => {
    loadDashboardMetrics(metricsRequest.next())
    return () => metricsRequest.abort()
  }, [loadDashboardMetrics, metricsRequest])

  // The Datenqualität counts (#629). Reloaded after every mutation, because
  // filling in a card UID is exactly the moment the headline should drop by
  // one — a panel that keeps quoting a number the admin has just fixed is
  // worse than one that is absent.
  const loadCompleteness = useCallback(async (signal: AbortSignal) => {
    try {
      const summary = await getMembersFactory().getMemberDataCompleteness({ signal })
      if (signal.aborted) return
      setCompleteness(summary)
    } catch {
      if (signal.aborted) return
      setCompleteness(null)
    }
  }, [])

  useEffect(() => {
    loadCompleteness(completenessRequest.next())
    return () => completenessRequest.abort()
  }, [loadCompleteness, completenessRequest])

  // Load the SEPA-Vorlage link (#360/#456). Any failure — no config saved
  // yet, or a genuine error — leaves it null, which is exactly the state the
  // button already treats as "nothing to open".
  useEffect(() => {
    const signal = sepaConfigRequest.next()
    getSepaConfiguration()
      .getSepaConfig({ signal })
      .then((config) => {
        if (signal.aborted) return
        setMandateTemplateUrl(config.mandate_template_url ?? null)
      })
      .catch(() => {
        if (signal.aborted) return
        setMandateTemplateUrl(null)
      })
    return () => sepaConfigRequest.abort()
  }, [sepaConfigRequest])

  // The club default, for the override field's placeholder and helper. Null
  // when it could not be read, which the field renders as no placeholder at
  // all rather than as a figure nobody confirmed.
  useEffect(() => {
    const signal = creditLimitConfigRequest.next()
    getCreditLimits()
      .getCreditLimitConfig({ signal })
      .then((config) => {
        if (signal.aborted) return
        setClubDefaultLimitCents(config.default_limit_cents ?? null)
      })
      .catch(() => {
        if (signal.aborted) return
        setClubDefaultLimitCents(null)
      })
    return () => creditLimitConfigRequest.abort()
  }, [creditLimitConfigRequest])

  // Handle GDPR data export — downloads a JSON file with the member's personal data
  const handleExportData = async () => {
    if (!editingMember?.id) return
    setExporting(true)
    try {
      const blob = await getMembersFactory().exportMemberData(editingMember.id, { format: 'json', export_type: 'gdpr_access' })
      downloadBlob(blob as unknown as Blob, `gdpr-export-${editingMember.id}.json`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('members.errors.exportData'))
    } finally {
      setExporting(false)
    }
  }

  // Handle form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    try {
      // Clear previous form errors
      setFormErrors({})

      // Every client-side rule reports at once, so fixing the IBAN does not
      // then reveal a card UID complaint that was true all along. Since #629
      // the required fields are checked here too rather than by the browser:
      // the form carries `noValidate`, because native validation surfaces one
      // bubble at a time, at the first offending field, and says nothing at
      // all about the other four. The inputs keep their `required` attribute
      // for the semantics — it is what makes them required to a screen reader.
      const validationErrors: Record<string, string> = {}
      const missing = missingRequiredFields(requiredValues)
      for (const field of missing) {
        validationErrors[field] = t('members.requirements.emptyRequired')
      }
      // Only worth saying about an address that is actually there; a blank one
      // is already reported above, and two complaints about one field read as
      // two problems.
      if (missing.length === 0 && !isPlausibleEmail(formData.email)) {
        validationErrors.email = t('members.requirements.invalidEmail')
      }
      if (formData.iban && !validateIban(formData.iban)) {
        validationErrors.iban = t('members.validation.invalidIban')
      }
      // Against the canonical spelling, not against what is in the box: the
      // volunteer may still be looking at `00:1e:b4:cb`, which is the same card
      // and is what gets sent.
      if (formData.card_uid && !CARD_UID_PATTERN.test(canonicalizeCardUid(formData.card_uid) ?? '')) {
        validationErrors.card_uid = t('members.validation.invalidCardUid')
      }
      // Checked here rather than left to the 422: the volunteer finds out
      // before the save, beside the field, like every other rule in this form.
      if (!isValidCreditLimitInput(formData.credit_limit)) {
        validationErrors.credit_limit_cents = t('members.validation.invalidCreditLimit', {
          max: MAX_CREDIT_LIMIT_CENTS / 100,
        })
      }
      if (Object.keys(validationErrors).length > 0) {
        setFormErrors(validationErrors)
        setSubmitAttempted(true)
        // The summary at the top of the modal has just changed tone; put the
        // caret in the first field it names so the fix can start immediately.
        if (missing.length > 0) jumpToField(missing[0])
        return
      }

      if (editingMember) {
        if (!editingMember.id) throw new Error('Missing member id')
        const updatePayload: MemberUpdateRequest = {
          first_name: formData.first_name,
          last_name: formData.last_name,
          // Required by the form validation above, so this is never blank —
          // the backend also refuses to clear it for an active member (#362).
          email: formData.email,
          // Sent as a plain value, never as null: the birth date may be
          // corrected but not cleared (ADR-0045). Erasure is the anonymize
          // action's alone, and the API answers 422 to a blank one here.
          date_of_birth: formData.date_of_birth,
          // Now that these fields can be left empty, clearing one has to reach
          // the backend as an explicit null — `undefined` would drop the key
          // and silently keep the old value (#131).
          //
          // The IBAN is the one field where that rule inverts (#392). It cannot
          // be prefilled, so a blank input is the normal state of a save that
          // was about something else; sending null there would revoke the
          // mandate of every member whose name was corrected. Blank
          // therefore drops the key, and removing the account is its own
          // deliberate action.
          iban: removeStoredIban ? null : formData.iban || undefined,
          account_holder_name: formData.account_holder_name || null,
          mandate_reference: formData.mandate_reference || undefined,
          mandate_signed_at: formData.mandate_signed_at || null,
          preferred_language: formData.preferred_language,
          // The canonical spelling and nothing else — the backend applies the
          // same rules and is the authority, but a card filed under two
          // spellings is a card assigned to two members (ADR-0055).
          card_uid: canonicalizeCardUid(formData.card_uid) || null,
          // Explicit null clears the override back to the club default; 0 is a
          // deliberate "no ceiling for this member" and is sent as 0. The one
          // thing this must never do is send 0 for an emptied field.
          credit_limit_cents: creditLimitFromInput(formData.credit_limit),
        }
        await getMembersFactory().updateMember(editingMember.id, updatePayload)
      } else {
        const createPayload: MemberCreateRequest = {
          first_name: formData.first_name,
          last_name: formData.last_name,
          // Required by the form validation above, so this is never blank.
          email: formData.email,
          date_of_birth: formData.date_of_birth,
          // A member who has not brought their bank details yet is a state the
          // list already shows as "SEPA: Missing" — the form no longer refuses
          // to create one (#131).
          iban: formData.iban || undefined,
          account_holder_name: formData.account_holder_name || undefined,
          mandate_reference: formData.mandate_reference || undefined,
          mandate_signed_at: formData.mandate_signed_at || undefined,
          preferred_language: formData.preferred_language,
          card_uid: canonicalizeCardUid(formData.card_uid) || undefined,
          // Omitted rather than nulled on create: a member who follows the club
          // default is the ordinary case, and the column's default is NULL.
          credit_limit_cents: creditLimitFromInput(formData.credit_limit) ?? undefined,
        }
        await getMembersFactory().createMember(createPayload)
      }

      // Reset form
      closeForm()
      setEditingMember(null)
      setFormData(BLANK_MEMBER_FORM)
      setInitialFormData(null)

      // Reload members list with the active filters still applied
      await list.reload()
      await loadCompleteness(completenessRequest.next())

      setError(null)
    } catch (err: unknown) {
      // Handle validation errors (422)
      const axiosErr = err as { response?: { status?: number; data?: unknown } }
      if (axiosErr.response?.status === 422) {
        const data = axiosErr.response.data as { messages?: Record<string, unknown>; error?: string } | null
        // Backend returns { error: 'validation_failed', messages: { field: [errors] } }
        if (data?.messages && typeof data.messages === 'object') {
          // Map field errors and translate them
          const mappedErrors: Record<string, string> = {}
          for (const [field, messages] of Object.entries(data.messages)) {
            let errorMessage = ''
            if (Array.isArray(messages)) {
              errorMessage = String(messages[0])
            } else if (typeof messages === 'string') {
              errorMessage = messages
            }

            // Translate backend error messages to i18n
            if (field === 'card_uid' && errorMessage.includes('already been taken')) {
              mappedErrors[field] = t('members.errors.cardUidInUse')
            } else {
              // Use backend message as-is for other errors
              mappedErrors[field] = errorMessage
            }
          }
          setFormErrors(mappedErrors)
          // Don't close modal - keep it open so user can fix the error
        } else if (data?.error) {
          setError(data.error)
        } else {
          setError(t('members.errors.validationFailed'))
        }
      } else {
        setError(err instanceof Error ? err.message : t('members.errors.save'))
      }
    }
  }

  // Handle status toggle (activate/deactivate). Deactivating asks first;
  // reactivating only restores access, so it stays a single tap (#130).
  const handleStatusToggle = (member: MemberListItem) => {
    if (!member.id) return
    if (member.is_active) {
      setDeactivateConfirm(member)
      return
    }
    void applyStatusChange(member, true)
  }

  const applyStatusChange = async (member: MemberListItem, isActive: boolean) => {
    try {
      if (!member.id) return
      // Only send the field that needs to be updated
      await getMembersFactory().updateMember(member.id, { is_active: isActive })

      // Reload members list with the active filters still applied
      await list.reload()
      await loadCompleteness(completenessRequest.next())

      setError(null)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('members.errors.updateStatus'))
    }
  }

  const handleDeactivateConfirmed = async () => {
    const member = deactivateConfirm
    if (!member) return
    setDeactivateConfirm(null)
    await applyStatusChange(member, false)
  }

  // Handle anonymize member (GDPR Art. 17)
  const handleAnonymize = async (member: MemberListItem) => {
    try {
      if (!member.id) return
      await getMembersFactory().anonymizeMember(member.id, {})

      // Reload members list with the active filters still applied
      await list.reload()
      await loadCompleteness(completenessRequest.next())

      setAnonymizeConfirm(null)
      setError(null)
    } catch (err: unknown) {
      // The 409 says *why* — an outstanding tab, an open settlement — and the
      // admin needs that detail, in their own language. Reading `message` here
      // put the backend's English sentence on a German screen (#757).
      const axiosErr = err as { response?: { status?: number } }
      setError(apiErrorMessage(
        err,
        t(axiosErr.response?.status === 409 ? 'members.errors.cannotAnonymize' : 'members.errors.anonymize'),
      ))
      setAnonymizeConfirm(null)
    }
  }

  // Handle edit member — fetch full member details first
  const handleEdit = async (member: MemberListItem) => {
    if (!member.id) return
    try {
      const fullMember = await getMembersFactory().getMember(member.id)
      setEditingMember(fullMember)
      // A complaint from an earlier, abandoned submit belongs to the member that
      // was open then — leaving it behind renders it under this member's fields
      // (#131).
      setFormErrors({})
      resetBankingFieldModes()
      setSubmitAttempted(false)
      openForm({
        first_name: fullMember.first_name ?? '',
        last_name: fullMember.last_name ?? '',
        email: fullMember.email ?? '',
        // Deliberately blank: the stored IBAN is sealed and the API returns
        // only its last four characters (ADR-0036), so there is nothing to
        // prefill. Blank means "keep" on save; the stored account is shown
        // beside the field instead (#392).
        iban: '',
        account_holder_name: fullMember.account_holder_name ?? '',
        mandate_reference: fullMember.mandate_reference ?? '',
        date_of_birth: fullMember.date_of_birth ?? '',
        mandate_signed_at: fullMember.mandate_signed_at ?? '',
        preferred_language: fullMember.preferred_language ?? 'de',
        card_uid: fullMember.card_uid ?? '',
        // null → empty (inherited), 0 → "0.00" (uncapped). Showing an uncapped
        // member a blank box would re-cap them on the next save.
        credit_limit: creditLimitToInput(fullMember.credit_limit_cents),
      })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('members.errors.loadDetails'))
    }
  }

  // Which quick filter of the data-quality line the list is set to (#1101):
  // the filters a quick filter applies, and nothing else.
  const activeQuickFilter = quickFilterOf(list.filters)

  return (
    <div data-testid="members-page">
      {/*
        Title, then the section's tabs, then the section's content — the order
        `ExcludedFromCollectionPage` already uses, and since #375 the order
        here too. This page used to open with the tab strip and only name
        itself further down, past the stat cards, so the two halves of one
        section disagreed about where the section's name lives.
      */}
      <PageHeader
        title={t('members.title')}
        subtitle={
          <span data-testid="members-count-summary">
            {t('members.countFound', { count: totalMembers })}
          </span>
        }
        actions={
          <>
            <PageActionButton
              variant="secondary"
              data-testid="members-sepa-template-link-button"
              onClick={() => {
                if (mandateTemplateUrl) {
                  window.open(mandateTemplateUrl, '_blank', 'noopener,noreferrer')
                }
              }}
              disabled={!mandateTemplateUrl}
              iconOnly={isMobile}
              icon={<ExternalLinkIcon size={18} />}
              title={mandateTemplateUrl ? t('members.openSepaTemplate') : t('members.sepaTemplateNotConfigured')}
            >
              {t('members.openSepaTemplate')}
            </PageActionButton>
            <PageActionButton
              variant="secondary"
              data-testid="members-print-mandates-button"
              onClick={() => {
                setMandatePrintOutcome(null)
                setPrintingMandates(true)
              }}
              iconOnly={isMobile}
              icon={<DownloadIcon size={18} />}
              title={t('members.printMandates.action')}
            >
              {t('members.printMandates.action')}
            </PageActionButton>
            <PageActionButton
              data-testid="members-create-button"
              onClick={() => {
                setEditingMember(null)
                setFormErrors({})
                resetBankingFieldModes()
                setSubmitAttempted(false)
                openForm(BLANK_MEMBER_FORM)
              }}
              iconOnly={isMobile}
              icon={<PlusIcon size={18} />}
              title={t('common.add')}
            >
              {t('common.add')}
            </PageActionButton>
          </>
        }
      />

      <MembersTabs
        excludedCount={excludedLoading ? undefined : excludedCount}
        aside={
          // The last settlement is an *instant*, so it is formatted whole: a
          // `.split('T')[0]` kept the UTC calendar day, which is not the
          // reader's day for anything settled late in the evening.
          <MemberStatsLine
            active={activeMembersCount === null || activeMembersCount === undefined ? '—' : String(activeMembersCount)}
            openItems={totalBalance === null ? '—' : formatters.formatPrice(totalBalance)}
            lastSettlement={lastSettlementDate ? formatters.formatDate(lastSettlementDate) : '—'}
          />
        }
      />

      {/* Said on the page, after the dialog has closed: the download itself
          succeeded, and this is the one thing about it the PDF cannot say for
          itself — a body that is a document has nowhere to put a remark. */}
      {mandatePrintOutcome !== null && mandatePrintOutcome.withoutIban > 0 && (
        <div
          data-testid="members-mandate-print-warning"
          role="status"
          style={{
            background: theme.badges.warning.bg,
            border: `1px solid ${theme.badges.warning.border}`,
            color: theme.badges.warning.text,
            borderRadius: theme.borderRadius.md,
            padding: theme.spacing.md,
            marginBottom: theme.spacing.lg,
          }}
        >
          {t('members.printMandates.withoutIban', {
            count: mandatePrintOutcome.withoutIban,
            total: mandatePrintOutcome.sheets,
          })}
        </div>
      )}

      {/*
        Datenqualität (#629). Between the figures and the filter row, because
        it is the bridge between them: the cards say how many members there
        are, this says how many of them the club cannot actually serve, and
        each of its buttons drives the filters below.
      */}
      <MemberDataQualityPanel
        completeness={completeness}
        activeGap={activeQuickFilter}
        isMobile={isMobile}
        onShowGap={(gapFilters) => {
          // `status: 'active'` on every one of these: the counts are over
          // active members, so a list that also held inactive ones would not
          // be the members the number just claimed.
          list.setFilters({
            ...NO_MEMBER_FILTERS,
            status: 'active',
            ...(gapFilters.cardUid ? { cardUid: gapFilters.cardUid } : {}),
            ...(gapFilters.sepaStatus ? { sepaStatus: gapFilters.sepaStatus } : {}),
            ...(gapFilters.email ? { email: gapFilters.email } : {}),
            ...(gapFilters.dateOfBirth ? { dateOfBirth: gapFilters.dateOfBirth } : {}),
          })
        }}
        onShowAllIncomplete={() => {
          list.setFilters({ ...NO_MEMBER_FILTERS, status: 'active', dataStatus: 'incomplete' })
        }}
      />

      {/* Why the cards read "—". Without it the dashes are indistinguishable
          from a club that has never settled anything. */}
      {metricsFailed && (
        <div
          data-testid="members-metrics-error"
          style={{
            padding: theme.spacing.md,
            marginBottom: theme.spacing.lg,
            background: `${theme.colors.semantic.warning}20`,
            border: `1px solid ${theme.colors.semantic.warning}`,
            borderRadius: theme.borderRadius.md,
            color: theme.colors.semantic.warning,
            fontSize: theme.typography.fontSize.sm,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: theme.spacing.md,
            flexWrap: 'wrap',
          }}
        >
          <span>{t('members.errors.loadMetrics')}</span>
          <button
            data-testid="members-metrics-retry"
            onClick={() => loadDashboardMetrics(metricsRequest.next())}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: `1px solid ${theme.colors.semantic.warning}`,
              background: 'transparent',
              color: theme.colors.semantic.warning,
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {t('common.retry')}
          </button>
        </div>
      )}

      {/* Above the breakpoint split on purpose: rendered inside the desktop
          branch, load failures, anonymize 409s and status-toggle errors were
          invisible on mobile (#132). Same pattern as SettlementsPage. */}
      {error && (
        <div
          data-testid="members-error-message"
          style={{
            padding: theme.spacing.lg,
            marginBottom: theme.spacing.lg,
            background: `${theme.colors.semantic.danger}20`,
            border: `1px solid ${theme.colors.semantic.danger}`,
            borderRadius: theme.borderRadius.md,
            color: theme.colors.semantic.danger,
            fontSize: theme.typography.fontSize.sm,
          }}
        >
          {error}
        </div>
      )}

      {isMobile ? (
        <>
          <MobileToolbar
            testId="members-mobile-toolbar"
            search={{
              value: search,
              onChange: list.setSearch,
              testId: 'members-search-input',
            }}
            sort={{
              options: mobileSortOptions,
              value: mobileSortValue,
              onChange: list.setSortValue,
            }}
            filterCount={mobileFilterCount}
            onFilterToggle={() => setShowMobileFilters(!showMobileFilters)}
            showFilters={showMobileFilters}
            filterContent={
              <>
                <MobileFilterRow
                  label={t('members.filterStatus')}
                  options={[
                    { value: 'all', label: t('common.all') },
                    { value: 'active', label: t('common.active') },
                    { value: 'inactive', label: t('common.inactive') },
                  ]}
                  value={filterIsActive}
                  onChange={(v) => list.setFilter('status', v as MemberFilters['status'])}
                  testId="members-mobile-filter-status"
                />
                <MobileFilterRow
                  label={t('members.filterCard')}
                  options={[
                    { value: 'all', label: t('common.all') },
                    { value: 'with', label: t('members.filterWithCard') },
                    { value: 'without', label: t('members.filterWithoutCard') },
                  ]}
                  value={filterCardUid}
                  onChange={(v) => list.setFilter('cardUid', v as MemberFilters['cardUid'])}
                  testId="members-mobile-filter-card"
                />
                <MobileFilterRow
                  label="SEPA"
                  options={[
                    { value: 'all', label: t('common.all') },
                    { value: 'valid', label: t('members.filterSepaValid') },
                    { value: 'invalid', label: t('members.filterSepaMissing') },
                  ]}
                  value={filterSepaStatus}
                  onChange={(v) => list.setFilter('sepaStatus', v as MemberFilters['sepaStatus'])}
                  testId="members-mobile-filter-sepa"
                />
                <MobileFilterRow
                  label={t('members.filterEmail')}
                  options={[
                    { value: 'all', label: t('common.all') },
                    { value: 'with', label: t('members.filterWithEmail') },
                    { value: 'without', label: t('members.filterWithoutEmail') },
                  ]}
                  value={filterEmail}
                  onChange={(v) => list.setFilter('email', v as MemberFilters['email'])}
                  testId="members-mobile-filter-email"
                />
              </>
            }
          />

          {/* Mobile card list */}
          {loading ? (
            <div style={{ padding: theme.spacing.xl, textAlign: 'center', color: theme.colors.text.secondary }}>
              {t('common.loading')}
            </div>
          ) : members.length === 0 ? (
            <div data-testid="members-empty-state" style={{ padding: theme.spacing.xl, textAlign: 'center', color: theme.colors.text.secondary }}>
              {t('members.noMembers')}
            </div>
          ) : (
            <div data-testid="members-mobile-cards" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {members.map((member) => (
                <div
                  key={member.id}
                  data-testid={`member-card-${member.id}`}
                  style={{
                    background: theme.mobileCard.bg,
                    border: `1px solid ${theme.mobileCard.border}`,
                    borderRadius: '10px',
                    padding: '14px 16px',
                  }}
                >
                  {/* Row 1: toggle + name */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                    <Toggle
                      isEnabled={member.is_active ?? false}
                      onChange={() => handleStatusToggle(member)}
                      size="small"
                      testId={`members-status-toggle-${member.id}`}
                    />
                    {/* minWidth: 0 lets a long, unbreakable name shrink and
                        ellipsize instead of pushing the balance off the card
                        — flex items default to min-width: auto, which
                        refuses to shrink below the text's intrinsic width. */}
                    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600, color: theme.colors.text.primary, fontSize: '14px' }}>
                      {member.first_name} {member.last_name}
                    </span>
                    {/* The Deckel rides on the name row rather than down with
                        the metadata: on a phone it is the one figure worth
                        reading without opening anything. */}
                    <span
                      data-testid={`member-card-balance-${member.id}`}
                      style={{
                        flexShrink: 0,
                        whiteSpace: 'nowrap',
                        fontFamily: 'JetBrains Mono, monospace',
                        fontSize: '13px',
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        color: (member.balance_cents ?? 0) === 0
                          ? theme.colors.text.muted
                          : getBalanceColor(
                              member.balance_cents ?? 0,
                              member.credit_limit_warn_at_cents
                            ),
                      }}
                    >
                      {formatters.formatPrice(member.balance_cents ?? 0)}
                    </span>
                  </div>
                  {/* Row 2: what this member is missing (#629). The card used
                      to spell out SEPA and email separately and say nothing at
                      all about a missing card UID or birth date; the chips are
                      the same four gaps the desktop column and the panel
                      above use. */}
                  <div style={{ marginBottom: '6px' }}>
                    <MemberGapChips member={member} />
                  </div>
                  {member.card_uid && (
                    <div style={{ fontSize: '12px', color: theme.colors.text.secondary, marginBottom: '6px' }}>
                      {t('members.filters.card.label')}: {member.card_uid}
                    </div>
                  )}
                  {/* Row 3: member since */}
                  <div style={{ fontSize: '12px', color: theme.colors.text.muted, marginBottom: '10px' }}>
                    {t('members.memberSince')}: {member.created_at ? formatters.formatDate(member.created_at) : '—'}
                  </div>
                  {/* Row 4: actions */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                    <button
                      data-testid={`member-edit-${member.id}`}
                      onClick={() => handleEdit(member)}
                      aria-label={t('members.editMemberNamed', { name: memberName(member) })}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '4px',
                        padding: '6px 12px', borderRadius: '6px', border: 'none',
                        background: theme.badges.info.bg, color: theme.colors.semantic.primary,
                        fontSize: '12px', cursor: 'pointer',
                      }}
                    >
                      <EditIcon size={14} /> {t('common.edit')}
                    </button>
                    <button
                      data-testid={`member-anonymize-${member.id}`}
                      onClick={() => setAnonymizeConfirm(member)}
                      aria-label={t('members.anonymizeMemberNamed', { name: memberName(member) })}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '4px',
                        padding: '6px 12px', borderRadius: '6px', border: 'none',
                        background: 'rgba(249,115,22,0.1)', color: theme.colors.semantic.warning,
                        fontSize: '12px', cursor: 'pointer',
                      }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                        <line x1="9" y1="9" x2="15" y2="15"/>
                        <line x1="15" y1="9" x2="9" y2="15"/>
                      </svg>
                      {t('members.anonymizeButton')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pagination (mobile) */}
          {!loading && members.length > 0 && (
            <PaginationToolbar
              currentPage={list.page}
              totalPages={totalPages}
              totalItems={totalMembers}
              pageSize={list.pageSize}
              onPageChange={list.setPage}
              onPageSizeChange={list.setPageSize}
              variant="default"
              showPageSize={true}
              showInfo={true}
              testId="members-pagination"
            />
          )}
        </>
      ) : (
        <>
      {/* Unified filter toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          flexWrap: 'wrap',
          padding: '14px 18px',
          background: theme.mobileCard.bg,
          borderRadius: '10px',
          border: `1px solid ${theme.mobileCard.border}`,
          marginBottom: '20px',
        }}
      >
        {/* Search */}
        <div style={{ position: 'relative', flex: '0 1 260px', minWidth: '180px' }}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', opacity: 0.35 }}
          >
            <circle cx="7" cy="7" r="5.5" stroke="white" strokeWidth="1.5" />
            <path d="M11 11l3.5 3.5" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            type="text"
            value={search}
            onChange={(e) => {
              list.setSearch(e.target.value)
            }}
            placeholder={t('common.searchPlaceholder')}
            data-testid="members-search-input"
            style={{
              width: '100%',
              padding: '8px 12px 8px 32px',
              borderRadius: '7px',
              border: `1px solid ${theme.colors.border.subtle}`,
              background: theme.colors.bg.surfaceSubtle,
              color: tableColors.cellText,
              fontSize: '13px',
              outline: 'none',
            }}
          />
        </div>

        {/* Divider */}
        <div style={{ width: '1px', height: '28px', background: theme.colors.border.subtle }} />

        {/* Status filter group */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              fontSize: '12px',
              color: theme.colors.text.label,
              marginRight: '4px',
              fontWeight: 500,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            Status
          </span>
          <button
            data-testid="members-filter-status-all"
            aria-pressed={filterIsActive === 'all'}
            onClick={() => {
              list.setFilter('status', 'all')
            }}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              background: filterIsActive === 'all' ? theme.colors.semantic.primary : theme.pillButton.idleBg,
              color: filterIsActive === 'all' ? 'white' : theme.pillButton.idleText,
            }}
          >
            {t('members.filters.status.all')}
          </button>
          <button
            data-testid="members-filter-status-active"
            aria-pressed={filterIsActive === 'active'}
            onClick={() => {
              list.setFilter('status', 'active')
            }}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              background: filterIsActive === 'active' ? theme.colors.semantic.primary : theme.pillButton.idleBg,
              color: filterIsActive === 'active' ? 'white' : theme.pillButton.idleText,
            }}
          >
            {t('members.filters.status.active')}
          </button>
          <button
            data-testid="members-filter-status-inactive"
            aria-pressed={filterIsActive === 'inactive'}
            onClick={() => {
              list.setFilter('status', 'inactive')
            }}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              background: filterIsActive === 'inactive' ? theme.colors.semantic.primary : theme.pillButton.idleBg,
              color: filterIsActive === 'inactive' ? 'white' : theme.pillButton.idleText,
            }}
          >
            {t('members.filters.status.inactive')}
          </button>
        </div>

        {/* Divider */}
        <div style={{ width: '1px', height: '28px', background: theme.colors.border.subtle }} />

        {/* Card filter group */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              fontSize: '12px',
              color: theme.colors.text.label,
              marginRight: '4px',
              fontWeight: 500,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            {t('members.filters.card.label')}
          </span>
          <button
            data-testid="filter-card-all"
            onClick={() => {
              list.setFilter('cardUid', 'all')
            }}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              background: filterCardUid === 'all' ? theme.colors.semantic.primary : theme.pillButton.idleBg,
              color: filterCardUid === 'all' ? 'white' : theme.pillButton.idleText,
            }}
          >
            {t('members.filters.card.all')}
          </button>
          <button
            data-testid="filter-card-with"
            onClick={() => {
              list.setFilter('cardUid', 'with')
            }}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              background: filterCardUid === 'with' ? theme.colors.semantic.primary : theme.pillButton.idleBg,
              color: filterCardUid === 'with' ? 'white' : theme.pillButton.idleText,
            }}
          >
            {t('members.filters.card.withCard')}
          </button>
          <button
            data-testid="filter-card-without"
            onClick={() => {
              list.setFilter('cardUid', 'without')
            }}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              background: filterCardUid === 'without' ? theme.colors.semantic.primary : theme.pillButton.idleBg,
              color: filterCardUid === 'without' ? 'white' : theme.pillButton.idleText,
            }}
          >
            {t('members.filters.card.withoutCard')}
          </button>
        </div>

        {/* Divider */}
        <div style={{ width: '1px', height: '28px', background: theme.colors.border.subtle }} />

        {/* SEPA filter group */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              fontSize: '12px',
              color: theme.colors.text.label,
              marginRight: '4px',
              fontWeight: 500,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            SEPA
          </span>
          <button
            data-testid="filter-sepa-all"
            onClick={() => {
              list.setFilter('sepaStatus', 'all')
            }}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              background: filterSepaStatus === 'all' ? theme.colors.semantic.primary : theme.pillButton.idleBg,
              color: filterSepaStatus === 'all' ? 'white' : theme.pillButton.idleText,
            }}
          >
            {t('members.filters.sepa.all')}
          </button>
          <button
            data-testid="filter-sepa-valid"
            onClick={() => {
              list.setFilter('sepaStatus', 'valid')
            }}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              background: filterSepaStatus === 'valid' ? theme.colors.semantic.primary : theme.pillButton.idleBg,
              color: filterSepaStatus === 'valid' ? 'white' : theme.pillButton.idleText,
            }}
          >
            {t('members.filters.sepa.valid')}
          </button>
          <button
            data-testid="filter-sepa-missing"
            onClick={() => {
              list.setFilter('sepaStatus', 'invalid')
            }}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              background: filterSepaStatus === 'invalid' ? theme.colors.semantic.primary : theme.pillButton.idleBg,
              color: filterSepaStatus === 'invalid' ? 'white' : theme.pillButton.idleText,
            }}
          >
            {t('members.filters.sepa.missing')}
          </button>
        </div>

        {/* Divider */}
        <div style={{ width: '1px', height: '28px', background: theme.colors.border.subtle }} />

        {/* Email filter group */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              fontSize: '12px',
              color: theme.colors.text.label,
              marginRight: '4px',
              fontWeight: 500,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            {t('members.filters.email.label')}
          </span>
          <button
            data-testid="filter-email-all"
            aria-pressed={filterEmail === 'all'}
            onClick={() => {
              list.setFilter('email', 'all')
            }}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              background: filterEmail === 'all' ? theme.colors.semantic.primary : theme.pillButton.idleBg,
              color: filterEmail === 'all' ? 'white' : theme.pillButton.idleText,
            }}
          >
            {t('members.filters.email.all')}
          </button>
          <button
            data-testid="filter-email-with"
            aria-pressed={filterEmail === 'with'}
            onClick={() => {
              list.setFilter('email', 'with')
            }}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              background: filterEmail === 'with' ? theme.colors.semantic.primary : theme.pillButton.idleBg,
              color: filterEmail === 'with' ? 'white' : theme.pillButton.idleText,
            }}
          >
            {t('members.filters.email.withEmail')}
          </button>
          <button
            data-testid="filter-email-without"
            aria-pressed={filterEmail === 'without'}
            onClick={() => {
              list.setFilter('email', 'without')
            }}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              background: filterEmail === 'without' ? theme.colors.semantic.primary : theme.pillButton.idleBg,
              color: filterEmail === 'without' ? 'white' : theme.pillButton.idleText,
            }}
          >
            {t('members.filters.email.withoutEmail')}
          </button>
        </div>

        {/* Clear filters */}
        {((filterIsActive !== 'all') || (filterCardUid !== 'all') || (filterSepaStatus !== 'all') || (filterEmail !== 'all') || (filterDateOfBirth !== 'all') || (filterDataStatus !== 'all') || search) && (
          <>
            <div style={{ flex: 1 }} />
            <button
              onClick={() => {
                list.setSearch('')
                list.setFilters(NO_MEMBER_FILTERS)
              }}
              data-testid="members-clear-filters"
              style={{
                padding: '6px 12px',
                borderRadius: '6px',
                border: `1px solid ${theme.colors.border.subtle}`,
                background: 'transparent',
                color: 'rgba(255,255,255,0.45)',
                fontSize: '12px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <span style={{ fontSize: '14px', lineHeight: 1 }}>×</span> {t('members.filters.resetFilters')}
            </button>
          </>
        )}
      </div>

        {/* Table */}
        {loading ? (
          <div data-testid="members-loading" style={{ padding: theme.spacing.xl, textAlign: 'center', color: theme.colors.text.secondary }}>
            {t('common.loading')}
          </div>
        ) : members.length === 0 ? (
          <div data-testid="members-empty-state" style={{ padding: theme.spacing.xl, textAlign: 'center', color: theme.colors.text.secondary }}>
            {t('members.noMembers')}
          </div>
        ) : (
          <div data-testid="members-table-wrapper" data-table-wrap="" style={tableWrapperStyles}>
            <table
              data-testid="members-table"
              style={{
                ...tableElementStyles,
                // Fixed again since #1099. It was `auto` because a long email
                // with no break opportunity overflowed its fixed-width cell and
                // overlapped the next column (#373 / #545); `auto` cured that by
                // widening the table past the window instead. Name and email
                // now share the free width and ellipsize, with the full value
                // as the tooltip, so the table fits beside the sidebar.
                tableLayout: 'fixed',
              }}
            >
              <thead>
                <tr style={headerRowStyle}>
                  <th style={{ ...headerCellBaseStyle, width: '72px', textAlign: 'center' }}>{t('common.status')}</th>
                  {/*
                    Was a SEPA-only column. SEPA is one of four things a member
                    can be missing, and the other three were invisible from the
                    roster — so the column reports all four and the panel above
                    counts the same four (#629). One definition of "incomplete",
                    in both places: a count whose list holds different members
                    teaches an admin to distrust the count.
                  */}
                  <th style={{ ...headerCellBaseStyle, width: '150px' }} data-testid="members-table-header-data">
                    {t('members.completeness.column')}
                  </th>
                  <th style={headerCellBaseStyle}>
                    <SortableTableHeader
                      label={t('common.name')}
                      sortKey="last_name"
                      currentSort={{ key: list.sortKey, direction: list.sortDirection }}
                      onSort={(key: string, direction: 'asc' | 'desc') => list.setSort(key as MemberSortKey, direction)}
                      testId="members-table-header-name"
                    />
                  </th>
                  <th style={headerCellBaseStyle} data-testid="members-table-header-email">
                    {t('members.table.email')}
                  </th>
                  <th style={{ ...headerCellBaseStyle, width: '120px', textAlign: 'right' }}>
                    <SortableTableHeader
                      align="right"
                      label={t('members.table.balance')}
                      sortKey="balance"
                      currentSort={{ key: list.sortKey, direction: list.sortDirection }}
                      onSort={(key: string, direction: 'asc' | 'desc') => list.setSort(key as MemberSortKey, direction)}
                      testId="members-table-header-balance"
                    />
                  </th>
                  <th style={{ ...headerCellBaseStyle, width: '140px' }}>
                    <SortableTableHeader
                      label={t('members.memberSince')}
                      sortKey="created_at"
                      currentSort={{ key: list.sortKey, direction: list.sortDirection }}
                      onSort={(key: string, direction: 'asc' | 'desc') => list.setSort(key as MemberSortKey, direction)}
                      testId="members-table-header-created"
                    />
                  </th>
                  <th style={{ ...headerCellBaseStyle, width: '88px', textAlign: 'right' }}>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr
                    key={member.id}
                    data-testid={`members-table-row-${member.id}`}
                    style={getRowStyle(member.is_active ?? false)}
                    onMouseEnter={(e: React.MouseEvent<HTMLTableRowElement>) => {
                      if (member.is_active) {
                        e.currentTarget.style.backgroundColor = tableColors.rowActiveHoverBg
                      }
                    }}
                    onMouseLeave={(e: React.MouseEvent<HTMLTableRowElement>) => {
                      e.currentTarget.style.backgroundColor = member.is_active
                        ? tableColors.rowActiveBg
                        : tableColors.rowInactiveBg
                    }}
                  >
                    <StatusToggleCell
                      enabled={member.is_active ?? false}
                      onChange={() => handleStatusToggle(member)}
                      size="small"
                      testId={`members-status-toggle-${member.id}`}
                      cellTestId={`members-table-cell-status-${member.id}`}
                    />
                    <td style={{ padding: tableSpacing.cellPadding }} data-testid={`members-table-cell-data-${member.id}`}>
                      <MemberGapChips member={member} />
                    </td>
                    <td
                      data-testid={`members-table-cell-name-${member.id}`}
                      style={{ padding: tableSpacing.cellPadding, color: tableColors.cellText, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                    >
                      {member.first_name} {member.last_name}
                    </td>
                    <td
                      data-testid={`members-table-cell-email-${member.id}`}
                      title={member.email ?? undefined}
                      style={{ padding: tableSpacing.cellPadding, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                    >
                      {member.email ?? (
                        <span
                          data-testid={`members-table-cell-email-missing-${member.id}`}
                          style={{
                            padding: '4px 8px',
                            borderRadius: 4,
                            fontSize: 12,
                            fontWeight: 500,
                            backgroundColor: theme.colors.semantic.danger,
                            color: 'white',
                            display: 'inline-block',
                          }}
                        >
                          {t('members.missing')}
                        </span>
                      )}
                    </td>
                    {/* The Deckel. Zero is greyed rather than hidden: the
                        treasurer scanning the column wants the settled rows to
                        fall away, but a blank cell would read as "not known"
                        instead of "owes nothing". */}
                    <td
                      data-testid={`members-table-cell-balance-${member.id}`}
                      style={{
                        padding: tableSpacing.cellPadding,
                        fontFamily: 'JetBrains Mono, monospace',
                        fontSize: '14px',
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        textAlign: 'right',
                        whiteSpace: 'nowrap',
                        color: (member.balance_cents ?? 0) === 0
                          ? theme.colors.text.muted
                          : getBalanceColor(
                              member.balance_cents ?? 0,
                              member.credit_limit_warn_at_cents
                            ),
                      }}
                    >
                      {/* A zero tab reads as a dash (#1099): "0,00 €" in every row
                          drowned the members who do owe something. */}
                      {(member.balance_cents ?? 0) === 0 ? '–' : formatters.formatPrice(member.balance_cents ?? 0)}
                    </td>
                    <TableCell testId={`members-table-cell-created-${member.id}`}>
                      {member.created_at ? formatters.formatDate(member.created_at) : '—'}
                    </TableCell>
                    <TableCell align="right">
                      <RowActions>
                        <RowActionButton
                          testId={`members-table-action-edit-${member.id}`}
                          onClick={() => handleEdit(member)}
                          title={t('common.edit')}
                          label={t('members.editMemberNamed', { name: memberName(member) })}
                          icon={<EditIcon size={16} />}
                        />
                        <RowActionButton
                          testId={`members-table-action-anonymize-${member.id}`}
                          onClick={() => setAnonymizeConfirm(member)}
                          tone="warning"
                          title={t('members.anonymizeMember')}
                          label={t('members.anonymizeMemberNamed', { name: memberName(member) })}
                          icon={
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                              <line x1="9" y1="9" x2="15" y2="15"/>
                              <line x1="15" y1="9" x2="9" y2="15"/>
                            </svg>
                          }
                        />
                      </RowActions>
                    </TableCell>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!loading && members.length > 0 && (
          <PaginationToolbar
            currentPage={list.page}
            totalPages={totalPages}
            totalItems={totalMembers}
            pageSize={list.pageSize}
            onPageChange={list.setPage}
            onPageSizeChange={list.setPageSize}
            variant="default"
            showPageSize={true}
            showInfo={true}
            testId="members-pagination"
          />
        )}
        </>
      )}

      {/* Create/Edit Modal
          The backdrop deliberately carries no close handler: this form holds
          nine fields that may have come out of a scanned mandate, and a stray
          click beside the dialog used to throw all of it away (#131). It closes
          through Cancel or a successful save.

          Three bands, not one scrolling box (#830): a pinned header, a
          scrolling body, and a pinned footer. The dialog used to be one ~1750px
          column inside `overflow-y: auto`, which put *Speichern* below the fold
          on a 900px screen — an admin edited a field and had to scroll to find
          out whether they could save. */}
      {showModal && (
        <div
          data-testid="members-form-modal"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: theme.overlay.backdrop,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1100,
          }}
        >
          <div
            data-testid="members-form-modal-content"
            style={{
              background: theme.colors.bg.secondary,
              borderRadius: isMobile ? 0 : theme.borderRadius.lg,
              maxWidth: isMobile ? '100%' : '960px',
              width: isMobile ? '100%' : '95%',
              height: isMobile ? '100%' : 'auto',
              boxShadow: isMobile ? 'none' : theme.shadows.modalStrong,
              maxHeight: isMobile ? '100%' : '90vh',
              display: 'flex',
              flexDirection: 'column',
              // The bands scroll, the dialog does not — without this the
              // rounded corners clip nothing and the body's scrollbar runs
              // past the footer.
              overflow: 'hidden',
            }}
          >
            {/* ── Header, pinned ─────────────────────────────────────── */}
            <div
              data-testid="members-form-header"
              style={{
                flex: '0 0 auto',
                display: 'flex',
                flexDirection: 'column',
                gap: theme.spacing.sm,
                padding: isMobile
                  ? `${theme.spacing.lg} ${theme.spacing.lg} ${theme.spacing.md}`
                  : `${theme.spacing.xl} ${theme.spacing.xl} 0`,
                borderBottom: isMobile ? `1px solid ${theme.colors.border.dark}` : 'none',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: isMobile ? 'flex-start' : 'baseline',
                  justifyContent: 'space-between',
                  gap: theme.spacing.md,
                }}
              >
                <h2
                  data-testid="members-form-title"
                  style={{
                    margin: 0,
                    display: 'flex',
                    flexDirection: isMobile ? 'column' : 'row',
                    alignItems: isMobile ? 'flex-start' : 'baseline',
                    gap: isMobile ? '2px' : theme.spacing.md,
                    fontSize: theme.typography.fontSize.xl,
                  }}
                >
                  {editingMember ? t('members.editMember') : t('members.createMember')}
                  {/* Which member, beside the verb. The dialog is opened from a
                      roster row and used to name nobody, so a mistap was only
                      discoverable by reading the fields. */}
                  {editingMember && (
                    <span
                      data-testid="members-form-title-member"
                      style={{
                        fontSize: theme.typography.fontSize.sm,
                        fontWeight: theme.typography.fontWeight.normal,
                        color: theme.colors.text.secondary,
                      }}
                    >
                      {memberName(editingMember)}
                    </span>
                  )}
                </h2>

                {/* Full-screen on a phone, so the way out has to be in the
                    header — the footer's Abbrechen is behind the whole form. */}
                {isMobile && (
                  <button
                    data-testid="members-form-close-button"
                    type="button"
                    onClick={closeForm}
                    aria-label={t('common.cancel')}
                    style={{
                      flex: '0 0 auto',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '32px',
                      height: '32px',
                      background: 'transparent',
                      border: 'none',
                      borderRadius: theme.borderRadius.sm,
                      color: theme.colors.text.secondary,
                      cursor: 'pointer',
                    }}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                )}
              </div>

              {/* Once the strip has scrolled away on a phone, its conclusion
                  stays: three dots in the tiles' colours and whatever still
                  blocks the save, as a jump link. */}
              {isMobile && !statusStripVisible && (
                <MemberStatusSummaryLine
                  tiles={statusTiles}
                  missingRequired={missingRequirements}
                  blocked={submitAttempted && missingRequired.length > 0}
                  onJumpTo={jumpToField}
                />
              )}
            </div>

            {/* `noValidate`: the required checks live in `handleSubmit`, which
                reports every gap at once — see the comment there (#629).
                The form spans body *and* footer so the submit button stays a
                plain submit button rather than needing a `form=` attribute. */}
            <form
              onSubmit={handleSubmit}
              noValidate
              style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
            >
              <div
                data-testid="members-form-body"
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflowY: 'auto',
                  padding: isMobile
                    ? theme.spacing.lg
                    : `${theme.spacing.lg} ${theme.spacing.xl}`,
                }}
              >
                {/*
                  Can this member use the Clubbar? One strip, three tiles, and
                  on the right the only thing that stops the save (#830). It
                  replaces the requirements panel (#629) and the SEPA alert
                  (#392), which between them said the same things twice in two
                  shades of green.
                */}
                <div ref={statusStripRef}>
                  <MemberStatusStrip
                    tiles={statusTiles}
                    missingRequired={missingRequirements}
                    clearingCount={clearedStoredValues.length}
                    blocked={submitAttempted && missingRequired.length > 0}
                    compact={isMobile}
                    onJumpTo={jumpToField}
                  />
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
                    gap: theme.spacing.lg,
                    columnGap: theme.spacing.xl,
                  }}
                >
              <div>
                <FieldLabel
                  htmlFor="members-form-first-name-input"
                  label={t('members.firstName')}
                  requirement="required"
                  satisfied={isRequiredSatisfied('first_name')}
                  testId="members-form-first-name-label"
                />
                <input
                  id="members-form-first-name-input"
                  ref={registerField('first_name')}
                  data-testid="members-form-first-name-input"
                  type="text"
                  required
                  aria-invalid={Boolean(formErrors.first_name)}
                  value={formData.first_name}
                  onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                  placeholder="Max"
                  maxLength={100}
                  style={formInputStyle(Boolean(formErrors.first_name))}
                />
                {formErrors.first_name && (
                  <p data-testid="members-form-first-name-error" style={formFieldErrorStyle}>
                    {formErrors.first_name}
                  </p>
                )}
              </div>

              <div>
                <FieldLabel
                  htmlFor="members-form-last-name-input"
                  label={t('members.lastName')}
                  requirement="required"
                  satisfied={isRequiredSatisfied('last_name')}
                  testId="members-form-last-name-label"
                />
                <input
                  id="members-form-last-name-input"
                  ref={registerField('last_name')}
                  data-testid="members-form-last-name-input"
                  type="text"
                  required
                  aria-invalid={Boolean(formErrors.last_name)}
                  value={formData.last_name}
                  onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                  placeholder="Mustermann"
                  maxLength={100}
                  style={formInputStyle(Boolean(formErrors.last_name))}
                />
                {formErrors.last_name && (
                  <p data-testid="members-form-last-name-error" style={formFieldErrorStyle}>
                    {formErrors.last_name}
                  </p>
                )}
              </div>

              <div>
                <FieldLabel
                  htmlFor="members-form-email-input"
                  label={t('members.email')}
                  requirement="required"
                  satisfied={isRequiredSatisfied('email')}
                  testId="members-form-email-label"
                />
                <input
                  id="members-form-email-input"
                  ref={registerField('email')}
                  data-testid="members-form-email-input"
                  type="email"
                  required
                  aria-invalid={Boolean(formErrors.email)}
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="max@example.com"
                  style={formInputStyle(Boolean(formErrors.email), isGapField('email'))}
                />
                {/* The API requires an email on create; without this the 422 it
                    answers with was mapped into formErrors and never rendered. */}
                {formErrors.email && (
                  <p data-testid="members-form-email-error" style={formFieldErrorStyle}>
                    {formErrors.email}
                  </p>
                )}
              </div>

              {/* Jugendschutz (ADR-0045): the terminal computes the member's age
                  from this date at checkout, so a product with a `min_age` can be
                  refused offline. Required, and never in the future — the same
                  control and the same `max` guard as the mandate date below. */}
              <div>
                {/* `DateField` (#631) owns the control; the marker is the
                    label's job (#629). It exposes no `id`, so the wrapper is
                    what `registerField` holds and `jumpToField` descends into
                    to find the input. */}
                <FieldLabel
                  label={t('members.dateOfBirth')}
                  requirement="required"
                  satisfied={isRequiredSatisfied('date_of_birth')}
                  testId="members-form-dob-label"
                />
                <div ref={registerField('date_of_birth')}>
                  <DateField
                    testId="members-form-dob-input"
                    mode="birthdate"
                    required
                    value={formData.date_of_birth}
                    onChange={(iso) => setFormData({ ...formData, date_of_birth: iso })}
                    min={EARLIEST_BIRTH_DATE}
                    max={toIsoDate(new Date())}
                    invalid={Boolean(formErrors.date_of_birth)}
                    warn={isGapField('date_of_birth')}
                    describedBy={formErrors.date_of_birth ? 'members-form-dob-error' : undefined}
                  />
                </div>
                {formErrors.date_of_birth && (
                  <p id="members-form-dob-error" data-testid="members-form-dob-error" style={formFieldErrorStyle}>
                    {formErrors.date_of_birth}
                  </p>
                )}
              </div>

              {/* Not required to store, but nothing works at the till without
                  it. The strip's Terminal tile is where that is spelled out, so
                  the label only needs a quiet note that the field is load-
                  bearing rather than decorative (#830). */}
              <div>
                <FieldLabel
                  htmlFor="member-form-card-uid"
                  label={t('members.form.cardUid')}
                  requirement="conditional"
                  unlocks={formData.card_uid.trim() === '' ? t('common.forTerminal') : undefined}
                  testId="members-form-card-uid-label"
                />
                <input
                  id="member-form-card-uid"
                  ref={registerField('card_uid')}
                  data-testid="member-form-card-uid"
                  type="text"
                  value={formData.card_uid}
                  onChange={(e) => {
                    // Separators and an `0x` survive typing, and are removed
                    // when the field is left. Stripping them per keystroke
                    // turned a pasted `0x001EB4CB` into `0001EB4CB` — the `x`
                    // gone, the `0` left behind, and a UID one nibble adrift
                    // that still looks plausible.
                    const value = sanitizeCardUidInput(e.target.value)
                    setFormData({ ...formData, card_uid: value })
                    // Clear error when user starts typing
                    if (formErrors.card_uid) {
                      setFormErrors({ ...formErrors, card_uid: '' })
                    }
                  }}
                  onBlur={() => {
                    const canonical = canonicalizeCardUid(formData.card_uid)
                    if (canonical && canonical !== formData.card_uid) {
                      setFormData({ ...formData, card_uid: canonical })
                    }
                  }}
                  placeholder={t('members.form.cardUidPlaceholder')}
                  // Room for the separators a UID is pasted with; what may be
                  // *stored* is still twenty characters, enforced on the
                  // canonical value by CARD_UID_PATTERN and by the column.
                  maxLength={32}
                  style={{
                    ...formInputStyle(Boolean(formErrors.card_uid), isGapField('card_uid')),
                    fontFamily: 'monospace',
                  }}
                />
                {/* What will actually be stored, while there is still a chance
                    to look at it. This is the typo defence: a UID is twenty
                    characters of hex that nobody reads back, so the only moment
                    a mistyped one is catchable is before Speichern. */}
                {canonicalizeCardUid(formData.card_uid) &&
                  canonicalizeCardUid(formData.card_uid) !== formData.card_uid && (
                    <p
                      data-testid="member-form-card-uid-canonical"
                      style={formFieldHintStyle}
                    >
                      {t('members.form.cardUidStoredAs', {
                        uid: canonicalizeCardUid(formData.card_uid),
                      })}
                    </p>
                  )}
                {/* A decimal reader prints the same chip as a ten-digit number.
                    Offered, never applied: `0002012363` is also a well-formed
                    five-byte hex UID, and only the person holding the reader
                    knows which it is. */}
                {looksLikeDecimalCardUid(formData.card_uid) && (
                  <button
                    type="button"
                    data-testid="member-form-card-uid-decimal"
                    onClick={() =>
                      setFormData({
                        ...formData,
                        card_uid: cardUidFromDecimal(formData.card_uid)!,
                      })
                    }
                    style={formFieldActionStyle}
                  >
                    {t('members.form.cardUidDecimalHint', {
                      uid: cardUidFromDecimal(formData.card_uid),
                    })}
                  </button>
                )}
                {clearedPrevious.card_uid && (
                  <ClearedValueNotice
                    previous={clearedPrevious.card_uid}
                    onRestore={() => restoreClearedValue('card_uid')}
                    testId="members-form-card-uid-cleared"
                  />
                )}
                {formData.card_uid &&
                  !CARD_UID_PATTERN.test(canonicalizeCardUid(formData.card_uid) ?? '') && (
                    <p data-testid="member-form-card-uid-format-error" style={formFieldErrorStyle}>
                      {t('members.validation.invalidCardUid')}
                    </p>
                  )}
                {formErrors.card_uid && (
                  <p data-testid="member-form-card-uid-error" style={formFieldErrorStyle}>
                    {formErrors.card_uid}
                  </p>
                )}
              </div>

              {/* Beside the card UID rather than on a full-width row of its own:
                  a two-option select does not need 960px, and the row it used to
                  occupy is part of why Speichern was below the fold (#830). */}
              <div>
                <FieldLabel
                  label={t('members.preferredLanguage')}
                  requirement="required"
                  satisfied={isRequiredSatisfied('preferred_language')}
                  testId="members-form-language-label"
                />
                <LanguageSelector
                  value={formData.preferred_language as 'de' | 'en'}
                  onChange={(language) => setFormData({ ...formData, preferred_language: language })}
                  testId="members-form-language-select"
                  required
                />
              </div>

              {/* A rule with a name on it, rather than a gap: four of the
                  remaining fields are one subject (ADR-0020), and saying so
                  once costs less height than the spacing that used to imply
                  it. */}
              <div
                data-testid="members-form-sepa-divider"
                style={{
                  gridColumn: '1 / -1',
                  display: 'flex',
                  alignItems: 'center',
                  gap: theme.spacing.md,
                  marginTop: theme.spacing.sm,
                }}
              >
                <span
                  style={{
                    fontSize: theme.typography.fontSize.xs,
                    fontWeight: theme.typography.fontWeight.semibold,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: theme.colors.text.label,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {t('members.status.sepaSection')}
                </span>
                <span
                  aria-hidden="true"
                  style={{ flex: 1, height: '1px', background: theme.colors.border.dark }}
                />
              </div>

              <div ref={registerField('iban')}>
                <MemberIbanField
                  mode={ibanFieldMode}
                  value={formData.iban}
                  onChange={(iban) => {
                    setFormData((prev) => ({ ...prev, iban }))
                    if (formErrors.iban) {
                      setFormErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== 'iban')))
                    }
                  }}
                  storedMasked={storedIbanMasked}
                  storedBankName={editingMember?.bank_name}
                  isReplacing={isReplacingIban}
                  onBeginChange={() => setIsReplacingIban(true)}
                  onCancelChange={() => {
                    // Clearing the field matters as much as hiding it: a half-typed
                    // IBAN left behind would reach the payload invisibly.
                    setIsReplacingIban(false)
                    setFormData((prev) => ({ ...prev, iban: '' }))
                    setFormErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== 'iban')))
                  }}
                  onRemove={() => {
                    setRemoveStoredIban(true)
                    setIsReplacingIban(false)
                    setFormData((prev) => ({ ...prev, iban: '' }))
                  }}
                  onUndoRemove={() => setRemoveStoredIban(false)}
                  error={formErrors.iban}
                />
              </div>

              <MemberMandateReferenceField
                mode={mandateReferenceMode}
                value={formData.mandate_reference}
                onChange={(mandate_reference) => {
                  setFormData((prev) => ({ ...prev, mandate_reference }))
                  if (formErrors.mandate_reference) {
                    setFormErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== 'mandate_reference')))
                  }
                }}
                assignedReference={assignedMandateReference}
                onBeginEntry={() => setIsEnteringMandateReference(true)}
                onCancelEntry={() => {
                  // Back to whatever the server would do on its own: keep the
                  // assigned reference, or let it mint one.
                  setIsEnteringMandateReference(false)
                  setFormData((prev) => ({ ...prev, mandate_reference: assignedMandateReference ?? '' }))
                  setFormErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== 'mandate_reference')))
                }}
                error={formErrors.mandate_reference}
              />

              {/* Not "SEPA, optional", which is what it said while the export
                  quietly filled `DtOfSgntr` with the settlement date when this
                  was blank. The date the member signed is the third part of a
                  mandate (ADR-0020, #164): without it there is no collection,
                  and the SEPA tile names it as one of the two things standing
                  in the way. */}
              <div>
                <FieldLabel
                  label={t('members.mandateSignedAt')}
                  requirement="conditional"
                  unlocks={formData.mandate_signed_at.trim() === '' ? t('common.forSepa') : undefined}
                  testId="members-form-mandate-date-label"
                />
                <div ref={registerField('mandate_signed_at')}>
                  <DateField
                    testId="members-form-mandate-date-input"
                    clearable
                    value={formData.mandate_signed_at}
                    onChange={(iso) => setFormData({ ...formData, mandate_signed_at: iso })}
                    max={toIsoDate(new Date())}
                    warn={isGapField('mandate_signed_at')}
                  />
                </div>
                {clearedPrevious.mandate_signed_at && (
                  <ClearedValueNotice
                    previous={formatters.formatDate(clearedPrevious.mandate_signed_at)}
                    onRestore={() => restoreClearedValue('mandate_signed_at')}
                    testId="members-form-mandate-date-cleared"
                  />
                )}
              </div>

              {/* The paragraph that used to sit under this field is now the
                  placeholder plus the info icon: the short form where it is
                  needed, the long form one tap away (#830). */}
              <div>
                <FieldLabel
                  htmlFor="members-form-account-holder-name-input"
                  label={t('members.accountHolderName')}
                  requirement="optional"
                  info={t('members.accountHolderHint')}
                  testId="members-form-account-holder-label"
                />
                <input
                  id="members-form-account-holder-name-input"
                  ref={registerField('account_holder_name')}
                  data-testid="members-form-account-holder-name-input"
                  type="text"
                  value={formData.account_holder_name}
                  onChange={(e) => setFormData({ ...formData, account_holder_name: e.target.value })}
                  placeholder={t('members.accountHolderPlaceholder')}
                  maxLength={70}
                  style={formInputStyle(false)}
                />
                {clearedPrevious.account_holder_name && (
                  <ClearedValueNotice
                    previous={clearedPrevious.account_holder_name}
                    onRestore={() => restoreClearedValue('account_holder_name')}
                    testId="members-form-account-holder-cleared"
                  />
                )}
              </div>

              {/* The member's own credit ceiling (ADR-0047). Optional, and the
                  empty state is the ordinary one — which is why the placeholder
                  names the club figure the member inherits rather than leaving
                  a blank box that reads as unset-and-broken. */}
              <div>
                <FieldLabel
                  label={t('members.creditLimit')}
                  requirement="optional"
                  info={
                    clubDefaultLimitCents !== null
                      ? t('members.creditLimitInheritedHelper', {
                          amount: formatters.formatPrice(clubDefaultLimitCents),
                        })
                      : t('members.creditLimitHelper')
                  }
                  testId="members-form-credit-limit-label"
                />
                <MoneyField
                  testId="members-form-credit-limit-input"
                  value={formData.credit_limit}
                  onChange={(credit_limit) => {
                    setFormData({ ...formData, credit_limit })
                    setFormErrors((prev) =>
                      Object.fromEntries(Object.entries(prev).filter(([k]) => k !== 'credit_limit_cents')),
                    )
                  }}
                  placeholder={
                    clubDefaultLimitCents === null
                      ? ''
                      : t('members.creditLimitInheritedPlaceholder', {
                          amount: formatters.formatPrice(clubDefaultLimitCents),
                        })
                  }
                  invalid={Boolean(formErrors.credit_limit_cents)}
                  style={formInputStyle(Boolean(formErrors.credit_limit_cents))}
                />
                {/* A typed 0 is the one state the field cannot show on its own.
                    Empty is answered by the placeholder ("Vereinsstandard:
                    100,00 €"); 0 looks like an ordinary number and means the
                    opposite of one — no ceiling at all (ADR-0047). Those two
                    must never read the same, so this line survives the move of
                    the other two explanations into the info popover (#830). */}
                {creditLimitFromInput(formData.credit_limit) === 0 && (
                  <div
                    data-testid="members-form-credit-limit-helper"
                    style={{
                      marginTop: theme.spacing.xs,
                      fontSize: theme.typography.fontSize.xs,
                      color: theme.colors.text.muted,
                    }}
                  >
                    {t('members.creditLimitZeroHelper')}
                  </div>
                )}
                {formErrors.credit_limit_cents && (
                  <p data-testid="members-form-credit-limit-error" style={formFieldErrorStyle}>
                    {formErrors.credit_limit_cents}
                  </p>
                )}
              </div>
                </div>

                {/* On a phone the footer holds only Abbrechen and Speichern, so
                    the export lands at the end of the form — where a rarely
                    used action belongs, and where it is not competing with the
                    button the admin came for. */}
                {isMobile && editingMember && (
                  <button
                    data-testid="members-form-export-button-mobile"
                    type="button"
                    onClick={handleExportData}
                    disabled={exporting}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: theme.spacing.sm,
                      marginTop: theme.spacing.xl,
                      padding: `${theme.spacing.md} 0`,
                      background: 'transparent',
                      border: 'none',
                      color: theme.colors.text.secondary,
                      cursor: exporting ? 'not-allowed' : 'pointer',
                      fontSize: theme.typography.fontSize.sm,
                      fontWeight: theme.typography.fontWeight.semibold,
                      opacity: exporting ? 0.6 : 1,
                    }}
                  >
                    <DownloadIcon size={16} />
                    {t('members.exportData')}
                  </button>
                )}
              </div>

              {/* ── Footer, pinned ───────────────────────────────────────
                  Only the body scrolls, so Speichern is on screen whatever the
                  form's height and whatever the screen's (#830). */}
              <div
                data-testid="members-form-footer"
                style={{
                  flex: '0 0 auto',
                  display: 'flex',
                  alignItems: 'center',
                  gap: theme.spacing.md,
                  justifyContent: !isMobile && editingMember ? 'space-between' : 'flex-end',
                  padding: isMobile
                    ? theme.spacing.lg
                    : `${theme.spacing.lg} ${theme.spacing.xl}`,
                  borderTop: `1px solid ${theme.colors.border.dark}`,
                  background: theme.colors.bg.secondary,
                }}
              >
                {!isMobile && editingMember && (
                  <button
                    data-testid="members-form-export-button"
                    type="button"
                    onClick={handleExportData}
                    disabled={exporting}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: theme.spacing.sm,
                      padding: `${theme.spacing.md} ${theme.spacing.lg}`,
                      background: 'transparent',
                      border: `1px solid ${theme.colors.border.light}`,
                      borderRadius: theme.borderRadius.md,
                      color: theme.colors.text.secondary,
                      cursor: exporting ? 'not-allowed' : 'pointer',
                      fontSize: theme.typography.fontSize.sm,
                      fontWeight: theme.typography.fontWeight.semibold,
                      opacity: exporting ? 0.6 : 1,
                    }}
                    title={t('common.export')}
                  >
                    <DownloadIcon size={16} />
                    {t('common.export')}
                  </button>
                )}

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: theme.spacing.lg,
                    flex: isMobile ? 1 : '0 0 auto',
                  }}
                >
                  {/* "Nothing has changed" is the fact that decides between
                      Speichern and Abbrechen, and the dialog is the only place
                      that knows it. */}
                  {!isMobile && editingMember && (
                    <span
                      data-testid="members-form-change-count"
                      style={{
                        fontSize: theme.typography.fontSize.sm,
                        color: theme.colors.text.muted,
                      }}
                    >
                      {changedCount === 0
                        ? t('members.status.noChanges')
                        : t('members.status.changedFields', { count: changedCount })}
                    </span>
                  )}

                  <button
                    data-testid="members-form-cancel-button"
                    type="button"
                    onClick={closeForm}
                    style={{
                      padding: `${theme.spacing.md} ${theme.spacing.lg}`,
                      minHeight: isMobile ? '44px' : undefined,
                      flex: isMobile ? '0 0 auto' : undefined,
                      background: 'transparent',
                      border: `1px solid ${theme.colors.border.light}`,
                      borderRadius: theme.borderRadius.md,
                      color: theme.colors.text.primary,
                      cursor: 'pointer',
                      fontSize: theme.typography.fontSize.sm,
                      fontWeight: theme.typography.fontWeight.semibold,
                    }}
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    data-testid="members-form-submit-button"
                    type="submit"
                    style={{
                      padding: `${theme.spacing.md} ${theme.spacing.lg}`,
                      // 44px is the smallest target a finger hits reliably; the
                      // primary action on a phone gets the rest of the row.
                      minHeight: isMobile ? '44px' : undefined,
                      flex: isMobile ? 1 : undefined,
                      background: theme.colors.semantic.primary,
                      border: 'none',
                      borderRadius: theme.borderRadius.md,
                      color: 'white',
                      cursor: 'pointer',
                      fontSize: theme.typography.fontSize.sm,
                      fontWeight: theme.typography.fontWeight.semibold,
                    }}
                  >
                    {t('common.save')}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}


      {/* Deactivation Confirmation Dialog (#130) */}
      <ConfirmDialog
        isOpen={!!deactivateConfirm}
        message={t('members.deactivateConfirm', {
          name: `${deactivateConfirm?.first_name ?? ''} ${deactivateConfirm?.last_name ?? ''}`.trim(),
        })}
        confirmLabel={t('common.deactivate')}
        variant="danger"
        onConfirm={handleDeactivateConfirmed}
        onCancel={() => setDeactivateConfirm(null)}
      />

      <PrintOpenMandatesDialog
        isOpen={printingMandates}
        onClose={() => setPrintingMandates(false)}
        onPrinted={setMandatePrintOutcome}
      />

      {/* Anonymize Confirmation Dialog */}
      {anonymizeConfirm && (
        <div
          data-testid="members-anonymize-confirm-modal"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: theme.overlay.backdrop,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1001,
          }}
          onClick={() => setAnonymizeConfirm(null)}
        >
          <div
            data-testid="members-anonymize-confirm-content"
            style={{
              background: theme.colors.bg.secondary,
              borderRadius: theme.borderRadius.lg,
              padding: theme.spacing.xl,
              maxWidth: '440px',
              width: '90%',
              boxShadow: theme.shadows.modalStrong,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 data-testid="members-anonymize-confirm-title" style={{ margin: 0, marginBottom: theme.spacing.lg, fontSize: theme.typography.fontSize.lg, color: theme.colors.semantic.warning }}>
              {t('members.anonymizeMember')}
            </h2>
            <p data-testid="members-anonymize-confirm-message" style={{ color: theme.colors.text.secondary, marginBottom: theme.spacing.lg, lineHeight: 1.5 }}>
              {t('members.anonymizeConfirm', { name: `${anonymizeConfirm.first_name} ${anonymizeConfirm.last_name}` })}
            </p>

            <div style={{ display: 'flex', gap: theme.spacing.lg, justifyContent: 'flex-end' }}>
              <button
                data-testid="members-anonymize-confirm-cancel"
                onClick={() => setAnonymizeConfirm(null)}
                style={{
                  padding: `${theme.spacing.md} ${theme.spacing.lg}`,
                  background: 'transparent',
                  border: `1px solid ${theme.colors.border.light}`,
                  borderRadius: theme.borderRadius.md,
                  color: theme.colors.text.primary,
                  cursor: 'pointer',
                  fontSize: theme.typography.fontSize.sm,
                  fontWeight: theme.typography.fontWeight.semibold,
                }}
              >
                {t('common.cancel')}
              </button>
              <button
                data-testid="members-anonymize-confirm-ok"
                onClick={() => handleAnonymize(anonymizeConfirm)}
                style={{
                  padding: `${theme.spacing.md} ${theme.spacing.lg}`,
                  background: theme.colors.semantic.warning,
                  border: 'none',
                  borderRadius: theme.borderRadius.md,
                  color: 'white',
                  cursor: 'pointer',
                  fontSize: theme.typography.fontSize.sm,
                  fontWeight: theme.typography.fontWeight.semibold,
                }}
              >
                {t('members.anonymizeButton')}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

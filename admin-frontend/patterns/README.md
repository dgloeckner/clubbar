# Admin Frontend Patterns

This directory contains design patterns and best practices for the Admin Frontend React SPA.

## Available Patterns

### [Test IDs Pattern](./test-ids.md)
**Purpose**: Establish reliable, semantic selectors for E2E tests

- ✅ Naming conventions (kebab-case, semantic hierarchy)
- ✅ Implementation patterns for common UI components
- ✅ Best practices for adding test IDs during development
- ✅ Playwright tips and custom locators
- ✅ Complete examples for pages, forms, tables, modals, and state management
- ✅ Checklist for implementing test IDs

**When to use**: When building any component that needs E2E test coverage

**Quick Start**:
```typescript
// Component
<button data-testid="members-create-button">Create Member</button>

// Test
const button = page.getByTestId('members-create-button')
await button.click()
```

### [API Error Messages Pattern](./api-error-messages.md)
**Purpose**: Show an admin *why* an action failed, in the language they read

- ✅ `useApiError()` — never render the backend's `message`, which is always English
- ✅ Reason codes → `errors.reasons.<code>`, with cents and dates formatted for the reader
- ✅ `reasonText()` for a code that arrives inside a 200 (the settlement gates)
- ✅ Why the helpers are keyed on the language, and why that matters in a dependency array
- ✅ Adding a refusal: the enum case and both locale files, guarded by a unit test

**When to use**: Every `catch` that puts a message on the screen

**Quick Start**:
```typescript
const { apiErrorMessage } = useApiError()
setError(apiErrorMessage(err, t('members.errors.cannotAnonymize')))
```

### [Table Implementation Pattern](./table-implementation.md)
**Purpose**: Build a list page — query state, controls, table, pagination

- ✅ `useListQuery` for page/sort/filters/search, debounce, abort and page clamping
- ✅ One `FilterBar` for search, filters and the result count — hand-rolled filter rows are the thing not to write (#1102)
- ✅ Shared control components (`MobileFilterRow`, `PaginationToolbar`, `SortableTableHeader`)
- ✅ Loading, empty and error states
- ✅ Common pitfalls, including the hand-rolled list state this replaced (#121)

**When to use**: When building or changing any paginated list page

**Quick Start**:
```typescript
const list = useListQuery<Item, ItemFilters, ItemSortKey>({
  initialFilters: { status: 'all' },
  initialSortKey: 'created_at',
  fetcher: async ({ page, pageSize, filters, signal }) => { /* ... */ },
})
```

### [Shell](./shell.md)
**Purpose**: the frame every page sits in — sidebar, drawer, phone bar

- ✅ Fixed 212px sidebar from 1100px; burger + drawer from 769px; bottom tab bar below
- ✅ Grouped entries from `NAV_SECTIONS`; empty groups not rendered
- ✅ No header or footer bar; only the sidebar is pinned
- ✅ Phone: 50px header, tab bar, "Mehr" as a grouped bottom sheet ending in Profil and Abmelden

**When to use**: when touching the layout, the navigation or anything pinned

### [Role-Aware Navigation](./role-visibility.md)
**Purpose**: show each admin office only the sections it can open (ADR-0044)

- ✅ `SECTION_ROLES` — the section→roles table, default-deny like the server's
- ✅ Per-role landing, and why it reads the roles off the auth result
- ✅ The named `insufficient_role` refusal screen, and the mid-session case
- ✅ The completeness test that fails when a nav entry is left unclassified
- ✅ The Settings tabs: sections carry the grant, tabs only group them, and the open tab is the URL

**When to use**: when adding a page, a nav entry or a role

**Quick Start**:
```typescript
// src/utils/adminRoles.ts — a page with no entry here is admin-only
'/products': BAR,
```

---

### [Date Field Pattern](./date-field.md)
**Purpose**: one date control that works on a laptop and on a phone

- ✅ Why `<input type="date">` is gone (three controls, all opening on today)
- ✅ Typed entry first, calendar second; month and year each one tap
- ✅ Popover on desktop, bottom sheet with 44px targets below 768px
- ✅ ISO on the wire, locale on screen, `min`/`max` enforced in the field
- ✅ `mode="birthdate"` — opens on the year view and shows the resulting age
- ✅ The test IDs a page object may rely on

**When to use**: any time a page needs a date

**Quick Start**:
```typescript
<DateField testId="members-form-dob-input" mode="birthdate" required
  value={formData.date_of_birth} onChange={(iso) => setFormData({ ...formData, date_of_birth: iso })}
  min={EARLIEST_BIRTH_DATE} max={toIsoDate(new Date())} />
```

---

### [Money Field Pattern](./money-field.md)
**Purpose**: one amount control that speaks the panel's language

- ✅ Why `<input type="number">` is gone for money (a comma reaches script as `''`)
- ✅ Both separators accepted, the locale's written back, as you type
- ✅ Canonical `12.34` on the wire, `12,34` on screen; hidden `{testId}-value` for E2E
- ✅ `1.000` is a thousand euros, not one
- ✅ Never format an amount by hand — `useFormatters().formatPrice`

**When to use**: any time a page takes a euro amount

**Quick Start**:
```typescript
<MoneyField testId="products-form-price-input" required
  value={formData.price} onChange={(price) => setFormData({ ...formData, price })} />
```

---

### [Volume Select Pattern](./volume-select.md)
**Purpose**: one size control for a product, picked from a predefined list — or typed in millilitres — and stored in millilitres

- ✅ The list is the validation on the ordinary path — 1000, 750, 500, 400, 330, 300, 250, 200, 100, 40, 20 ml; nothing to type, nothing to refuse
- ✅ A last option opens a millilitre field for the sizes the list has no answer for; digits only, so the `0,5` of #863 cannot be entered
- ✅ Labelled in millilitres (the crate), read in litres (the member); hidden `{testId}-value` for E2E
- ✅ `null` is "this product has no size" — never `0`, which would print as one
- ✅ A size from outside the list opens that field with the size in it, so an unrelated save cannot clear it
- ✅ Never format a size by hand — `useFormatters().formatVolume`, one rule shared with the backend and the terminal

**When to use**: the product form's size control (ADR-0056)

**Quick Start**:
```typescript
<VolumeSelect testId="products-form-volume-select" emptyLabel={t('products.volumeNone')}
  value={formData.volumeMl} onChange={(volumeMl) => setFormData({ ...formData, volumeMl })} />
```

---

### [Component Patterns](./components.md)
**Purpose**: Reference for the reusable UI components available to pages

**When to use**: Before writing a new component — check whether one exists

**Every page starts the same way** (#375) — `PageHeader` owns the title/actions
grid and `MainLayout` owns the page gutter, so a page adds neither:
```typescript
<div data-testid="products-page">
  <PageHeader
    title={t('products.title')}
    actions={<PageActionButton data-testid="products-create-button" onClick={openCreateModal} icon={<PlusIcon size={18} />}>{t('products.createProduct')}</PageActionButton>}
  />
  {/* toolbar, table, pagination */}
</div>
```

---

### [Data Fetching Pattern](./data-fetching.md)
**Purpose**: Render the answer to the question the page is currently asking, and only that one

- ✅ Request cancellation with `useLatestRequest` and the orval `signal` option
- ✅ Stale-response guards for search debounces, auto-refresh and tab switches
- ✅ Why `signal.aborted` beats an `isMounted` ref and beats catching the abort error
- ✅ Spinner ownership when a mutation reload supersedes a loader effect
- ✅ Checklist and anti-patterns

**When to use**: When building any page that fetches on a filter, search, sort, page or interval

**Quick Start**:
```typescript
const listRequest = useLatestRequest()

useEffect(() => {
  const signal = listRequest.next()
  const timer = setTimeout(() => loadItems(signal), search ? 500 : 0)
  return () => { clearTimeout(timer); listRequest.abort() }
}, [page, search])
```

> On a **list page**, `useListQuery` already owns this slot — use the hook and
> pass its `signal` through to the client. Reach for `useLatestRequest`
> directly for the streams it does not cover: a page's second, independent
> fetch, an auto-refresh interval, or a tab switch.

---
---

## Pattern Development Guidelines

When creating new patterns:

1. **Document the pattern** with clear title and purpose
2. **Provide naming conventions** or structure
3. **Include implementation examples** with code snippets
4. **Show before/after** (good vs. bad examples)
5. **Add a quick reference** or checklist
6. **Reference related patterns** for context
7. **Keep it concise** but comprehensive

---

## Related Resources

- **[CLAUDE.md](../../CLAUDE.md)** — Project instructions and overview
- **[technologies.md](../technologies.md)** — Tech stack and dependencies
- **[E2E Testing Patterns](../../e2etests/patterns/)** — Backend/API testing patterns
- **[Backend Patterns](../../backend/patterns/)** — Server-side code patterns

---

## Contributing New Patterns

To add a new pattern:

1. Create a new markdown file: `pattern-name.md`
2. Follow the structure of [Test IDs Pattern](./test-ids.md)
3. Update this README.md with a link to the new pattern
4. Link the pattern in appropriate documentation (CLAUDE.md, technologies.md, etc.)
5. Add version history at the bottom of the pattern file

---

## Pattern Versions

| Pattern | Version | Status | Created |
|---------|---------|--------|---------|
| [Test IDs](./test-ids.md) | 1.0 | Active | 2026-01-26 |
| [Table Implementation](./table-implementation.md) | 2.0 | Active | 2026-01-26 |
| [Components](./components.md) | 1.0 | Active | 2026-01-26 |
| [Data Fetching](./data-fetching.md) | 1.0 | Active | 2026-08-08 |
| [Role-Aware Navigation](./role-visibility.md) | 1.2 | Active | 2026-12-31 |
| [Shell](./shell.md) | 1.0 | Active | 2026-12-22 |
| [Date Field](./date-field.md) | 1.0 | Active | 2026-08-21 |
| [Money Field](./money-field.md) | 1.0 | Active | 2026-09-09 |
| [Volume Select](./volume-select.md) | 2.0 | Active | 2026-09-11 |

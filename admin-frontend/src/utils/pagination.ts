/**
 * Helpers for the one list-response envelope the Admin API returns:
 * `{ data: [...], pagination: { page, per_page, total, total_pages } }`.
 */

/**
 * The largest `per_page` the API accepts. Asking for more is answered with
 * `400 invalid_request` rather than silently clamped, so screens that want
 * "everything" page through instead of guessing a big number.
 */
export const MAX_PER_PAGE = 100

/** Guard against a server that keeps claiming there is another page. */
const PAGE_LIMIT = 100

export interface PaginatedBody<T> {
  data?: T[]
  pagination?: {
    page?: number
    per_page?: number
    total?: number
    total_pages?: number
  }
}

/**
 * Collect every page of a list endpoint into one array.
 *
 * `fetchPage` is called with 1-indexed page numbers and must request
 * `MAX_PER_PAGE` rows; iteration stops at `total_pages`, at the first empty
 * page, or at PAGE_LIMIT pages, whichever comes first.
 */
export async function loadAllPages<T>(
  fetchPage: (page: number) => Promise<PaginatedBody<T>>,
): Promise<T[]> {
  const collected: T[] = []

  for (let page = 1; page <= PAGE_LIMIT; page++) {
    const body = await fetchPage(page)
    const rows = body.data ?? []

    collected.push(...rows)

    const totalPages = body.pagination?.total_pages
    if (rows.length === 0 || totalPages === undefined || page >= totalPages) {
      break
    }
  }

  return collected
}

/**
 * The sizes a page-size control offers: the ones the page asked for, plus the
 * one the list is running at when that is not among them (#1096).
 *
 * A `<select>` given a value it has no option for shows its first option. A
 * list at 20 rows behind the choices 10/25/50/100 therefore read "10", and the
 * control stated a size that was not in effect. Adding the current size is the
 * one answer that holds whatever a page passes: the control can be wrong about
 * what a club would like to choose from, never about what is on screen.
 */
export function pageSizeChoices(offered: readonly number[], current: number): number[] {
  if (!Number.isFinite(current) || current <= 0 || offered.includes(current)) {
    return [...offered]
  }

  return [...offered, current].sort((a, b) => a - b)
}

/** The sizes every list offers (#1100). */
export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

/** The size a list starts at unless it says otherwise (the audit log: 50). */
export const DEFAULT_PAGE_SIZE = 25

const STORAGE_PREFIX = 'clubbar.pageSize.'

/**
 * The page size remembered for one list, or `fallback` (#1100).
 *
 * Read defensively: no storage (private mode, a sandboxed frame), a throwing
 * storage, a value that is not one of the offered sizes — all mean "the
 * default", never an error and never a size the control cannot show.
 */
export function readStoredPageSize(listKey: string, fallback: number): number {
  try {
    const raw = window.localStorage?.getItem(STORAGE_PREFIX + listKey)
    const size = raw === null || raw === undefined ? NaN : Number(raw)
    return (PAGE_SIZE_OPTIONS as readonly number[]).includes(size) ? size : fallback
  } catch {
    return fallback
  }
}

/** Remember a list's page size. A storage that refuses is ignored. */
export function storePageSize(listKey: string, size: number): void {
  try {
    window.localStorage?.setItem(STORAGE_PREFIX + listKey, String(size))
  } catch {
    // Not remembering is the worst case, and it is harmless.
  }
}

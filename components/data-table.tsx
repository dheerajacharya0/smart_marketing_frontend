"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Loader2 } from "lucide-react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"

export interface Column<T> {
  /** Stable key for the column. */
  key: string
  header: ReactNode
  /** Cell renderer for a row. */
  cell: (row: T) => ReactNode
  /** Extra classes on both header + cell — use responsive `hide-on-lg/md/sm`. */
  className?: string
  align?: "left" | "right" | "center"
  /**
   * Makes the column sortable. Return a comparable primitive; `null`/`undefined`
   * always sort last regardless of direction, so empty cells don't crowd the top.
   */
  sortValue?: (row: T) => string | number | null | undefined
  /**
   * Where this column goes on the narrow-screen card. A table squeezed onto a
   * phone is unreadable, so below `md` each row is recomposed as a card:
   *
   *   title   — the heading (usually the row's link)
   *   meta    — a quiet line under the title
   *   body    — a labelled field in the card's detail list (the default)
   *   actions — pinned to the card's footer
   *   hidden  — dropped on mobile entirely
   */
  card?: "title" | "meta" | "body" | "actions" | "hidden"
  /**
   * What this column shows on a phone, when it should differ from the table
   * cell — e.g. nothing rather than a "—" placeholder. Return null to omit.
   */
  cardCell?: (row: T) => ReactNode
  /** Label for this field on the card. Defaults to `header`. */
  cardLabel?: ReactNode
}

/**
 * Phone-list lazy loading: the rows gathered so far across pages, and a way to
 * ask for the next one. Replaces the pager below `md`; the desktop table keeps
 * paging through `rows` + `pagination` as before.
 */
export interface DataTableMobileInfinite<T> {
  rows: T[]
  hasMore: boolean
  loadingMore: boolean
  onLoadMore: () => void
}

/** Fires `onVisible` when the bottom of the list scrolls within reach. */
function LoadMoreSentinel({ onVisible, loading }: { onVisible: () => void; loading: boolean }) {
  const [node, setNode] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!node || loading) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onVisible()
      },
      // Start fetching a screen early, so scrolling rarely meets the spinner.
      { rootMargin: "0px 0px 400px 0px" },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [node, loading, onVisible])
  return (
    <div ref={setNode} className="flex h-12 items-center justify-center text-xs text-muted-foreground">
      {loading && (
        <span className="inline-flex items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Loading more…
        </span>
      )}
    </div>
  )
}

/**
 * Ticking rows. The caller owns the set (keyed by `getRowKey`), so a selection
 * survives paging: pick three people on page one and two on page four, and all
 * five stay picked.
 */
export interface DataTableSelection<T> {
  selected: ReadonlySet<string>
  onChange: (next: Set<string>) => void
  /** Accessible name for a row's checkbox, e.g. the contact's name. */
  rowLabel?: (row: T) => string
  /** Draws attention to the checkboxes, e.g. while a "tick rows first" hint shows. */
  highlight?: boolean
}

export interface DataTablePagination {
  offset: number
  pageSize: number
  total: number
  onOffsetChange: (offset: number) => void
  /** Noun for the footer count, e.g. "contact". Defaults to "row". */
  noun?: string
}

interface DataTableProps<T> {
  columns: Column<T>[]
  rows: T[]
  /** Stable row key. */
  getRowKey: (row: T) => string
  isLoading?: boolean
  /** Rendered in place of the table body when not loading and rows is empty. */
  empty?: ReactNode
  /**
   * A load failure. Takes precedence over `empty` — "we couldn't fetch this"
   * and "there is nothing here" are different messages and must not be
   * confused for each other.
   */
  error?: ReactNode
  onRowClick?: (row: T) => void
  /** Skeleton row count while loading. */
  skeletonRows?: number
  /** Filters/search, rendered above the table inside the same container. */
  toolbar?: ReactNode
  /** Adds a pager below the table. Omit for un-paged lists. */
  pagination?: DataTablePagination
  /** Column key to sort by initially. */
  defaultSortKey?: string
  defaultSortDirection?: SortDirection
  /**
   * Set when the rows are already ordered by the server and client-side
   * sorting would only reorder the current page.
   */
  disableSorting?: boolean
  /**
   * Phone layout. `cards` (default) gives each row its own card with labelled
   * fields — right for records read one at a time (invoices, campaigns).
   * `list` is a dense, divided list, one line of chips per row and no field
   * labels — right for long lists of people scanned in bulk (contacts), where
   * a card each made every screen hold three of them.
   */
  mobileLayout?: "cards" | "list"
  /** Use the `list` layout from tablet up too, instead of a table. */
  listEverywhere?: boolean
  /** Leading visual for a `list` row, e.g. an initials avatar. */
  mobileLeading?: (row: T) => ReactNode
  /** Lazy loading for the `list` layout on a phone; see DataTableMobileInfinite. */
  mobileInfinite?: DataTableMobileInfinite<T>
  /** Adds a checkbox to each row and a select-this-page box to the header. */
  selection?: DataTableSelection<T>
  className?: string
}

type SortDirection = "asc" | "desc"

const alignClass = {
  left: "text-left",
  right: "text-right",
  center: "text-center",
} as const

const justifyClass = {
  left: "justify-start",
  right: "justify-end",
  center: "justify-center",
} as const

function compare(a: unknown, b: unknown): number {
  // Empty values sort last in both directions — an unset field is not a
  // meaningful "smallest" value, it's an absence.
  const aEmpty = a === null || a === undefined || a === ""
  const bEmpty = b === null || b === undefined || b === ""
  if (aEmpty && bEmpty) return 0
  if (aEmpty) return 1
  if (bEmpty) return -1

  if (typeof a === "number" && typeof b === "number") return a - b
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" })
}

/**
 * The shared list surface. Every table in the product goes through this so
 * sorting, loading, empty states, pagination and the mobile card layout behave
 * the same everywhere — and so a change to any of them is made once.
 */
export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  isLoading = false,
  empty,
  error,
  onRowClick,
  skeletonRows = 5,
  toolbar,
  pagination,
  defaultSortKey,
  defaultSortDirection = "asc",
  disableSorting,
  mobileLayout = "cards",
  listEverywhere = false,
  mobileLeading,
  mobileInfinite,
  selection,
  className,
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | undefined>(defaultSortKey)
  const [sortDirection, setSortDirection] = useState<SortDirection>(defaultSortDirection)

  const sortColumn = disableSorting ? undefined : columns.find((c) => c.key === sortKey && c.sortValue)

  /**
   * A clickable row has to be reachable without a mouse.
   *
   * Rows and cards were plain `onClick` containers: no tab stop, no key
   * handler, nothing announced as interactive. On contacts that meant the only
   * way to open a contact was to point at it, which is WCAG 2.1.1 Keyboard at
   * Level A.
   *
   * The `e.target !== e.currentTarget` guard matters: action buttons live
   * inside the row, and without it Enter on a Delete button would both press
   * the button and navigate. Space is honoured on cards but not on table rows,
   * where it belongs to page scrolling.
   */
  const rowInteraction = (row: T, allowSpace: boolean) =>
    onRowClick
      ? {
          tabIndex: 0,
          onClick: () => onRowClick(row),
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.target !== e.currentTarget) return
            if (e.key === "Enter" || (allowSpace && e.key === " ")) {
              e.preventDefault()
              onRowClick(row)
            }
          },
        }
      : {}

  const sortedRows = useMemo(() => {
    if (!sortColumn?.sortValue) return rows
    const get = sortColumn.sortValue
    const factor = sortDirection === "asc" ? 1 : -1
    // Sort a copy: the caller's array is state somewhere.
    return [...rows].sort((a, b) => {
      const result = compare(get(a), get(b))
      // Empty-last must survive the direction flip, so only real comparisons
      // get inverted.
      if (result === 0) return 0
      const aEmpty = get(a) === null || get(a) === undefined || get(a) === ""
      const bEmpty = get(b) === null || get(b) === undefined || get(b) === ""
      if (aEmpty || bEmpty) return result
      return result * factor
    })
  }, [rows, sortColumn, sortDirection])

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDirection((d) => (d === "asc" ? "desc" : "asc"))
      return
    }
    setSortKey(key)
    setSortDirection("asc")
  }

  const showError = !isLoading && !!error
  const showEmpty = !isLoading && !showError && rows.length === 0
  /** Both states replace the rows, and both suppress the pager. */
  const showPlaceholder = showError || showEmpty
  const placeholder = showError ? error : empty

  const titleColumn = columns.find((c) => c.card === "title") ?? columns[0]
  const metaColumns = columns.filter((c) => c.card === "meta")
  const actionColumns = columns.filter((c) => c.card === "actions")
  const bodyColumns = columns.filter(
    (c) => c !== titleColumn && !["meta", "actions", "hidden", "title"].includes(c.card ?? ""),
  )

  // The header box covers the rows on screen, not the whole result set:
  // "select all 12,000" is a filter-and-bulk action, not a checkbox.
  const pageKeys = rows.map(getRowKey)
  const pageSelected = selection ? pageKeys.filter((k) => selection.selected.has(k)).length : 0
  const headerChecked: boolean | "indeterminate" =
    pageSelected === 0 ? false : pageSelected === pageKeys.length ? true : "indeterminate"
  const togglePage = () => {
    if (!selection) return
    const next = new Set(selection.selected)
    if (headerChecked === true) pageKeys.forEach((k) => next.delete(k))
    else pageKeys.forEach((k) => next.add(k))
    selection.onChange(next)
  }
  const toggleRow = (row: T) => {
    if (!selection) return
    const key = getRowKey(row)
    const next = new Set(selection.selected)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    selection.onChange(next)
  }
  // A checkbox inside a clickable row must not also open the row.
  const rowCheckbox = (row: T) =>
    selection ? (
      <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} className="inline-flex">
        <Checkbox
          checked={selection.selected.has(getRowKey(row))}
          onCheckedChange={() => toggleRow(row)}
          aria-label={`Select ${selection.rowLabel?.(row) ?? "row"}`}
          className={cn(selection.highlight && "animate-pulse ring-2 ring-primary ring-offset-2 ring-offset-background")}
        />
      </span>
    ) : null
  const extraColumns = selection ? 1 : 0

  const list = (listRows: T[], visibility: string, infinite?: DataTableMobileInfinite<T>) => (
        <div className={cn("divide-y divide-border-subtle border-y border-border-subtle", visibility)}>
          {/* A phone gathers pages as it scrolls, so "this page" only means something with a pager. */}
          {selection && !infinite && !showPlaceholder && !isLoading && (
            <label className="flex h-11 w-fit cursor-pointer items-center gap-4 pr-2 text-sm text-foreground-secondary md:pl-2">
              <Checkbox checked={headerChecked} onCheckedChange={togglePage} aria-label="Select every row on this page" />
              {pageSelected > 0 ? `${pageSelected} picked on this page` : "Pick everyone on this page"}
            </label>
          )}
          {isLoading && (infinite?.rows.length ?? 0) === 0 ? (
            Array.from({ length: Math.min(skeletonRows, 6) }).map((_, i) => (
              <div key={`list-skeleton-${i}`} className="flex items-center gap-3 py-4">
                <Skeleton className="h-9 w-9 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-1/2" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
            ))
          ) : showPlaceholder && (infinite?.rows.length ?? 0) === 0 ? (
            placeholder
          ) : (
            // Server order when lazy loading: a client sort would reshuffle
            // rows already scrolled past every time a page arrived.
            listRows.map((row, i) => (
              <div
                key={getRowKey(row)}
                {...rowInteraction(row, true)}
                role={onRowClick ? "button" : undefined}
                style={{ "--signal-index": Math.min(i, 7) } as React.CSSProperties}
                className={cn(
                  "signal-fade flex items-center gap-3 py-3 md:gap-4 md:px-2 md:py-3.5",
                  "transition-colors duration-fast ease-out-soft hover:bg-surface-2 active:bg-surface-2",
                  onRowClick && "focus-ring cursor-pointer",
                )}
              >
                {selection && <div className="shrink-0">{rowCheckbox(row)}</div>}
                {mobileLeading && <div className="shrink-0">{mobileLeading(row)}</div>}
                <div className="min-w-0 flex-1 md:flex md:items-center md:gap-6">
                  <div className="min-w-0 md:w-72 md:shrink-0">
                  <div className="truncate text-base font-medium leading-snug">{titleColumn?.cell(row)}</div>
                  {metaColumns.length > 0 && (
                    <div className="mt-0.5 flex min-w-0 items-center gap-x-2 truncate text-xs text-muted-foreground">
                      {metaColumns.map((col) => (
                        <span key={col.key} className="truncate">{(col.cardCell ?? col.cell)(row)}</span>
                      ))}
                    </div>
                  )}
                  </div>
                  {(() => {
                    // Chips only for columns with something to say on this row,
                    // so a row with none doesn't carry an empty line.
                    const chips = bodyColumns
                      .map((col) => ({ key: col.key, node: (col.cardCell ?? col.cell)(row) }))
                      .filter((chip) => chip.node !== null && chip.node !== undefined && chip.node !== false)
                    return chips.length > 0 ? (
                      <div className="mt-1 flex flex-wrap items-center gap-1 md:mt-0 md:gap-2">
                        {chips.map((chip) => (
                          <span key={chip.key} className="inline-flex min-w-0">{chip.node}</span>
                        ))}
                      </div>
                    ) : null
                  })()}
                </div>
                {actionColumns.length > 0 && (
                  <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                    {actionColumns.map((col) => (
                      <span key={col.key}>{col.cell(row)}</span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
          {infinite?.hasMore && infinite.rows.length > 0 && (
            <LoadMoreSentinel onVisible={infinite.onLoadMore} loading={infinite.loadingMore} />
          )}
        </div>
  )

  const pageStart = pagination ? (pagination.total === 0 ? 0 : pagination.offset + 1) : 0
  const pageEnd = pagination ? Math.min(pagination.offset + pagination.pageSize, pagination.total) : 0

  return (
    <div className={cn("space-y-3", className)}>
      {toolbar}

      {/* ---------- Table: md and up ---------- */}
      {!listEverywhere && (
      <div className="hidden md:block responsive-table-container">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {selection && (
                <TableHead className="w-10">
                  <Checkbox
                    checked={headerChecked}
                    onCheckedChange={togglePage}
                    disabled={isLoading || rows.length === 0}
                    aria-label="Select every row on this page"
                  />
                </TableHead>
              )}
              {columns.map((col) => {
                const sortable = !disableSorting && !!col.sortValue
                const active = sortable && sortKey === col.key
                return (
                  <TableHead
                    key={col.key}
                    aria-sort={active ? (sortDirection === "asc" ? "ascending" : "descending") : undefined}
                    className={cn(alignClass[col.align ?? "left"], col.className)}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={cn(
                          "focus-ring -mx-1 inline-flex items-center gap-1 rounded-sm px-1 py-0.5",
                          "transition-colors duration-fast ease-out-soft hover:text-foreground",
                          justifyClass[col.align ?? "left"],
                          active && "text-foreground",
                        )}
                      >
                        {col.header}
                        {active ? (
                          sortDirection === "asc" ? (
                            <ArrowUp className="h-3 w-3" />
                          ) : (
                            <ArrowDown className="h-3 w-3" />
                          )
                        ) : (
                          <ChevronsUpDown className="h-3 w-3 opacity-40" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </TableHead>
                )
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: skeletonRows }).map((_, i) => (
                <TableRow key={`skeleton-${i}`} className="hover:bg-transparent">
                  {selection && <TableCell className="w-10" />}
                  {columns.map((col) => (
                    <TableCell key={col.key} className={col.className}>
                      <Skeleton className="h-4 w-full max-w-[8rem]" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : showPlaceholder ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columns.length + extraColumns} className="p-0">
                  {placeholder}
                </TableCell>
              </TableRow>
            ) : (
              sortedRows.map((row, i) => (
                <TableRow
                  key={getRowKey(row)}
                  {...rowInteraction(row, false)}
                  style={{ "--signal-index": Math.min(i, 7) } as React.CSSProperties}
                  data-state={selection?.selected.has(getRowKey(row)) ? "selected" : undefined}
                  className={cn("signal-fade", onRowClick && "focus-ring cursor-pointer")}
                >
                  {selection && <TableCell className="w-10">{rowCheckbox(row)}</TableCell>}
                  {columns.map((col) => (
                    <TableCell
                      key={col.key}
                      className={cn(alignClass[col.align ?? "left"], col.className)}
                    >
                      {col.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      )}

      {/* ---------- Cards: below md ----------
          Not a shrunken table. Each row becomes a card with a heading, a quiet
          meta line, labelled fields, and its actions pinned to the footer. */}
      {mobileLayout === "list" ? (
        <>
          {list(mobileInfinite?.rows ?? sortedRows, "md:hidden", mobileInfinite)}
          {listEverywhere && list(sortedRows, "max-md:hidden")}
        </>
      ) : (
        <div className="space-y-2.5 md:hidden">
          {isLoading ? (
            Array.from({ length: Math.min(skeletonRows, 4) }).map((_, i) => (
              <div key={`card-skeleton-${i}`} className="space-y-2.5 rounded-lg border border-border-subtle bg-card p-4">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-1/3" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            ))
          ) : showPlaceholder ? (
            <div className="rounded-lg border border-border-subtle bg-card">{placeholder}</div>
          ) : (
            sortedRows.map((row, i) => (
              <div
                key={getRowKey(row)}
                {...rowInteraction(row, true)}
                // A card is not a row, so it can carry the button role outright.
                role={onRowClick ? "button" : undefined}
                style={{ "--signal-index": Math.min(i, 7) } as React.CSSProperties}
                className={cn(
                  "signal-rise rounded-lg border border-border-subtle bg-card p-4 shadow-xs",
                  onRowClick && "focus-ring cursor-pointer",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  {selection && <div className="shrink-0 pt-0.5">{rowCheckbox(row)}</div>}
                  <div className="min-w-0 flex-1">
                    <div className="font-medium leading-snug">{titleColumn?.cell(row)}</div>
                    {metaColumns.length > 0 && (
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        {metaColumns.map((col) => (
                          <span key={col.key}>{(col.cardCell ?? col.cell)(row)}</span>
                        ))}
                      </div>
                    )}
                  </div>
                  {actionColumns.length > 0 && (
                    <div
                      className="shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {actionColumns.map((col) => (
                        <span key={col.key}>{col.cell(row)}</span>
                      ))}
                    </div>
                  )}
                </div>

                {bodyColumns.length > 0 && (
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-border-subtle/70 pt-3 text-sm">
                    {bodyColumns.map((col) => (
                      <div key={col.key} className="contents">
                        <dt className="text-xs uppercase tracking-label text-muted-foreground">
                          {col.cardLabel ?? col.header}
                        </dt>
                        <dd className="min-w-0 text-sm">{(col.cardCell ?? col.cell)(row)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ---------- Pager ---------- */}
      {pagination && !showPlaceholder && (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 pt-1",
            mobileInfinite && mobileLayout === "list" && "max-md:hidden",
          )}
        >
          <p className="text-xs text-muted-foreground">
            {pagination.total === 0 ? (
              "Nothing to show"
            ) : (
              <>
                <span className="font-mono tabular-nums">
                  {pageStart}–{pageEnd}
                </span>{" "}
                of{" "}
                <span className="font-mono tabular-nums">{pagination.total.toLocaleString()}</span>{" "}
                {pagination.noun ?? "row"}
                {pagination.total === 1 ? "" : "s"}
              </>
            )}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.offset === 0 || isLoading}
              onClick={() => pagination.onOffsetChange(Math.max(0, pagination.offset - pagination.pageSize))}
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={pageEnd >= pagination.total || isLoading}
              onClick={() => pagination.onOffsetChange(pagination.offset + pagination.pageSize)}
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

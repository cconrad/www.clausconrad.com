export interface FilterableBaseRow {
  search: string
  columns: string[][]
}

export interface ActiveBaseFilters {
  query: string
  columns: ReadonlyMap<number, string>
}

/** Pure predicate shared by browser behavior and Node tests. */
export function matchesBaseRow(row: FilterableBaseRow, filters: ActiveBaseFilters): boolean {
  const query = filters.query.trim().toLocaleLowerCase()
  if (query && !row.search.toLocaleLowerCase().includes(query)) return false
  for (const [column, selected] of filters.columns) {
    if (selected && !(row.columns[column] ?? []).includes(selected)) return false
  }
  return true
}

import { matchesBaseRow, type FilterableBaseRow } from "../lib/base-table-filter.ts"

class FilterableBaseTable extends HTMLElement {
  connectedCallback() {
    if (this.dataset.initialized === "true") return
    this.dataset.initialized = "true"

    const form = this.querySelector<HTMLFormElement>("[data-base-controls]")
    const search = this.querySelector<HTMLInputElement>("[data-base-search]")
    const selects = [...this.querySelectorAll<HTMLSelectElement>("[data-base-filter]")]
    const status = this.querySelector<HTMLElement>("[data-base-status]")
    const empty = this.querySelector<HTMLElement>("[data-base-empty]")
    const rowElements = [...this.querySelectorAll<HTMLTableRowElement>("[data-base-row]")]
    if (!form || !search || !status || !empty) return

    const rows: FilterableBaseRow[] = rowElements.map((row) => ({
      search: row.dataset.search ?? "",
      columns: [...row.cells].map((cell) => {
        try {
          const value = JSON.parse(cell.dataset.baseValues ?? "[]")
          return Array.isArray(value) ? value.map(String) : []
        } catch {
          return []
        }
      }),
    }))

    const apply = () => {
      const columns = new Map<number, string>()
      for (const select of selects) columns.set(Number(select.dataset.column), select.value)
      let visible = 0
      rows.forEach((row, index) => {
        const matches = matchesBaseRow(row, { query: search.value, columns })
        rowElements[index].hidden = !matches
        if (matches) visible++
      })
      status.textContent = `${visible} of ${rows.length} rows`
      empty.hidden = visible !== 0
    }

    form.addEventListener("input", apply)
    form.addEventListener("change", apply)
    form.addEventListener("reset", () => queueMicrotask(apply))
    apply()
  }
}

if (!customElements.get("filterable-base-table")) {
  customElements.define("filterable-base-table", FilterableBaseTable)
}

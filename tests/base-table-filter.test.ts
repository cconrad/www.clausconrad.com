import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { matchesBaseRow, type FilterableBaseRow } from "../src/lib/base-table-filter.ts"

const row: FilterableBaseRow = {
  search: "Ibo Player Pro Android Android TV Lifetime",
  columns: [["Ibo Player Pro"], ["Android", "Android TV"], ["X"], ["Lifetime"]],
}

describe("client Base filtering (§I, V13)", () => {
  it("matches case-insensitive search", () => {
    expect(matchesBaseRow(row, { query: "android tv", columns: new Map() })).toBe(true)
    expect(matchesBaseRow(row, { query: "windows", columns: new Map() })).toBe(false)
  })

  it("matches list tokens exactly and combines column filters with AND", () => {
    expect(
      matchesBaseRow(row, {
        query: "ibo",
        columns: new Map([
          [1, "Android"],
          [3, "Lifetime"],
        ]),
      }),
    ).toBe(true)
    expect(matchesBaseRow(row, { query: "", columns: new Map([[1, "Android T"]]) })).toBe(false)
    expect(matchesBaseRow(row, { query: "", columns: new Map([[3, "Free"]]) })).toBe(false)
  })

  it("ignores empty column selections", () => {
    expect(matchesBaseRow(row, { query: "", columns: new Map([[1, ""]]) })).toBe(true)
  })

  it("produces independent visible counts from independent filter state", () => {
    const other: FilterableBaseRow = {
      search: "VLC Windows Free",
      columns: [["VLC"], ["Windows"], ["X"], ["Free"]],
    }
    const rows = [row, other]
    const android = rows.filter((candidate) =>
      matchesBaseRow(candidate, { query: "", columns: new Map([[1, "Android"]]) }),
    )
    const free = rows.filter((candidate) =>
      matchesBaseRow(candidate, { query: "", columns: new Map([[3, "Free"]]) }),
    )
    const clear = rows.filter((candidate) =>
      matchesBaseRow(candidate, { query: "", columns: new Map() }),
    )
    expect(android).toHaveLength(1)
    expect(free).toHaveLength(1)
    expect(clear).toHaveLength(2)
  })
})

describe("responsive Base table wiring (§I, V11, V12, V13)", () => {
  it("loads the processed custom-element script and defines narrow card labels", () => {
    const head = readFileSync(new URL("../src/components/Head.astro", import.meta.url), "utf8")
    const css = readFileSync(new URL("../src/styles/custom.css", import.meta.url), "utf8")
    const script = readFileSync(new URL("../src/scripts/base-table.ts", import.meta.url), "utf8")
    expect(head).toContain('<script src="../scripts/base-table.ts"></script>')
    expect(script).toContain('customElements.define("filterable-base-table"')
    expect(script).toContain("rowElements[index].hidden = !matches")
    expect(script).toContain("queueMicrotask(apply)")
    expect(css).toContain("@container (max-width: 36rem)")
    expect(css).toContain("content: attr(data-label)")
    expect(css).toContain("filterable-base-table:defined .base-table__controls")
  })

  it("V16 preserves hidden filtered rows in mobile card layout", () => {
    const css = readFileSync(new URL("../src/styles/custom.css", import.meta.url), "utf8")
    expect(css).toMatch(/\.base-table tr\[hidden\]\s*{\s*display:\s*none;/)
  })
})

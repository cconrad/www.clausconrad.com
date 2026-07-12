import { describe, expect, it } from "vitest"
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
})

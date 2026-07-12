import { describe, expect, it, vi } from "vitest"
import {
  basePathFor,
  evaluateBase,
  evaluateFilter,
  hasPublishedBase,
  loadBaseForDoc,
  parseBase,
} from "./base.ts"
import type { SourceDoc } from "./types.ts"

function source(stem: string, data: Record<string, unknown> = {}, body = ""): SourceDoc {
  return {
    absPath: `/vault/folder/${stem}.md`,
    repoRelPath: `folder/${stem}.md`,
    root: "notes",
    siteRelDir: "",
    stem,
    data,
    body,
  }
}

const currentBase = `
filters:
  and:
    - file.hasLink("IPTV players")
formulas:
  M3U: if(note["Source support"].contains("M3U"), "X", "-")
  XC: if(note["Source support"].contains("Xtream"), "X", "-")
properties:
  file.name:
    displayName: Player
  formula.M3U:
    displayName: M3U
views:
  - type: table
    name: Table
    order:
      - file.name
      - Device support
      - formula.M3U
      - formula.XC
      - Pricing
    sort: []
`

describe("published Base gate and discovery (§I, V1, V2)", () => {
  it("requires both strict boolean flags before touching the sibling Base", () => {
    const read = vi.fn(() => currentBase)
    const exists = vi.fn(() => true)
    for (const data of [{}, { published: true }, { published: true, base: "true" }]) {
      const doc = source("IPTV players", data)
      expect(hasPublishedBase(doc)).toBe(false)
      expect(loadBaseForDoc(doc, { read, exists })).toBeNull()
    }
    expect(read).not.toHaveBeenCalled()
    expect(exists).not.toHaveBeenCalled()
  })

  it("uses the exact same-directory stem and names a missing file", () => {
    const doc = source("IPTV players", { published: true, base: true })
    expect(basePathFor(doc)).toBe("/vault/folder/IPTV players.base")
    expect(() => loadBaseForDoc(doc, { exists: () => false, read: () => "" })).toThrow(
      /IPTV players\.base.*folder\/IPTV players\.md.*missing/,
    )
  })
})

describe("Base v1 parsing (§I, V2, V4)", () => {
  it("parses the supported filter/formula/property/table shape", () => {
    const base = parseBase(currentBase, "/vault/IPTV players.base")
    expect(base.view.order).toEqual([
      "file.name",
      "Device support",
      "formula.M3U",
      "formula.XC",
      "Pricing",
    ])
    expect(base.properties["file.name"].displayName).toBe("Player")
    expect(base.formulas.M3U).toContain("Source support")
  })

  it.each([
    ["invalid YAML", "views: ["],
    ["no table", "views: [{type: cards}]"],
    ["unknown root", `${currentBase}\nsummaries: {}`],
    ["non-empty sort", currentBase.replace("sort: []", "sort: [file.name]")],
    ["unsupported formula", currentBase.replace('if(note["Source support"].contains("M3U"), "X", "-")', "now()")],
  ])("rejects %s with the Base path", (_label, raw) => {
    expect(() => parseBase(raw, "/vault/bad.base")).toThrow(/Obsidian Base "\/vault\/bad\.base"/)
  })
})

describe("Base v1 evaluation (§I, V5, V6, V9)", () => {
  it("finds frontmatter and body wikilinks with recursive boolean filters", () => {
    const frontmatterLink = source("A", { in: ["[[IPTV players]]"] })
    const bodyLink = source("B", {}, "See [[IPTV players|players]]")
    const other = source("C", {}, "See [[Elsewhere]]")
    const linked = 'file.hasLink("IPTV players")'
    expect(evaluateFilter({ and: [linked] }, frontmatterLink)).toBe(true)
    expect(evaluateFilter({ or: [linked] }, bodyLink)).toBe(true)
    expect(evaluateFilter({ not: [linked] }, other)).toBe(true)
  })

  it("evaluates contains formulas and sorts filename then path deterministically", () => {
    const base = parseBase(currentBase, "/vault/IPTV players.base")
    const rows = evaluateBase(base, [
      source("zeta", { in: ["[[IPTV players]]"], "Source support": ["M3U"] }),
      source("Alpha", { in: ["[[IPTV players]]"], "Source support": ["Xtream"] }),
      source("ignored", { in: ["[[Other]]"], "Source support": ["M3U"] }),
    ])
    expect(rows.map((row) => row.source.stem)).toEqual(["Alpha", "zeta"])
    expect(rows[0].formulas).toEqual({ M3U: "-", XC: "X" })
    expect(rows[1].formulas).toEqual({ M3U: "X", XC: "-" })
  })
})

import { describe, expect, it, vi } from "vitest"
import {
  basePathFor,
  evaluateBase,
  evaluateFilter,
  hasPublishedBase,
  loadBaseForDoc,
  parseBase,
  renderBaseTable,
} from "./base.ts"
import type { ResolvedDoc, SourceDoc } from "./types.ts"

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
  MAG: if(note["Source support"].contains("Stalker"), "X", "-")
properties:
  file.name:
    displayName: Player
  formula.M3U:
    displayName: M3U
  formula.XC:
    displayName: XC
  formula.MAG:
    displayName: MAG
views:
  - type: table
    name: Table
    order:
      - file.name
      - Device support
      - formula.M3U
      - formula.XC
      - formula.MAG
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
      "formula.MAG",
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
    ["active view option", currentBase.replace("sort: []", "sort: []\n    limit: 10")],
    [
      "property option",
      currentBase.replace("displayName: Player", "displayName: Player\n    icon: user"),
    ],
    [
      "unsupported formula",
      currentBase.replace('if(note["Source support"].contains("M3U"), "X", "-")', "now()"),
    ],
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
    expect(rows[0].formulas).toEqual({ M3U: "-", XC: "X", MAG: "-" })
    expect(rows[1].formulas).toEqual({ M3U: "X", XC: "-", MAG: "-" })
  })

  it("combines global and view filters with AND", () => {
    const raw = currentBase.replace(
      "    sort: []",
      '    sort: []\n    filters:\n      and:\n        - file.hasLink("Approved")',
    )
    const base = parseBase(raw, "/vault/IPTV players.base")
    const both = source("Both", { in: ["[[IPTV players]]", "[[Approved]]"] })
    const globalOnly = source("Global", { in: ["[[IPTV players]]"] })
    expect(evaluateBase(base, [globalOnly, both]).map((row) => row.source.stem)).toEqual(["Both"])
  })

  it("uses string contains and repo path as duplicate-name tie-breaker", () => {
    const base = parseBase(currentBase, "/vault/IPTV players.base")
    const z = source("Same", { in: ["[[IPTV players]]"], "Source support": "M3U and Xtream" })
    z.repoRelPath = "z/Same.md"
    const a = source("Same", { in: ["[[IPTV players]]"], "Source support": "M3U" })
    a.repoRelPath = "a/Same.md"
    const rows = evaluateBase(base, [z, a])
    expect(rows.map((row) => row.source.repoRelPath)).toEqual(["a/Same.md", "z/Same.md"])
    expect(rows[1].formulas.M3U).toBe("X")
    expect(rows[1].formulas.XC).toBe("X")
  })

  it("evaluates the current IPTV table shape for all 28 player rows", () => {
    const players = [
      "Best Player",
      "Client for IPTV",
      "Ibo Player Pro",
      "iMPlayer",
      "IPTV Smarter Player",
      "IPTV Smarters Pro",
      "IPTVnator",
      "M3U IPTV",
      "Megacubo",
      "MYTVOnline",
      "MYTVOnline+",
      "OTT Navigator IPTV",
      "RoomIPTV",
      "SFVIP-Player",
      "Shamel 4K",
      "Shamel.tv",
      "SimpleTV 2022",
      "Smarters Pro",
      "Sparkle TV",
      "Televizo",
      "TiviMate",
      "TvMate IPTV Player",
      "VLC",
      "Warm IPTV Pro",
      "XCIPTV PLAYER",
      "XTREME IPTV PLAYER by My-1",
      "yuki-iptv",
      "Zoom Player IPTV",
    ]
    const base = parseBase(currentBase, "/vault/IPTV players.base")
    const rows = evaluateBase(
      base,
      players.map((name) =>
        source(name, {
          in: ["[[IPTV players]]"],
          "Device support": ["Example OS"],
          "Source support": ["M3U"],
          Pricing: ["Free"],
        }),
      ),
    )
    expect(rows).toHaveLength(28)
    expect(base.view.order).toEqual([
      "file.name",
      "Device support",
      "formula.M3U",
      "formula.XC",
      "formula.MAG",
      "Pricing",
    ])
  })
})

describe("Base HTML rendering (§I, V3, V7, V8, V10, V14)", () => {
  it("renders ordered escaped columns, filters, semantic headers, and no private fields", () => {
    const base = parseBase(currentBase, "/vault/IPTV players.base")
    const privatePlayer = source("Private <Player>", {
      in: ["[[IPTV players]]"],
      "Device support": ["Android", '<script>alert("x")</script>'],
      "Source support": ["M3U"],
      Pricing: ["Free"],
      secret: "do not publish",
    })
    const rows = evaluateBase(base, [privatePlayer])
    const html = renderBaseTable(base, rows)

    expect(html).toContain('<div class="base-table"><filterable-base-table>')
    expect(html).toContain("<table>")
    expect(html).toContain('<th scope="col">Player</th>')
    expect(html).toContain('data-label="Device support"')
    expect(html).toContain("Private &lt;Player&gt;")
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;")
    expect(html).not.toContain("secret")
    expect(html).not.toContain("do not publish")
    expect(html).not.toContain("<script>alert")
    expect(html).not.toContain('<a href="/notes/private-player"')
  })

  it("links file.name only when the candidate has a published URL", () => {
    const base = parseBase(currentBase, "/vault/IPTV players.base")
    const candidate = source("Published Player", {
      in: ["[[IPTV players]]"],
      "Source support": [],
    })
    const rows = evaluateBase(base, [candidate])
    const html = renderBaseTable(
      base,
      rows,
      new Map([[candidate.repoRelPath, "/notes/published-player"]]),
    )
    expect(html).toContain('<a href="/notes/published-player">Published Player</a>')
  })

  it("appends exactly one table after the original body", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs")
    const { tmpdir } = await import("node:os")
    const { join } = await import("node:path")
    const dir = mkdtempSync(join(tmpdir(), "base-render-"))
    const note = source(
      "IPTV players",
      { published: true, base: true },
      "Original body",
    ) as ResolvedDoc
    note.absPath = join(dir, "IPTV players.md")
    note.repoRelPath = "IPTV players.md"
    note.slug = "iptv-players"
    note.url = "/notes/iptv-players"
    note.kind = "note"
    note.hadSlug = false
    writeFileSync(join(dir, "IPTV players.base"), currentBase)
    const candidate = source("Player", { in: ["[[IPTV players]]"], "Source support": [] })

    const { appendBaseTable } = await import("./base.ts")
    const result = appendBaseTable(note, [candidate], [note])
    expect(
      result.body.startsWith('Original body\n\n<div class="base-table"><filterable-base-table>'),
    ).toBe(true)
    expect(result.body.match(/<filterable-base-table/g)).toHaveLength(1)
  })
})

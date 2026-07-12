import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import yaml from "js-yaml"
import type { ResolvedDoc, SourceDoc } from "./types.ts"

export type BaseCellValue = string | number | boolean | null | BaseCellValue[]

export type BaseFilter =
  | string
  | { and: BaseFilter[] }
  | { or: BaseFilter[] }
  | { not: BaseFilter[] }

export interface BaseTableView {
  type: "table"
  name: string
  order: string[]
  sort: []
  filters?: BaseFilter
}

export interface ParsedBase {
  path: string
  filters?: BaseFilter
  formulas: Record<string, string>
  properties: Record<string, { displayName?: string }>
  view: BaseTableView
}

export interface EvaluatedBaseRow {
  source: SourceDoc
  formulas: Record<string, BaseCellValue>
}

type PlainObject = Record<string, unknown>

const ROOT_KEYS = new Set(["filters", "formulas", "properties", "views"])
const TABLE_KEYS = new Set(["type", "name", "order", "sort", "filters"])
const PROPERTY_KEYS = new Set(["displayName"])

function isObject(value: unknown): value is PlainObject {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function fail(path: string, cause: string): never {
  throw new Error(`Obsidian Base "${path}": ${cause}`)
}

function rejectUnknownKeys(path: string, value: PlainObject, allowed: Set<string>, label: string) {
  const unknown = Object.keys(value).filter((key) => !allowed.has(key))
  if (unknown.length) fail(path, `unsupported ${label} key(s): ${unknown.join(", ")}`)
}

function quotedText(pattern: RegExp, expression: string): RegExpMatchArray | null {
  return expression.trim().match(pattern)
}

const hasLinkPattern = /^file\.hasLink\((?:"([^"]+)"|'([^']+)')\)$/
const formulaPattern =
  /^if\(note\[(?:"([^"]+)"|'([^']+)')\]\.contains\((?:"([^"]*)"|'([^']*)')\),\s*(?:"([^"]*)"|'([^']*)'),\s*(?:"([^"]*)"|'([^']*)')\)$/

function validateFilter(path: string, filter: unknown, label = "filter"): BaseFilter {
  if (typeof filter === "string") {
    if (!quotedText(hasLinkPattern, filter)) fail(path, `unsupported ${label}: ${filter}`)
    return filter
  }
  if (!isObject(filter)) fail(path, `${label} must be string or and/or/not object`)
  const keys = Object.keys(filter)
  if (keys.length !== 1 || !["and", "or", "not"].includes(keys[0])) {
    fail(path, `${label} must contain exactly one of and/or/not`)
  }
  const op = keys[0] as "and" | "or" | "not"
  const children = filter[op]
  if (!Array.isArray(children) || children.length === 0) {
    fail(path, `${label}.${op} must be a non-empty list`)
  }
  return {
    [op]: children.map((child, i) => validateFilter(path, child, `${label}.${op}[${i}]`)),
  } as { and: BaseFilter[] } | { or: BaseFilter[] } | { not: BaseFilter[] }
}

interface FormulaParts {
  property: string
  needle: string
  whenTrue: string
  whenFalse: string
}

function parseFormula(path: string, name: string, expression: string): FormulaParts {
  const match = quotedText(formulaPattern, expression)
  if (!match) fail(path, `unsupported formula "${name}": ${expression}`)
  return {
    property: match[1] ?? match[2],
    needle: match[3] ?? match[4],
    whenTrue: match[5] ?? match[6],
    whenFalse: match[7] ?? match[8],
  }
}

function parseProperties(path: string, value: unknown): ParsedBase["properties"] {
  if (value === undefined) return {}
  if (!isObject(value)) fail(path, "properties must be an object")
  const properties: ParsedBase["properties"] = {}
  for (const [name, config] of Object.entries(value)) {
    if (!isObject(config)) fail(path, `property "${name}" config must be an object`)
    rejectUnknownKeys(path, config, PROPERTY_KEYS, `property "${name}"`)
    if (config.displayName !== undefined && typeof config.displayName !== "string") {
      fail(path, `property "${name}" displayName must be a string`)
    }
    properties[name] = config.displayName === undefined ? {} : { displayName: config.displayName }
  }
  return properties
}

function parseFormulas(path: string, value: unknown): ParsedBase["formulas"] {
  if (value === undefined) return {}
  if (!isObject(value)) fail(path, "formulas must be an object")
  const formulas: Record<string, string> = {}
  for (const [name, expression] of Object.entries(value)) {
    if (typeof expression !== "string") fail(path, `formula "${name}" must be a string`)
    parseFormula(path, name, expression)
    formulas[name] = expression
  }
  return formulas
}

function parseTableView(path: string, value: unknown): BaseTableView {
  if (!isObject(value) || value.type !== "table") fail(path, "table view must be an object")
  rejectUnknownKeys(path, value, TABLE_KEYS, "table view")
  if (value.name !== undefined && typeof value.name !== "string") {
    fail(path, "table view name must be a string")
  }
  if (
    !Array.isArray(value.order) ||
    !value.order.length ||
    !value.order.every((x) => typeof x === "string")
  ) {
    fail(path, "table view order must be a non-empty string list")
  }
  if (value.sort !== undefined && (!Array.isArray(value.sort) || value.sort.length !== 0)) {
    fail(path, "only an empty table view sort is supported")
  }
  return {
    type: "table",
    name: value.name ?? "Table",
    order: value.order,
    sort: [],
    ...(value.filters === undefined
      ? {}
      : { filters: validateFilter(path, value.filters, "view filter") }),
  }
}

export function parseBase(raw: string, path = "<base>"): ParsedBase {
  let loaded: unknown
  try {
    loaded = yaml.load(raw)
  } catch (error) {
    fail(path, `invalid YAML: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!isObject(loaded)) fail(path, "root must be an object")
  rejectUnknownKeys(path, loaded, ROOT_KEYS, "root")
  if (!Array.isArray(loaded.views)) fail(path, "views must be a list")
  const table = loaded.views.find((view) => isObject(view) && view.type === "table")
  if (!table) fail(path, "no table view found")

  return {
    path,
    ...(loaded.filters === undefined ? {} : { filters: validateFilter(path, loaded.filters) }),
    formulas: parseFormulas(path, loaded.formulas),
    properties: parseProperties(path, loaded.properties),
    view: parseTableView(path, table),
  }
}

export function basePathFor(doc: SourceDoc): string {
  return join(dirname(doc.absPath), `${doc.stem}.base`)
}

export function hasPublishedBase(doc: SourceDoc): boolean {
  return doc.data.published === true && doc.data.base === true
}

export function loadBaseForDoc(
  doc: SourceDoc,
  io: { exists(path: string): boolean; read(path: string): string } = {
    exists: existsSync,
    read: (path) => readFileSync(path, "utf8"),
  },
): ParsedBase | null {
  if (!hasPublishedBase(doc)) return null
  const path = basePathFor(doc)
  if (!io.exists(path)) fail(path, `required by "${doc.repoRelPath}" but file is missing`)
  return parseBase(io.read(path), path)
}

function collectWikilinks(value: unknown, out: Set<string>): void {
  if (typeof value === "string") {
    for (const match of value.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g)) {
      out.add(match[1].replace(/\\/g, "/").replace(/\.md$/i, "").toLocaleLowerCase())
    }
  } else if (Array.isArray(value)) {
    for (const item of value) collectWikilinks(item, out)
  } else if (isObject(value)) {
    for (const item of Object.values(value)) collectWikilinks(item, out)
  }
}

function candidateLinks(candidate: SourceDoc): Set<string> {
  const links = new Set<string>()
  collectWikilinks(candidate.data, links)
  collectWikilinks(candidate.body, links)
  return links
}

export function evaluateFilter(filter: BaseFilter, candidate: SourceDoc): boolean {
  if (typeof filter === "string") {
    const match = quotedText(hasLinkPattern, filter)
    if (!match) return false
    const target = (match[1] ?? match[2])
      .replace(/\\/g, "/")
      .replace(/\.md$/i, "")
      .toLocaleLowerCase()
    return candidateLinks(candidate).has(target)
  }
  if ("and" in filter) return filter.and.every((child) => evaluateFilter(child, candidate))
  if ("or" in filter) return filter.or.some((child) => evaluateFilter(child, candidate))
  return !filter.not.every((child) => evaluateFilter(child, candidate))
}

function contains(value: unknown, needle: string): boolean {
  if (Array.isArray(value)) return value.some((item) => String(item) === needle)
  return typeof value === "string" && value.includes(needle)
}

export function evaluateFormula(
  base: ParsedBase,
  name: string,
  candidate: SourceDoc,
): BaseCellValue {
  const expression = base.formulas[name]
  if (expression === undefined) fail(base.path, `unknown formula "${name}"`)
  const parts = parseFormula(base.path, name, expression)
  return contains(candidate.data[parts.property], parts.needle) ? parts.whenTrue : parts.whenFalse
}

export function evaluateBase(base: ParsedBase, candidates: SourceDoc[]): EvaluatedBaseRow[] {
  return candidates
    .filter((candidate) => !base.filters || evaluateFilter(base.filters, candidate))
    .filter((candidate) => !base.view.filters || evaluateFilter(base.view.filters, candidate))
    .map((source) => ({
      source,
      formulas: Object.fromEntries(
        Object.keys(base.formulas).map((name) => [name, evaluateFormula(base, name, source)]),
      ),
    }))
    .sort(
      (a, b) =>
        a.source.stem.localeCompare(b.source.stem, undefined, { sensitivity: "base" }) ||
        a.source.repoRelPath.localeCompare(b.source.repoRelPath, undefined, {
          sensitivity: "base",
        }),
    )
}

function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

function normalizeCellValue(base: ParsedBase, column: string, value: unknown): BaseCellValue {
  if (value === undefined || value === null) return null
  if (["string", "number", "boolean"].includes(typeof value)) {
    return value as string | number | boolean
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeCellValue(base, column, item))
  }
  fail(base.path, `column "${column}" produced unsupported object value`)
}

function cellValue(base: ParsedBase, row: EvaluatedBaseRow, column: string): BaseCellValue {
  if (column === "file.name") return row.source.stem
  if (column.startsWith("formula.")) {
    const name = column.slice("formula.".length)
    if (!(name in base.formulas))
      fail(base.path, `table order references unknown formula "${name}"`)
    return normalizeCellValue(base, column, row.formulas[name])
  }
  const property = column.startsWith("note.") ? column.slice("note.".length) : column
  return normalizeCellValue(base, column, row.source.data[property])
}

function cellTokens(value: BaseCellValue): string[] {
  if (value === null) return []
  if (Array.isArray(value)) return value.flatMap(cellTokens)
  return [String(value)]
}

function renderValue(value: BaseCellValue): string {
  const tokens = cellTokens(value)
  if (!tokens.length) return '<span class="base-table__empty-value">—</span>'
  if (Array.isArray(value)) {
    return `<span class="base-table__chips">${tokens
      .map((token) => `<span class="base-table__chip">${escapeHtml(token)}</span>`)
      .join("")}</span>`
  }
  return escapeHtml(tokens[0])
}

function columnLabel(base: ParsedBase, column: string): string {
  return (
    base.properties[column]?.displayName ??
    (column === "file.name" ? "File" : column.replace(/^formula\./, "").replace(/^note\./, ""))
  )
}

function renderFilter(label: string, column: number, values: string[]): string {
  const options = [...new Set(values)]
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
    .map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`)
    .join("")
  return `<label class="base-table__filter"><span>${escapeHtml(label)}</span><select data-base-filter data-column="${column}"><option value="">All</option>${options}</select></label>`
}

export function renderBaseTable(
  base: ParsedBase,
  rows: EvaluatedBaseRow[],
  publishedUrls: ReadonlyMap<string, string> = new Map(),
): string {
  const columns = base.view.order.map((key) => ({ key, label: columnLabel(base, key) }))
  const values = rows.map((row) => columns.map((column) => cellValue(base, row, column.key)))
  const filters = columns
    .map((column, index) => ({ column, index }))
    .filter(({ column }) => column.key !== "file.name")
    .map(({ column, index }) =>
      renderFilter(
        column.label,
        index,
        values.flatMap((row) => cellTokens(row[index])),
      ),
    )
    .join("")

  const body = rows
    .map((row, rowIndex) => {
      const cells = columns
        .map((column, columnIndex) => {
          const value = values[rowIndex][columnIndex]
          const tokens = cellTokens(value)
          let content = renderValue(value)
          const publicUrl =
            column.key === "file.name" ? publishedUrls.get(row.source.repoRelPath) : undefined
          if (publicUrl) content = `<a href="${escapeHtml(publicUrl)}">${content}</a>`
          return `<td data-label="${escapeHtml(column.label)}" data-base-values="${escapeHtml(
            JSON.stringify(tokens),
          )}">${content}</td>`
        })
        .join("")
      const search = values[rowIndex].flatMap(cellTokens).join(" ").toLocaleLowerCase()
      return `<tr data-base-row data-search="${escapeHtml(search)}">${cells}</tr>`
    })
    .join("")

  return [
    '<div class="base-table">',
    "<filterable-base-table>",
    '<form class="base-table__controls" data-base-controls aria-label="Table filters">',
    '<label class="base-table__search"><span>Search</span><input type="search" data-base-search autocomplete="off"></label>',
    filters,
    '<button type="reset" data-base-clear>Clear filters</button>',
    "</form>",
    `<p class="base-table__status" data-base-status aria-live="polite">${rows.length} of ${rows.length} rows</p>`,
    '<div class="base-table__scroll">',
    "<table>",
    `<caption>${escapeHtml(base.view.name)}</caption>`,
    `<thead><tr>${columns.map((column) => `<th scope="col">${escapeHtml(column.label)}</th>`).join("")}</tr></thead>`,
    `<tbody>${body}</tbody>`,
    "</table>",
    "</div>",
    '<p class="base-table__no-results" data-base-empty hidden>No matching rows.</p>',
    "</filterable-base-table>",
    "</div>",
  ].join("")
}

export function appendBaseTable(
  doc: ResolvedDoc,
  candidates: SourceDoc[],
  publishedDocs: ResolvedDoc[],
): ResolvedDoc {
  const base = loadBaseForDoc(doc)
  if (!base) return doc
  const rows = evaluateBase(base, candidates)
  const publishedUrls = new Map(
    publishedDocs.map((published) => [published.repoRelPath, published.url]),
  )
  const table = renderBaseTable(base, rows, publishedUrls)
  return { ...doc, body: `${doc.body.trimEnd()}\n\n${table}\n` }
}

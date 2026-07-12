import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import yaml from "js-yaml"
import type { SourceDoc } from "./types.ts"

export type BaseCellValue = string | number | boolean | null | BaseCellValue[]

export type BaseFilter = string | { and: BaseFilter[] } | { or: BaseFilter[] } | { not: BaseFilter[] }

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
  return { [op]: children.map((child, i) => validateFilter(path, child, `${label}.${op}[${i}]`)) } as
    | { and: BaseFilter[] }
    | { or: BaseFilter[] }
    | { not: BaseFilter[] }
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
  if (!Array.isArray(value.order) || !value.order.length || !value.order.every((x) => typeof x === "string")) {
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
    ...(value.filters === undefined ? {} : { filters: validateFilter(path, value.filters, "view filter") }),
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
    const target = (match[1] ?? match[2]).replace(/\\/g, "/").replace(/\.md$/i, "").toLocaleLowerCase()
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
        a.source.repoRelPath.localeCompare(b.source.repoRelPath, undefined, { sensitivity: "base" }),
    )
}

# §G

Published note with `published: true` + `base: true` → same-name Obsidian Base rendered as responsive, client-filterable HTML table.

# §C

C1: Astro 7 + Starlight static output; existing vault ingest remains source path.
C2: ⊥ UI framework/table library/new browser dependency; use Astro + native HTML/CSS/TS.
C3: Reuse installed `js-yaml`; ⊥ full Obsidian runtime or arbitrary expression engine.
C4: Base v1 subset = syntax required by `IPTV players.base`; unsupported active syntax → build failure.
C5: Existing Markdown body retained; generated table appended once.
C6: Existing published-page gate, emitted-frontmatter allowlist, URL rules, graph, crawler siblings remain valid.
C7: Base query may read unpublished candidate-note metadata; public output limited by V3.

# §I

frontmatter: source `.md` → strict booleans `published: true`, `base: true` activate Base rendering.
source: `/Users/claus/Obsidian/personal/IPTV players.md` → add `published: true`, `base: true`.
base-path: `<note-dir>/<note-stem>.base` → exact sibling file.
base-yaml: `filters`, `formulas`, `properties`, `views[]` → valid YAML.
filter-v1: recursive `and`/`or`/`not` + `file.hasLink("<note>")`.
formula-v1: `if(note["<property>"].contains("<value>"), "<true>", "<false>")`.
property-v1: `file.name`, note property, `formula.<name>`; `properties.*.displayName` controls header.
view-v1: first `views[]` entry with `type: table`; `order` controls columns; empty `sort` supported.
candidate: discovered vault Markdown, published or unpublished → filename, frontmatter, Markdown links only.
output: emitted Markdown → original body + escaped `<filterable-base-table>` + semantic `<table>`.
browser: search + per-column exact filters + clear + live visible/total count; filters combine AND.
responsive: wide container → table; narrow container → labeled row cards.
cmd: `npm run ingest` → generated docs/data/public output.
cmd: `npm test` + `npm run build` + `npm run validate` → acceptance.

# §V

V1: Base rendering iff `published === true && base === true`; other docs unchanged & sibling `.base` unread.
V2: Active Base missing, invalid YAML, no table view, malformed config, unsupported filter/formula/view option → fail build with note/Base path + cause.
V3: Public Base output contains only columns in active table `order`, derived formula values, display labels, filter controls; ⊥ candidate body, unordered property, raw frontmatter, raw Base YAML.
V4: All Base labels/cells/attributes HTML-escaped; ⊥ `eval`, `Function`, generated executable code.
V5: Global + active-view filters combine AND; recursive filter semantics deterministic; `file.hasLink` checks wikilinks in frontmatter + body.
V6: Formula v1 evaluates list/string `.contains` + `if` exactly; absent property → false branch.
V7: `file.name`, note values, formula values resolve in `order`; `displayName` overrides header; arrays preserve items for rendering/filtering.
V8: `file.name` links only when candidate has emitted public page; unpublished candidate filename renders plain text.
V9: Empty `sort` → deterministic case-insensitive `file.name` ascending; duplicate filename/path handling deterministic.
V10: Original transformed Markdown precedes exactly one generated Base table.
V11: HTML without JS shows all rows in semantic table with caption/column headers.
V12: narrow view shows each row as labeled card; no content clipping or required horizontal scroll.
V13: client search + column filters hide nonmatches, combine AND, update count/empty state, clear restores all; each table instance isolated.
V14: emitted doc count remains published Markdown count; `base` + `published` control keys never emitted; Base cells create no dangling unpublished-note links.
V15: tests cover gate, current IPTV Base result, filter/formula evaluation, unsupported syntax, missing Base, privacy/escaping, deterministic order, responsive markup, browser filter behavior.
V16: ∀ filtered row with `hidden` → computed `display: none` @ wide + narrow layouts; responsive row display ! preserve `[hidden]`.

# §T

id|status|task|cites
T1|x|add `published: true` + `base: true` to `IPTV players.md`|V1,I.frontmatter,I.source
T2|x|add Base discovery, schema validation, safe v1 filter/formula evaluator|V1,V2,V4,V5,V6,V9,I.base-path,I.base-yaml,I.filter-v1,I.formula-v1,I.candidate
T3|x|render active table view + integrate once into Markdown ingest|V3,V7,V8,V10,V14,I.property-v1,I.view-v1,I.output
T4|x|add reusable native client filtering + responsive table/card styles|V11,V12,V13,I.browser,I.responsive
T5|x|add unit/integration/browser-DOM tests for Base contracts|V1,V2,V3,V4,V5,V6,V7,V8,V9,V10,V11,V12,V13,V14,V15
T6|x|run ingest, tests, static build, validation; inspect IPTV HTML|V14,V15,I.cmd
T7|x|preserve hidden rows in card CSS + add mobile regression test|V13,V16,I.browser,I.responsive

# §B

id|date|cause|fix
B1|2026-07-12|mobile `.base-table tr { display: block }` overrode UA `[hidden]` display|V16

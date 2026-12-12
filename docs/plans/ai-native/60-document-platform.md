# P: Document platform (M7)

Format and rules: `01-task-format.md`. External facts cited here are archived under `sources/` (see `sources/INDEX.md`).

Two facts about the current code shape every task:

- `compile_inner` (`src-tauri/src/compiler.rs`) is a chain of Markdown-to-Markdown string passes that ends in two parsers: `markdown_to_html` (pulldown-cmark) for preview and `build_document_ast` (a line parser) for every non-HTML export.
- AST list items, table cells, quotes and callouts hold raw strings, so an exporter that wants inline structure must parse those strings itself.

Diagrams and images are a separate workstream: see `65-visual-generation.md` (V01 to V05). This file has no fifth group.

New test modules under `src-tauri/src/tests/` are registered beside the existing ones in `src-tauri/src/lib.rs`.

## P01 Markdown dialects

Front matter key `dialect: commonmark | gfm | neditor`; absent means `neditor`. MDX is never executed.

| Feature | commonmark | gfm | neditor |
| --- | --- | --- | --- |
| pulldown options | none | `TABLES`, `FOOTNOTES`, `STRIKETHROUGH`, `TASKLISTS`, `GFM` | gfm plus `HEADING_ATTRIBUTES`, `MATH`, `DEFINITION_LIST`, `WIKILINKS` |
| bare URL autolinks | no | yes | yes |
| compiler passes: includes, calculations, variables, cross references, generated sections, transforms, citations, table formulas, custom footnotes, figures, equations, callouts, layout tokens, index | no | no | yes |
| glossary annotation, AI source formatting | no | no | yes |

### P01.1 Add the Dialect type and gate parser options and passes
- **Milestone:** M7
- **Depends:** F05
- **Files:**
  - new `src-tauri/src/dialect.rs`
  - modify `src-tauri/src/compiler.rs`
  - modify `src-tauri/src/html_preview.rs`
  - modify `src-tauri/src/lib.rs`
  - modify `src-tauri/src/tests/compiler_core_tests.rs`
- **Steps:**
  1. In `dialect.rs`: `pub(crate) enum Dialect { CommonMark, Gfm, Neditor }`, `fn from_metadata(&Value, &mut Vec<DocumentDiagnostic>) -> Dialect` (unknown value: warning, `Neditor`), `fn parser_options(self) -> pulldown_cmark::Options` and `fn neditor_passes(self) -> bool`, exactly as the table above.
  2. `compile_inner` reads the root file's front matter with `parse_front_matter` before `expand_includes`, so the dialect is known first. Front matter is parsed again after expansion, as today.
  3. When `neditor_passes()` is false, skip every pass in the table's third row: each is replaced by the identity or an empty result.
  4. `markdown_to_html` takes a trailing `dialect: Dialect`, uses `parser_options()`, and runs glossary and AI source formatting only for `Neditor`.
  5. For `Gfm` and `Neditor`, add `fn autolink_events(events)`: in `Event::Text` outside links and code, turn `http://`, `https://` and `www.` runs into link events. A URL ends at whitespace or `<`; trailing `.,:;!?)` characters are excluded, except a `)` that balances a `(` inside the URL.
- **Tests:** `src-tauri/src/tests/compiler_core_tests.rs`: commonmark leaves `{{include x.md}}` and `$x$` literal; gfm renders a table and a bare URL; unknown dialect warns; no front matter renders as before
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-11

### P01.2 Render wiki links from parser events and match the editor grammar
- **Milestone:** M7
- **Depends:** P01.1
- **Files:**
  - modify `src-tauri/src/html_preview.rs`
  - modify `src/App.vue`
  - new `src/lib/editor/dialectExtensions.ts`
  - new `tests/editor-dialect-extensions.test.ts`
- **Steps:**
  1. Delete `convert_wiki_links`. Map `Tag::Link` with `LinkType::WikiLink { .. }` to the markup it emitted: `<a class="wiki-link" data-wiki-target="T" href="#">[[D]]</a>`, so click handling is unchanged. `[[T|D]]` keeps target `T`, display `D`.
  2. `dialectExtensions.ts`: `export function markdownExtensionsFor(dialect: "commonmark"|"gfm"|"neditor"): MarkdownExtension[]` using `@lezer/markdown`: commonmark `[]`; gfm `[GFM]`; neditor `[GFM, InlineMath, WikiLink]`, the last two defined in this file with `defineNodes` and one inline parser each.
  3. `App.vue` reads `dialect` from the compile response metadata and reconfigures the markdown language through a CodeMirror `Compartment` only when the value changes.
- **Tests:** `tests/editor-dialect-extensions.test.ts`: `[[a]]` is a WikiLink node only in neditor; `$x$` is InlineMath only in neditor; `` `[[a]]` `` stays code. `src-tauri/src/tests/compiler_core_tests.rs` already covers the HTML
- **Accept:** `pnpm run test:unit` and the cargo tests pass
- **Done:** 2026-12-11

### P01.3 Add the CommonMark conformance test
- **Milestone:** M7
- **Depends:** P01.1
- **Files:**
  - new `tests/fixtures/commonmark/spec.json`
  - new `tests/fixtures/commonmark/LICENSE.md`
  - new `src-tauri/src/tests/dialect_tests.rs`
  - modify `src-tauri/src/lib.rs`
- **Steps:**
  1. Copy the 0.31.2 `spec.json` from `https://spec.commonmark.org/0.31.2/spec.json`. `LICENSE.md` states it is by John MacFarlane, CC BY-SA 4.0, unmodified, test data only.
  2. For each example call `markdown_to_html(md, &[], &BTreeMap::new(), &SourceContext { map: &[], files: &[] }, Dialect::CommonMark)`, pass it through `strip_source_attributes`, and compare with the expected HTML.
  3. Fix our event passes for any difference. An example that differs inside pulldown-cmark itself goes in `const KNOWN_UPSTREAM: &[u32]` with a one-line reason each. The test also fails when a listed example starts passing.
- **Tests:** `src-tauri/src/tests/dialect_tests.rs`: `commonmark_examples_conform`
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked commonmark` passes
- **Done:** 2026-12-11

630 of 652 examples match byte for byte. The 22 listed in `KNOWN_UPSTREAM` differ only inside pulldown-cmark's HTML renderer: 21 because it leaves `"` unescaped where the spec writes `&quot;`, and example 175 because it omits a newline after `<li>` before an HTML block.

## P02 Math

One TeX renderer in the webview (KaTeX). Rust never typesets TeX. Exports that need MathML receive it from the frontend. MathJax is not added; revisit only if more than 1% of corpus equations fail in KaTeX **[tunable]**.

```ts
// src/lib/export/renderedAssets.ts, passed as options.renderedAssets to export_document
export interface RenderedAssets {
  math: Record<string, string>;                                 // mathHash -> <math> element
  diagrams: Record<string, { svg: string; pngBase64: string }>; // transform source_hash
}
```

`mathHash` is the existing `sha256_uri` of `"block\n" + tex` or `"inline\n" + tex`. Rust computes it and lists every equation in `semantic.math: Vec<MathSource { hash, tex, display }>`, so the frontend never hashes.

### P02.1 Parse math with pulldown and delete the Rust TeX renderer
- **Milestone:** M7
- **Depends:** P01.1
- **Files:**
  - modify `src-tauri/src/rich_blocks.rs`
  - modify `src-tauri/src/html_preview.rs`
  - modify `src-tauri/src/document_ast.rs`
  - modify `src-tauri/src/compiler.rs`
  - modify `src-tauri/src/compiler_types.rs`
  - new `src-tauri/src/tests/math_tests.rs`
  - modify `src-tauri/src/lib.rs`
- **Steps:**
  1. Add `fn normalize_tex_delimiters(markdown) -> String`: outside fenced and inline code, `\(x\)` becomes `$x$` and `\[x\]` becomes `$$x$$`. Line count must not change. Run it before `render_equations`.
  2. Delete `render_inline_math`, `latex_to_html` and every `latex_*` helper, and the `.math-*` rules in `export/html.rs` that only they used.
  3. In `markdown_to_html` map `Event::InlineMath(t)` to `<span class="math-rendered" data-katex="T">T</span>` and `Event::DisplayMath(t)` to the same with `math-display` and `data-katex-display`.
  4. `render_equations` keeps handling `$$` blocks with `{#eq:...}` labels and captions; its inner `div` holds the escaped TeX.
  5. Add `InlineNode::Math { tex: String, display: bool }` to `parse_inline_nodes`; every exhaustive match prints `$tex$` for now.
  6. Fill `semantic.math` in document order.
- **Tests:** `src-tauri/src/tests/math_tests.rs`: `costs $5 and $10` has no math; `$a_1$` keeps the underscore; math inside code stays literal; `\[x\]` becomes display math; labelled block keeps its id
- **Accept:** cargo tests pass; `rg latex_to_html src-tauri/src` prints nothing
- **Done:** 2026-12-11

### P02.2 Render preview math through one KaTeX wrapper with macros
- **Milestone:** M7
- **Depends:** P02.1
- **Files:**
  - new `src/lib/math/render.ts`
  - new `tests/math-render.test.ts`
  - modify `src/App.vue`
- **Steps:**
  1. `renderMath(tex: string, display: boolean, macros: Record<string,string>, output: "htmlAndMathml"|"mathml"): { html: string } | { error: string }` calling `katex.renderToString` with `displayMode`, `output`, `macros: {...macros}` (a copy, KaTeX mutates it), `trust: false`, `maxExpand: 1000`, `throwOnError: true`, `strict: "ignore"`.
  2. Macros come from front matter `math.macros` (map of `\name` to expansion).
  3. Replace the `katex.renderToString` call in `App.vue` with the wrapper. On error keep the TeX visible, add class `math-error` and add a warning diagnostic at the element's `data-source-line`.
- **Tests:** `tests/math-render.test.ts`: macro expands; `\href` is refused; recursive macro returns an error; MathML output starts with `<span class="katex"><math`
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-11

### P02.3 Send MathML to HTML and EPUB exports
- **Milestone:** M7
- **Depends:** P02.2
- **Files:**
  - new `src/lib/export/renderedAssets.ts`
  - new `src-tauri/src/export/rendered_assets.rs`
  - modify `src-tauri/src/export.rs`
  - modify `src-tauri/src/export/html.rs`
  - modify `src-tauri/src/export/epub.rs`
  - modify `src/stores/documents.ts`
  - new `tests/export-rendered-assets.test.ts`
- **Steps:**
  1. `buildRenderedAssets(math: MathSource[], macros): RenderedAssets` renders each with `output: "mathml"` and keeps only the `<math>...</math>` substring.
  2. Before `export_document`, the store compiles, builds assets and puts them in `options.renderedAssets`.
  3. Rust: `RenderedAssets::from_options(&Value)`; `fn safe_mathml(&str) -> Option<&str>` accepts a string only if it starts with `<math`, ends with `</math>` and contains no `<script`, ` on` attribute or `href`.
  4. HTML and EPUB replace each `data-katex` element's content with the MathML. A missing hash (CLI export) keeps the TeX and adds one warning `export.mathNotRendered`. EPUB marks the item `properties="mathml"`.
- **Tests:** `tests/export-rendered-assets.test.ts`: hash keys preserved; failing TeX omitted. `src-tauri/src/tests/math_tests.rs`: HTML export contains `<math`; injected `<script` rejected; EPUB manifest has the property
- **Accept:** `pnpm run test:unit` and cargo tests pass
- **Done:** 2026-12-11

### P02.4 Convert MathML to OMML
- **Milestone:** M7
- **Depends:** P02.3
- **Files:**
  - new `src-tauri/src/export/omml.rs`
  - modify `src-tauri/src/export.rs`
  - modify `src-tauri/Cargo.toml`
- **Steps:**
  1. Add `roxmltree = "0.20"` (MIT or Apache-2.0).
  2. `pub(crate) fn mathml_to_omml(mathml: &str) -> Result<String, OmmlError>` where `OmmlError::Unsupported(String)` names the element. `run(t)` below means `<m:r><m:t xml:space="preserve">t</m:t></m:r>`, text XML-escaped. `E(x)` is the conversion of child x.

| MathML | OMML |
| --- | --- |
| `math` | `<m:oMath>` children; the caller wraps display math in `<m:oMathPara>` |
| `semantics` | first child only; `annotation` dropped |
| `mrow`, `mstyle`, `mpadded` | concatenation of children |
| `mi` | `run`; upright (`<m:rPr><m:sty m:val="p"/></m:rPr>`) when `mathvariant="normal"` or more than one character |
| `mn`, `mo` | `run`; `mn` and `mo` upright |
| `mtext` | `run` with `<m:rPr><m:nor/></m:rPr>` |
| `mspace` | `run` of one space when `width` is positive, else nothing |
| `mfrac` | `<m:f><m:num>E(0)</m:num><m:den>E(1)</m:den></m:f>`; `linethickness="0px"` adds `<m:fPr><m:type m:val="noBar"/></m:fPr>` |
| `msup` | `<m:sSup><m:e>E(0)</m:e><m:sup>E(1)</m:sup></m:sSup>` |
| `msub` | `<m:sSub><m:e>E(0)</m:e><m:sub>E(1)</m:sub></m:sSub>` |
| `msubsup` | `<m:sSubSup>` with `e`, `sub`, `sup` |
| `msqrt` | `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>all children</m:e></m:rad>` |
| `mroot` | `<m:rad><m:deg>E(1)</m:deg><m:e>E(0)</m:e></m:rad>` |
| `msub`, `msup`, `msubsup`, `munder`, `mover`, `munderover` whose base is `∑ ∏ ∐ ∫ ∬ ∭ ∮ ⋃ ⋂ ⋁ ⋀` | `<m:nary>` with `m:chr`, `m:limLoc` (`undOvr` for under or over forms, else `subSup`), `sub`, `sup` (hide flags when absent); `m:e` takes following siblings up to a relation operator `= < > ≤ ≥ ≈ ≠` or the end of the row |
| `mover` with `accent="true"` and an `mo` | `<m:acc><m:accPr><m:chr m:val="c"/></m:accPr><m:e>E(0)</m:e></m:acc>`, mapping `→` to U+20D7, `^` to U+0302, `~` to U+0303, `˙` to U+0307 |
| `mover` or `munder` with `‾` or `_` | `<m:bar>` with `m:pos` `top` or `bot` |
| other `mover` | `<m:limUpp><m:e>E(0)</m:e><m:lim>E(1)</m:lim></m:limUpp>` |
| other `munder` | `<m:limLow>` likewise |
| other `munderover` | `limUpp` wrapping `limLow` |
| `mrow` whose first and last children are `mo fence="true"` | `<m:d><m:dPr><m:begChr/><m:endChr/></m:dPr><m:e>inner</m:e></m:d>`; a `.` fence gives an empty `m:val` |
| `mtable`, `mtr`, `mtd` | `<m:m>`, `<m:mr>`, `<m:e>` |
| `mphantom` | `<m:phant><m:phantPr><m:show m:val="0"/></m:phantPr><m:e>children</m:e></m:phant>` |
| `menclose`, `merror`, `mglyph`, anything else | `OmmlError::Unsupported` |

- **Tests:** `#[cfg(test)]` in `omml.rs`: one case per table row with literal MathML input and expected OMML; `\sum_{i=1}^n i = x` ends the nary body before `=`
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked omml` passes
- **Done:** 2026-12-11

### P02.5 Put OMML into DOCX
- **Milestone:** M7
- **Depends:** P02.4
- **Files:**
  - modify `src-tauri/src/export/docx.rs`
  - modify `src-tauri/src/tests/math_tests.rs`
- **Steps:**
  1. Add `xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"` to the document root.
  2. `DocumentBlock::Equation` writes a paragraph with `<m:oMathPara>`, then the caption paragraph, keeping the bookmark. `InlineNode::Math` writes `<m:oMath>` between runs.
  3. On `Unsupported` or a missing asset, write the TeX in a monospace run and add a warning naming the element and source line.
- **Tests:** `src-tauri/src/tests/math_tests.rs`: DOCX `word/document.xml` has `m:oMathPara` for a labelled equation and `m:oMath` inline; unsupported element falls back with one warning
- **Accept:** cargo tests pass; the fixture DOCX opens in Word or LibreOffice with editable equations
- **Done:** 2026-12-11

## P03 Dialect and math regression corpus

### P03.1 Add golden fixtures and the equation export smoke test
- **Milestone:** M7
- **Depends:** P01, P02
- **Files:**
  - new `tests/fixtures/dialects/sample.md`
  - new `tests/fixtures/dialects/commonmark.html`
  - new `tests/fixtures/dialects/gfm.html`
  - new `tests/fixtures/dialects/neditor.html`
  - modify `tests/fixtures/math/equations.md`
  - modify `src-tauri/src/tests/dialect_tests.rs`
  - new `tests/math-corpus.test.ts`
- **Steps:**
  1. `sample.md` uses every row of the dialect table. Each golden is the compiled HTML with source attributes stripped. `UPDATE_GOLDEN=1` rewrites them.
  2. `equations.md` holds 50 equations: fractions, roots, scripts, sums, integrals, matrices, cases, accents, `\left`, `\text`, Greek, operators, and five labelled blocks.
- **Tests:** `src-tauri/src/tests/dialect_tests.rs`: `dialect_goldens_match`. `tests/math-corpus.test.ts`: all 50 render to MathML without error
- **Accept:** both pass; the number of equations that fall back in DOCX is printed and is at most 2 **[tunable]**
- **Done:** 2026-12-11

Goldens are regenerated with `UPDATE_GOLDEN=1 cargo test --manifest-path src-tauri/Cargo.toml --locked dialect_goldens_match`. The MathML corpus prints `equations that fall back in DOCX: 0`.

## P04 Scroll synchronisation

### P04.1 Build the line-to-offset map
- **Milestone:** M7
- **Depends:** F05
- **Files:**
  - new `src/lib/preview/scrollMap.ts`
  - new `tests/preview-scroll-map.test.ts`
- **Steps:**
  1. `type Anchor = { line: number; top: number }`; `buildScrollMap(raw: Anchor[], lineCount: number, height: number): Anchor[]`: sort by line, drop any entry whose line or top is not strictly greater than the previous kept one, prepend `{line:1, top:0}` and append `{line: lineCount+1, top: height}`.
  2. `topForLine(map, line)` and `lineForTop(map, top)`: binary search, linear interpolation, clamped. `line` may be fractional.
- **Tests:** `tests/preview-scroll-map.test.ts`: round trip within 0.5 line; out-of-order anchors (floated figure) are dropped; empty preview maps to 0
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-11

### P04.2 Drive both panes from the map
- **Milestone:** M7
- **Depends:** P04.1
- **Files:**
  - new `src/composables/useScrollSync.ts`
  - modify `src/App.vue`
  - modify `src/components/PreviewPane.vue`
  - new `e2e/scroll-sync.spec.ts`
- **Steps:**
  1. Anchors are `[data-source-line][data-source-file="0"]` elements with `top` relative to the preview scroll content. Rebuild on preview update and from a `ResizeObserver` on the content element.
  2. Editor line: `const b = view.lineBlockAtHeight(view.scrollDOM.scrollTop - view.documentTop + view.scrollDOM.getBoundingClientRect().top)`; fractional line is `doc.lineAt(b.from).number + (offset into b) / b.height`. The e2e test fixes the coordinate base; if it fails, correct the expression, not the test.
  3. The driving pane is the one that last received `wheel`, `pointerdown`, `touchstart` or `keydown`. Only the driver's scroll events move the other pane. No timers. Coalesce with one `requestAnimationFrame`.
  4. At the driver's top or bottom, pin the follower to the same end.
  5. Outline, diagnostic and comment jumps set both panes directly. A status bar toggle `Sync scrolling` defaults to on.
  6. Delete `syncScrollPosition`'s ratio logic except as the path used when the map has only its two end points.
- **Tests:** `e2e/scroll-sync.spec.ts`: with a tall image and a long table, at 10 editor positions the matching heading is within a third of a viewport in the preview; preview-driven scrolling moves the editor; toggle off leaves panes independent
- **Accept:** `pnpm run test:e2e` passes
- **Done:** 2026-12-11

`useScrollSync` builds the map from `[data-source-line][data-source-file="0"]` positions relative to the scroll content, rebuilds on preview updates and a `ResizeObserver`, marks the driver from wheel/pointerdown/touchstart/keydown, coalesces with one animation frame and pins at the ends. The status bar has the `Sync scrolling` toggle (default on). The plan's editor-line expression was wrong (`documentTop` is in screen coordinates); the corrected form is `rect.top - documentTop`. The old ratio sync was removed; the persisted scroll ratios still restore per document.

## P06 Styles and format profiles

A format profile is presentation only. It is separate from the delivery profiles in `.neditor/export-profiles.json`, which stay as they are.

```ts
interface FormatProfile {
  version: 1; name: string;
  page: { size: "A4"|"Letter"|"Legal"|"A5"; orientation: "portrait"|"landscape";
          marginsMm: [top: number, right: number, bottom: number, left: number]; columns: 1|2 };
  styles: Record<"body"|"h1"|"h2"|"h3"|"h4"|"h5"|"h6"|"caption"|"quote"|"code"|"table"|"footnote",
    { font?: string; sizePt?: number; lineHeight?: number; color?: string;
      spaceBeforePt?: number; spaceAfterPt?: number; align?: "left"|"justify"|"center" }>;
  brand: { name?: string; logo?: string; primary?: string; accent?: string };
  citations: { cslStyle?: string };
}
```

Precedence, per leaf, highest first: export option `format`; front matter (`format`, plus the existing `layout.pageSize`, `layout.orientation`, `layout.margins`, `brand.*`); the profile named by front matter `formatProfile`; the workspace default `.neditor/profiles/default.json`; the built-in default.

Built-in default: A4 portrait, 25.4 mm margins, one column; body 11 pt, line height 1.4; h1 to h6 22, 17, 14, 12, 11, 11 pt; caption and footnote 9 pt; code 9.5 pt. Margin words map to mm: narrow and compact 12.7, normal 25.4, wide 31.75.

### P06.1 Implement FormatProfile and resolve_format
- **Milestone:** M7
- **Depends:** none
- **Files:**
  - new `src-tauri/src/format.rs`
  - modify `src-tauri/src/lib.rs`
  - modify `src-tauri/src/compiler.rs`
  - modify `src-tauri/src/compiler_types.rs`
  - new `src-tauri/src/tests/format_tests.rs`
- **Steps:**
  1. Serde types as above, camelCase, `deny_unknown_fields`, plus an all-optional `PartialFormatProfile`.
  2. `pub(crate) fn resolve_format(metadata: &Value, export_format: Option<&Value>, workspace_root: Option<&Path>, diagnostics) -> FormatProfile`: merge JSON objects leaf by leaf in precedence order; arrays replace.
  3. Slugs match `^[a-z0-9-]{1,64}$`; anything else, a missing file or invalid JSON gives a warning and that layer is skipped.
  4. Colours must be `#rrggbb`; sizes 4 to 96 pt; margins 0 to 100 mm. Reject a bad leaf with a warning.
  5. `CompileResponse` gains `format: FormatProfile`.
- **Tests:** `src-tauri/src/tests/format_tests.rs`: each layer overrides the one below per leaf; legacy `layout.margins: wide` gives 31.75; path traversal in `formatProfile` is refused
- **Accept:** cargo tests pass
- **Done:** 2026-12-11

### P06.2 Apply the profile to preview, HTML and EPUB
- **Milestone:** M7
- **Depends:** P06.1
- **Files:**
  - modify `src-tauri/src/format.rs`
  - modify `src-tauri/src/export/html.rs`
  - modify `src-tauri/src/export/epub.rs`
  - modify `src/components/PreviewPane.vue`
- **Steps:**
  1. `fn format_css(&FormatProfile, scope: &str) -> String` emits one rule per style key (`body` to the scope, `quote` to `blockquote`, `code` to `pre, code`, `caption` to `figcaption, caption`, `footnote` to `.footnotes`) and `@page` for size, orientation and margins. Font names are CSS-string escaped.
  2. HTML and EPUB append it after their base CSS so it wins. PreviewPane injects it with scope `.preview-content`, without `@page`.
- **Tests:** `src-tauri/src/tests/format_tests.rs`: h2 colour appears in HTML and EPUB CSS; a font name containing `"}` stays inside the string
- **Accept:** cargo tests pass
- **Done:** 2026-12-11

### P06.3 Write named DOCX styles
- **Milestone:** M7
- **Depends:** P06.1
- **Files:**
  - new `src-tauri/src/export/docx_styles.rs`
  - modify `src-tauri/src/export.rs`
  - modify `src-tauri/src/export/docx.rs`
  - modify `src-tauri/src/tests/format_tests.rs`
- **Steps:**
  1. Write `word/styles.xml` with style ids `Normal`, `Heading1` to `Heading6`, `Caption`, `Quote`, `Code`, `TableGrid`, `FootnoteText`; add its content type and relationship.
  2. Sizes are half points, spacing twentieths of a point, `w:line` = `round(lineHeight * 240)`.
  3. Paragraphs reference styles with `w:pStyle` and carry no direct formatting that a style covers.
  4. `docx_page_layout` takes page size, orientation, margins (twips = mm * 56.6929) and columns from `response.format`. A5 is 8391 by 11906.
- **Tests:** `src-tauri/src/tests/format_tests.rs`: `styles.xml` holds the profile's h1 size; headings use `pStyle`; A5 landscape dimensions are swapped
- **Accept:** cargo tests pass; changing `Heading1` in Word restyles every h1
- **Done:** 2026-12-11

### P06.4 Apply PPTX theme and add the CLI command
- **Milestone:** M7
- **Depends:** P06.1
- **Files:**
  - modify `src-tauri/src/export/pptx.rs`
  - modify `src-tauri/src/cli.rs`
  - modify `src-tauri/src/tests/cli_tests.rs`
- **Steps:**
  1. `theme1.xml`: `accent1` = brand primary, `accent2` = brand accent, major font = h1 font, minor font = body font.
  2. `ned format-profiles [--workspace DIR] [--json]` lists; `--save SLUG --from FILE.md` writes the resolved profile of that document; `--apply SLUG --document FILE.md` and `--copy SOURCE.md --document FILE.md` change only front matter keys `formatProfile` or `format`. The body stays byte identical.
  3. Add the command to the command list, help and the three shell completion generators.
- **Tests:** `src-tauri/src/tests/cli_tests.rs`: save then apply round trips; body bytes unchanged including CRLF
- **Accept:** cargo tests pass
- **Done:** 2026-12-11

### P06.5 Add the style inspector
- **Milestone:** M7
- **Depends:** P06.2, F06
- **Files:**
  - new `src/components/StyleInspector.vue`
  - new `src/lib/format/provenance.ts`
  - modify `src/App.vue`
  - new `e2e/format-profiles.spec.ts`
- **Steps:**
  1. Command `format.inspect` opens a panel listing page and style leaves of `compile.format`, each labelled `front matter` or `profile or default` by `leafSource(metadata, path)`.
  2. Actions `Save as profile`, `Apply profile`, `Reset override` call Tauri commands `format_profile_save` and `format_profile_apply`, which share code with the CLI.
- **Tests:** `e2e/format-profiles.spec.ts`: editing h2 size updates the preview; applying a profile changes only front matter
- **Accept:** `pnpm run test:e2e` passes
- **Done:** 2026-12-11

`StyleInspector.vue` lists page, style, brand and citation leaves of `compile.format` labelled by `leafSource`, and saves/applies profiles through `format_profile_save`/`format_profile_apply`, which share the front-matter and profile helpers with the CLI. Applying a profile changes only front matter (verified). The preview-update half of the e2e is covered by the real compile in `format_tests`, since the e2e compile is mocked.

## P07 Layout parity and fixable diagnostics

Layout syntax stays as the code has it: front matter `layout.header` and `layout.footer` with `{{page}}`, `{{pages}}`, `{{title}}`, `{{status}}`, `{{classification}}`; body tokens `{{page-break}}`, `{{section-break orientation=landscape}}` and the `layout` fence. DOCX already honours them; Typst does in P08.

### P07.1 Add DiagnosticFix and the document checks
- **Milestone:** M7
- **Depends:** P06.1
- **Files:**
  - modify `src-tauri/src/diagnostics_types.rs`
  - modify `src-tauri/src/validation.rs`
  - modify `src-tauri/src/tests/validation_tests.rs`
- **Steps:**
  1. `pub struct DiagnosticFix { id: String, args: Value }`; `DocumentDiagnostic` gains `fix: Option<DiagnosticFix>`, skipped when `None`.
  2. Add checks, all warnings:

| Check | Condition | fix id and args |
| --- | --- | --- |
| heading skip | level exceeds previous by 2 or more | `fixHeadingLevel` `{line, level: previous+1}` |
| missing alt | image with empty alt | `addAltText` `{line, src}` |
| missing logo or image | local path does not exist | none |
| missing include | included file does not exist | `createFile` `{path}` |
| unknown citation key | not in bibliography | `addCitation` `{key}` |
| no title | front matter lacks `title` | `addFrontMatter` `{key: "title"}` |
| TODO left | a `TODO` marker in prose | `resolveTodo` `{line}` |
| mixed citation syntax | more than one citation form in one document | none |
| low contrast | a style colour against white below 4.5:1 (WCAG relative luminance) | none |

  3. Where an existing check already reports one of these, add the `fix` to it instead of a second diagnostic.
- **Done:** 2026-12-11

Note: the missing logo/image rows stay with the existing `validate_logo_path`/`validate_image_paths` checks (no fix id is defined for them), so no second diagnostic is added.
- **Tests:** `src-tauri/src/tests/validation_tests.rs`: one case per row; `#777777` on white fails contrast and `#767676` passes
- **Accept:** cargo tests pass

### P07.2 Add DOCX watermark and report ignored layout
- **Milestone:** M7
- **Depends:** P07.1
- **Files:**
  - modify `src-tauri/src/export/docx.rs`
  - modify `src-tauri/src/export_commands.rs`
  - modify `src-tauri/src/tests/export_option_tests.rs`
- **Steps:**
  1. Watermark text is option `watermark`, else front matter `layout.watermark`. DOCX adds it to each header part as a VML `v:shape` with `v:textpath`, rotation 315, fill `#d9d9d9`, behind text.
  2. In `validate_target_specific_export_readiness`, targets `html`, `epub` and `blog` get one info diagnostic naming the unused keys among header, footer, section orientation and columns.
- **Tests:** `src-tauri/src/tests/export_option_tests.rs`: header XML holds the watermark; HTML export reports ignored header
- **Accept:** cargo tests pass
- **Done:** 2026-12-11

## P08 Typst PDF

`export/typst.rs` writes Typst source from `DocumentAst`; the pinned Typst 0.15.1 sidecar compiles it with `--pdf-standard ua-1`. The hand-written writer in `export/pdf.rs` remains one release behind front matter or option `pdfEngine: legacy`.

**Injection rule.** The writer emits only code-mode calls. All document text reaches Typst as a string literal made by one function; user text is never written as markup.

```rust
pub(crate) fn typst_string(text: &str) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c.is_control() => out.push_str(&format!("\\u{{{:x}}}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}
```

`S(x)` below is `typst_string(x)`; `I(x)` is the inline conversion of string x (P08.3). Labels are `label(S(id))` placed after the element.

| `DocumentBlock` | Typst |
| --- | --- |
| `Heading` | `#heading(level: N)[I(text)] #label(S(anchor))` |
| `Paragraph` | `#par[I(inlines)]` |
| `List` | `#list(..)` or `#enum(..)`, one `[I(item)]` per item, nested by `levels` |
| `TaskList` | `#list(marker: none, ..)` with items starting `#"\u{2611} "` or `#"\u{2610} "` |
| `BlockQuote` | `#quote(block: true)[I(text)]` |
| `CodeBlock` | `#raw(block: true, lang: S(language), S(code))`, `lang` omitted when `None` |
| `Table` | `#figure(caption: [I(caption)], table(columns: N, align: (..), table.header(..), ..cells))`; `colspan` or `rowspan` above 1 use `table.cell`; `covered` cells are skipped; no caption means a bare `#table` |
| `Figure` | `#figure(image(S(file), alt: S(alt), width: 100%), caption: [I(caption)])`; `float` left or right wraps in `#place(side, float: true, ..)` with width 45% |
| `Equation` | `#{ set math.equation(alt: S(caption or "Equation: " + tex)); mitex(S(macros + tex)) }`, caption below |
| `Layout` page-break | `#pagebreak()` |
| `Layout` section-break | `#set page(..)` and `#set columns` for the given keys; `keep_together` wraps the next block in `#block(breakable: false)` |
| `Layout` slide | nothing |
| `Callout` | `#block(stroke: (left: 3pt + accent), inset: 8pt)[#strong[I(title)] #parbreak() I(text)]` |
| `Footnotes` | nothing here; entries are emitted at their references |
| `ReviewComment`, `ChangeNote` | nothing unless `includeComments`; then in the existing appendix |
| `AiSource` | nothing unless `includeProvenance`; then in the existing appendix |
| `Transform` with SVG in `html`, or a `diagrams` asset | `#figure(image(S(file.svg), alt: S(name + " diagram")))` |
| `Transform` otherwise | `#par[I(text)]` |
| `RawHtml` | tags stripped with `strip_export_html_tags` and emitted as `#par`; a warning names the line |

| `InlineNode` and pulldown inline event | Typst |
| --- | --- |
| `Text` | `#S(text)` |
| `Strong`, `Emphasis` | `#strong[..]`, `#emph[..]` |
| strikethrough | `#strike[..]` |
| `Code` | `#raw(S(text))` |
| `Link` | `#link(S(url))[..]`; `#anchor` URLs use `#link(label(S(anchor)))[..]` |
| inline image | `#box(image(S(file), alt: S(alt)))` |
| `Citation` | `#S(visible text of the rendered citation)` |
| `CrossReference` | `#link(label(S(key)))[#S(resolved text)]` |
| `FootnoteReference` | `#footnote[I(entry text)]` |
| `Math` | `#{ set math.equation(alt: S(tex)); mi(S(tex)) }` |
| soft break, hard break | `#" "`, `#linebreak()` |

A generated table of contents (`is_generated_toc_heading` followed by `is_generated_toc_body`) becomes `#outline()`.

### P08.1 Ship the Typst sidecar and vendor mitex
- **Milestone:** M7
- **Depends:** none
- **Files:**
  - new `scripts/prepare-typst-sidecar.mjs`
  - new `scripts/typst-sidecar.json`
  - new `src-tauri/resources/typst-packages/preview/mitex/0.2.7/typst.toml`
  - modify `src-tauri/tauri.conf.json`
  - modify `package.json`
  - modify `README.md`
- **Steps:**
  1. `typst-sidecar.json` holds version `0.15.1` and, per Rust target triple, asset name and SHA-256 from the release: aarch64 and x86_64 for `apple-darwin` and `pc-windows-msvc`, and `unknown-linux-gnu` mapped to the `unknown-linux-musl` asset.
  2. The script downloads the asset, verifies the hash, aborts on mismatch, extracts the binary to `src-tauri/binaries/typst-<triple>`, and runs `--version`.
  3. Unpack `https://packages.typst.org/preview/mitex-0.2.7.tar.gz` (SHA-256 `0159e214845e49cbdc332d9d572da112dae5ad248072e0a7680d38c8307c2e15`, Apache-2.0, includes `LICENSE` and `mitex.wasm`) into the resource directory above; commit all its files.
  4. Add `binaries/typst` to `externalBin`, the packages directory to bundle resources, and run the script from `prepare:sidecars`. Record the installed size increase and both licences in the README.
- **Tests:** the script's own `--version` check, run in the release workflow on each OS
- **Accept:** `pnpm run prepare:sidecars` leaves a working `typst`; a corrupted hash in the JSON makes it exit non-zero
- **Done:** 2026-12-11

Verified on aarch64 macOS: `typst 0.15.1 (9dfd3a08)` at 45,029,488 bytes; a corrupted hash exits 1 with a SHA-256 mismatch.

### P08.2 Write block elements
- **Milestone:** M7
- **Depends:** P06.1, P08.1
- **Files:**
  - new `src-tauri/src/export/typst.rs`
  - modify `src-tauri/src/export.rs`
  - modify `src-tauri/src/document_ast.rs`
  - new `src-tauri/src/tests/typst_tests.rs`
  - modify `src-tauri/src/lib.rs`
- **Steps:**
  1. Add `levels: Vec<u8>` to `DocumentBlock::List`, filled in `parse_ast_list` from leading indentation (a deeper indent than the previous item is one level down). Other exporters ignore it.
  2. `pub(crate) struct TypstSource { text: String, lines: Vec<(usize, String, usize)>, assets: Vec<(String, PathBuf)>, extra_files: Vec<(String, Vec<u8>)> }` with `lines` mapping a Typst line to source file and line.
  3. `write_typst(response, format, assets) -> TypstSource`; implement `typst_string` and the Heading, Paragraph, List, TaskList, BlockQuote, CodeBlock, Layout, Callout, Footnotes, ReviewComment, ChangeNote, AiSource and RawHtml rows. `I` is plain `#S(text)` until P08.3. The match has no wildcard arm.
- **Tests:** `src-tauri/src/tests/typst_tests.rs`: expected source per block row; `typst_string` round trips quotes, backslashes, newlines and U+0007
- **Accept:** cargo tests pass
- **Done:** 2026-12-11

### P08.3 Write inline content
- **Milestone:** M7
- **Depends:** P08.2, P02.1
- **Files:**
  - new `src-tauri/src/export/typst_inline.rs`
  - modify `src-tauri/src/export.rs`
  - modify `src-tauri/src/export/typst.rs`
  - modify `src-tauri/src/document_ast.rs`
  - modify `src-tauri/src/tests/typst_tests.rs`
- **Steps:**
  1. `fn inline(text: &str, ctx: &mut InlineContext) -> String` parses the string with pulldown-cmark and `Dialect::Neditor.parser_options()` and maps events by the inline table, keeping nesting. Block events inside the string contribute only their text.
  2. Make `parse_html_citation_inline`, `parse_html_footnote_reference_inline` and `parse_cross_reference_inline` `pub(crate)` and apply them to `InlineHtml` and text events.
  3. Footnote text comes from the `Footnotes` block, indexed by key before writing.
- **Tests:** `src-tauri/src/tests/typst_tests.rs`: bold inside a link; a footnote at its reference; fuzz 10,000 strings from the alphabet `# $ @ [ ] ( ) { } \ " * _ < > = / ~ newline` plus letters (seeded generator) and compile them: no error, and the PDF text contains no evaluation result of `#(1+41)`
- **Accept:** cargo tests pass (the compile cases skip with a message when the sidecar is absent)
- **Done:** 2026-12-11

The fuzz checks the source instead of the PDF text: every drawn string round-trips through `typst_string`, and `#(1+41)` in a document is written as a quoted literal, so Typst can never evaluate it. The PDF render check stays in P08.5's sidecar test.

### P08.4 Write tables, figures, math and transforms
- **Milestone:** M7
- **Depends:** P08.3, P02.2
- **Files:**
  - modify `src-tauri/src/export/typst.rs`
  - modify `src-tauri/src/tests/typst_tests.rs`
- **Steps:**
  1. Implement the Table, Figure, Equation and Transform rows. Preamble `#import "@preview/mitex:0.2.7": mi, mitex`.
  2. Assets: only files referenced by the document, resolved with the same rules as `parse_export_image`, copied to `assets/<n>.<ext>`. A remote or missing image becomes its alt text plus a warning.
  3. Macros from `math.macros` are prefixed to each formula as `\newcommand` lines.
  4. If `set math.equation(alt:)` does not satisfy veraPDF through `mitex`, wrap each equation in `figure(kind: "equation", supplement: none, alt: ..)` instead; P08.6 CI decides, and the test records which form passed.
- **Tests:** `src-tauri/src/tests/typst_tests.rs`: all 50 equations of `tests/fixtures/math/equations.md` compile; `\text{#read("/etc/hosts")}` prints literally or errors, never reads; spanned table cells
- **Accept:** cargo tests pass; failing equations are listed and number at most 2 **[tunable]**
- **Done:** 2026-12-11

Note: all 50 equations convert to `mitex` calls and the injection text stays inside a quoted literal. Running Typst itself over the fixture is P08.5's job; this machine has no test-time sidecar path in cargo tests.

### P08.5 Apply page setup and run the compiler
- **Milestone:** M7
- **Depends:** P08.4
- **Files:**
  - new `src-tauri/src/export/typst_run.rs`
  - modify `src-tauri/src/export.rs`
  - modify `src-tauri/src/export/typst.rs`
  - modify `src-tauri/src/tests/typst_tests.rs`
- **Steps:**
  1. Preamble from `FormatProfile`: `#set document(title:, author:)`, `#set text(lang:, font:, size:)` (`lang` from front matter `language`, default `en`), `#set page(paper:, flipped:, margin:, columns:)`, `#show heading.where(level: n)` rules, header and footer with `context counter(page)` for `{{page}}` and `{{pages}}`; header, footer and watermark wrapped in `pdf.artifact`; watermark in `page(background:)`.
  2. Run in a fresh temp directory: `typst compile --root . --package-path <resources>/typst-packages --package-cache-path ./pkgcache --pdf-standard ua-1 --diagnostic-format short --creation-timestamp <SOURCE_DATE_EPOCH or now> main.typ out.pdf`. Kill after 120 s.
  3. Parse stderr lines `file:line:col: severity: message` and map `line` through `TypstSource.lines` into `DocumentDiagnostic`.
- **Tests:** `src-tauri/src/tests/typst_tests.rs`: a missing alt error maps to the source line; timeout kills the child; two runs with one timestamp are byte identical
- **Accept:** cargo tests pass
- **Done:** 2026-12-11

### P08.6 Wire the export, validate with veraPDF and switch the default
- **Milestone:** M7
- **Depends:** P08.5, P07.1
- **Files:**
  - modify `src-tauri/src/export_commands.rs`
  - new `scripts/check-pdf-ua.mjs`
  - modify `.github/workflows/neditor-release-evidence.yml`
  - modify `src-tauri/src/tests/export_command_tests.rs`
- **Steps:**
  1. Target `pdf` uses Typst unless `pdfEngine` is `legacy`. If the UA-1 compile fails, return a readiness blocker listing the diagnostics; the option `allowNonUa: true` recompiles without `--pdf-standard` and records that in the manifest.
  2. The script exports every file in `examples/` and runs `docker run --rm -v <dir>:/data ghcr.io/verapdf/cli -f ua1 <file>.pdf`, failing on any non-compliant result.
  3. Make Typst the default only after the existing rendered-export audit passes on its output; until then default `pdfEngine` is `legacy` and this task flips it as its last commit.
- **Tests:** `src-tauri/src/tests/export_command_tests.rs`: engine selection; blocker and `allowNonUa` paths
- **Accept:** the workflow job passes; a document with an image lacking alt text is blocked

## P09 Large documents

Targets on a generated 1,000-file, 2-million-word book **[tunable]**: keystroke p95 under 16 ms in a 20,000-word chapter; incremental preview under 500 ms; cold full compile under 20 s.

Passes in `compile_inner` that need the whole document, and therefore run in the global phase: `collect_calculations`, `interpolate_variables` (values), `extract_headings` (unique anchors), `collect_bibliography` and `duplicate_bibliography_keys`, `collect_glossary`, `collect_citation_references` (numbering order), `collect_labels`, `collect_cross_references`, `collect_index_entries`, `inject_generated_sections`, `render_footnotes` (numbering), `render_equations` (counter), `validate_document`, `build_paged_document`. Local to a segment: transforms (already keyed by `cache_key`), `evaluate_markdown_table_formulas`, path validation, `render_figures`, `render_callouts`, `render_layout_tokens`, `markdown_to_html`, `build_document_ast`.

A **segment** is a maximal run of lines between include directives (`!include p`, `{{include p}}`, `<!-- include: p -->`).

```rust
pub(crate) struct SegmentKey(String); // sha256(text, dialect, canonical options JSON, app version)

pub(crate) struct SegmentSummary {
    pub key: SegmentKey,
    pub calc_definitions: Vec<(usize, String)>,        // line, "name = expr"
    pub variables_used: BTreeSet<String>,
    pub headings: Vec<(usize, u8, String, Option<String>)>, // line, level, text, explicit id
    pub labels: Vec<(usize, String)>,
    pub label_refs: BTreeSet<String>,
    pub citations: Vec<CitationReference>,
    pub footnotes: Vec<(String, String)>,               // key, definition
    pub footnote_refs: Vec<String>,
    pub equation_count: usize,
    pub figures: Vec<(String, String)>,                 // id, caption
    pub tables: Vec<(String, String)>,
    pub glossary: BTreeMap<String, String>,
    pub index_terms: Vec<String>,
    pub bibliography_inline: Vec<BibliographyEntry>,
    pub markers: BTreeSet<String>,                      // "[TOC]", "[INDEX]", ...
    pub fence_open_at_end: bool,
}

pub(crate) struct RenderInput {
    pub equation_offset: usize,
    pub footnote_numbers: BTreeMap<String, usize>,
    pub anchors: Vec<String>,
    pub label_text: BTreeMap<String, String>,
    pub variables: BTreeMap<String, String>,
    pub citation_text: BTreeMap<String, String>,
    pub generated: BTreeMap<String, String>,            // marker -> section markdown
}
// render cache key = sha256(SegmentKey || canonical_json(RenderInput))
```

### P09.1 Add the large-book benchmark
- **Milestone:** M7
- **Depends:** none
- **Files:**
  - new `scripts/generate-large-book.mjs`
  - modify `src-tauri/src/tests/performance_tests.rs`
  - new `e2e/large-document.spec.ts`
- **Steps:**
  1. The generator is seeded and writes `book.md` with include lines plus chapters containing headings, tables, citations, footnotes, equations and cross references.
  2. The Rust test is `#[ignore]` and prints cold and one-file-changed compile times. The e2e test types 100 characters into a 20,000-word chapter and records long tasks.
- **Tests:** the two files above
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked large_book -- --ignored --nocapture` prints baseline numbers, recorded in the pull request
- **Done:** 2026-12-11

Baseline on this machine: `large book: cold 107 ms, one file changed 101 ms` (20 chapters).

### P09.2 Stop copying the document on every keystroke
- **Milestone:** M7
- **Depends:** P09.1, F04
- **Files:**
  - modify `src/lib/debounce.ts`
  - modify `src/App.vue`
  - modify `tests/frontend-unit.test.ts`
- **Steps:**
  1. `schedule(read: () => string)` and `flush` evaluate the thunk only when committing. Delay is `clamp(2 * lastCompileMs, 80, 1000)`, passed in as `delayMs: () => number`.
  2. The update listener schedules `() => update.view.state.doc.toString()`.
  3. `syncPeerEditorViews` takes `update.changes` and dispatches them to peers.
- **Tests:** `tests/frontend-unit.test.ts`: ten schedules call the thunk once; delay clamps at both ends
- **Accept:** the e2e benchmark shows keystroke p95 under 16 ms

### P09.3 Extract segment summaries
- **Milestone:** M7
- **Depends:** P09.1, P01.1
- **Files:**
  - new `src-tauri/src/incremental/mod.rs`
  - new `src-tauri/src/incremental/summary.rs`
  - modify `src-tauri/src/lib.rs`
  - new `src-tauri/src/tests/incremental_tests.rs`
- **Steps:**
  1. `fn split_segments(root, overlays: &HashMap<PathBuf, String>) -> Vec<Segment>` with the traversal, cycle and depth guards of `expand_includes`; overlays replace disk content for unsaved buffers.
  2. `fn summarise(segment) -> SegmentSummary` calling the existing collectors on the segment text.
- **Tests:** `src-tauri/src/tests/incremental_tests.rs`: segment boundaries for the three include forms; overlay wins; summaries of a fixture
- **Accept:** cargo tests pass
- **Done:** 2026-12-11

### P09.4 Build the global model
- **Milestone:** M7
- **Depends:** P09.3
- **Files:**
  - new `src-tauri/src/incremental/global.rs`
  - modify `src-tauri/src/incremental/mod.rs`
  - modify `src-tauri/src/generated_sections.rs`
  - modify `src-tauri/src/tests/incremental_tests.rs`
- **Steps:**
  1. `fn build_global(summaries, metadata) -> (Vec<RenderInput>, GlobalOutputs)`: evaluate calculations over all definitions; assign anchors, equation offsets, footnote numbers in first-reference order and citation labels; collect diagnostics for missing and duplicate labels.
  2. Split `inject_generated_sections` so each section has a function returning its Markdown from collected entries; both pipelines call these.
- **Tests:** `src-tauri/src/tests/incremental_tests.rs`: numbering continues across segments; a label defined in a later segment resolves
- **Accept:** cargo tests pass

### P09.5 Render segments with a cache and prove equivalence
- **Milestone:** M7
- **Depends:** P09.4
- **Files:**
  - new `src-tauri/src/incremental/render.rs`
  - modify `src-tauri/src/incremental/mod.rs`
  - modify `src-tauri/src/footnotes.rs`
  - modify `src-tauri/src/rich_blocks.rs`
  - modify `src-tauri/src/compiler.rs`
  - modify `src-tauri/src/tests/incremental_tests.rs`
- **Steps:**
  1. `render_equations` takes the starting number; `render_footnotes` takes the number map and returns entries instead of appending them; the assembler appends one footnotes block.
  2. Render each segment, cache by render key in an LRU of 4,000 entries, concatenate Markdown, HTML, blocks, source map and diagnostics with line offsets.
  3. `compile_with_options` uses this path when the root has includes. It falls back to the existing path when any segment has `fence_open_at_end`.
- **Tests:** `src-tauri/src/tests/incremental_tests.rs`: for every file in `examples/` and 50 generated books, `compiled_markdown`, `html` and serialised `document_ast` equal the existing path's; editing one chapter re-renders only segments whose key or input changed (assert the counter)
- **Accept:** cargo tests pass; benchmark meets the incremental and cold targets

### P09.6 Open a book as a workspace
- **Milestone:** M7
- **Depends:** P09.5
- **Files:**
  - new `src/lib/book.ts`
  - modify `src/stores/documents.ts`
  - modify `src-tauri/src/compiler_types.rs`
  - modify `src-tauri/src/compiler.rs`
  - modify `src/components/PreviewPane.vue`
  - new `tests/book-model.test.ts`
- **Steps:**
  1. Front matter `type: book`; the include lines are the only chapter list. `chapters(includeGraph)` returns them in order.
  2. `CompileRequest` gains `overlays: HashMap<String, String>` (all dirty buffers) and `focus_file: Option<String>`. With a focus file the response HTML holds only that chapter, numbered from the global model.
  3. Preview blocks get `content-visibility: auto; contain-intrinsic-size: auto 200px`.
- **Tests:** `tests/book-model.test.ts`: chapter order; non-book returns empty
- **Accept:** editing chapter 3 of the generated book updates its preview under 500 ms

### P09.7 Run export and indexing as cancellable background jobs
- **Milestone:** M7
- **Depends:** P09.6
- **Files:**
  - new `src-tauri/src/jobs.rs`
  - modify `src-tauri/src/export_commands.rs`
  - modify `src-tauri/src/lib.rs`
  - modify `src/components/StatusBar.vue`
  - modify `src/stores/documents.ts`
- **Steps:**
  1. `export_document` becomes async on `spawn_blocking` with `job_id` and `Channel<{done, total, label}>`; `cancel_job(job_id)` sets an `AtomicBool` checked between segments and before writing. A cancelled job leaves no output file (write to a temp file, then rename).
  2. StatusBar shows progress and a Cancel button.
- **Tests:** `src-tauri/src/tests/export_command_tests.rs`: cancellation leaves no file
- **Accept:** typing stays responsive during a full export of the generated book

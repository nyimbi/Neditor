# P: Document platform (M7)

## P01 Dialects

Setting and front matter key `dialect: commonmark | gfm | neditor` (default `neditor`).

| dialect | pulldown options | NEditor passes |
| --- | --- | --- |
| commonmark | none | none |
| gfm | TABLES, FOOTNOTES, STRIKETHROUGH, TASKLISTS, GFM | none; bare-URL autolinks added by a text-event pass |
| neditor | gfm plus HEADING_ATTRIBUTES, MATH, DEFINITION_LIST, WIKILINKS | includes, variables, transforms, citations, captions, callouts |

MDX is never executed. Replace `convert_wiki_links` string rewriting with the parser's wikilink events. The editor's Lezer parser gets the matching extensions so highlighting agrees with preview. Add the CommonMark spec example suite as a conformance test for `commonmark` mode (vendor `spec.json`, record it in `sources/INDEX.md`); expected failures are listed explicitly.

## P02 Math

Syntax: `$...$` and `$$...$$` through `ENABLE_MATH` (it follows delimiter rules that leave `$5 and $10` alone; test it), plus existing `\(...\)` and `\[...\]`, normalised to the same events before parsing, outside code only.

- Delete `latex_to_html` and `render_inline_math`. Rust emits `<span data-katex>` with escaped source as fallback text; KaTeX renders in the preview with `output: "htmlAndMathml"`, `trust: false`, `maxExpand: 1000`, `throwOnError: true`; an error becomes a diagnostic with the command name and source line.
- Macros from front matter `math.macros`.
- MathJax is not added. It would double the math stack to cover a rare tail; the diagnostic names the unsupported command. Revisit only with a corpus showing over 1% of equations failing.
- HTML and EPUB export: MathML. DOCX: OMML converted from the KaTeX MathML by `export/omml.rs` (support `mrow, mi, mn, mo, mfrac, msup, msub, msubsup, msqrt, mroot, mtable, mover, munder`; anything else falls back to the TeX source with a warning). PDF (delivered with P08, not here): through Typst, converting TeX with the `mitex` Typst package vendored in the app.

## P03 Dialect and math fixtures

`tests/fixtures/dialects/<name>.md` with golden HTML per dialect; math: inline, display, aligned, matrices, macros, equation ids and references, currency, math inside code. Export smoke: a 50-equation document through every format.

## P04 Scroll sync

Replaces ratio sync, which stays only as the fallback when the preview has no mapped elements.

1. After each preview render, build `map: [{line, top}]` from `[data-source-line][data-source-file="0"]`, sorted, strictly increasing in both fields (drop violators). Rebuild on `ResizeObserver` (images, KaTeX, diagrams).
2. Editor to preview: `block = view.lineBlockAtHeight(view.scrollDOM.scrollTop - view.documentTop)` (verify the coordinate base with a test), fractional line = `line + (offsetInBlock / block.height)`. Interpolate linearly between the surrounding map entries for the preview `scrollTop`.
3. Preview to editor: the inverse interpolation, then `view.lineBlockAt(view.state.doc.line(n).from).top`.
4. Loop guard: only the pane last receiving a `wheel`, `pointerdown`, `touchstart` or `keydown` drives. No timers.
5. Throttle with `requestAnimationFrame`. At top or bottom of one pane, pin the other.
6. Jumps from outline, diagnostics and comments move both. Toggle `Sync preview scroll`, default on.

**Accept:** Playwright test with a tall image and a long table: for 10 positions the heading at the editor top is within one viewport third of the preview top.

## P05 Diagrams and images (v2 Phase 8)

1. Add `mermaid` as a lazily imported chunk with `securityLevel: "strict"`, `htmlLabels: false`. Render `mermaid` fences the Rust flowchart renderer rejects, in the preview. For export, the frontend renders SVG and passes it to the export command keyed by source hash; CLI export keeps flowchart-only and warns.
2. `Insert visual` command. Type choice is made by the model, not by keywords, as structured output:

```json
{"kind": "flowchart|sequence|state|timeline|gantt|class|er|mindmap|table|none", "reason": "string", "code": "string", "alt": "string", "caption": "string"}
```

`table` returns Markdown; `none` says why. The user can force a kind and regenerate.
3. Validate with `mermaid.parse`; on failure send the error back once for repair; then show the editable code.
4. SVG output: DOMPurify with the SVG profile, forbid `foreignObject`, `script`, external `href`; must parse as XML.
5. Raster images: only with a configured image provider, behind its own adapter method; saved to `assets/ai/<slug>-<hash8>.png`, relative link, alt text required before insert. This is last in the task and may be deferred without blocking M7.
6. Insertion is a normal proposal (I04).

## P06 Styles and format profiles (v2 7.2, 7.3, 12.1)

```ts
export interface FormatProfile {
  version: 1; name: string;
  page: { size: "A4" | "Letter" | "Legal" | "A5"; orientation: "portrait" | "landscape"; marginsMm: [number, number, number, number]; columns: 1 | 2 };
  styles: Record<"body"|"h1"|"h2"|"h3"|"h4"|"h5"|"h6"|"caption"|"quote"|"code"|"table"|"footnote",
    { font?: string; sizePt?: number; lineHeight?: number; color?: string; spaceBeforePt?: number; spaceAfterPt?: number; align?: "left"|"justify"|"center" }>;
  brand: { name?: string; logo?: string; primary?: string; accent?: string };
  citations: { cslStyle?: string };
}
```

Stored at `.neditor/profiles/<slug>.json`; document refers by `formatProfile: <slug>`. Precedence, highest first: export-time override, front matter, named profile, workspace default, app default, merged per leaf key. One `resolve_format()` in Rust is the only reader; every renderer (preview CSS, HTML, Typst, DOCX styles.xml, EPUB CSS, PPTX theme) consumes its output. Map styles to real DOCX named styles, not direct formatting.

Actions: save from document, apply, copy from document (field-by-field preview, edits front matter only; test that the body is byte-identical). CLI: `ned format-profiles --save|--apply|--copy`. Style inspector shows the block kind at the cursor and its resolved values.

## P07 Page layout and uniformity checks

Front matter `layout`: header, footer (with `{page}`, `{pages}`, `{title}`, `{date}`), watermark, `{{pagebreak}}`, `{{section: orientation=landscape}}`. Honour in PDF and DOCX; HTML and EPUB ignore page-only features and say so in diagnostics. Add `fix: Option<DiagnosticFix>` (`{id, args}`) to `DocumentDiagnostic` and emit these diagnostics with fix ids: heading level skip, missing keys the profile requires, mixed citation syntax, missing logo, table or figure without caption when required, missing alt text, low contrast between brand colours (WCAG 2.2 ratio 4.5).

## P08 Tagged PDF through Typst (A9)

1. Bundle the `typst` 0.15 binary as a Tauri sidecar per platform (extend `prepare-ned-sidecar.mjs`); record size and licence in dependency admission.
2. `export/typst.rs` emits Typst from `document_ast.rs`, using semantic elements (`heading`, `figure`, `table.header`, `footnote`, `outline`, `bibliography` only if not preformatted by G07) and the resolved format profile. Escape all text through one function; no user text is ever interpreted as Typst code (fuzz test with `#`, `$`, `@`, backticks).
3. Run `typst compile --pdf-standard ua-1 --root <tmp>` in a temp directory that holds only copied referenced assets; timeout 120 s; map Typst diagnostics to source lines through emitted line comments.
4. A UA-1 failure (for example missing alt text) is a readiness blocker with the fix; the user may export without the standard (still tagged).
5. Validate output with veraPDF in CI (`--flavour ua1`).
6. Switch the default when the rendered-export audit passes on the sample corpus; keep the old writer for one release behind `pdfEngine: legacy`.

## P09 Large documents (v2 7.1)

CodeMirror already renders only the viewport; the costs are full-string copies, full compiles and preview DOM size. Measure first.

1. Benchmark corpus: 1,000 files, 2,000,000 words, one master with includes. Record keystroke latency, compile time and memory. Targets: keystroke p95 under 16 ms in a 20,000-word chapter; incremental preview under 500 ms; full compile under 20 s.
2. Remove per-keystroke `doc.toString()` in the update listener: serialise only when the debounce fires.
3. **Book workspace:** a master (`type: book`, existing `{{ include: }}` lines are the only chapter list; do not duplicate them in front matter). The editor opens one chapter; the outline comes from the index; compile takes the master with the open chapter's unsaved text as an overlay.
4. **Two-phase compile.** Phase 1 per file, cached by `sha256(content, options, compiler version)`: parse and collect headings, labels, footnotes, citations, captions. Phase 2 global: assign numbers and resolve references from the summaries. Phase 3 per file render, cached by phase-1 key plus the hash of the numbers that file consumes. Never stitch HTML rendered with local numbering.
5. Preview shows the open chapter with global numbering; whole-book view uses `content-visibility: auto` per chapter.
6. Export and index are background jobs with progress and cancel.
7. Adaptive debounce: `clamp(2 * lastCompileMs, 80, 1000)`.

**Accept:** editing one chapter re-renders only files whose phase-3 key changed (assert from counters), and a book export equals a cold, uncached export byte for byte.

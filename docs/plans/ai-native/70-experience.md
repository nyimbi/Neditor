# X: Experience, editing power, knowledge (M8, M9)

Every task: all actions are registered commands (F06) with a keyboard path, visible focus, `prefers-reduced-motion` respected, and `pnpm run check:a11y` green.

## X01 Calm layout

Top bar (title, save state, mode, export and share), left rail (Files, Outline, Search; one at a time), editor, right rail (AI, Comments, Issues, Sources, Export; one at a time), status bar (words, save state, diagnostics count, AI and job status, `Saved 12:04`). Move existing sidebar panels into these two rails; delete none. A jobs popover lists export, index and agent runs with progress and cancel. Panels load with `defineAsyncComponent`. Run the `ai-design-check` skill before merge.

## X02 Create flow and selection bar

- Empty document offers: template, guided AI create, import, recent.
- Guided create asks type, audience, goal, length, tone, sources (all skippable); first output is an outline as JSON `{sections:[{title, intent, targetWords}]}`, editable; only after approval is each section drafted as its own proposal. Prompts under 15 words get questions first. Reuse Docs Live inputs.
- Selection bar (same CodeMirror tooltip as I05): Augment, Rewrite, Tighten, Cite, Comment, Copy as prompt. Appears 150 ms after selection settles, hidden during drag, never covers the selection head.
- Palette: categories from the registry, last 5 used on top. Slash menu lists registry commands tagged `slash`.

## X03 Find and replace

Extend `@codemirror/search` with a custom panel: plain, regex, case, whole word; scope selection, section, document; result list with checkboxes and capture-group preview; `Replace checked` is one isolated transaction. `Skip code and URLs` filters matches by syntax node type. Reject patterns that take over 200 ms on the document (run in a worker with a timeout).

## X04 Tables, assets, smart paste

- Table grid editor over the existing `tables.ts` model: add, remove, move rows and columns, alignment, sort, CSV and TSV paste. Round-trip test: parse then serialise any fixture table preserves cell content, alignment and escaped pipes. Writes only the table's range.
- Assets: drop or paste copies into `assets/` as `<slug>-<sha256[..8]>.<ext>` (same bytes reuse the file), inserts a relative link, asks for alt text. Panel lists missing and unused; deleting is to the OS trash with confirmation. Reject paths escaping the workspace.
- Smart paste: detect HTML, TSV, fenced chat output and code; offer Keep Markdown, Plain text, Convert table, As code block, Clean up (existing `cleanup_ai_paste`). Remember the choice per type. `Mod-Shift-v` always pastes plain.

## X05 Diagnostics with fixes

P07 added `fix: {id, args}` to `DocumentDiagnostic`. Handle the ids `addAltText`, `createFile`, `addCitation`, `fixHeadingLevel`, `addFrontMatter`, `resolveTodo`. A TypeScript handler per id produces a `ChangeSpec`, applied through `EditorSession` (one undo). Badges for TODO, unresolved citation and missing figure in preview jump to source.

## X06 Reading mode and focus

- Reading: rendered primary, measure 60 to 75 characters with width control, TOC rail with current-section highlight, progress, hover cards for citations, footnotes, glossary and cross-references (keyboard focusable), comment markers, `Edit this section` (F05 line), `Ask about this section`.
- Reading aids: summarise, explain selection, what changed since a release (S03), what needs review (C05, no model), claims without evidence (C06). Summaries carry section links; a sentence whose link does not resolve is dropped. Answers appear in the right rail and never modify the document.
- Focus: dim blocks other than the active one (opacity 0.35 only where contrast stays at 4.5:1, else muted colour), typewriter scroll (exists in writer mode: expose as its own toggle).
- Comfort: font size, line height, high contrast, optional OpenDyslexic (bundle with licence note).

## X07 Knowledge features (v2 Phase 13)

Extend, do not rebuild.

- Links: `[[doc#Heading]]`, `![[doc#Heading]]`, trailing `^block-id`, `[[doc#^id]]`. Extend `resolve_block_reference` with block ids; embeds expand in the compiler with the include system's cycle detection and depth limit 16, read-only, with a source link. Missing target: diagnostic with `createFile` fix.
- Backlinks and link graph come from the G01 index (add table `links(src, dst, anchor, line)`), replacing directory walks.
- Daily notes: existing commands, registry entry `file.openToday`. Quick capture appends to `inbox.md` using `O_APPEND`, one write call, timestamp and source; AI triage proposes a move as a two-file proposal applied atomically with snapshots.
- Saved searches: `{name, query, tags, pathGlob, status}` in `.neditor/searches.json`.
- Document map: headings, TODOs, citations, comments as an indented SVG tree with click to navigate. No graph library.

## X08 Long-document references and merge

TOC, list of figures, list of tables, index: use `generated_sections.rs`; add captions with auto-numbering and `@fig:`, `@tbl:`, `@eq:` cross-reference completion; footnote to endnote switch at export. Mail merge: `run_mail_merge` with a preview of the first 3 records and unresolved-variable diagnostics; built-in fields date, version, author, title, page.

## X09 Recipes

`.neditor/recipes/<slug>.json`: `{template, formatProfile, memory: MemoryEntry[], instructions, sources: string[], exportTarget}`. `New from recipe` creates the document, adds the memory as unreviewed unless the recipe is the user's own, and pins sources. Recipes from untrusted workspaces cannot set instructions or memory (they are prompt content).

## X10 Extensibility design (M9, document only)

Write `docs/plugin-design.md`: manifest `{name, version, permissions: [readDocument, proposeEdit, readWorkspace, network:<host>, exec], commands, panels, transforms}`; plugins run in a sandboxed iframe or WASM with message passing; edits only as proposals; evaluate MCP as the tool interface for I09 with the same permission and plan-approval rules. No plugin code executes until a security review accepts the document.

**M8 demo:** new document from a recipe, paste a spreadsheet, drop an image, regex replace in a section, fix three diagnostics, read in reading mode with keyboard only, capture a note, embed a block.

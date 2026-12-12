# X: Experience, editing power, knowledge (M8, M9)

Rules for every task in this file:

- Each user action is a registered command (F06). Buttons call the command; they hold no logic of their own.
- Programmatic edits go through `EditorSession.apply` (F04), one transaction per user action.
- New components live in `src/components/<area>/`, pure logic in `src/lib/<area>/`, `invoke` callers in `src/composables/`. `src/App.vue` gains mount points only and its line count must not grow.
- Every control is reachable by keyboard with a visible focus ring, transitions are disabled under `prefers-reduced-motion: reduce`, and `pnpm run check:a11y` passes.
- New shortcuts below were checked against `handleShortcut` and `editorExtensions` in `src/App.vue`. `Mod` is Command on macOS and Ctrl elsewhere.

## X01 Calm layout

One layout for the three existing `uiMode` values: top bar, left rail, editor, right rail, status bar. No panel is removed.

| Rail | Tabs shown | Under `More` |
| --- | --- | --- |
| left | `files`, `outline`, `search` | `backlinks`, `tasks`, `daily-notes`, `templates` |
| right | `ai`, `review`, `diagnostics`, `references`, `exports` | `versioning`, `layout`, `tables` |
| top bar menu | | `help`, `settings` |

Tab labels: Files, Outline, Search, AI, Comments (id `review`), Issues (id `diagnostics`), Sources (id `references`), Export (id `exports`). The other ids keep the labels in `PANEL_LABELS`.

| Mode | Left rail | Right rail | Toolbar |
| --- | --- | --- | --- |
| `writer` | closed | closed | hidden |
| `pilot` | open | closed | hidden |
| `workbench` | open | open | shown |

A rail the user opens or closes keeps that choice per mode.

### X01.1 Model rail state
- **Milestone:** M8
- **Depends:** F06
- **Files:**
  - new `src/lib/layout/rails.ts`
  - new `tests/layout-rails.test.ts`
  - modify `src/types.ts`
  - modify `src/lib/uiPreferences.ts`
  - modify `src/stores/documents.ts`
- **Steps:**
  1. Add `search` and `ai` to `SidebarPanel`.
  2. In `rails.ts` export `type Side = "left" | "right"`, `LEFT_PRIMARY`, `LEFT_MORE`, `RIGHT_PRIMARY`, `RIGHT_MORE` as in the table, `sideOf(panel): Side | "menu"`, and `type RailState = { leftOpen: boolean; rightOpen: boolean; leftPanel: SidebarPanel; rightPanel: SidebarPanel; leftWidth: number; rightWidth: number }`.
  3. `defaultRails(mode)` follows the mode table, with `leftPanel: "files"`, `rightPanel: "ai"`, widths 240 and 320. `clampWidth` limits to 160 to 480.
  4. `showPanel(state, panel)` sets the panel and opens its rail.
  5. Replace `sidebar`, `activeSidebarTab` and `sidebarLayout` in the store with `rails: Record<UiMode, RailState>`. Keep a getter and setter named `sidebar` that read the last shown panel and call `showPanel`, so existing assignments keep working.
  6. In `uiPreferences.ts` migrate a saved `sidebar` value into the matching rail of each mode and drop `sidebarLayout`.
- **Tests:** `tests/layout-rails.test.ts`: every old panel id has a side; showPanel opens the right rail; widths clamp; saved sidebar migrates
- **Accept:** `pnpm run test:unit` passes and a preference file with `sidebar: "tables"` opens the right rail on Tables.
- **Done:** 2026-12-11

The store now owns `rails` and a `sidebar` getter/setter compatibility accessor (`showPanel`). `sidebarLayout` and `activeSidebarTab` stay as legacy fields until X01.2 replaces the sidebar UI.

### X01.2 Split the sidebar into two rails
- **Milestone:** M8
- **Depends:** X01.1
- **Files:**
  - new `src/components/layout/Rail.vue`
  - new `src/components/layout/AiPanel.vue`
  - new `e2e/layout.spec.ts`
  - modify `src/components/Sidebar.vue`
  - modify `src/App.vue`
- **Steps:**
  1. `Rail.vue` props: `side: Side`, `open: boolean`, `panel: SidebarPanel`, `width: number`. Emits: `update:panel`, `update:open`, `update:width`. Markup: `<aside :aria-label="side === 'left' ? 'Navigation' : 'Tools'">`, a `role="tablist"` of primary tabs, then the `More` select that `Sidebar.vue` has today. Left and Right arrow keys move between tabs.
  2. The resize handle is `onSidebarResizeStart` moved from `Sidebar.vue`, mirrored on the right, with `role="separator"` and arrow keys that change width by 16 px.
  3. Reduce `Sidebar.vue` to a `panel` prop and the existing panel switch. Delete its tab strip, activity-bar header and collapse button. Load every component in `src/panels/sidebar/` with `defineAsyncComponent`.
  4. `AiPanel.vue` lists enabled registry commands of category `AI` as buttons, in registry order. Empty text: `No AI actions are available. Check AI settings.`
  5. Mount two `Rail` instances in `App.vue` and remove `selectActivityGroup` and the activity-bar markup. Keep `Mod-1` to `Mod-7` in `pilot` mode: move `ACTIVITY_GROUPS` into `src/lib/layout/rails.ts`, and each digit calls `showPanel` with the first panel of its group, or the next panel of the group when one of them is already shown (today's cycling). `Mod-b` toggles the left rail (`view.toggleLeftRail`) and `Mod-Alt-b` the right (`view.toggleRightRail`).
  6. Below 900 px window width an open rail overlays the editor, closes on `Escape`, and returns focus to the editor.
- **Tests:** `e2e/layout.spec.ts`: each panel opens from its rail; one panel per rail; Mod-b and Mod-Alt-b toggle; Mod-2 shows and then cycles its group; width 800 overlays and Escape closes
- **Accept:** `pnpm run test:e2e` passes and all 15 former panels are reachable.

### X01.3 Add the top bar and trim the status bar
- **Milestone:** M8
- **Depends:** X01.2, F03
- **Files:**
  - new `src/components/layout/TopBar.vue`
  - modify `src/components/StatusBar.vue`
  - modify `src/components/Toolbar.vue`
  - modify `src/App.vue`
  - modify `e2e/layout.spec.ts`
- **Steps:**
  1. `TopBar.vue` props: `title: string`, `saveState: SaveState`, `mode: UiMode`. Emits: `rename`, `cycle-mode`, `export`, `share`, `open-menu`. Order left to right: title, save state word, mode button (`Writer`, `Pilot`, `Workbench`), `Export`, `Share`, menu button `⋯` holding Help and Settings.
  2. Render `Toolbar.vue` only in `workbench`. Remove the writer status strip markup and its `writerStripIdle` state from `App.vue`.
  3. `StatusBar.vue` shows, in order: word count; save state (`Saved 12:04`, `Saving…`, `Not saved`, `Save failed`); diagnostics button (`No issues` or `3 issues`, opens Issues); jobs button; `store.statusMessage`. Keep the conflict buttons. Move keymap mode, preview timing and watch status into a `title` tooltip on the save state.
  4. Time uses `Intl.DateTimeFormat` with `hour: "2-digit", minute: "2-digit"`.
- **Tests:** `e2e/layout.spec.ts`: typing shows Not saved then Saved with time; issues button opens Issues; toolbar absent in writer mode
- **Accept:** `pnpm run test:e2e` passes; the `ai-design-check` gate reports no errors on the changed components.

### X01.4 List background jobs in one popover
- **Milestone:** M8
- **Depends:** X01.3
- **Files:**
  - new `src/lib/layout/jobs.ts`
  - new `src/components/layout/JobsPopover.vue`
  - new `tests/layout-jobs.test.ts`
  - modify `src/components/StatusBar.vue`
  - modify `src/stores/documents.ts`
- **Steps:**
  1. `type Job = { id: string; kind: "compile" | "export" | "index" | "agent"; title: string; progress: number | null; state: "running" | "done" | "failed" | "cancelled"; error?: string }`. Export pure reducers `upsertJob` and `finishJob`; keep at most 20 finished jobs.
  2. The store exposes `jobs` and `registerJob(job, cancel?: () => void)`. Feed it from the existing `compileProgress` and `exportProgress` writers and `cancelActiveCompile`. Index (G01) and agent runs (I09) call `registerJob`.
  3. Button copy: `1 job running`, `2 jobs running`, `Jobs` when idle. Popover rows: title, `<progress>`, `Cancel`. Empty text: `Nothing running.` `Escape` closes.
- **Tests:** `tests/layout-jobs.test.ts`: upsert replaces by id; finished list capped at 20; cancelled job cannot return to running
- **Accept:** `pnpm run test:unit` passes; cancelling an export from the popover stops it.

## X02 Create flow and selection bar

### X02.1 Offer starting points on an empty document
- **Milestone:** M8
- **Depends:** X01.3
- **Files:**
  - new `src/components/create/EmptyState.vue`
  - new `e2e/create.spec.ts`
  - modify `src/components/EditorPane.vue`
  - modify `src/App.vue`
- **Steps:**
  1. Show `EmptyState` over the editor when the document text is empty and has no path. Props: `recent: { path: string; title: string }[]` (at most 5). Emits: `template`, `guided`, `import`, `open(path)`.
  2. Copy: heading `Start a document`; buttons `Use a template`, `Draft with AI`, `Import a file`; list heading `Recent`. Footer: `Or just start typing.`
  3. The overlay has `pointer-events: none` outside its buttons, so a click places the cursor. It disappears on the first character.
  4. `template` shows the Templates panel; `guided` runs `ai.guidedCreate` (X02.3); `import` calls the existing open-file flow.
- **Tests:** `e2e/create.spec.ts`: overlay on new document; typing removes it; recent entry opens
- **Accept:** `pnpm run test:e2e` passes.

### X02.2 Generate and parse an outline
- **Milestone:** M8
- **Depends:** R02, I04, Q01
- **Files:**
  - new `src/lib/create/outline.ts`
  - new `tests/create-outline.test.ts`
- **Steps:**
  1. `type Brief = { prompt: string; documentType?: string; audience?: string; goal?: string; length?: "short" | "medium" | "long"; tone?: string; sources: string[] }`. Length maps to 600, 1500, 4000 words **[tunable]**.
  2. `type Outline = { sections: { title: string; intent: string; targetWords: number }[] }`. Export its JSON schema (all three fields required, 1 to 30 sections, no extra properties) for `GenerateRequest.json_schema`.
  3. `parseOutline(text): Outline | { error: string }` strips one surrounding code fence, parses, validates, and rejects empty or duplicate titles.
  4. `needsQuestions(brief)` is true when the prompt has fewer than 15 words and `documentType` or `goal` is missing.
  5. `outlineToMarkdown(outline)` writes `## <title>` plus `<!-- intent: … -->` per section.
- **Tests:** `tests/create-outline.test.ts`: fenced JSON parses; duplicate title rejected; short prompt needs questions; markdown has one heading per section
- **Accept:** `pnpm run test:unit` passes.
- **Done:** 2026-12-11

### X02.3 Build the guided create dialog
- **Milestone:** M8
- **Depends:** X02.2, I05
- **Files:**
  - new `src/components/create/GuidedCreate.vue`
  - new `src/composables/useGuidedCreate.ts`
  - modify `src/App.vue`
  - modify `e2e/create.spec.ts`
- **Steps:**
  1. Step 1 fields, all optional except the prompt: `What do you want to write?`, `Document type` (values of `normalizeDocsLiveDocumentType`), `Audience`, `Goal`, `Length` (`Short`, `Medium`, `Long`), `Tone`, `Sources` (file picker). Buttons: `Make outline`, `Cancel`.
  2. When `needsQuestions` is true, show up to 4 questions from `buildDocsLiveQuestionnaire` before generating, each with `Skip`.
  3. Step 2 is an editable list: title, intent, target words; `Add section`, `Remove`, `Move up`, `Move down`; button `Approve outline`. No section text is generated before this click.
  4. On approval insert `outlineToMarkdown` through `EditorSession`, then request each section in order. Each result is its own `Proposal` (I04) targeting that section, so accepting or rejecting one leaves the others.
  5. `Stop` calls `ai_cancel`; finished proposals stay.
  6. On `ai.*` errors keep the dialog and all inputs and show the message with `Retry`.
  7. Register `ai.guidedCreate`, title `Draft a new document`.
- **Tests:** `e2e/create.spec.ts`: no draft request before approval; three sections give three proposals; error keeps inputs
- **Accept:** `pnpm run test:e2e` passes with the mocked provider.

### X02.4 Show a selection bar
- **Milestone:** M8
- **Depends:** I05, I07, C05, S01
- **Files:**
  - new `src/lib/editor/selectionBar.ts`
  - new `e2e/selection-bar.spec.ts`
  - modify `src/App.vue`
- **Steps:**
  1. A CodeMirror extension using the same `showTooltip` mechanism as the I05 bar. State field plus a view plugin that sets it 150 ms **[tunable]** after the last selection change with `from !== to`.
  2. Hide while a pointer button is down, while the I05 bar is open, and when the selection is empty.
  3. Place above the first selected line when the head is at the start of the range, below the last line when the head is at the end, so it never covers the head.
  4. Buttons: `Augment`, `Rewrite`, `Tighten`, `Cite`, `Comment`, `Copy as prompt`. Each runs the I07 or C command of that action by id; a disabled command is omitted.
  5. `Copy as prompt` is `edit.copyAsPrompt`: writes the selection, its heading path and the document title to the clipboard after `redact()` (S01).
  6. `Escape` hides it until the selection changes. `Mod-Alt-k` moves focus into it.
  7. Add the extension to the list returned by `editorExtensions`.
- **Tests:** `e2e/selection-bar.spec.ts`: appears after selection settles; absent during drag; Escape hides; copy as prompt redacts a key
- **Accept:** `pnpm run test:e2e` passes.
- **Done:** 2026-12-11

The bar's actions run registered commands and unavailable ones are omitted. The copy redaction is verified in `tests/selection-prompt.test.ts` (the headless browser's clipboard write is not observable), while the e2e covers appearance, pointer-down hiding, Escape and the action buttons.

### X02.5 Drive palette and slash menu from the registry
- **Milestone:** M8
- **Depends:** F06
- **Files:**
  - new `src/lib/commands/recent.ts`
  - new `tests/commands-recent.test.ts`
  - modify `src/components/CommandPalette.vue`
  - modify `src/App.vue`
- **Steps:**
  1. `pushRecent(list, id, cap = 5)` moves `id` to the front. Persist in local storage key `neditor.recentCommands`.
  2. With an empty query the palette shows `Recent`, then one group per registry `category`. With a query it shows one ranked list using `commandSearchText`.
  3. The slash picker lists commands whose `keywords` include `slash`; replace the `cmd.id` branches in `runSlashCmd` with `run(ctx)`. Register each existing snippet entry as `insert.<id>` with keyword `slash`.
  4. `/` at the start of an empty line opens the picker in all three modes (today only `writer`).
- **Tests:** `tests/commands-recent.test.ts`: cap and move to front; `e2e/create.spec.ts` stays green
- **Accept:** `pnpm run test:unit && pnpm run test:e2e` pass.
- **Done:** 2026-12-11

`e2e/create.spec.ts` does not exist yet (X02.3 creates it), so only the unit tests run for this task. The recent list is in local storage `neditor.recentCommands`; the slash picker lists registry commands whose keywords include `slash` (snippet entries are registered as `insert.<id>`), and `/` opens the picker in every mode.

## X03 Find and replace

### X03.1 Compute matches
- **Milestone:** M8
- **Depends:** F04
- **Files:**
  - new `src/lib/search/find.ts`
  - new `tests/search-find.test.ts`
- **Steps:**
  1. `type FindQuery = { text: string; replace: string; regex: boolean; caseSensitive: boolean; wholeWord: boolean; skipCodeAndUrls: boolean }`; `type Match = { from: number; to: number; insert: string }`.
  2. `findMatches(doc, query, range, excluded: {from,to}[], limit = 5000): Match[] | { error: string }`. Plain text is regex-escaped. Flags `gum`, plus `i` when not case sensitive. Whole word wraps in `(?<![\p{L}\p{N}_])` and `(?![\p{L}\p{N}_])`.
  3. In regex mode `insert` expands `$1` to `$99`, `$<name>`, `$&`, `$$`, and `\n`, `\t`. In plain mode `insert` is `replace` unchanged.
  4. Drop matches that overlap any excluded range. Advance by one code point after a zero-length match.
- **Tests:** `tests/search-find.test.ts`: capture groups expand; whole word with accented text; excluded range skipped; zero-length pattern terminates; invalid regex returns error
- **Accept:** `pnpm run test:unit` passes.
- **Done:** 2026-12-11

### X03.2 Run regular expressions in a worker
- **Milestone:** M8
- **Depends:** X03.1
- **Files:**
  - new `src/lib/search/protocol.ts`
  - new `src/composables/findWorker.ts`
  - new `src/composables/useFind.ts`
  - new `e2e/search.spec.ts`
- **Steps:**
  1. The worker takes `{ id, doc, query, range, excluded }` and returns `{ id, result }`; both types live in `protocol.ts`.
  2. `useFind` posts 120 ms after input. If no reply in 200 ms **[tunable]** for a regex query, `terminate()`, start a fresh worker and report `This pattern is too slow. Simplify it.` Plain queries get 2000 ms.
  3. Ignore replies whose `id` is not the latest.
  4. Excluded ranges come from `syntaxTree(state)`: nodes `FencedCode`, `CodeBlock`, `InlineCode`, `URL`. Call `ensureSyntaxTree(state, doc.length, 500)` first.
  5. Scope ranges: `selection` is the main selection, `section` is `sectionAt(outline(state), head)`, `document` is everything.
- **Tests:** `e2e/search.spec.ts`: `(a+)+$` on a long line reports too slow and the editor stays responsive
- **Accept:** `pnpm run test:e2e` passes.

### X03.3 Build the find panel
- **Milestone:** M8
- **Depends:** X03.2, X01.2
- **Files:**
  - new `src/components/search/FindPanel.vue`
  - modify `src/components/Sidebar.vue`
  - modify `src/App.vue`
  - modify `e2e/search.spec.ts`
- **Steps:**
  1. The `search` panel renders `FindPanel`: fields `Find`, `Replace with`; toggles `Regex`, `Match case`, `Whole word`, `Skip code and URLs` (on by default); scope radio `Selection`, `Section`, `Document`.
  2. Results are rows with a checkbox (checked), line number, and the line with the old text struck through and the new text inserted. Render 200 rows and a `Show more` button. Header: `12 matches`, `No matches`, `More than 5000 matches. Narrow the search.`
  3. `Replace checked` calls `EditorSession.apply` once with every checked change, `isolate: true`, `userEvent: "input.replace.all"`. Recompute first and abort with `The document changed. Review the matches again.` when the revision differs.
  4. `Enter` in `Find` goes to the next match, `Shift-Enter` to the previous, `Mod-Enter` in `Replace with` replaces checked.
  5. Register `edit.find` with `Mod-f`: shows the panel and seeds it from the selection. Remove `searchKeymap`'s `Mod-f` binding and replace the three `openSearchPanel` call sites with the command. Keep `selectNextOccurrence`.
- **Tests:** `e2e/search.spec.ts`: unchecked row survives; one undo restores all; section scope leaves other sections
- **Accept:** `pnpm run test:e2e` passes.

## X04 Tables, assets, smart paste

The Tables panel already adds, removes, duplicates, moves and sorts rows and columns and imports spreadsheets. Extend it; do not write a second grid.

### X04.1 Make table round trips lossless
- **Milestone:** M8
- **Depends:** F04, X01.2
- **Files:**
  - new `tests/tables-roundtrip.test.ts`
  - modify `src/lib/tables.ts`
  - modify `src/panels/sidebar/TablesPanel.vue`
  - modify `src/App.vue`
- **Steps:**
  1. Test that `parseMarkdownTables` then `tableDraftMarkdown` preserves cell text, alignment, `\|`, inline code containing `|`, empty cells and leading indentation. Fix each failure in `tables.ts`.
  2. Add `tableChange(text, table, draft): { from: number; to: number; insert: string }` covering only the table lines.
  3. `applyTableDraft` and `applyTableTextCellEdit` apply `tableChange` through `EditorSession` instead of replacing the whole document text.
  4. The existing per-column `Align` select is unchanged; add a snapshot-free round-trip case for each of its values.
  5. Pasting TSV or CSV into a grid cell fills from that cell, growing rows and columns, using `tableDraftFromPasteText`.
- **Tests:** `tests/tables-roundtrip.test.ts`: escaped pipe; code span pipe; alignment kept; change range touches only the table
- **Accept:** `pnpm run test:unit` passes and one undo reverts a grid apply.

### X04.2 Import assets safely
- **Milestone:** M8
- **Depends:** F02
- **Files:**
  - new `src-tauri/src/assets.rs`
  - new `tests/fixtures/ipc/import_asset.json`
  - modify `src-tauri/src/lib.rs`
- **Steps:**
  1. Command `import_asset({ documentPath, workspaceRoot, source: {kind:"path", path} | {kind:"bytes", base64, extension}, name }) -> { relativePath, reused }`.
  2. Allowed extensions: `png`, `jpg`, `jpeg`, `gif`, `webp`, `svg`. Verify magic bytes (SVG: first element is `<svg`). Limit 25 MB.
  3. Target `<document dir>/assets/<slug>-<first 8 hex of SHA-256>.<ext>`; slug is lower case ASCII letters, digits and hyphens, at most 48 characters, default `image`.
  4. If any file in `assets/` ends with `-<hash8>.<ext>` and has equal bytes, return it with `reused: true`.
  5. Canonicalise the document directory; require it inside `workspaceRoot` when one is set; refuse an `assets` symlink that resolves outside. Write to a temporary file in the same directory, then rename.
- **Tests:** `#[cfg(test)]` in `src-tauri/src/assets.rs`: same bytes reuse; wrong magic rejected; symlinked assets directory rejected; fixture shape serialises
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes.
- **Done:** 2026-12-11

### X04.3 Handle image drop and paste
- **Milestone:** M8
- **Depends:** X04.2, F04
- **Files:**
  - new `src/composables/useAssets.ts`
  - new `src/components/assets/AltTextPrompt.vue`
  - new `e2e/assets.spec.ts`
  - modify `src/App.vue`
- **Steps:**
  1. Tauri intercepts file drops, so subscribe to `getCurrentWebview().onDragDropEvent`. Divide the position by `devicePixelRatio` and use `view.posAtCoords`; ignore drops outside the editor.
  2. In the editor `paste` DOM handler, take image entries from `clipboardData.files`.
  3. Unsaved document: toast `Save the document before adding images.` and do nothing.
  4. `AltTextPrompt` props: `fileName`. Emits `confirm(alt)`, `cancel`. Label `Describe this image`, buttons `Insert`, `Insert without description`, `Cancel`.
  5. Insert a Markdown image link (typed text as alt, `relativePath` as target) at the position, one transaction. Percent-encode spaces and parentheses.
- **Tests:** `e2e/assets.spec.ts`: pasted PNG inserts relative link; cancel inserts nothing; unsaved document refuses
- **Accept:** `pnpm run test:e2e` passes.

### X04.4 List missing and unused assets
- **Milestone:** M8
- **Depends:** X04.3, X01.2
- **Files:**
  - new `src/components/assets/AssetList.vue`
  - modify `src-tauri/src/assets.rs`
  - modify `src-tauri/Cargo.toml`
  - modify `docs/dependency-admission.md`
  - modify `src/panels/sidebar/FilesPanel.vue`
- **Steps:**
  1. Add the `trash` crate (MIT) and record it in the dependency admission file.
  2. `audit_assets(workspaceRoot) -> { missing: {document, line, link}[], unused: {path, bytes}[] }`: scan workspace documents for Markdown image links and `<img src>`; compare with files under any `assets/` directory.
  3. `trash_asset(workspaceRoot, relativePath)` canonicalises, requires an `assets/` component and containment, then moves to the OS trash.
  4. `AssetList` has sections `Missing` (click opens the line) and `Unused` (`Move to Trash`). Confirm text: `Move "<name>" to the Trash?`
- **Tests:** `#[cfg(test)]` in `src-tauri/src/assets.rs`: referenced file not unused; path with `..` refused
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes.
- **Done:** 2026-12-11

### X04.5 Offer paste conversions
- **Milestone:** M8
- **Depends:** X04.1, F04
- **Files:**
  - new `src/lib/paste/detect.ts`
  - new `src/lib/paste/htmlTable.ts`
  - new `src/components/assets/PasteChoice.vue`
  - new `tests/paste-detect.test.ts`
  - new `e2e/paste.spec.ts`
  - modify `src/App.vue`
- **Steps:**
  1. `detectPaste(text, html): "table" | "chat" | "code" | "html" | "plain"`, first match wins: HTML with `<table` or at least 2 lines with equal non-zero tab counts is `table`; text with an assistant preamble line or an outer ```` ```markdown ```` fence is `chat`; 3 or more lines where over 60% end in `;{}()` or start with 2 spaces is `code`; other non-empty HTML is `html`.
  2. `plain` pastes natively. Other types insert the plain text at once, then show `PasteChoice` below it: `Keep Markdown`, `Plain text`, `Convert to table`, `As code block`, `Clean up`. Show only choices that apply. Choosing one replaces the pasted range in a second transaction.
  3. `htmlTable.ts` parses the first table's rows without the DOM (tag scanner, entities decoded) into `tableDraftFromRows`.
  4. `Clean up` calls `previewAiPaste` and inserts `cleaned_markdown`.
  5. Remember the choice per type in local storage `neditor.pasteChoice` and apply it automatically next time, with a toast `Pasted as table. Undo to keep the original.`
  6. `edit.pastePlain`, `Mod-Shift-v`: `navigator.clipboard.readText()` inserted unchanged. On rejection toast `Clipboard unavailable. Paste, then choose Plain text.`
- **Tests:** `tests/paste-detect.test.ts`: TSV is table; fenced chat; code; single tab line is plain. `e2e/paste.spec.ts`: spreadsheet paste converts; one undo returns raw text
- **Accept:** `pnpm run test:unit && pnpm run test:e2e` pass.

## X05 Diagnostics with fixes

P07 adds `fix: { id, args }` to `DocumentDiagnostic`. This group fixes the contract for `args` (all line numbers 1-based):

| `id` | `args` | Edit |
| --- | --- | --- |
| `addAltText` | `{line, src}` | put typed text inside the empty `![]` for `src` |
| `createFile` | `{path}` | create the file with `# <file stem>`; no document edit |
| `addCitation` | `{key}` | append a BibTeX stub `@misc{key, title = {TODO}}` to the front matter `bibliography` file, or open Sources when there is none |
| `fixHeadingLevel` | `{line, level}` | rewrite the heading's `#` run |
| `addFrontMatter` | `{key}` | add the key with the typed value, creating the block |
| `resolveTodo` | `{line}` | delete the TODO marker, keeping other text on the line |

### X05.1 Compute fix edits
- **Milestone:** M8
- **Depends:** P07, F04
- **Files:**
  - new `src/lib/diagnostics/fixes.ts`
  - new `tests/diagnostics-fixes.test.ts`
- **Steps:**
  1. `type FixResult = { kind: "edit"; changes: {from,to,insert}[] } | { kind: "createFile"; path: string; content: string } | { kind: "appendFile"; path: string; content: string } | { kind: "open"; panel: "references" } | { kind: "stale" }`.
  2. `computeFix(doc: string, fix, input?: string): FixResult`, one function per id in the table. Return `stale` when the line no longer holds the expected construct. Unknown ids return `stale`.
- **Tests:** `tests/diagnostics-fixes.test.ts`: one case per id; shifted line is stale; front matter created when absent
- **Accept:** `pnpm run test:unit` passes.
- **Done:** 2026-12-11

### X05.2 Apply fixes from Issues and preview
- **Milestone:** M8
- **Depends:** X05.1, F05, X01.2
- **Files:**
  - new `src/composables/useDiagnosticFix.ts`
  - new `e2e/diagnostics.spec.ts`
  - modify `src/panels/sidebar/DiagnosticsPanel.vue`
  - modify `src/components/PreviewPane.vue`
- **Steps:**
  1. A diagnostic with `fix` gets a button: `Add description`, `Create file`, `Add source`, `Fix level`, `Add field`, `Clear TODO`.
  2. `edit` goes through `EditorSession.apply` (`userEvent: "input.fix"`). File results use the existing write commands with workspace containment; `createFile` never overwrites. `stale` toasts `This issue has changed. Recompiling.` and recompiles.
  3. For a diagnostic in an included file, open that file first.
  4. In the preview add a badge button to elements whose `data-source-line` matches a TODO, unresolved citation or missing figure diagnostic: `TODO`, `No source`, `Missing image`. Activating it moves the cursor to the line.
- **Tests:** `e2e/diagnostics.spec.ts`: three fixes then three undos; badge jumps to source
- **Accept:** `pnpm run test:e2e` passes.

## X06 Reading and focus

### X06.1 Add reading mode
- **Milestone:** M8
- **Depends:** F05, X01.3
- **Files:**
  - new `src/components/reading/ReadingView.vue`
  - new `src/components/reading/TocRail.vue`
  - new `e2e/reading.spec.ts`
  - modify `src/components/PreviewPane.vue`
  - modify `src/App.vue`
- **Steps:**
  1. `view.reading` (`Mod-Alt-r`) shows `ReadingView` in place of editor and rails. `Escape` returns, restoring the cursor.
  2. `ReadingView` props: `html`, `outline: Section[]`. Emits `edit(line)`, `ask(sectionId)`, `exit`. It renders through the existing preview component so sanitising is shared.
  3. Measure: `max-width: 68ch`; a `Width` control with `Narrow` 60ch, `Normal` 68ch, `Wide` 75ch.
  4. `TocRail` highlights the heading nearest the top (IntersectionObserver). A thin `<progress aria-label="Reading progress">` shows scroll position.
  5. Each heading has `Edit this section` and `Ask about this section`, visible on hover and focus.
  6. Comment markers sit in the margin by `data-source-line`; activating one opens Comments.
- **Tests:** `e2e/reading.spec.ts`: whole flow by keyboard only; edit section lands on its heading; reduced motion has no smooth scroll
- **Accept:** `pnpm run test:e2e && pnpm run check:a11y` pass.

### X06.2 Show hover cards
- **Milestone:** M8
- **Depends:** X06.1
- **Files:**
  - new `src/components/reading/HoverCard.vue`
  - modify `src/components/reading/ReadingView.vue`
  - modify `e2e/reading.spec.ts`
- **Steps:**
  1. Triggers: citation, footnote reference, glossary term, cross-reference. Content comes from the compile result (bibliography entry, footnote body, glossary definition, target caption or heading).
  2. Open after 300 ms hover or on focus; close on `Escape`, blur, or pointer leaving both trigger and card. The card is `role="tooltip"` linked by `aria-describedby`.
- **Tests:** `e2e/reading.spec.ts`: card on keyboard focus; Escape closes card before leaving reading mode
- **Accept:** `pnpm run test:e2e` passes.

### X06.3 Add reading aids
- **Milestone:** M8
- **Depends:** X06.1, I04, C05, C06, S03
- **Files:**
  - new `src/lib/reading/summary.ts`
  - new `src/components/reading/ReadingAids.vue`
  - new `tests/reading-summary.test.ts`
- **Steps:**
  1. Right-hand drawer with buttons `Summarise`, `Explain selection`, `What changed since release`, `What needs review`, `Claims without evidence`. It never edits the document.
  2. `Summarise` asks for sentences ending in `[[§<sectionId>]]`. `filterSummary(text, ids)` drops every sentence with no marker or an unknown id and turns the rest into section links.
  3. `What changed` shows the S03 change summary against the latest release; with none: `No release yet.`
  4. `What needs review` lists the C05 queue without calling a model.
  5. `Claims without evidence` runs that C06 pass and lists its findings.
  6. Model buttons are disabled with `Set up AI in Settings` when no provider is configured.
- **Tests:** `tests/reading-summary.test.ts`: unknown id dropped; unmarked sentence dropped; known id linked
- **Accept:** `pnpm run test:unit` passes and no aid changes the document revision.

### X06.4 Improve focus and comfort settings
- **Milestone:** M8
- **Depends:** F04
- **Files:**
  - new `src/lib/editor/typewriter.ts`
  - new `src/styles/comfort.css`
  - new `public/fonts/OpenDyslexic-Regular.otf`
  - new `public/fonts/OpenDyslexic-OFL.txt`
  - modify `src/stores/documents.ts`
  - modify `src/components/SettingsPanel.vue`
  - modify `src/main.ts`
  - modify `src/App.vue`
- **Steps:**
  1. Keep the existing `focusMode` (`off`, `paragraph`, `sentence`, `Mod-Alt-f`). Dimmed text uses a muted theme colour with at least 4.5:1 contrast, not opacity.
  2. Add `typewriterScroll: boolean` (default true in writer mode, preserving behaviour) and move the centring from the update listener into `typewriter.ts`; command `view.typewriter`.
  3. Settings section `Reading comfort`: `Text size`, `Line height` (existing values), `High contrast` (existing `highContrast`), `Use OpenDyslexic font`.
  4. The font applies to editor, preview and reading view via a root class. Ship the SIL OFL text beside it.
- **Tests:** `tests/frontend-snapshots.test.ts`: comfort controls render with labels
- **Accept:** `pnpm run test:unit && pnpm run check:a11y` pass.

## X07 Knowledge

Syntax: `[[doc]]`, `[[doc#Heading]]`, `[[doc#^id]]`, `[[target|label]]`, and embeds `![[doc#Heading]]`, `![[doc#^id]]`. A block id is `^[A-Za-z0-9-]{1,40}` at the end of a block's last line, preceded by a space. `doc` resolves as a workspace-relative path, with `.md` added when absent, then as a unique file stem; two stems matching is a diagnostic.

### X07.1 Resolve block ids and expand embeds
- **Milestone:** M8
- **Depends:** F05, P07
- **Files:**
  - new `src-tauri/src/embeds.rs`
  - modify `src-tauri/src/block_refs.rs`
  - modify `src-tauri/src/source_mapping.rs`
  - modify `src-tauri/src/html_preview.rs`
  - modify `src-tauri/src/lib.rs`
- **Steps:**
  1. In `resolve_block_reference`, a `heading_id` starting with `^` returns the block carrying that id (paragraph, list item with children, table, or fence followed by the id line), with the id removed. Ignore headings inside code fences.
  2. `expand_includes` also expands a line holding only `![[…]]`, through `embeds.rs`, sharing its cycle detection and `MAX_INCLUDE_DEPTH`. Source map entries point at the embedded file.
  3. Preview wraps an embed in `<div class="embed" data-source-file="…">` with a link `From <file>`; it is read only. Exports drop the wrapper and block ids.
  4. `convert_wiki_links` handles `#` targets, shows `doc › Heading` without brackets, and skips text inside `<code>` and `<pre>`.
  5. A missing target emits a diagnostic `Linked target not found: <target>` with fix `createFile` when the file is missing.
- **Tests:** `#[cfg(test)]` in `src-tauri/src/embeds.rs`: block id resolves; two-file cycle reports once; escape outside workspace refused; code fence link untouched
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes.
- **Done:** 2026-12-11

`^id` block references, `![[...]]` expansion (with the include guards), the preview embed wrapper (`From <file>`), export stripping of markers and block ids (line-preserving), `doc › Heading` wiki links from parser events (P01.2), and the missing-target warning with a `createFile` fix are implemented. Tests: 5 in `embeds.rs` plus compiler tests for expansion, one cycle report, escape refusal and the inline-code exclusion.

### X07.2 Index links for backlinks and graph
- **Milestone:** M8
- **Depends:** G01, X07.1
- **Files:**
  - new `src-tauri/src/link_index.rs`
  - modify `src-tauri/src/backlinks.rs`
  - modify `src-tauri/src/link_graph.rs`
  - modify `src-tauri/src/lib.rs`
- **Steps:**
  1. In the G01 database create `links(src TEXT, dst TEXT, anchor TEXT, line INTEGER)` with an index on `dst`, and `link_files(path TEXT PRIMARY KEY, mtime INTEGER, size INTEGER)`.
  2. `refresh_links(root)` reparses only files whose mtime or size changed and deletes rows of removed files. Wiki links and relative Markdown links count; code does not.
  3. `find_backlinks` and `build_workspace_link_graph` call `refresh_links` and query the table. Their response shapes do not change. `find_unlinked_mentions` is unchanged.
- **Tests:** `#[cfg(test)]` in `src-tauri/src/link_index.rs`: edit updates rows; delete removes rows; results match the previous scanner on a fixture workspace
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes.
- **Done:** 2026-12-11

The `links` and `link_files` tables live in the G01 schema (version 5). `find_backlinks` and `build_workspace_link_graph` take the app handle, refresh the index and query it; their response shapes are unchanged. Backlinks still match by file stem, as the old scanner did, and one backlink is reported per source line.

### X07.3 Capture notes and triage the inbox
- **Milestone:** M8
- **Depends:** I04, F03
- **Files:**
  - new `src-tauri/src/capture.rs`
  - new `src/components/knowledge/QuickCapture.vue`
  - new `src/lib/knowledge/triage.ts`
  - new `tests/knowledge-triage.test.ts`
  - modify `src-tauri/src/lib.rs`
  - modify `src/App.vue`
- **Steps:**
  1. `capture_note(workspaceRoot, text, source)` opens `<root>/inbox.md` in append mode and writes one buffer: `\n- [ ] <RFC 3339 local time> (<source>) <text>\n`, continuation lines indented 2 spaces.
  2. `note.capture` (`Mod-Alt-n`) opens a dialog: textarea `Quick note`, `Save` (`Mod-Enter`), `Cancel`. Source is the active file name or `app`. Toast `Added to inbox.`
  3. `file.openToday` replaces the direct `openTodayNote` bindings (`Mod-Shift-d`).
  4. `ai.triageInbox` asks for `{moves: [{line, target, heading}]}`. `buildTriage` rejects targets outside the workspace and returns a proposal for the inbox and each target.
  5. Applying snapshots every file, writes targets first and the inbox last; any failure restores the snapshots and reports `Triage was not applied.` If the inbox gained lines since the proposal, only matched lines are removed.
- **Tests:** `tests/knowledge-triage.test.ts`: outside target rejected; new inbox line survives; `#[cfg(test)]` in `src-tauri/src/capture.rs`: two appends both present
- **Accept:** `pnpm run test:unit` and `cargo test --manifest-path src-tauri/Cargo.toml --locked` pass.
- **Done:** 2026-12-11

`capture_note` appends one RFC 3339 entry (continuation lines indented two spaces), `QuickCapture.vue` saves with `Mod-Enter`, and `note.capture`, `file.openToday` and `ai.triageInbox` are registry commands. `useTriage` asks the model for moves, builds the proposal with `buildTriage`, snapshots every file, writes targets first and the inbox last, and restores on failure with `Triage was not applied.`; `applyTriage` removes lines by recorded text so new inbox lines survive.

### X07.4 Save searches
- **Milestone:** M8
- **Depends:** X03.3, G01
- **Files:**
  - new `src/lib/knowledge/savedSearch.ts`
  - new `src/components/knowledge/SavedSearches.vue`
  - new `tests/knowledge-saved-search.test.ts`
  - modify `src/components/search/FindPanel.vue`
- **Steps:**
  1. `.neditor/searches.json`: `{version: 1, searches: [{name, query, tags: string[], pathGlob: string, status: string}]}`.
  2. `globMatch` supports `**`, `*`, `?` only. `status` and `tags` match front matter; empty means any.
  3. `FindPanel` gains scope `Workspace` (read-only results from the existing `search_workspace` command) with fields `Tags`, `Path`, `Status` and button `Save search`.
  4. `SavedSearches` lists names with `Run` and `Delete`. An unreadable file shows `Saved searches could not be read.` and is not overwritten.
- **Tests:** `tests/knowledge-saved-search.test.ts`: glob cases; round trip; bad JSON reported
- **Accept:** `pnpm run test:unit` passes.

### X07.5 Draw the document map
- **Milestone:** M8
- **Depends:** F04, C05, X01.2
- **Files:**
  - new `src/lib/knowledge/documentMap.ts`
  - new `src/components/knowledge/DocumentMap.vue`
  - new `tests/knowledge-map.test.ts`
  - modify `src/panels/sidebar/OutlinePanel.vue`
- **Steps:**
  1. `buildMap(outline, todos, citations, comments)` returns a tree: sections as branches, each item under the deepest section containing its offset.
  2. `DocumentMap` renders an indented SVG tree (row 22 px, indent 16 px) with `role="tree"`, arrow key navigation and `Enter` to jump. No graph library.
  3. `OutlinePanel` gets a `List` / `Map` toggle.
- **Tests:** `tests/knowledge-map.test.ts`: item before first heading goes to root; nested section placement
- **Accept:** `pnpm run test:unit` passes.

## X08 References and merge

Generated sections already come from `inject_generated_sections` (contents, figure list, table list, index, glossary). Cross-references use the existing `{@fig:name}`, `{@tbl:name}`, `{@eq:name}` syntax with `{#…}` labels.

### X08.1 Number captions and complete references
- **Milestone:** M8
- **Depends:** F04, P07
- **Files:**
  - new `src/lib/references/labels.ts`
  - new `tests/references-labels.test.ts`
  - modify `src-tauri/src/generated_sections.rs`
  - modify `src-tauri/src/references.rs`
  - modify `src/App.vue`
- **Steps:**
  1. Number figures, tables and equations separately in document order. Captions read `Figure 3: …`; a `{@fig:name}` renders `Figure 3`. `render_caption_list` uses the same numbers.
  2. `collectLabels(text)` returns `{label, kind, caption, number}[]`, skipping code.
  3. A CodeMirror completion source triggers after `{@` and lists labels as `fig:name` with the caption as detail.
  4. `insert.toc`, `insert.figureList`, `insert.tableList`, `insert.index` insert the markers that `generated_section_marker_requested` recognises.
- **Tests:** `tests/references-labels.test.ts`: labels collected; code ignored. `#[cfg(test)]` in `src-tauri/src/references.rs`: numbering follows order
- **Accept:** `pnpm run test:unit` and `cargo test --manifest-path src-tauri/Cargo.toml --locked` pass.

### X08.2 Add endnotes and fields
- **Milestone:** M8
- **Depends:** P06, P07
- **Files:**
  - new `src-tauri/src/fields.rs`
  - modify `src-tauri/src/document_ast.rs`
  - modify `src-tauri/src/lib.rs`
- **Steps:**
  1. Front matter `layout.notes: footnotes | endnotes` (default `footnotes`). `endnotes` moves the `Footnotes` block to the document end under the heading `Notes` in every exporter, keeping numbers.
  2. `fields.rs` replaces `{{date}}`, `{{version}}`, `{{author}}`, `{{title}}` outside code from front matter; `date` falls back to the export date in `YYYY-MM-DD`. `{{page}}` is valid only in header and footer (P07); elsewhere emit a diagnostic.
  3. A missing value stays literal and emits `Field has no value: <name>` with fix `addFrontMatter`.
- **Tests:** `#[cfg(test)]` in `src-tauri/src/fields.rs`: code untouched; missing author diagnostic; endnotes order
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes.
- **Done:** 2026-12-11

### X08.3 Preview mail merge
- **Milestone:** M8
- **Depends:** F06
- **Files:**
  - new `src/components/merge/MailMergeDialog.vue`
  - new `e2e/mail-merge.spec.ts`
  - modify `src-tauri/src/mail_merge.rs`
  - modify `src-tauri/src/lib.rs`
  - modify `src/App.vue`
- **Steps:**
  1. Extract record loading from `run_mail_merge` and add `preview_mail_merge(request) -> {total, records: [{filename, text}] (first 3), unresolved: string[], duplicates: string[]}`.
  2. Parse CSV with quoted multi-line fields across the whole file, replacing the line split.
  3. `run_mail_merge` refuses duplicate or empty filenames and never overwrites an existing file; each becomes an entry in `errors`.
  4. `export.mailMerge` opens the dialog: `Data file (CSV, TSV or JSON)`, `Output folder`, `File name column`, `Preview`, then `Create <n> files`, disabled until previewed. Unresolved text: `No column for: a, b`.
- **Tests:** `#[cfg(test)]` in `src-tauri/src/mail_merge.rs`: multi-line field; duplicate name; unresolved list. `e2e/mail-merge.spec.ts`: create disabled before preview
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` and `pnpm run test:e2e` pass.
- **Done:** 2026-12-11

## X09 Recipes

### X09.1 Define the recipe format
- **Milestone:** M8
- **Depends:** C07, P06, S05
- **Files:**
  - new `src/lib/recipes/recipe.ts`
  - new `tests/recipes-recipe.test.ts`
- **Steps:**
  1. `.neditor/recipes/<slug>.json`: `{version: 1, name, template: string, formatProfile: string | null, memory: MemoryEntry[], instructions: string, sources: string[], exportTarget: string | null}`.
  2. `parseRecipe(json, trusted)` rejects unknown keys, absolute or `..` source paths, files over 256 KB. When not trusted it empties `memory` and `instructions` and returns `stripped: true`.
  3. Every imported memory entry is marked unreviewed unless its author is the local user.
- **Tests:** `tests/recipes-recipe.test.ts`: untrusted strips; traversal rejected; foreign memory unreviewed
- **Accept:** `pnpm run test:unit` passes.
- **Done:** 2026-12-11

### X09.2 Create from and save recipes
- **Milestone:** M8
- **Depends:** X09.1, X02.1
- **Files:**
  - new `src/composables/useRecipes.ts`
  - new `src/components/create/RecipePicker.vue`
  - modify `src/components/create/EmptyState.vue`
  - modify `src/App.vue`
  - modify `e2e/create.spec.ts`
- **Steps:**
  1. `file.newFromRecipe` (button `New from recipe`) lists recipes; choosing one creates an unsaved document from `template`, sets the format profile in front matter, attaches sources and sets the export target.
  2. In an untrusted workspace show `This folder is not trusted, so the recipe's instructions and memory were skipped.`
  3. `file.saveAsRecipe` asks `Recipe name`, previews every field to be stored, and refuses text that `redact()` would change, showing `Remove secrets before saving this recipe.`
  4. Never overwrite without `Replace recipe "<name>"?`
- **Tests:** `e2e/create.spec.ts`: new from recipe fills document; untrusted notice shown
- **Accept:** `pnpm run test:e2e` passes.

## X10 Plugin design

### X10.1 Write the plugin design
- **Milestone:** M9
- **Depends:** I09, Q01, S05
- **Files:**
  - new `docs/plugin-design.md`
- **Steps:**
  1. Specify the manifest `{name, version, apiVersion, permissions, commands, panels, transforms}` with permissions `readDocument`, `proposeEdit`, `readWorkspace`, `network:<host>`, `exec`, each with the prompt text shown at install.
  2. Specify execution: panels in a sandboxed iframe (`sandbox="allow-scripts"`, no same origin) with a `postMessage` API; transforms as WASM with no host imports beyond input and output bytes. `exec` is not grantable in version 1.
  3. Edits are only `Proposal` objects (I04). Untrusted workspaces load no plugin.
  4. Record that MCP is the tool interface for I09 agents and is not the panel API.
  5. Add a threat table (data exfiltration, prompt injection, supply chain, UI spoofing) with the control for each, and state that no plugin code runs until a security review signs off.
  6. Run the `humanizer` pass.
- **Tests:** `node scripts/check-plan.mjs` and the docs-qa gate report no error for the file
- **Accept:** the document exists, every permission has a threat table row, and no code is added.
- **Done:** 2026-12-11

`docs/plugin-design.md` covers the manifest, all five permissions with install prompts, iframe and wasm execution, proposal-only edits, untrusted workspaces, MCP, and a threat table. The humanizer pass is applied, and the text hygiene check reports 0 invisible marks and 0 metadata findings.

## M8 demo

Create a document from a recipe, paste a spreadsheet range, drop an image, regex replace inside one section, fix three diagnostics, read it in reading mode by keyboard only, capture a note, and embed a block.

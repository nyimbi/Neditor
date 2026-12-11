# F: Foundations (M0, M1)

Line numbers are not given here because they drift. Find each named symbol with `rg`.

## F01 Green baseline

### F01.1 Fix the type errors
- **Milestone:** M0
- **Depends:** none
- **Files:**
  - modify `src/App.vue`
  - modify `src/components/CollapsibleAdvanced.vue`
  - modify `src/components/Sidebar.vue`
  - modify `src/composables/useKeybindings.ts`
  - modify `src/panels/AgentWorkspace.vue`
- **Steps:**
  1. If `git status` shows uncommitted work, commit it to a branch named `wip/baseline` after the owner of the changes approves, and branch from the result.
  2. Run `pnpm run check`. At planning time it reported 20 errors in the five files above.
  3. Unused symbols (TS6133, TS6196): delete after `rg` shows no use in the same file's template.
  4. Function type mismatches (TS2322, for example `(icon: ToolbarIconName) => string[]`): change the child prop type to the narrow union and import `ToolbarIconName` into the child.
  5. No `any`, no `@ts-ignore`, no change to any tsconfig.
- **Tests:** `pnpm run check` is the test
- **Accept:** `pnpm run check` exits 0
- **Done:** 2026-12-08

### F01.2 Make unit, build and Rust runs green
- **Milestone:** M0
- **Depends:** F01.1
- **Files:**
  - modify `tests/frontend-unit.test.ts`
- **Steps:**
  1. Run `pnpm run test:unit`, `pnpm exec vite build`, `cargo test --manifest-path src-tauri/Cargo.toml --locked`.
  2. A product bug is fixed in the source. A test that asserts an outdated default is updated, with the reason in the commit message. No test is deleted or skipped.
- **Tests:** the three commands
- **Accept:** all three exit 0
- **Done:** 2026-12-08. Also fixed: blank window at startup, snapshot tests that could not fail, browser tests, and the bugs they found

## F02 Gate, CI, ids, IPC errors

### F02.1 Discover tests and add the gate
- **Milestone:** M0
- **Depends:** F01
- **Files:**
  - modify `package.json`
  - new `scripts/check-app-size.mjs`
  - new `scripts/app-size.limit`
  - new `scripts/clean-tests.mjs`
- **Steps:**
  1. `scripts/clean-tests.mjs`: `fs.rmSync(".tmp-tests", { recursive: true, force: true })`.
  2. `test:unit` becomes `node scripts/clean-tests.mjs && vite build --config vite.snapshot.config.ts && node scripts/tsc-large-stack.mjs -p tsconfig.test.json && node --test ".tmp-tests/tests/**/*.test.js"`. If the snapshot build writes into `.tmp-tests`, the clean step stays first, as shown.
  3. Add `"gate"`: check, test:unit, vite build, `cargo fmt --check`, cargo test, test:e2e, check-app-size, check:deps, check:docs, check:structure.
  4. `check-app-size.mjs`: read the integer in `scripts/app-size.limit`; count newlines in `src/App.vue`. More lines than the limit: exit 1. Fewer: print the new number and exit 1 with `lower the limit`. Equal: exit 0.
  5. Write the current count into `app-size.limit`.
  6. Canary: add a failing test in a new file under `tests/`, confirm `pnpm run test:unit` fails on it, remove it, and paste the output in the pull request.
- **Tests:** the canary in step 6
- **Accept:** `pnpm run gate` exits 0; adding one line to `src/App.vue` makes it fail
- **Done:** 2026-12-08

### F02.2 Run the gate in CI
- **Milestone:** M0
- **Depends:** F02.1
- **Files:**
  - new `.github/workflows/gate.yml`
- **Steps:**
  1. Triggers: `pull_request`, and `push` to `main`. Matrix: `macos-latest`, `ubuntu-24.04`.
  2. Install pnpm (version from `package.json` `packageManager`), Node 24, Rust stable; on Linux the Tauri 2 packages `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`.
  3. Run `pnpm install --frozen-lockfile` then `pnpm run gate`.
- **Tests:** the workflow run on the pull request
- **Accept:** both matrix legs are green
- **Done:** 2026-12-08

### F02.3 Add UUIDv7 ids
- **Milestone:** M0
- **Depends:** F01
- **Files:**
  - new `src/lib/ids.ts`
  - new `tests/ids-uuid7.test.ts`
- **Steps:**
  1. `export function uuid7(now = Date.now()): string`. Fill 16 bytes with `crypto.getRandomValues`; write `now` big-endian into bytes 0 to 5; set the high nibble of byte 6 to `7`; set the top two bits of byte 8 to `10`; format as 8-4-4-4-12 lowercase hex.
  2. No npm dependency.
- **Tests:** `tests/ids-uuid7.test.ts`: version nibble is 7; variant bits are 10; ids from increasing `now` sort lexicographically
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-08

### F02.4 Add the IPC error type
- **Milestone:** M0
- **Depends:** F02.1
- **Files:**
  - new `src-tauri/src/ipc_error.rs`
  - modify `src-tauri/src/lib.rs`
  - new `src/lib/ipc/error.ts`
  - new `tests/fixtures/ipc/error.json`
  - new `tests/ipc-error.test.ts`
- **Steps:**
  1. Rust:

```rust
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IpcError { pub code: &'static str, pub message: String, pub retriable: bool }

impl IpcError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self;  // retriable = false
    pub fn retriable(code: &'static str, message: impl Into<String>) -> Self;
}
```

  2. TypeScript: `export interface IpcError { code: string; message: string; retriable: boolean }` and `export function toIpcError(value: unknown): IpcError`. An object with string `code` and `message` passes through; anything else becomes `{ code: "unknown", message: String(value), retriable: false }`.
  3. The fixture is `{"code":"save.conflict","message":"File changed on disk.","retriable":false}`. A Rust test serialises the same value and compares parsed JSON with the fixture (`include_str!`).
- **Tests:** `tests/ipc-error.test.ts`: fixture passes through; a plain string becomes `unknown`. `#[cfg(test)]` in `ipc_error.rs`: serialisation equals the fixture
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-08

## F03 Save safety

`save_file` already takes `expected_hash` and refuses a changed file, and `saveActive` already opens an external conflict. What is missing: commits can land in the wrong tab, writes are not atomic, the error is matched by message text, and there is no single save state.

### F03.1 Make debounced commits carry their document
- **Milestone:** M0
- **Depends:** F02.1
- **Files:**
  - modify `src/lib/debounce.ts`
  - modify `src/stores/documents.ts`
  - modify `src/App.vue`
  - modify `src/panels/sidebar/TemplatesPanel.vue`
  - modify `tests/frontend-unit.test.ts`
  - new `tests/save-commit.test.ts`
- **Steps:**
  1. Write the failing test first.
  2. `createDebouncedTextCommit(commit: (docId: string, text: string) => void, scheduler, delayMs)` returns:

```ts
schedule(docId: string, text: string): void; // a pending pair for another docId is committed first
flush(): void;                               // commits the pending pair, if any
cancel(): void;
```

  3. Store: `updateText(docId: string, text: string): void`; for an id that is not open, `console.warn` and return. Update every caller found by `rg "updateText\("`.
  4. Call `previewTextCommit.flush()` before every assignment of `activeId`, before save, export and snapshot, and in a `beforeunload` listener.
  5. `flushEditorTextToStore` calls `schedule(active.value.id, text)` then `flush()`.
- **Tests:** `tests/save-commit.test.ts`: with a fake scheduler, type in A and switch to B before 80 ms leaves B byte-identical and A updated; flush with nothing pending commits nothing
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-08

### F03.2 Write atomically and return a coded conflict
- **Milestone:** M0
- **Depends:** F02.4
- **Files:**
  - modify `src-tauri/src/filesystem.rs`
  - modify `src-tauri/src/tests/file_command_tests.rs`
  - modify `src/stores/documents.ts`
- **Steps:**
  1. `save_file` and `save_file_as` return `Result<FileResponse, IpcError>`. A hash mismatch returns code `save.conflict` and writes nothing. Other failures return `save.failed`, retriable.
  2. Add `fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()>`: create `.<name>.<pid>.tmp` in the same directory, write, copy the existing file's permissions, `sync_all`, `rename` over the target; remove the temp file on any error. If the target is a symlink, resolve it first so the link survives.
  3. `isStaleSaveConflict` tests `toIpcError(error).code === "save.conflict"`. Update its definition and every `save_file` caller's error handling.
- **Tests:** `src-tauri/src/tests/file_command_tests.rs`: file changed behind the app gives `save.conflict` and keeps the other writer's bytes; no temp file remains after success or failure; a symlinked target stays a symlink
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-08

### F03.3 Derive one save state
- **Milestone:** M0
- **Depends:** F03.1, F03.2
- **Files:**
  - modify `src/lib/fileLifecycle.ts`
  - modify `src/types.ts`
  - modify `src/stores/documents.ts`
  - modify `src/components/StatusBar.vue`
  - new `tests/save-state.test.ts`
- **Steps:**
  1. Add to `OpenDocument`: `diskHash: string | null`, `saving?: boolean`, `saveError?: string | null`, `external?: "changed" | "conflict" | null`, `lastSaveWasAuto?: boolean`. `diskHash` is only ever copied from a Rust `hash` field; it is never computed in TypeScript.
  2. Set `diskHash` on open, save and revert; `null` for untitled documents. `saveActive` passes it as `expected_hash` for an existing file. Autosave never sends `null` for an existing path.
  3. In `fileLifecycle.ts`:

```ts
export type SaveState = "unsaved" | "dirty" | "saving" | "saved" | "autosaved"
  | "failed" | "externalChange" | "conflict";
export function saveState(doc: OpenDocument): SaveState;
```

  Precedence, first match: `external === "conflict"`; `external === "changed"`; `saving`; `saveError`; `path === null` gives `unsaved`; `dirty`; `lastSaveWasAuto` gives `autosaved`; else `saved`.
  4. The status bar renders this value and nothing else about saving. Autosave skips documents whose state is `conflict` or `externalChange`.
- **Tests:** `tests/save-state.test.ts`: one case per state; precedence of conflict over dirty
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-08

### F03.4 Resolve external changes
- **Milestone:** M0
- **Depends:** F03.3
- **Files:**
  - modify `src/lib/conflict.ts`
  - modify `src/stores/documents.ts`
  - modify `src/components/StatusBar.vue`
  - modify `src/App.vue`
  - modify `e2e/app-workflows.spec.ts`
  - modify `tests/frontend-unit.test.ts`
  - new `e2e/save-conflict.spec.ts`
- **Steps:**
  1. First, as its own commit, close a hole left by F03.3. In `saveActive`, delete the line that copies `metadata.hash` into an empty `doc.diskHash`. Compare and send `doc.diskHash || doc.savedHash` instead. A document with neither hash, whose file exists, is a conflict.
  2. On a watcher result whose hash differs from `diskHash`: clean buffer, reload and update `diskHash` (F04.3 later makes the reload one undoable edit); dirty buffer, set `external = "conflict"`.
  3. The dialog footer keeps three buttons: `Keep mine` (was `Keep local`), `Save copy` (unchanged), `Take theirs` (was `Accept external`). There is no Compare button: the side-by-side view and the merge tools already compare. Do not touch `compare_documents`. Give the two `StatusBar.vue` buttons the same names and the same store actions. Update the button names in the app's native workflow self-test.
  4. `Keep mine` on a `root` conflict: call `create_snapshot` with the external text and label `pre-keep-mine`, then save the buffer with `expected_hash` equal to the external hash. If the snapshot fails, write nothing and leave the dialog open. If the save returns `save.conflict`, leave the dialog open with the newer external text and hash. Other conflict reasons keep their current behaviour.
  5. `Take theirs` keeps its current behaviour, which already snapshots the buffer before reloading.
  6. A second external write while the dialog is open updates the stored external text and hash.
- **Tests:** `e2e/save-conflict.spec.ts`: dirty buffer plus external change shows the dialog; `Keep mine` writes the buffer and snapshots the external text; `Take theirs` loads the external text; `Save copy` leaves the original file alone; a document without `diskHash` whose file changed is not overwritten. Existing tests that expect `Keep local` to leave the file unsaved change with this behaviour.
- **Accept:** `pnpm run test:e2e` passes
- **Done:** 2026-12-08

## F04 EditorSession

The one seam through which AI, review and tools read and change text.

### F04.1 Parse document structure
- **Milestone:** M1
- **Depends:** F02.1
- **Files:**
  - new `src/lib/editor/structure.ts`
  - new `tests/editor-structure.test.ts`
- **Steps:**
  1. Use the Lezer Markdown tree, never line regexes:

```ts
export interface Section { id: string; level: number; title: string; from: number; to: number; bodyFrom: number; parentId: string | null; partial: boolean }
export interface Block { kind: "paragraph" | "list" | "table" | "code" | "quote" | "heading" | "html" | "frontMatter"; from: number; to: number; sectionId: string | null }
export function outline(state: EditorState): Section[];
export function blockAt(state: EditorState, pos: number): Block | null;
export function sectionAt(state: EditorState, pos: number): Section | null; // deepest containing
```

  2. Tree: `ensureSyntaxTree(state, state.doc.length, 200)`; on `null` use `syntaxTree(state)` and set `partial`.
  3. Front matter is detected before parsing: line 1 is exactly `---` and a later line is `---` or `...`. Nodes inside that range are ignored.
  4. `to` of a section is the start of the next heading with level less than or equal to its own, else the document end.
  5. `id` is the slugs of the title path joined with `/`; duplicates get `~2`, `~3`. Slug: lowercase, NFKD, strip marks, runs of non letters and digits (`\p{L}\p{N}`) become `-`, trimmed.
- **Tests:** `tests/editor-structure.test.ts`: fenced `#` is not a heading; setext headings; nested section ends; duplicate titles; front matter; non-Latin title
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-11

The implementation and its 9 tests already existed; this records the completion.
- **Done:** 2026-12-08

### F04.2 Add tracked ranges
- **Milestone:** M1
- **Depends:** F02.1
- **Files:**
  - new `src/lib/editor/trackedRanges.ts`
  - new `tests/editor-tracked-ranges.test.ts`
- **Steps:**
  1. `export interface TrackedRange { from: number; to: number; touched: boolean }`; effects `trackRange = StateEffect.define<{ id: string; from: number; to: number }>()` and `untrackRange = StateEffect.define<string>()`; field `trackedRanges: StateField<ReadonlyMap<string, TrackedRange>>`.
  2. On a doc change: `from = changes.mapPos(from, 1)`, `to = max(from, changes.mapPos(to, -1))`.
  3. Set `touched` when any `iterChangedRanges` span deletes inside `[from, to)` or inserts strictly inside it. An empty range is `touched` only when a deletion removes its position with text on both sides.
  4. `touched` never returns to false.
- **Tests:** `tests/editor-tracked-ranges.test.ts`: insert before, at start, inside, at end and after; delete across a boundary; empty range
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-08

### F04.3 Keep one editor state per tab
- **Milestone:** M1
- **Depends:** F04.2, F03.4
- **Files:**
  - new `src/lib/editor/session.ts`
  - new `src/composables/useEditorSession.ts`
  - modify `src/App.vue`
  - modify `scripts/app-size.limit`
  - new `tests/editor-session.test.ts`
- **Steps:**
  1. In `session.ts` (CodeMirror state only, no view):

```ts
export interface EditorSnapshot { docId: string; revision: number; state: EditorState; selection: { from: number; to: number } }
export interface ApplySpec { changes: ChangeSpec; userEvent: string; selection?: { anchor: number }; isolate?: boolean }
export interface EditorSession {
  snapshot(): EditorSnapshot;
  apply(spec: ApplySpec): void;
  onTransaction(fn: (tr: Transaction) => void): () => void;
}
export class SessionStates { get(docId: string, create: () => EditorState): EditorState; put(docId: string, state: EditorState): void; evict(docId: string): void; revision(docId: string): number }
export function transactionFor(spec: ApplySpec): TransactionSpec;
```

  2. `revision` starts at 0 and adds 1 on every transaction with `docChanged`. `isolate: true` adds `isolateHistory.of("full")`, so one undo removes exactly that edit.
  3. `useEditorSession()` returns the `EditorSession` bound to the primary view.
  4. On tab switch: `put` the outgoing `view.state`, then `view.setState(states.get(id, create))`. Remove the `buildEditor()` call from the active document id watcher. Evict on close. The `trackedRanges` field is part of `editorExtensions`.
  5. One `Compartment` per setting (line numbers, folding, wrap, keymap, theme). A settings change dispatches `reconfigure` on the live view and on each stored state.
- **Tests:** `tests/editor-session.test.ts`: undo after switching tabs restores that tab's own text; isolated apply undoes alone; revision counts doc changes only
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-09

### F04.4 Sync text and split panes by changes
- **Milestone:** M1
- **Depends:** F04.3
- **Files:**
  - new `src/lib/editor/sync.ts`
  - modify `src/App.vue`
  - modify `scripts/app-size.limit`
  - new `tests/editor-sync.test.ts`
  - new `e2e/editor-split.spec.ts`
- **Steps:**
  1. `export function minimalChange(a: string, b: string): { from: number; to: number; insert: string } | null`: common prefix length, then common suffix length not overlapping the prefix, moving either boundary back so no surrogate pair is split.
  2. `syncEditorViewsToText` dispatches only that change.
  3. `export const syncFromPeer = Annotation.define<boolean>()`. Forward the primary's `tr.changes` to the secondary with that annotation and `Transaction.addToHistory.of(false)`; forward the secondary's changes to the primary with history on. A transaction carrying the annotation is not forwarded again.
  4. In the secondary, bind `Mod-z` and `Mod-Shift-z` to `undo` and `redo` on the primary view. This replaces the full-text copy in `syncPeerEditorViews`.
- **Tests:** `tests/editor-sync.test.ts`: emoji at a boundary; identical strings give null; repeated characters. `e2e/editor-split.spec.ts`: undo in the secondary pane reverts the last edit once
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-09

## F05 Source positions in preview HTML

### F05.1 Emit source attributes and heading ids from parser events
- **Milestone:** M1
- **Depends:** F02.1
- **Files:**
  - modify `src-tauri/src/html_preview.rs`
  - modify `src-tauri/src/compiler.rs`
  - modify `src-tauri/src/tests/compiler_core_tests.rs`
- **Steps:**
  1. `markdown_to_html(markdown, heading_anchors, glossary, source: &SourceContext) -> String`, where `pub(crate) struct SourceContext<'a> { pub map: &'a [SourceMapEntry], pub files: &'a [String] }`.
  2. Parse with `into_offset_iter()`. Precompute newline byte offsets; the generated line is found by binary search.
  3. For each block start (paragraph, heading, list item, block quote, code block, table, table row, footnote definition, display math) emit the opening tag as `Event::Html` carrying `data-source-line="L" data-source-file="i"`. `L` and `i` come from mapping the generated line through `SourceMapEntry`; `i` indexes `files`.
  4. Delete `add_heading_ids`; set ids on `Tag::Heading { id, .. }` from `heading_anchors` in order, keeping an explicit id.
  5. Keep `annotate_glossary_terms`, `convert_wiki_links` and the AI source block formatting as they are.
- **Tests:** `src-tauri/src/tests/compiler_core_tests.rs`: lines are correct after front matter and after an include; table rows and list items carry their own line; explicit heading id wins
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-09

### F05.2 Cover custom renderers and strip on export
- **Milestone:** M1
- **Depends:** F05.1
- **Files:**
  - modify `src-tauri/src/rich_blocks.rs`
  - modify `src-tauri/src/compiler.rs`
  - modify `src-tauri/src/html_preview.rs`
  - modify `src-tauri/src/export/html.rs`
  - modify `src-tauri/src/export/epub.rs`
  - modify `src-tauri/src/export/blog.rs`
  - modify `src-tauri/src/cli.rs`
  - new `src-tauri/src/tests/source_position_tests.rs`
  - modify `src-tauri/src/lib.rs`
- **Steps:**
  1. Each renderer in `rich_blocks.rs` and `transforms/` that emits raw HTML receives the start line of its input and puts both attributes on its outermost element.
  2. `pub(crate) fn strip_source_attributes(html: &str) -> String` removes both attributes from tags only, never from text or code content.
  3. Call it wherever an exporter reads `response.html` (the four files above).
  4. Register the new test module beside the others in `lib.rs`.
- **Tests:** `src-tauri/src/tests/source_position_tests.rs`: a fixture with front matter, include, table, list, fence and equation gives a correct line on every top-level element; each export contains no `data-source-`
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-09

## F06 Command registry

Reserved by this plan: `Mod-j` (inline AI), `Mod-Enter` (run), `Mod-Shift-Enter` (accept all), `Mod-Alt-m` (comment). If one collides with the default, vim or emacs keymap, add `Alt` to it; if it already has `Alt`, add `Shift`.

### F06.1 Create the registry
- **Milestone:** M1
- **Depends:** F02.1
- **Files:**
  - new `src/lib/commands/registry.ts`
  - new `tests/commands-registry.test.ts`
- **Steps:**
  1. Signatures:

```ts
export interface CommandContext { docId: string; hasSelection: boolean; workspaceOpen: boolean }
export interface Command {
  id: `${string}.${string}`; title: string;
  category: "File" | "Edit" | "AI" | "Insert" | "Review" | "Export" | "Format" | "View";
  keywords: string[]; keys?: string; // CodeMirror notation
  enabled(ctx: CommandContext): boolean;
  run(ctx: CommandContext): void | Promise<void>;
}
export function registerCommand(c: Command): () => void; // returns unregister; throws on duplicate id or keys
export function listCommands(): Command[];              // sorted by category, then title
export function runCommand(id: string, ctx: CommandContext): Promise<boolean>; // false if unknown or disabled
```

  2. Key comparison is on a normalised form (modifiers sorted, key lowercased).
- **Tests:** `tests/commands-registry.test.ts`: duplicate id throws; `Mod-Shift-a` and `Shift-Mod-A` collide; disabled command does not run
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-10

### F06.2 Migrate File and Edit commands
- **Milestone:** M1
- **Depends:** F06.1
- **Files:**
  - new `src/composables/useAppCommands.ts`
  - modify `src/App.vue`
  - modify `scripts/app-size.limit`
  - new `tests/fixtures/commands/titles.json`
  - new `e2e/commands.spec.ts`
- **Steps:**
  1. Before changing code, record every palette title from the `commands` computed list into `titles.json`.
  2. Register the File and Edit entries in `useAppCommands()`; the palette, menu, slash picker (`openSlashPicker`) and keybindings read them from `listCommands()` alongside the entries not yet migrated.
  3. Delete each migrated array entry in the same pull request.
- **Tests:** `e2e/commands.spec.ts`: every title in `titles.json` is found in the palette
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

### F06.3 Migrate Insert, Export and Format commands
- **Milestone:** M1
- **Depends:** F06.2
- **Files:**
  - modify `src/composables/useAppCommands.ts`
  - modify `src/App.vue`
  - modify `scripts/app-size.limit`
- **Steps:**
  1. Move the entries of these categories as in F06.2 and delete the originals.
- **Tests:** `e2e/commands.spec.ts` stays green
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

### F06.4 Migrate AI, Review and View commands
- **Milestone:** M1
- **Depends:** F06.3
- **Files:**
  - modify `src/composables/useAppCommands.ts`
  - modify `src/App.vue`
  - modify `scripts/app-size.limit`
- **Steps:**
  1. Move the remaining entries and delete the old `commands` list, the menu arrays and the slash arrays they duplicate.
  2. `rg "CommandPaletteCommand\[\]" src/App.vue` returns nothing.
- **Tests:** `e2e/commands.spec.ts` stays green
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

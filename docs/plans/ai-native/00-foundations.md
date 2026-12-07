# F: Foundations (M0, M1)

## F01 Green baseline

**Depends:** none.

1. Commit or shelve (on a branch) the uncommitted work in the tree before starting; ask its owner which.
2. Fix the 20 `vue-tsc` errors. Rules: delete symbols reported unused (TS6133, TS6196) after `rg` confirms no template use; for the function-type mismatches (TS2322, for example `(icon: ToolbarIconName) => string[]`), widen the child prop type to the narrow union by importing `ToolbarIconName` into the child. No `any`, no `@ts-ignore`, no tsconfig relaxation.
3. Run `pnpm run test:unit`, `pnpm exec vite build`, `cargo test --manifest-path src-tauri/Cargo.toml --locked`. Fix failures; a test that asserts an outdated default is updated with the reason in the commit.

**Accept:** all four commands exit 0.

## F02 Gate, test discovery, CI, ids

1. `package.json`: replace the two explicit files in `test:unit` with `node --test ".tmp-tests/tests/**/*.test.js"`, preceded by `rm -rf .tmp-tests`.
2. Add `"gate": "pnpm run check && pnpm run test:unit && pnpm exec vite build && cargo test --manifest-path src-tauri/Cargo.toml --locked && node scripts/check-app-size.mjs && pnpm run check:deps && pnpm run check:structure"`.
3. `scripts/check-app-size.mjs`: read the line count in `scripts/app-size.limit`; fail if `src/App.vue` has more lines. If it has fewer, print the new number and fail with "lower the limit" so the ratchet only turns one way.
4. `.github/workflows/gate.yml`: on pull_request and push to main, matrix `macos-latest`, `ubuntu-latest`; install pnpm, Rust stable, Tauri Linux packages; run `pnpm run gate`.
5. `src/lib/ids.ts`: `export function uuid7(now = Date.now()): string`. Tests: version nibble is 7, variant bits are `10`, ids from increasing `now` sort lexicographically.
6. Canary: add a deliberately failing test in a new file, confirm the gate fails, remove it. Record the output in the PR.

## F03 Save safety and commit targeting

**Files:** `src/lib/debounce.ts`, `src/App.vue`, `src/stores/documents.ts`, `src/lib/fileLifecycle.ts`, `src/lib/conflict.ts`, `src-tauri/src/filesystem.rs`.

**Commit targeting.** Change the debounced commit to carry its owner:

```ts
schedule(docId: string, text: string): void;
flush(): void;                       // commits the pending pair, if any
// store
updateText(docId: string, text: string): void;  // no-op with a console.warn if docId is not open
```

Call `flush()` before every change of `activeId`, before save, export, snapshot, and in `beforeunload`. `rg "updateText\("` and update every caller.

**Test first:** type in doc A, switch to B before 80 ms with a fake scheduler, assert B is byte-identical and A has the text.

**Save state** (spec 4.2). One derived value in `src/lib/fileLifecycle.ts`:

```ts
export type SaveState = "unsaved" | "dirty" | "saving" | "saved" | "autosaved"
  | "failed" | "externalChange" | "conflict";
```

**Conflict rule.** On open and on each successful save, store `diskHash` (SHA-256 hex of file bytes, computed in Rust). `save_file` takes `expectedDiskHash: Option<String>`; if the file's current hash differs it returns `IpcError { code: "save.conflict" }` and writes nothing. Writes are atomic: temp file in the same directory, `sync_all`, `rename`. Autosave never passes `None` and never retries a conflict.

Watcher event with a different hash: buffer clean, reload through `EditorSession` (F04) as an undoable edit; buffer dirty, state `conflict`, show a dialog with `Keep mine` (snapshot theirs, then save with the new hash), `Take theirs` (snapshot mine, then reload), `Compare` (`compare_documents`).

**Accept:** Rust test writes the file behind the app's back and asserts `save.conflict`; the dirty-buffer dialog appears in an e2e run.

## F04 EditorSession

The one seam through which AI, review and tools read and change text.

**Files:** new `src/lib/editor/session.ts`, `src/lib/editor/structure.ts`, `src/lib/editor/trackedRanges.ts`; modify `App.vue` editor code.

```ts
export interface EditorSnapshot {
  docId: string;
  revision: number;            // +1 on every transaction with docChanged
  state: EditorState;          // immutable, safe to keep
  selection: { from: number; to: number };
}
export interface EditorSession {
  snapshot(): EditorSnapshot;
  apply(spec: { changes: ChangeSpec; userEvent: string; selection?: { anchor: number }; isolate?: boolean }): void;
  onTransaction(fn: (tr: Transaction) => void): () => void;
}
```

`isolate: true` adds `isolateHistory.of("full")`, so one undo removes exactly that edit.

**Changes to existing behaviour:**

1. **State per tab.** Keep `Map<docId, EditorState>`. On tab switch, store the outgoing `view.state` and call `view.setState(...)`; create a state only for a first open. Remove `buildEditor()` from the `active.id` watcher. Evict on close. Rebuild extensions after a settings change through a `Compartment` per setting (line numbers, folding, wrap, keymap, theme) using `reconfigure`.
2. **Minimal external sync.** `syncEditorViewsToText` computes common prefix and suffix lengths (never splitting a surrogate pair) and dispatches only the differing middle.
3. **Split panes.** Forward the primary's `tr.changes` to the secondary with an annotation `syncFromPeer` and `Transaction.addToHistory.of(false)`, and the reverse with history on the primary. In the secondary, bind `Mod-z` and `Mod-Shift-z` to undo and redo on the primary. This is CodeMirror's documented split-view pattern.

**Structure** comes from the Lezer Markdown tree, never from line regexes:

```ts
export interface Section { id: string; level: number; title: string; from: number; to: number; bodyFrom: number; parentId: string | null; }
export interface Block { kind: "paragraph" | "list" | "table" | "code" | "quote" | "heading" | "html" | "frontMatter"; from: number; to: number; sectionId: string | null; }
export function outline(state: EditorState): Section[];      // `to` = next heading with level <= own, else end
export function blockAt(state: EditorState, pos: number): Block | null;
export function sectionAt(state: EditorState, pos: number): Section | null;  // deepest containing
```

Use `ensureSyntaxTree(state, state.doc.length, 200)`; on `null`, use `syntaxTree(state)` and mark results `partial`. Front matter is detected before parsing: line 1 is exactly `---` and a later line is `---` or `...`. `Section.id` is the slug of the title path joined with `/`, with `~2`, `~3` for duplicates.

**Tracked ranges.** A `StateField<Map<string, {from:number; to:number; touched:boolean}>>` with effects `trackRange` and `untrackRange`. On each doc change: `from = changes.mapPos(from, 1)`, `to = changes.mapPos(to, -1)`; set `touched` if any `iterChangedRanges` span overlaps `[from, to)` or inserts strictly inside it. For empty ranges, `touched` only when the surrounding deletion removes the position.

**Tests** (node, headless `EditorState`): fenced `#` is not a heading; setext headings; nested section ends; insert before, inside and after a tracked range; undo after tab switch restores that tab's own text; secondary-pane undo; emoji at a sync boundary.

## F05 Source positions in preview HTML

**Files:** `src-tauri/src/html_preview.rs`, `source_mapping.rs`, `compiler.rs`.

1. Parse with `Parser::new_ext(md, opts).into_offset_iter()`.
2. Precompute newline byte offsets; line = binary search.
3. For each block start event (paragraph, heading, list item, block quote, code block, table, table row, footnote definition, math block) replace the start event with `Event::Html` that carries `data-source-line="L"` and `data-source-file="i"`, where `L` and `i` come from mapping the generated line through `SourceMapEntry` (`i` indexes the include list).
4. Replace the post-processing `add_heading_ids` string scan with ids set on the heading event (`Tag::Heading { id, .. }`).
5. Custom renderers in `rich_blocks.rs` and `transforms/` receive the start line and put the attribute on their outermost element.
6. Exports strip both attributes.

**Accept:** golden HTML test over a fixture with front matter, an include, a table, a list, a fence and an equation; every top-level preview element has a correct line.

## F06 Command registry

**Files:** new `src/lib/commands/registry.ts`; migrate palette, menu, slash picker and keybindings.

```ts
export interface Command {
  id: `${string}.${string}`; title: string; category: "File"|"Edit"|"AI"|"Insert"|"Review"|"Export"|"Format"|"View";
  keywords: string[]; keys?: string;            // CodeMirror notation, e.g. "Mod-j"
  enabled(ctx: CommandContext): boolean;
  run(ctx: CommandContext): void | Promise<void>;
}
export function registerCommand(c: Command): void;   // throws on duplicate id or duplicate keys
```

Migrate in three PRs (File and Edit, then Insert and Export, then AI, Review, View). Each deletes the array entries it replaces. A test asserts the set of command titles before and after each migration is a superset.

Before binding any new key, the duplicate check must pass against the vim, emacs and default keymaps. Reserved by this plan: `Mod-j` (inline AI), `Mod-Enter` (run), `Mod-Shift-Enter` (accept all), `Mod-Alt-m` (comment). If one is taken, use the same key with `Alt` added.

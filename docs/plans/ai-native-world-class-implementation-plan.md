# AI-Native World-Class Implementation Plan (v3)

- **Spec:** `docs/ai-native-world-class-spec.md` (v2)
- **Research:** `docs/research/ai-native/README.md`
- **Revised:** 2026-12-07, after a code review and primary-source research
- **Audience:** a junior engineer. Every technical choice is made here or in a workstream file.

## Start here (implementer handoff, 2026-12-08)

### Where things stand

- `F01.1`, `F01.2` and `F02.1` are done. `pnpm run gate` is the one command that must pass.
- `F02.2` is written (`.github/workflows/gate.yml`) but not closed.
- No AI feature in this plan has been built yet.

### Do this, in order

1. Close `F02.2`. Run `gh run list --workflow=gate.yml --limit 3`. When one run is green on both macOS and Linux, add `- **Done:** <date>` under `F02.2` in `ai-native/00-foundations.md` and run `node scripts/check-plan.mjs --write`. Until then the plan checker reports that `gate.yml` already exists. If a leg is red, read `gh run view <id> --log-failed` and fix the cause first.
2. `F02.3` (UUIDv7 ids), then `F02.4` (IPC error type).
3. `F03` (save safety), then continue down the order table below, one task at a time.

### Rules for every task

- Read [the task format](ai-native/01-task-format.md) and your task. Read nothing else unless the task names it.
- One task per commit. Run `pnpm run gate` and commit only if it exits 0. Push after each commit.
- Then mark the task done and run `node scripts/check-plan.mjs --write`.
- Never weaken, skip or delete a test to get green. If a step does not match the code, stop and report it.
- Commit messages carry no AI attribution lines. Do not use em or en dashes anywhere.

### Traps already hit

- `src/App.vue` has an exact line limit (`scripts/app-size.limit`). Put new code in `src/lib`, `src/components` or `src/composables`, and lower the limit when the file shrinks. Never join statements onto one line to fit. If a task needs wiring lines there, raise the limit by exactly those lines (20 at most) and say so in the commit message.
- Browser tests use port 4317 (`NEDITOR_E2E_PORT` overrides it). Other projects' servers may be running: never kill them.
- Browser tests switch panels and views through `window.__NEDITOR_APP_E2E__`, because the workbench hides those toolbar rows.
- Status bar messages are soon replaced by preview timing. Assert on document text instead.
- The table editor follows the source cursor. Place the cursor deliberately in tests.
- For a test that fails only sometimes, reproduce it with `npx playwright test -g "<name>" --repeat-each=40 --workers=12`.
- Many unit tests search source files for strings. When you move markup, update the file list in the test.
- Refresh DOM snapshots with `UPDATE_SNAPSHOTS=1 pnpm run test:unit`, and read the diff before committing it.

### Known gaps, not yet fixed

- Flaky browser test, about 1 run in 20 under load: "runs command palette insertion and table editor workflows". It clicks the middle of the editor, so the cursor can land in the other table and the table editor follows it. Moving the cursor to the end of the document is not the fix: later steps then fail. Fix this in the test first.
- The Rust test `external_transforms_are_trust_gated_and_limited` timed out (20 s) in two of three full gate runs on a busy machine, and passes in 0.03 s on its own. The cause is unknown. If it is the only failure and you changed no Rust, run it alone with `cargo test --manifest-path src-tauri/Cargo.toml --locked --lib external_transforms_are_trust`, then run the gate again. Do not commit until the gate exits 0.
- The preview does not sanitise raw HTML. This is task `Q01.1`.
- The workbench layout has no on-screen control for editor, split and preview views.
- Zen mode has no keyboard shortcut on Windows and Linux (use the command palette; Escape leaves it).

## 1. How to execute

1. Read this file, `ai-native/01-task-format.md`, then the workstream file for your task.
2. Take tasks in the order of section 5. A task starts only when its dependencies are merged.
3. One task (a dotted id such as `F04.2`) is one pull request. Write the listed tests first, watch them fail, implement, run the gate. A bare id such as `F04` means the whole group.
4. Gate for every PR: `pnpm run gate` (created in task F02). Never merge on a red gate.
5. If the code contradicts this plan (a named symbol is missing or behaves differently), stop, record the difference in the PR, and ask. Do not improvise an architecture.
6. Numbers marked **[tunable]** are starting values. Change them only through the eval harness (task Q02), with the before and after scores in the PR.

## 2. Workstream files

| File | Prefix | Content |
| --- | --- | --- |
| `ai-native/00-foundations.md` | F | green build, data safety, editor session, source positions, command registry |
| `ai-native/10-ai-runtime.md` | R | Rust provider gateway, streaming, keys, errors |
| `ai-native/15-local-models.md` | L | Ollama, oMLX, Unsloth, Strata and other local runtimes, embeddings, image providers |
| `ai-native/65-visual-generation.md` | V | diagrams, SVG, tracing images into SVG, image generation |
| `ai-native/20-inline-ai.md` | I | context assembly, prompts, patches, review UI, ledger, ghost text, agent runs |
| `ai-native/30-review.md` | C | anchors, comments, suggestions, review queue, memory |
| `ai-native/40-retrieval-grounding.md` | G | index, chunking, hybrid search, grounded writing, citations |
| `ai-native/50-safety-share-eval.md` | Q, S | injection defence, redaction, trust, sharing, releases, evals |
| `ai-native/60-document-platform.md` | P | dialects, math, scroll sync, diagrams, styles, PDF, large documents |
| `ai-native/70-experience.md` | X | layout, reading, editing tools, knowledge features, extensibility |

## 3. Review verdict on v2

v2 had a sound product direction and was not implementable. The defects that would have broken the build or corrupted data:

| # | Finding (verified in code or primary source) | Consequence | Fixed in |
| --- | --- | --- | --- |
| 1 | The Anthropic request in `src/lib/aiProviderPackages.ts` sends `temperature`, omits `max_tokens` and `anthropic-version`, and defaults to model `claude-sonnet` | the provider path v2 said to reuse cannot succeed | R02 |
| 2 | `extractProviderMarkdown` falls back to the raw response body | raw JSON could be inserted into a document | R02 |
| 3 | Only Ollama streams, and `executeOllamaWithStreaming` passes no abort signal | "streaming + cancel" was unachievable | R01 |
| 4 | `store.activeDocument.text` lags the editor by an 80 ms debounce and `updateText` takes no document id | v2's "canonical source" produced stale patch offsets; a late commit can target another tab | F03, F04 |
| 5 | Store-to-editor sync replaces the whole document; tab switches destroy the `EditorView` | positions cannot be mapped and undo history is lost on tab switch | F04 |
| 6 | The preview HTML has no `data-source-line` attributes | v2 Phase 10 depended on markup that does not exist | F05 |
| 7 | `vue-tsc` reports 20 errors on the current tree | Phase 0 was unscoped | F01 |
| 8 | `test:unit` names two test files explicitly | new test files would never run | F02 |
| 9 | The built-in Mermaid renderer draws flowcharts only | v2 Phase 8 would emit diagrams that show "Unsupported" | V01 |
| 10 | PDF export is a hand-written PDF 1.4 writer | v2's tagged, accessible PDF acceptance was impossible | P08 |
| 11 | Comment markers are appended at the end of the file and carry no anchor; the parser would treat an `id:` field as body text | v2's reanchoring had nothing to anchor | C02 |
| 12 | Block references, backlinks, daily notes, mail merge, document compare, track changes, snapshots, audit log and workspace search already exist | v2 told the junior to build them again | mapped in section 7 |

Algorithmic errors in v2, replaced:

- Context budget: the per-part caps summed to less than the global cap, so truncation never fired. See I02.
- Reanchoring by Jaccard token overlap ignores word order. Replaced by Myers approximate matching with context scoring (C01).
- `+0.2` boosts added to FTS5 `bm25()` are meaningless: the score is unbounded and lower is better. Replaced by rank fusion (G04).
- A chunk running to the next same-or-higher heading nests every subsection inside its parent; ids keyed on start line churn on any insert above. See G02.
- Section detection by line regex treats `# comment` inside code fences as a heading. Use the syntax tree (F04).
- Caching rendered HTML per chapter breaks numbering, footnotes, citations and cross-references. See P09.
- The visual-type regex matched "system", "state" and "flow" in ordinary prose. See P05.

Ordering and completeness errors: the parser and editor prerequisites came after their consumers; redaction came 12 phases after the first remote AI call; the PR list stopped at Phase 5 and contradicted Appendix J; `App.vue` (33,380 lines) had no decomposition rule; the spec's streaming gateway, AI review passes, eval harness, save-conflict states, tool-using agent and prompt-injection defence had no tasks.

## 4. Architecture decisions (closed)

| Id | Decision |
| --- | --- |
| A1 | Markdown on disk is canonical. At runtime the CodeMirror state is the live truth; the Pinia `text` field is a projection of it. All programmatic edits go through `EditorSession` (F04). |
| A2 | All model, embedding and fetch traffic for AI runs in Rust (`src-tauri/src/ai/`). The webview never holds an API key after handing it over and never calls a provider. |
| A3 | Streaming uses `tauri::ipc::Channel`, not global events. This supersedes spec 11.3, and the spec 11.2 command list where the two differ (context assembly and re-anchoring are TypeScript). |
| A4 | Models never write. A model produces a proposal; deterministic code validates it; the user applies it. No exceptions, including agent runs. |
| A5 | Positions: UTF-16 offsets in TypeScript (CodeMirror), byte offsets in Rust. They cross IPC only as line numbers or as quoted text, never as raw offsets. |
| A6 | Rich review data lives in `<workspace>/.neditor/`, with portable HTML-comment markers in the Markdown. Deleting `.neditor/` loses replies and history, never document text or comment bodies. |
| A7 | Retrieval is one SQLite file in app data: FTS5 plus `f32` vector blobs searched exhaustively. No vector database and no `sqlite-vec` until a measured p95 over 150 ms. |
| A8 | New UI goes in `src/components/<area>/`, new logic in `src/lib/<area>/` (pure, no Vue, no DOM) and `src/composables/`. `App.vue` may only gain mount points and wiring; its line count may not grow in any PR (checked by F02). |
| A9 | PDF with accessibility tags is produced through Typst. The current writer stays as the fallback until P08 passes. |
| A10 | Remote AI is opt-in per workspace. Local providers need no opt-in. Local is defined by L10: a loopback address alone is not proof. |
| A11 | NEditor is open source and cross-platform. No local runtime, model, GPU or operating system is required; none is bundled or installed without a click; AGPL or non-commercial components are reached over HTTP only, never linked or shipped. |

### Settings (replaces v2 feature flags)

Stored in workspace persistence under `ai`. Defaults are safe: a new feature is `false` until its milestone passes, then the default flips in the milestone's last PR.

```ts
export interface AiSettings {
  inline: boolean;                      // false until M3 exit
  remoteAllowed: boolean;               // display copy; Rust owns consent in ai/policy.json (R04)
  grounding: "free" | "prefer" | "strict"; // "free"
  ghostText: boolean;                   // false
  agentRuns: boolean;                   // false
  keepRunHistory: boolean;              // true
}
```

## 5. Order of work

Milestones: M0 safety, M1 editor and parser substrate, M2 AI runtime and local runtimes, M3 inline AI (release), M4 review (release), M5 grounding (release), M6 delivery (release), M7 document platform and visuals (release), M8 experience (release), M9 frontier (release).

The table below is generated from each task's `Depends` field by `node scripts/check-plan.mjs --write`. Edit the tasks, not the table. Take tasks top to bottom; tasks whose dependencies are merged may run in parallel, except that `src/App.vue` and `src/stores/documents.ts` are single-writer files.

<!-- plan-order:begin -->

### M0

| Task | Title | After |
| --- | --- | --- |
| F01.1 | Fix the type errors (done) | none |
| F01.2 | Make unit, build and Rust runs green (done) | F01.1 |
| F02.1 | Discover tests and add the gate (done) | F01 |
| F02.2 | Run the gate in CI (done) | F02.1 |
| F02.3 | Add UUIDv7 ids (done) | F01 |
| F02.4 | Add the IPC error type (done) | F02.1 |
| F03.1 | Make debounced commits carry their document (done) | F02.1 |
| F03.2 | Write atomically and return a coded conflict (done) | F02.4 |
| F03.3 | Derive one save state (done) | F03.1, F03.2 |
| F03.4 | Resolve external changes (done) | F03.3 |

### M1

| Task | Title | After |
| --- | --- | --- |
| F04.1 | Parse document structure (done) | F02.1 |
| F04.2 | Add tracked ranges (done) | F02.1 |
| F04.3 | Keep one editor state per tab (done) | F04.2, F03.4 |
| F04.4 | Sync text and split panes by changes (done) | F04.3 |
| F05.1 | Emit source attributes and heading ids from parser events (done) | F02.1 |
| F05.2 | Cover custom renderers and strip on export (done) | F05.1 |
| F06.1 | Create the registry (done) | F02.1 |
| F06.2 | Migrate File and Edit commands (done) | F06.1 |
| F06.3 | Migrate Insert, Export and Format commands (done) | F06.2 |
| F06.4 | Migrate AI, Review and View commands (done) | F06.3 |

### M2

| Task | Title | After |
| --- | --- | --- |
| R01.1 | Define the request, event and HTTP types (done) | F02.4 |
| L01.1 | Classify locality for address and Ollama facts (done) | R01.1 |
| L01.2 | Fetch and cache Ollama model facts (done) | L01.1 |
| L10.1 | Complete the classification table (done) | L01.1 |
| R01.2 | Decode SSE and NDJSON (done) | R01.1 |
| R02.1 | Define ProviderAdapter and the OpenAI-compatible adapter (done) | R01.2 |
| R01.3 | Run and cancel streams (done) | R01.2, R02.1 |
| L12.1 | Add the fake runtime server (done) | R01.3 |
| L12.2 | Record fixtures from real servers | L12.1 |
| R02.2 | Add the Anthropic adapter (done) | R02.1 |
| R02.3 | Add the OpenAI Responses and Gemini adapters (done) | R02.1 |
| R02.4 | Add the Ollama adapter (done) | R02.1 |
| R03.1 | Classify errors (done) | R01.3 |
| R03.2 | Retry only before output starts (done) | R03.1 |
| R04.1 | Store keys per host (done) | R01.3 |
| R04.2 | Add the egress policy and AiSettings (done) | R04.1 |
| R04.3 | Enforce locality and consent in the gateway (done) | R04.2, L01.2, L10.1 |
| L02.1 | List Ollama models (done) | L01.2, R04.3 |
| L02.2 | Probe model health (done) | L02.1 |
| L02.3 | Show the local models panel (done) | L02.2 |
| L03.1 | Define roles and resolution (done) | L02.1 |
| L03.2 | Add the role picker (done) | L03.1, L02.3, L02.2 |
| L04.1 | Apply context, keep-alive and thinking rules (done) | L02.2, R02.4, L03.1 |
| L04.2 | Queue requests per host and repair structured output (done) | L04.1, R03.2 |
| L08.1 | Define LocalRuntime and wrap Ollama (done) | L02.2, L04.1, R02.4 |
| L08.2 | Detect runtimes (done) | L08.1, L12.1 |
| L09.1 | Add the OpenAI-style runtime (done) | L08.2, L10.1 |
| L09.2 | Add the oMLX runtime (done) | L09.1 |
| L09.3 | Add the Unsloth and Strata runtimes (done) | L09.1 |
| L10.2 | Add the trust tick (done) | L10.1, R04.2, L08.2 |
| R02.5 | List models and drop hardcoded ids (done) | R02.2, R02.3, R04.3 |
| R04.4 | Move Agent Workspace to the gateway (done) | R04.3, R03.2, R02.4 |
| R04.5 | Move deep research and Docs Live to the gateway (done) | R04.4 |
| R04.6 | Delete the webview provider path (done) | R04.5 |
| R04.7 | Move publishing to Rust and narrow the CSP (done) | R04.6 |
| L07.1 | Enforce Local only in Rust (done) | R04.3, R04.7 |
| L05.1 | Pull and delete over HTTP (done) | L02.3, L07.1 |
| L05.2 | Ship a recommended list (done) | L05.1 |
| L05.3 | Delete the old Ollama code (done) | L05.2, L03.2, R04.7 |
| L12.3 | Document local setup (done) | L09, L05.3 |

### M3

| Task | Title | After |
| --- | --- | --- |
| I01.1 | Define run types and the run reducer (done) | F02 |
| I01.2 | Add the AI run store and default scope (done) | I01.1, F04 |
| I02.1 | Estimate tokens and truncate on boundaries (done) | F02 |
| I04.1 | Compute hunks and plan a safe apply (done) | I01.1, F04 |
| I06.1 | Append run records in Rust (done) | R01 |
| Q01.1 | Sanitise preview HTML and pin the image policy (done) | F02 |
| Q02.1 | Define the case format and deterministic checks (done) | F02 |
| Q02.2 | Add the ned ai-generate command (done) | R01, R02, R04, L10 |
| S01.1 | Implement redact() in TypeScript and Rust (done) | F02 |
| I02.2 | Build the context bundle (done) | I02.1, I01.1, S01.1, F04 |
| I03.1 | Build prompts (done) | I02.2 |
| I03.2 | Validate and neutralise model output (done) | I03.1 |
| I04.2 | Run, stream, cancel and apply (done) | I01.2, I03.2, I04.1, R01, R02, R03, R04, L01, L02, L03, L04, L10 |
| I05.1 | Add the inline AI bar (done) | I04.2, F06 |
| I05.2 | Review hunks inline (done) | I05.1 |
| I05.3 | Review section and document rewrites in a scratch editor (done) | I05.2 |
| I05.4 | Run document scope in two stages (done) | I05.3 |
| I06.2 | Record runs, show context used, mark provenance (done) | I06.1, I05.2 |
| I07.1 | Register AI commands (done) | I05.1, F06 |
| Q01.2 | Add the injection corpus and system assertions (done) | I02.2, I03.2, I04.1 |
| Q02.3 | Add the runner with the edit and continue suites (done) | Q02.1, Q02.2, I02.2, I03.2, F02 |
| Q02.4 | Add judge scoring and measure its agreement (done) | Q02.3 |
| Q02.5 | Show local AI usage metrics (done) | I06.2 |
| S01.2 | Redact every Rust output path (done) | S01.1 |
| S01.3 | Add the redaction canary over every export entry point (done) | S01.2 |
| S01.4 | Add the redact selection command | S01.1, F04, F06 |
| I07.2 | Run the M3 demo and turn inline AI on | I05.4, I06.2, I07.1, S01, Q01, Q02.3 |
| L07.2 | Run the inline demo with Local only | L07.1, I07 |

### M4

| Task | Title | After |
| --- | --- | --- |
| C01.1 | Create and resolve text anchors (done) | F04 |
| C01.2 | Add the anchor corpus (done) | C01.1 |
| C02.1 | Parse and write comment markers with ids (done) | F02 |
| C02.2 | Define threads and reconcile marker with sidecar (done) | C01.1, C02.1 |
| C02.3 | Load, save and move sidecars in Rust (done) | C02.2 |
| C02.4 | Add the review store and creation flow (done) | C02.3 |
| C03.1 | Port suggestion parsing and resolution to TypeScript (done) | F02 |
| C03.4 | Handle pending suggestions at export (done) | C03.1 |
| C04.1 | Render a comment thread (done) | C02.4, F06 |
| C03.2 | Keep AI hunks as suggestions and resolve by scope (done) | C03.1, C04.1, I04 |
| C03.3 | Add suggest mode | C03.1, C03.2 |
| C04.2 | Show markers and register comment commands | C04.1, F05 |
| C04.3 | Re-anchor lost comments | C04.1 |
| C05.1 | Collect review items (done) | C02.2, C03.1 |
| C05.2 | Build the queue panel and guard approval (done) | C05.1, C04.1, I04 |
| C06.1 | Build and validate comment responses (done) | C02.2, I02.2, I03 |
| C06.2 | Add Respond with AI to a thread (done) | C06.1, C04.1, I04 |
| C06.3 | Run deterministic review passes (done) | C05.1, C01.1 |
| C06.4 | Run model review passes (done) | C06.3, C05.2, I03 |
| C06.5 | Build the compliance matrix (done) | C06.4 |
| C07.1 | Select memory entries and detect conflicts (done) | I02.2 |
| C07.2 | Store global and workspace memory (done) | C07.1, C02.3 |
| C07.3 | Add the memory panel | C07.2, C06.2 |
| I02.3 | Feed reviewed memory into the rules part | I04.2, C07 |
| Q02.6 | Add the respond suite | Q02.3, C06 |

### M5

| Task | Title | After |
| --- | --- | --- |
| G01.1 | Open and migrate the index database (done) | F02, R01 |
| G02.1 | Split Markdown into heading units and pack blocks (done) | G01.1, S01 |
| G02.2 | Split oversize blocks and merge small units (done) | G02.1 |
| G03.1 | Ingest a workspace incrementally (done) | G02.2 |
| G03.2 | Run indexing in the background (done) | G03.1 |
| G03.3 | Watch the workspace (done) | G03.2 |
| G04.1 | Lexical search with rank fusion (done) | G03.1 |
| G05.1 | Model sources and select them for a run (done) | G04.1, I02.2 |
| G05.2 | Build the sources panel (done) | G05.1, G03.2, I06, C06.5 |
| G05.3 | Save a web page as a source | G05.2 |
| G06.1 | Capture citations from any provider (done) | G05.1, R02, I03 |
| G06.2 | Verify citations deterministically (done) | G06.1 |
| G06.3 | Render citations into Markdown (done) | G06.1 |
| G06.4 | Apply grounding modes to runs (done) | G06.2, G06.3, G05.2, I04 |
| G06.5 | Add the advisory support check | G06.4 |
| G07.1 | Convert bibliography entries to hayagriva (done) | F02 |
| G07.2 | Render with CSL styles (done) | G07.1 |
| G07.3 | Add the citation picker (done) | F06, F04, G07.2, G05.2 |
| G07.4 | Show cited, uncited and missing entries (done) | G07.3 |
| G07.5 | Import Zotero CSV and PDF annotations (done) | G07.4, G03.1 |
| I02.4 | Add the grounding selector to the inline bar | I05.1, G06.4 |
| L06.1 | Embed text with per-model templates (done) | L08.2, L04.2 |
| G03.4 | Embed pending chunks (done) | G03.2, L06.1, L08 |
| G04.2 | Add vector and link lists (done) | G04.1, G03.4 |
| G04.3 | Add the optional reranker (done) | G04.2, L09 |
| G04.4 | Measure retrieval quality and latency (done) | G04.2, Q02.3 |
| L06.2 | Search images by text | L06.1, G01, G03, F06.4 |
| Q02.7 | Choose the embedding default from retrieval results | G04.4, L06.1 |
| Q02.8 | Add the grounded and RFP suites | Q02.3, G06, I02.4 |

### M6

| Task | Title | After |
| --- | --- | --- |
| S02.1 | Build a deterministic packet with a dry run (done) | S01.2, C02 |
| S02.2 | Render the read-only review page (done) | S02.1, C02 |
| S02.3 | Add the share preview dialog and canary entry | S02.2, S01.3, F06 |
| S04.1 | Store releases as protected snapshots (done) | S01.1 |
| S04.2 | Compare by block, then by character (done) | I04.1 |
| S03.1 | Summarise changes from facts (done) | S04.2, C02, I06.1 |
| Q02.9 | Add the export-ready suite and summary cases | Q02.3, S03.1 |
| S03.2 | Put the summary in the packet | S03.1, S02.3, I04.2 |
| S04.3 | Compare releases and git revisions in the UI (done) | S04.1, S04.2, F06 |
| S04.4 | Add document modes and the approval record | F04, F06, C03 |
| S05.1 | Require a one-time confirmation for publishing | C02, C03 |
| S05.2 | Add the publish dialog | S05.1 |
| S05.3 | Enforce workspace trust in Rust | R04 |
| S05.4 | Ask for workspace trust | S05.3, F06 |

### M7

| Task | Title | After |
| --- | --- | --- |
| L11.1 | Validate and write generated images (done) | R01.3 |
| L11.2 | Generate images (done) | L11.1, L08.2, L07.1 |
| P01.1 | Add the Dialect type and gate parser options and passes (done) | F05 |
| P01.2 | Render wiki links from parser events and match the editor grammar (done) | P01.1 |
| P01.3 | Add the CommonMark conformance test (done) | P01.1 |
| P02.1 | Parse math with pulldown and delete the Rust TeX renderer (done) | P01.1 |
| P02.2 | Render preview math through one KaTeX wrapper with macros (done) | P02.1 |
| P02.3 | Send MathML to HTML and EPUB exports (done) | P02.2 |
| P02.4 | Convert MathML to OMML (done) | P02.3 |
| P02.5 | Put OMML into DOCX (done) | P02.4 |
| P03.1 | Add golden fixtures and the equation export smoke test (done) | P01, P02 |
| P04.1 | Build the line-to-offset map (done) | F05 |
| P04.2 | Drive both panes from the map (done) | P04.1 |
| P06.1 | Implement FormatProfile and resolve_format (done) | none |
| P06.2 | Apply the profile to preview, HTML and EPUB (done) | P06.1 |
| P06.3 | Write named DOCX styles (done) | P06.1 |
| P06.4 | Apply PPTX theme and add the CLI command (done) | P06.1 |
| P06.5 | Add the style inspector (done) | P06.2, F06 |
| P07.1 | Add DiagnosticFix and the document checks (done) | P06.1 |
| P07.2 | Add DOCX watermark and report ignored layout (done) | P07.1 |
| P08.1 | Ship the Typst sidecar and vendor mitex (done) | none |
| P08.2 | Write block elements (done) | P06.1, P08.1 |
| P08.3 | Write inline content (done) | P08.2, P02.1 |
| P08.4 | Write tables, figures, math and transforms (done) | P08.3, P02.2 |
| P08.5 | Apply page setup and run the compiler (done) | P08.4 |
| P08.6 | Wire the export, validate with veraPDF and switch the default | P08.5, P07.1 |
| P09.1 | Add the large-book benchmark (done) | none |
| P09.2 | Stop copying the document on every keystroke | P09.1, F04 |
| P09.3 | Extract segment summaries (done) | P09.1, P01.1 |
| P09.4 | Build the global model | P09.3 |
| P09.5 | Render segments with a cache and prove equivalence | P09.4 |
| P09.6 | Open a book as a workspace | P09.5 |
| P09.7 | Run export and indexing as cancellable background jobs | P09.6 |
| V01.1 | Render Mermaid in the preview (done) | P02.3 |
| V01.2 | Include Mermaid diagrams in exports | V01.1, P08.4 |
| V01.3 | Define visual generation output and its checks (done) | R01 |
| V01.4 | Add the Insert visual command | V01.1, V01.3, I04, F06, R02 |
| V02.1 | Write the pure SVG stream and cleanup functions (done) | none |
| V02.2 | Prepare the input image and save assets in Rust (done) | P02.4 |
| V02.3 | Stream a trace from a runtime | R01, R02, L10, V02.2 |
| V02.4 | Register the tracer role, its probe and the setup recipes | L03, L12, V02.1, V02.3 |
| V02.5 | Send image blocks to every provider (done) | R01, R02, L03 |
| V02.6 | Build the review dialog and sanitiser | V02.1, V02.2, V02.3, V02.4, V02.5, I04 |
| V02.7 | Add the entry points | V02.6, F06 |
| V03.1 | Edit one label in place | V02.7 |
| V03.2 | Retrace and convert to Mermaid | V03.1, V01.4, V02.5 |
| V04.1 | Compose the prompt and route label requests (done) | V01.3 |
| V04.2 | Add the Generate image dialog | V04.1, V02.2, L11, I04, F06 |
| V05.1 | Add the trace evaluation suite | Q02.3, V02.3, V02.1 |

### M8

| Task | Title | After |
| --- | --- | --- |
| X01.1 | Model rail state (done) | F06 |
| X01.2 | Split the sidebar into two rails | X01.1 |
| X01.3 | Add the top bar and trim the status bar | X01.2, F03 |
| X01.4 | List background jobs in one popover | X01.3 |
| X02.1 | Offer starting points on an empty document | X01.3 |
| X02.2 | Generate and parse an outline (done) | R02, I04, Q01 |
| X02.3 | Build the guided create dialog | X02.2, I05 |
| X02.4 | Show a selection bar (done) | I05, I07, C05, S01 |
| X02.5 | Drive palette and slash menu from the registry (done) | F06 |
| X03.1 | Compute matches (done) | F04 |
| X03.2 | Run regular expressions in a worker | X03.1 |
| X03.3 | Build the find panel | X03.2, X01.2 |
| X04.1 | Make table round trips lossless | F04, X01.2 |
| X04.2 | Import assets safely (done) | F02 |
| X04.3 | Handle image drop and paste | X04.2, F04 |
| X04.4 | List missing and unused assets (done) | X04.3, X01.2 |
| X04.5 | Offer paste conversions | X04.1, F04 |
| X05.1 | Compute fix edits (done) | P07, F04 |
| X05.2 | Apply fixes from Issues and preview | X05.1, F05, X01.2 |
| X06.1 | Add reading mode | F05, X01.3 |
| X06.2 | Show hover cards | X06.1 |
| X06.3 | Add reading aids | X06.1, I04, C05, C06, S03 |
| X06.4 | Improve focus and comfort settings | F04 |
| X07.1 | Resolve block ids and expand embeds (done) | F05, P07 |
| X07.2 | Index links for backlinks and graph (done) | G01, X07.1 |
| X07.3 | Capture notes and triage the inbox (done) | I04, F03 |
| X07.4 | Save searches | X03.3, G01 |
| X07.5 | Draw the document map | F04, C05, X01.2 |
| X08.1 | Number captions and complete references | F04, P07 |
| X08.2 | Add endnotes and fields (done) | P06, P07 |
| X08.3 | Preview mail merge (done) | F06 |
| X09.1 | Define the recipe format (done) | C07, P06, S05 |
| X09.2 | Create from and save recipes | X09.1, X02.1 |

### M9

| Task | Title | After |
| --- | --- | --- |
| I08.1 | Decide when to suggest and keep suggestion state (done) | F04 |
| I08.2 | Add the completion command (done) | R01, R02, L03, L04, L09, L10 |
| I08.3 | Show and accept ghost text (done) | I08.1, I08.2, S01.1 |
| I09.1 | Define the closed tool set | F04, C04, C05, G04.2 |
| I09.2 | Plan, approve and loop within limits | I09.1, R01, R02, L03, L04, S05 |
| I09.3 | Show agent progress and queue proposals | I09.2, C05 |
| X10.1 | Write the plugin design (done) | I09, Q01, S05 |

<!-- plan-order:end -->

Milestone exit: every task accepted, gate green, the milestone's demo script run by someone who did not write the code, and from M3 on, no eval score below the recorded baseline.

## 6. Shared contracts

Contract owners and locations are listed in `ai-native/01-task-format.md`.

IDs are UUIDv7 strings from `src/lib/ids.ts` (created in F02; no dependency: 48-bit millisecond timestamp plus `crypto.getRandomValues`) and `uuid` crate feature `v7` in Rust.

Errors crossing IPC use one shape:

```rust
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IpcError { pub code: &'static str, pub message: String, pub retriable: bool }
```

New commands return `Result<T, IpcError>`. Request and response structs use `#[serde(rename_all = "camelCase", deny_unknown_fields)]` on requests, and each has a hand-written TypeScript twin in `src/lib/ipc/` with a round-trip fixture test on both sides (the same JSON file in `tests/fixtures/ipc/`).

Every new dependency gets a row in `docs/dependency-admission.md` in the same PR. The full approved list:

| Dependency | For |
| --- | --- |
| npm `@codemirror/merge` ^6.13 | diff computation and section review editor |
| npm `approx-string-match` ^2.0 | anchor recovery |
| npm `dompurify` ^3.5 | preview HTML and SVG sanitising |
| npm `mermaid` ^12 (lazy chunk) | non-flowchart diagrams |
| crate `image` (png, jpeg, webp only) | validate, re-encode and pad images |
| crate `async-trait` | runtime trait |
| crate `reqwest` 0.13 (rustls, stream, json), `tokio-util`, `futures-util` | provider gateway |
| crate `keyring` 4 | opt-in key storage |
| crate `uuid` (v7) | ids |
| crate `rusqlite` 0.43 (bundled) | retrieval index |
| crate `hayagriva` 0.10 | CSL citation formatting |
| `typst` CLI 0.15 sidecar, `mitex` Typst package (vendored) | tagged PDF and PDF math |
| veraPDF (CI only) | PDF/UA validation |
| OpenDyslexic font (bundled) | reading comfort |
| crate `tokio`, `base64` | async runtime features and image payloads |
| crate `sysinfo` | memory and hardware hints for local models |
| crate `trash` | recoverable file deletion |
| crate `roxmltree` | MathML to OMML conversion |
| CommonMark `spec.json` (test data, CC BY-SA) | dialect conformance |
| CSL styles bundled by `hayagriva` (CC BY-SA 3.0) | ship the attribution notice |

Nothing else is added without amending this table.

## 7. Traceability from v2

| v2 item | Now | Existing code to extend |
| --- | --- | --- |
| Phase 0, 1 | F01 to F06, R, I01 to I07 | `aiProviderPackages.ts`, `augmentSelectionOrContinueWriting` |
| Phase 2 | I06, C07, G06 | `provenance.rs`, `audit.rs` |
| Phase 3 | C01 to C06 | `reviewMarkers.ts`, `review.rs` |
| Phase 4 | G01 to G06 | `search.rs` (kept for literal find) |
| Phase 5, 16 | S01 to S05 | `snapshot.rs`, `export/bundle.rs`, `transforms/trust_store.rs` |
| Phase 6, 11 | X01 to X06 | `Sidebar.vue`, `CommandPalette.vue` |
| Phase 7.1 | P09 | `source_mapping.rs` includes |
| Phase 7.2, 7.3, 12.1, 12.5 | P06, P07 | `documentLayout.ts`, `frontMatter.ts`, `cli.rs` |
| Phase 8 | V01 to V05 | `transforms/diagram.rs` |
| Phase 9 | P01 to P03 | `html_preview.rs`, `rich_blocks.rs` |
| Phase 10 | F05, P04 | `syncScrollPosition` |
| Phase 12.2, 12.3, 12.7 | C03, C05, S04 | `track_changes.rs`, `document_compare.rs` |
| Phase 12.4, 15 | X03, X04, X05 | `@codemirror/search`, `tables.ts` |
| Phase 12.6, 12.8, 12.9, 12.10 | X08, S04, P08 | `generated_sections.rs`, `mail_merge.rs` |
| Phase 13 | X07 | `block_refs.rs`, `backlinks.rs`, `daily_notes.rs`, `link_graph.rs` |
| Phase 14 | G07 | `bibliography.rs`, `citation_discovery.rs` |
| Phase 17 | X10 | `commandPalette.ts` |

Spec items v2 omitted: save states and external-change conflicts (F03), create flow (X02), reading aids (X06), AI review passes (C06), tool-using runs (I09), metrics and evals (Q02), failure behaviour (R03).

## 8. Program-level acceptance

| Measure | Target | How measured |
| --- | --- | --- |
| Selection to AI proposal | 2 actions | e2e script |
| Local overhead before first byte leaves (context build) | p95 under 50 ms on a 20,000-line document | benchmark in I02 |
| Added keystroke latency from AI features | p95 under 4 ms | `test:performance-audit` extension |
| Proposal applied to the wrong text | 0 | property test in I04 |
| Comment silently moved to the wrong text | 0 on the anchor corpus | C01 |
| Retrieval recall@8 | at least 0.85 | Q02 corpus |
| Strict grounded mode emits an unknown citation | 0 | G06 validator |
| Redacted text in any export, prompt, index or packet | 0 | S01 canary test |
| `pnpm run gate` | green | CI |

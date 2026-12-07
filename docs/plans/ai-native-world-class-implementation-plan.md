# AI-Native World-Class Implementation Plan (v3)

- **Spec:** `docs/ai-native-world-class-spec.md` (v2)
- **Research:** `docs/research/ai-native/README.md`
- **Revised:** 2026-12-07, after a code review and primary-source research
- **Audience:** a junior engineer. Every technical choice is made here or in a workstream file.

## 1. How to execute

1. Read this file, then the workstream file for your task. Do not read ahead.
2. Take tasks in the order of section 5. A task starts only when its dependencies are merged.
3. One task is one pull request. Write the listed tests first, watch them fail, implement, run the gate.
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
  remoteAllowed: boolean;               // false; set true by an explicit consent dialog (R04)
  grounding: "free" | "prefer" | "strict"; // "free"
  ghostText: boolean;                   // false
  agentRuns: boolean;                   // false
  keepRunHistory: boolean;              // true
}
```

## 5. Order of work

```text
M0 Safety      F01 -> F02 -> F03
M1 Substrate   F04 -> F05 -> F06
M2 Runtime     R01 -> R02 -> R03 -> R04 -> L01 -> L02 -> L03 -> L04 -> L05 -> L07 -> L08 -> L09 -> L10 -> L12
M3 Inline AI   S01 -> I01 -> I02 -> I03 -> Q01 -> I04 -> I05 -> I06 -> I07 -> Q02      [release]
M4 Review      C01 -> C02 -> C03 -> C04 -> C05 -> C06 -> C07                          [release]
M5 Grounding   G01 -> G02 -> G03 -> L06 -> G04 -> G05 -> G06 -> G07                          [release]
M6 Delivery    S02 -> S03 -> S04 -> S05                                               [release]
M7 Platform    P01 -> P02 -> P03 -> P04 -> V01 -> V02 -> L11 -> V03 -> V04 -> V05 -> P06 -> P07 -> P08 -> P09            [release]
M8 Experience  X01 -> X02 -> X03 -> X04 -> X05 -> X06 -> X07 -> X08 -> X09            [release]
M9 Frontier    I08 -> I09 -> X10                                                      [release]
```

Parallel lanes allowed after M1: R (one engineer), P01 to P04 (a second). `src/App.vue` and `src/stores/documents.ts` are single-writer files: two open PRs may not both touch them.

Milestone exit: every task accepted, gate green, the milestone's demo script run by someone who did not write the code, and from M3 on, no eval score below the recorded baseline.

## 6. Shared contracts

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
| npm `dompurify` ^3.5 | SVG sanitising |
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

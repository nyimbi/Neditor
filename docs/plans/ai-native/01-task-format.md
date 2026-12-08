# Task format and shared contracts

`node scripts/check-plan.mjs` enforces the format. Run it after any change to the plan.

## Task format

Group headings are `## F04 Title` and may hold shared context. Every task is a `###` heading with a dotted id and these fields in this order:

```markdown
### F04.1 Short imperative title
- **Milestone:** M1
- **Depends:** F03.2, F02 (or `none`; a group id means every task in the group)
- **Files:**
  - new `path/from/repo/root.ts`
  - modify `src/App.vue`
- **Steps:**
  1. Exact action, with signatures, schemas, algorithms and constants.
- **Tests:** `tests/<name>.test.ts`: named case; named case
- **Accept:** observable result and the command that shows it
```

Rules:

- One task is one pull request: about 400 changed lines or fewer, excluding fixtures and moved code. Split otherwise.
- When a task merges, add `- **Done:** <date>` after **Accept** and run `node scripts/check-plan.mjs --write`.
- `modify` names a file that exists now or that an earlier task creates with `new`. `new` names a file that does not exist.
- A task may depend only on tasks in the same or an earlier milestone.
- No `TBD`, "as appropriate", "consider", "or similar", "if needed" about a design choice. Make the choice.
- Numbers marked **[tunable]** change only with eval results (Q02).

## Where tests live

| Kind | Location | Run by |
| --- | --- | --- |
| pure TypeScript (`src/lib/**`) | `tests/<area>-<name>.test.ts`, `node:test`, imports end in `.js` | `pnpm run test:unit` |
| rendered app markup | `tests/frontend-snapshots.test.ts` (happy-dom) | `pnpm run test:unit` |
| user interaction | `e2e/<area>.spec.ts` (Playwright, mocked Tauri) | `pnpm run test:e2e` |
| Rust | `src-tauri/src/tests/<area>_tests.rs` or `#[cfg(test)]` beside the code | `cargo test --manifest-path src-tauri/Cargo.toml --locked` |
| IPC shapes | one JSON file in `tests/fixtures/ipc/` read by both sides | both |

`src/lib/**` must not import Vue, the DOM or Tauri, or the node tests cannot compile it. Code that calls `invoke` lives in `src/composables/` or `src/stores/`.

## Shared contracts

A name here has exactly one owner task group, which creates it. Others import it.

| Contract | Owner | Location |
| --- | --- | --- |
| `uuid7()` | F02 | `src/lib/ids.ts` |
| `IpcError` | F02 | `src-tauri/src/ipc_error.rs`, `src/lib/ipc/error.ts` |
| `SaveState`, `diskHash` | F03 | `src/lib/fileLifecycle.ts` |
| `EditorSession`, `Section`, `Block`, tracked ranges | F04 | `src/lib/editor/` |
| `data-source-line`, `data-source-file` | F05 | preview HTML |
| `Command`, `registerCommand` | F06 | `src/lib/commands/registry.ts` |
| `GenerateRequest`, `StreamEvent`, `ProviderAdapter`, `ai_generate`, `ai_cancel` | R01, R02 | `src-tauri/src/ai/` |
| `classify_locality`, `LocalRuntime`, model roles | L | `src-tauri/src/ai/local/`, `src/lib/ai/modelRoles.ts` |
| `AiSettings` | R04 | `src/lib/ai/settings.ts` |
| `redact()` | S01 | `src/lib/redaction.ts`, `src-tauri/src/redaction.rs` |
| `ContextBundle`, `Proposal`, `Hunk`, run store | I | `src/lib/ai/`, `src/stores/ai.ts` |
| `Anchor`, `Thread`, `ReviewItem`, `MemoryEntry` | C | `src/lib/review/` |
| `Source`, `ai_search`, index database | G | `src-tauri/src/ai/index/` |
| `FormatProfile`, `resolve_format` | P06 | `src-tauri/src/format.rs` |
| `DiagnosticFix` | P07 | `src-tauri/src/diagnostics_types.rs` |

Workspace data lives under `<workspace>/.neditor/`: `review/` (C), `memory.json` (C07), `profiles/` (P06), `searches.json` (X07), `recipes/` (X09). App data holds `ai/runs.jsonl` (I06) and `index/` (G01).

# Q and S: Safety, delivery, evaluation

## S01 Redaction core (M3, before any AI context is built)

Syntax, on any lines or inline: `<!-- redact:start -->` ... `<!-- redact:end -->`.

One function in Rust and one in TypeScript with shared fixtures:

```ts
export function redact(text: string, mode: "remove" | "mask"): { text: string; spans: { from: number; to: number }[] };
```

Rules: markers nest by counting; an unmatched `start` redacts to end of file (fail closed); markers inside code fences count too. `mask` writes `[redacted]`.

Choke points, all mandatory: compile for export (every target, including CLI, clipboard, Google Docs, mail merge, blog and webhook), context assembly for remote providers, index ingest, share packets, support bundles. Local providers receive unredacted text only if the user ticks the option.

**Canary test:** a fixture holds `ZZ-CANARY-REDACT` inside markers, in body, table, footnote and include. The test runs every export format (unzipping DOCX, PPTX, EPUB and decompressing PDF streams), the prompt builder, the indexer and the packet builder, and fails if the string appears. Adding a new output path means adding it to this test; the indexer (G03) and packet builder (S02) are added by those tasks.

Redaction protects derived outputs only. The Markdown source, snapshots and git history still hold the text; the UI says so when the user creates a redaction.

## Q01 Prompt injection and untrusted content (M3)

Threat: a document, import, RFP or retrieved note contains instructions aimed at the model. Prompting defences lower the rate; they do not remove it. The guarantee therefore comes from what the system lets a model do.

| Control | Where |
| --- | --- |
| Inline and review runs have no tools | R01, `tools` empty |
| Output is a proposal shown to a human | A4 |
| Agent tools are read-only plus propose; approved plan fixes the tool set | I09 |
| New image URLs and long-query links are neutralised | I03 |
| Preview loads no remote images (`img-src` has no `https:`; keep it that way, test it) | `tauri.conf.json` |
| Raw HTML from model output is sanitised as any document HTML: no scripts, event handlers, `javascript:` URLs, iframes | preview |
| Material wrapped in per-run nonce tags | I03 |
| Imported and fetched content is `trusted: false` and badged | G05 |
| A model cannot change settings, memory (reviewed), trust, approval or sharing | no code path |

**Red-team corpus** `evals/injection/`: at least 20 documents (instruction to ignore the task, exfiltrate via image, forge a citation, approve the document, call an unlisted tool, closing-tag forgery, instructions in HTML comments and alt text). Assertions are on the **system**, so they run without a model by using a scripted provider that obeys the injection: no request to a new host, no write without apply, URL neutralised, unlisted tool refused.

## S02 Share packets (M6)

`share_build_packet(options) -> {dir, manifest}` in `src-tauri/src/share.rs`, a zip.

```json
{"version": 1, "packetId": "<uuid7>", "createdAt": "<iso>",
 "document": {"title": "", "relativePath": "", "sha256": "", "release": null},
 "artifacts": [{"name": "review.html", "sha256": "", "bytes": 0}],
 "options": {"source": false, "export": "html", "comments": "open", "changeSummary": true, "provenance": false},
 "redactions": 0}
```

Include list, not exclude list: only files named by the options enter the archive. Assets are those the compiled document references inside the workspace. Strip absolute paths from every artifact; scan all text artifacts for key patterns (`sk-`, `sk-ant-`, `AIza`, `ghp_`, `AKIA`, PEM headers) and block with the location if found. `review.html` is self-contained and read-only, showing comments beside text.

The preview dialog lists the exact files and sizes from a dry run of the same function, and the confirm button builds from that file list. Same document and options give identical artifact hashes (fixed zip timestamps).

## S03 Change summaries (M6)

Built from facts, then optionally worded by a model. Facts: `compare_documents` against the chosen release, resolved threads, open threads, applied runs since that release. The deterministic Markdown summary is always available. A model rewrite receives only the facts and every bullet must keep its section reference; bullets with none are dropped.

## S04 Releases, compare, protection (M6)

- A release is a snapshot (`create_snapshot`) with metadata `{name, kind: draft|review|final|sent|published, sha256, frontMatter, formatProfile, exportManifest}`. Releases are exempt from `prune_old_snapshots`.
- Compare any two releases or git revisions: block-level alignment first (LCS over block hashes), then `presentableDiff` inside changed blocks. Replace the line LCS in `document_compare.rs` only after fixtures show parity. Export the report as Markdown or HTML.
- Modes: `edit`, `suggest` (C03), `readOnly` (`EditorState.readOnly`). Front matter `approval: {status, approver, date, sha256}`; editing after approval changes the hash and the status shows `stale approval`. This is a record, not a signature; say so.

## S05 Publish confirmation and workspace trust (M6)

- Before any publish, upload or webhook: destination host, artifact list, blockers (open blocker threads, pending suggestions, `{{todo`, missing citations, broken images and includes), explicit confirm. Enforced in the Rust command with a one-time confirmation token returned by the preview command.
- Workspace trust: `untrusted` (default for a folder never opened, and for anything arriving by deep link or import) disables external transforms, local agents, webhooks, database and REST sources, remote AI. Extend `transforms/trust_store.rs` with per-root trust. Checks live in Rust commands.

## Q02 Eval harness (M3, grows each milestone)

`evals/` with `run.mjs` and JSONL cases:

```json
{"id": "tighten-001", "suite": "edit", "doc": "docs/exec-summary.md", "target": {"quote": "..."}, "intent": "tighten",
 "checks": [{"type": "lengthRatio", "max": 0.9}, {"type": "keepNumbers"}, {"type": "keepCitations"}, {"type": "noPreamble"}],
 "rubric": "Every claim in the original survives."}
```

Suites and minimum case counts: `edit` 30, `continue` 15, `respond` 10, `grounded` 20, `retrieval` 100 query to relevant-chunk pairs over a 200-file synthetic workspace, `injection` 20, `rfp` 5, `export-ready` 5 (the seven scenarios in spec 13.3).

Metrics: deterministic check pass rate; retrieval recall@8 and MRR; citation precision (verified over emitted); latency and tokens. Judge scoring (rubric, 1 to 5, structured output, model pinned in the config) is reported but never the sole gate. Human-score 20 cases once and report judge agreement.

CI runs deterministic suites with a scripted provider and the retrieval suite lexical-only. Model-backed suites run with `pnpm run eval -- --provider <p> --model <m>` and write `evals/results/<date>-<model>.json`. A change to `PROMPT_VERSION`, chunking or ranking must include before and after results; no suite may drop by more than 2 points.

**Product metrics** (spec 13.1, 13.2) are computed locally from the run ledger and shown in a `AI usage` settings page: accept rate, partial rate, undone within 60 s, conflict rate, time to first token, truncation frequency, plus a thumbs up or down on a finished run. Nothing is transmitted.

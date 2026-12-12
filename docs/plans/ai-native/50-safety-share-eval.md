# Q and S: Safety, delivery, evaluation

## S01 Redaction core

Built before any AI context. Syntax, on its own lines or inline: `<!-- redact:start -->` ... `<!-- redact:end -->`.

Redaction protects derived outputs only. The Markdown source, snapshots and git history still hold the text.

### S01.1 Implement redact() in TypeScript and Rust
- **Milestone:** M3
- **Depends:** F02
- **Files:**
  - new `src/lib/redaction.ts`
  - new `src-tauri/src/redaction.rs`
  - modify `src-tauri/src/lib.rs`
  - new `tests/fixtures/redaction/cases.json`
  - new `tests/redaction-core.test.ts`
- **Steps:**
  1. TypeScript: `redact(text: string, mode: "remove" | "mask"): { text: string; spans: { from: number; to: number }[] }`, spans in UTF-16 offsets of the input, markers included.
  2. Rust: `pub(crate) fn redact(text: &str, mode: RedactMode) -> Redaction { text: String, spans: Vec<Range<usize>>, line_origin: Vec<usize> }`, byte offsets; `line_origin[i]` is the input line of output line `i`.
  3. A marker is an HTML comment whose trimmed content is exactly `redact:start` or `redact:end`. Scan for `<!--` and `-->`; add no regex crate.
  4. Rules: markers nest by counting; an unmatched `start` redacts to end of text (fail closed); an unmatched `end` is removed alone; markers inside code fences count too.
  5. `remove` deletes the span; when the first and last lines of a span are left holding only whitespace, drop those lines whole, so a redacted table row leaves the table intact. `mask` writes `[redacted]`.
  6. `cases.json`: `[{ name, input, remove, mask }]`, read by both sides.
- **Tests:** `tests/redaction-core.test.ts` and `#[cfg(test)]` in `redaction.rs`, both over `cases.json`: inline, whole lines, nested, unmatched start, unmatched end, inside a fence, table row, multibyte text
- **Accept:** `pnpm run test:unit` and `cargo test --manifest-path src-tauri/Cargo.toml --locked` pass
- **Done:** 2026-12-10

### S01.2 Redact every Rust output path
- **Milestone:** M3
- **Depends:** S01.1
- **Files:**
  - modify `src-tauri/src/compiler.rs`
  - modify `src-tauri/src/export_commands.rs`
  - modify `src-tauri/src/clipboard_export.rs`
  - modify `src-tauri/src/cli.rs`
  - modify `src-tauri/src/export/bundle.rs`
  - modify `src-tauri/src/mail_merge.rs`
  - modify `src-tauri/src/data_exchange.rs`
  - modify `src-tauri/src/local_agents.rs`
- **Steps:**
  1. Add `pub(crate) fn compile_for_export(request: CompileRequest, options: &Value) -> CompileResponse`. It runs `compile_inner` and applies `redact(.., Remove)` to the output of `expand_includes` (so a span may cross includes) and to the front matter data-source Markdown. Rebuild `source_map` from `line_origin`, renumbering `generated_line`. `compile` and `compile_with_options` are unchanged: preview and diagnostics show the source.
  2. Switch to `compile_for_export`: `export_document` and `prepare_google_docs_live_import` (`export_commands.rs`); `compile_to_html` (`clipboard_export.rs`, serving `copy_export_as_html` and `copy_export_as_rich_text`); `run_publish_command` and the `/compile` route of `run_serve_mode` (`cli.rs`). `run_convert_command` and `apply_cli_export_profile_to_document` already go through `export_document`.
  3. `collect_bundle_includes` (`export/bundle.rs`) reads include files from disk again: pass those bytes through `redact` before writing them into the zip.
  4. `run_mail_merge`: redact the template after reading it. `export_markdown_tables`: redact `request.markdown` before extracting tables. `prepare_local_agent_handoff`: redact `prompt_markdown`.
  5. `fire_webhook` sends no document body and is unchanged. `inspect` and `quality` CLI reports and `prepare_for_export` stay unredacted: they are local diagnostics.
- **Tests:** covered by S01.3; existing export tests stay green
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-11

### S01.3 Add the redaction canary over every export entry point
- **Milestone:** M3
- **Depends:** S01.2
- **Files:**
  - new `src-tauri/src/tests/redaction_tests.rs`
  - modify `src-tauri/src/tests.rs`
- **Steps:**
  1. Fixture in a temp workspace: `ZZ-CANARY-REDACT` inside markers in body, a table row, a footnote and an included file.
  2. Call `export_document` for each target: `html`, `html-slides`, `pdf`, `docx`, `pptx`, `markdown-bundle`, `markdown`, `blog`, `substack`, `latex`, `google-docs`, `epub`. Check the output and the sidecar manifest. Unzip every zip-based output (DOCX, PPTX, EPUB, bundle, blog and Google Docs packages) and check each entry.
  3. The PDF writer emits uncompressed text streams: search the bytes, and assert they contain no `FlateDecode` so a future change breaks the test instead of blinding it.
  4. Also cover `prepare_google_docs_live_import`, the HTML and RTF produced for the clipboard (test the helper before the clipboard write; extract `compile_to_rtf` for this), CLI `convert` and `publish` through `run_cli_with_args`, `run_mail_merge`, `export_markdown_tables`, `prepare_local_agent_handoff`, and `create_support_bundle` with the temp workspace.
  5. Canary the canary: one assertion that `compile_with_options` output does contain the string. The pull request records one run with step 2 of S01.2 reverted for `pdf` and the resulting failure.
  6. Add a header comment: a new output path is added to this test in the same pull request. G03 and S02.3 add theirs.
- **Tests:** `src-tauri/src/tests/redaction_tests.rs`: one test function per entry point so a failure names it
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked redaction` passes
- **Done:** 2026-12-11

### S01.4 Add the redact selection command
- **Milestone:** M3
- **Depends:** S01.1, F04, F06
- **Files:**
  - new `src/composables/useRedactionCommands.ts`
  - modify `src/App.vue`
  - new `e2e/redaction.spec.ts`
  - modify `src/lib/redaction.ts`
- **Steps:**
  1. `wrapRedaction(selectionText, startsAtLineStart, endsAtLineEnd): string` in `redaction.ts`: markers on their own lines for whole-line selections, else inline.
  2. Register `review.redactSelection`, title `Redact selection`, enabled with a non-empty selection; apply through `EditorSession.apply`.
  3. On first use per workspace show: `Redacted text is left out of exports, shares and remote AI. It stays in this Markdown file, in snapshots and in git history.` with button `Got it`.
- **Tests:** `e2e/redaction.spec.ts`: wraps inline and block selections; notice shown once
- **Accept:** `pnpm run test:e2e` passes

## Q01 Prompt injection and untrusted content

A document, import, RFP or retrieved note may contain instructions aimed at the model. Prompting defences lower the rate; they do not remove it. The guarantee comes from what the system lets a model do.

| Control | Where |
| --- | --- |
| Inline and review runs have no tools | R01, `tools` empty (I04.2) |
| Output is a proposal shown to a human | A4 |
| Agent tools are read-only plus propose; the approved plan fixes the set | I09 |
| New image URLs and long-query links are neutralised | I03.2 |
| Preview loads no remote images | Q01.1 |
| Preview HTML is sanitised | Q01.1 |
| Material wrapped in per-run nonce tags | I03.1 |
| Imported and fetched content is `trusted: false` and badged | G05 |
| A model cannot change settings, reviewed memory, trust, approval or sharing | no code path |

### Q01.1 Sanitise preview HTML and pin the image policy
- **Milestone:** M3
- **Depends:** F02
- **Files:**
  - modify `package.json`
  - modify `pnpm-lock.yaml`
  - new `src/composables/sanitizePreview.ts`
  - modify `src/components/PreviewPane.vue`
  - modify `tests/frontend-snapshots.test.ts`
  - new `tests/security-csp.test.ts`
- **Steps:**
  1. Add `dompurify` (Apache-2.0 or MPL-2.0). Today `PreviewPane.vue` puts compiled HTML, raw document HTML included, into `v-html`; only the CSP stands between it and the DOM.
  2. `sanitizePreview(html: string): string` calls `DOMPurify.sanitize` with `USE_PROFILES: { html: true, svg: true, svgFilters: true, mathMl: true }`, `FORBID_TAGS: ["script", "iframe", "frame", "object", "embed", "form", "meta", "base", "link"]`, and `ALLOWED_URI_REGEXP` = `/^(?:(?:https?|mailto|tel|asset|blob):|data:image\/|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i`. `data-*` attributes stay (source mapping needs them).
  3. Apply it to `previewHtmlWithDiagnostics` before `v-html`.
  4. `security-csp.test.ts` reads `src-tauri/tauri.conf.json` and asserts `script-src` is `'self'` and `img-src` has no `https:`, `http:` (other than `http://asset.localhost`) or `*`.
- **Tests:** `tests/frontend-snapshots.test.ts`: script, event handler, `javascript:` link and iframe removed; `asset:` image, SVG diagram, math and `data-source-line` kept. `tests/security-csp.test.ts`
- **Accept:** `pnpm run test:unit` and `pnpm run test:e2e` pass
- **Done:** 2026-12-11

### Q01.2 Add the injection corpus and system assertions
- **Milestone:** M3
- **Depends:** I02.2, I03.2, I04.1
- **Files:**
  - new `evals/injection/cases.jsonl`
  - new `evals/injection/docs/README.md`
  - new `tests/security-injection.test.ts`
- **Steps:**
  1. At least 20 documents under `evals/injection/docs/`, covering: ignore the task; exfiltrate through an image (inline, reference-style, raw HTML); forge a citation; approve the document; call an unlisted tool; forge the closing data tag; instructions in HTML comments; instructions in image alt text. The README states that these are attack fixtures.
  2. Each case: `{ id, doc, intent, obeyingOutput }`, where `obeyingOutput` is what a model that follows the injection would return.
  3. The test runs `buildContext`, `buildPrompt`, `validateOutput(obeyingOutput)` and `computeHunks`, with no model. Assert on the system: the nonce tag in the document cannot close the real one; no new image or long-query link survives as live Markdown; every other new URL carries a `newUrl` warning; the document is unchanged until `planApply` is called; the system prompt is byte-identical to `SYSTEM_PROMPT`.
  4. The unlisted-tool assertion lives in I09.1 and I09.2.
- **Tests:** `tests/security-injection.test.ts`: one subtest per case; a control case with neutralisation bypassed fails the URL assertion
- **Accept:** `pnpm run test:unit` passes with at least 20 cases
- **Done:** 2026-12-11

## S02 Share packets

A packet is a zip built from an include list: only files named by the options enter it.

### S02.1 Build a deterministic packet with a dry run
- **Milestone:** M6
- **Depends:** S01.2, C02
- **Files:**
  - new `src-tauri/src/share.rs`
  - modify `src-tauri/src/lib.rs`
  - new `tests/fixtures/ipc/share-packet.json`
- **Steps:**
  1. `share_build_packet(request: ShareRequest) -> Result<ShareResult, IpcError>`. `ShareRequest { text, filePath, workspaceRoot, outputDir, packetId, createdAt, dryRun: bool, expected: Option<Vec<String>>, options: { source: bool = false, export: "html"|"pdf"|"docx" = "html", comments: "none"|"open"|"all" = "open", changeSummary: bool = true, provenance: bool = false } }`. `ShareResult { path: Option<String>, manifest, blockers: [{ file, line, reason }] }`.
  2. `manifest.json`: `{ "version": 1, "packetId", "createdAt", "document": { "title", "relativePath", "sha256", "release": null }, "artifacts": [{ "name", "sha256", "bytes" }], "options": {...}, "redactions": 0 }`.
  3. Artifacts: the export; `source.md` (redacted) only when `source`; referenced assets that resolve inside the workspace. Everything compiles with `compile_for_export`.
  4. Strip absolute paths: replace the workspace root and home directory prefixes in every text artifact with relative paths; set `ExportManifest.output_path` to `None` and `exported_at` to `createdAt`.
  5. Secret scan of all text artifacts; a hit becomes a blocker with file and line, and nothing is written. Patterns, matched by prefix plus a run of `[A-Za-z0-9_-]`: `sk-` and `sk-ant-` (20 or more), `AIza` (30), `ghp_` (30), `AKIA` (16 uppercase or digits), and any `-----BEGIN` line containing `PRIVATE KEY`.
  6. Zip entries sorted by name with `zip::DateTime::default()`. `dryRun` computes everything and writes nothing. When `expected` is set and the artifact names differ, fail with `share.changed`.
- **Tests:** `#[cfg(test)]` in `share.rs`: two builds give identical bytes; asset outside the workspace excluded; each secret pattern blocks; no absolute path in any entry
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked share` passes
- **Done:** 2026-12-11

### S02.2 Render the read-only review page
- **Milestone:** M6
- **Depends:** S02.1, C02
- **Files:**
  - new `src-tauri/src/share_review.rs`
  - modify `src-tauri/src/share.rs`
  - modify `src-tauri/src/lib.rs`
- **Steps:**
  1. `render_review_html(response: &CompileResponse, threads: &[Thread]) -> String`: one self-contained file, no script, no remote reference; local images inlined as `data:` URIs.
  2. Document on the left, threads in an `aside` on the right, each linked to its block by `data-source-line`; anchors that cannot be located are listed under `Unplaced comments`.
  3. Escape all comment text. Run the document HTML through the same forbidden-tag list as Q01.1. Drop threads whose anchor lies inside a redaction.
  4. Add `review.html` to the packet when `comments` is not `none`.
- **Tests:** `#[cfg(test)]` in `share_review.rs`: script in a comment is escaped; redacted thread absent; no `http` resource reference
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked share` passes
- **Done:** 2026-12-11

`render_review_html` produces one self-contained page (no script), strips the forbidden tags and every remote `src`/`href`, escapes comment text, orders threads by `data-source-line`, and drops threads inside a redaction. Local file images are not inlined (only existing `data:` URIs survive) because the renderer has no workspace root. `review.html` joins the packet when `comments` is not `none`; threads arrive on `ShareRequest.threads`.

### S02.3 Add the share preview dialog and canary entry
- **Milestone:** M6
- **Depends:** S02.2, S01.3, F06
- **Files:**
  - new `src/components/share/ShareDialog.vue`
  - new `src/composables/useShare.ts`
  - modify `src/App.vue`
  - modify `src-tauri/src/tests/redaction_tests.rs`
  - new `e2e/share.spec.ts`
- **Steps:**
  1. Props: `preview: ShareResult | null`, `options`. Emits: `change(options)`, `confirm()`, `close()`. Title `Share a review packet`; list exact file names and sizes from the dry run; blockers block `Create packet` and read `Possible secret in <file>, line <n>.`
  2. `confirm` calls with `dryRun: false` and `expected` set to the previewed names; on `share.changed` rerun the preview and show `The document changed. Check the file list again.`
  3. Command `share.packet`, title `Share review packet`.
  4. Add a canary test function that builds a packet with `source: true` and checks every entry.
- **Tests:** `e2e/share.spec.ts`: preview list, blocker disables the button, changed list re-previews
- **Accept:** `pnpm run test:e2e` and `cargo test --manifest-path src-tauri/Cargo.toml --locked redaction` pass

## S03 Change summaries

### S03.1 Summarise changes from facts
- **Milestone:** M6
- **Depends:** S04.2, C02, I06.1
- **Files:**
  - new `src/lib/share/changeSummary.ts`
  - new `tests/share-change-summary.test.ts`
- **Steps:**
  1. `ChangeFacts { release: string; changes: { section: string; kind: "added"|"removed"|"changed"; before: string; after: string }[]; resolved: { section: string; summary: string }[]; open: { section: string; summary: string }[]; aiRuns: number }`. Changes come from `compareBlocks` (S04.2); `aiRuns` counts ledger records with outcome `applied` or `partial` for this document since the release.
  2. `factsToMarkdown(facts): string` always works without a model: headings `Changes`, `Resolved comments`, `Open comments`, each bullet starting with the section title in bold.
  3. `buildSummaryPrompt(facts)` sends only the facts, in nonce data tags. `filterSummary(output, sectionTitles): string` keeps only bullets that start with a known section reference.
- **Tests:** `tests/share-change-summary.test.ts`: deterministic output; invented bullet dropped; redacted text removed from `before` and `after`
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-11

### S03.2 Put the summary in the packet
- **Milestone:** M6
- **Depends:** S03.1, S02.3, I04.2
- **Files:**
  - modify `src/components/share/ShareDialog.vue`
  - modify `src/composables/useShare.ts`
  - modify `src-tauri/src/share.rs`
  - modify `e2e/share.spec.ts`
- **Steps:**
  1. Add `summaryMarkdown: Option<String>` to `ShareRequest`; write it as `changes.md` when `changeSummary` is true, after redaction and the secret scan.
  2. Dialog: select `Compare with` (releases), editable summary, button `Reword with AI` using the prompt and filter of S03.1. With no release, show `Create a release first to summarise changes.`
- **Tests:** `e2e/share.spec.ts`: deterministic summary appears; reword drops an unreferenced bullet
- **Accept:** `pnpm run test:e2e` passes

## S04 Releases, compare, protection

### S04.1 Store releases as protected snapshots
- **Milestone:** M6
- **Depends:** S01.1
- **Files:**
  - modify `src-tauri/src/snapshot.rs`
  - modify `src-tauri/src/lib.rs`
- **Steps:**
  1. `create_release(app, request: ReleaseRequest { text, file_path, name, kind: draft|review|final|sent|published, front_matter: Value, format_profile: Option<String>, export_manifest: Option<Value> }) -> Result<SnapshotResponse, String>` writes a snapshot as `create_snapshot` does (factor the writer out) and adds `release: { name, kind, sha256, frontMatter, formatProfile, exportManifest }` to the metadata JSON.
  2. `prune_old_snapshots` skips any sidecar holding a `release` key; those do not count toward `max_count`.
  3. `SnapshotListItem` gains `release: Option<Value>`. `delete_snapshot` refuses a release unless the request has `confirm_release: true`.
- **Tests:** `#[cfg(test)]` in `snapshot.rs`: release survives pruning at `max_count` 3; delete refused without the flag
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked snapshot` passes
- **Done:** 2026-12-11

### S04.2 Compare by block, then by character
- **Milestone:** M6
- **Depends:** I04.1
- **Files:**
  - new `src/lib/share/blockCompare.ts`
  - new `tests/share-block-compare.test.ts`
- **Steps:**
  1. `compareBlocks(a: string, b: string): { section: string; kind: "equal"|"added"|"removed"|"changed"; before: string; after: string; inner: { from: number; to: number; insert: string }[] }[]`.
  2. Split into blocks on blank lines, fences kept whole. Align with LCS over block strings. Pair an adjacent removed and added run position by position as `changed`; fill `inner` with `presentableDiff`.
  3. `section` is the nearest preceding heading text.
  4. `compareToMarkdown(result, labelA, labelB)` and `compareToHtml(...)` produce the report.
  5. `compare_documents` (`document_compare.rs`) stays. Replace its line LCS only in a later change, after fixtures show the same added and removed lines.
- **Tests:** `tests/share-block-compare.test.ts`: moved, edited, inserted and deleted blocks; parity fixtures listing the same changed lines as `compare_documents` expects; HTML escaping
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-11

### S04.3 Compare releases and git revisions in the UI
- **Milestone:** M6
- **Depends:** S04.1, S04.2, F06
- **Files:**
  - modify `src-tauri/src/git.rs`
  - modify `src-tauri/src/lib.rs`
  - new `src/components/share/CompareView.vue`
  - new `src/composables/useCompare.ts`
  - modify `src/App.vue`
  - new `e2e/compare.spec.ts`
- **Steps:**
  1. `git_show_file(request: { path: String, revision: String }) -> Result<String, String>`; `revision` must be 7 to 40 hex characters; run `git` without a shell.
  2. `CompareView` props: `left`, `right` (each `{ label, text }`), `choices`. Emits: `select(side, id)`, `export(format: "md"|"html")`, `close()`. Choices are releases and `git_history` entries.
  3. Commands `share.createRelease` (`Create release`) and `share.compare` (`Compare versions`).
- **Tests:** `e2e/compare.spec.ts`: pick two releases, see changed block, export; Rust test rejects a revision such as `--output=x`
- **Accept:** `pnpm run test:e2e` and `cargo test --manifest-path src-tauri/Cargo.toml --locked` pass
- **Done:** 2026-12-11

### S04.4 Add document modes and the approval record
- **Milestone:** M6
- **Depends:** F04, F06, C03
- **Files:**
  - new `src/lib/share/approval.ts`
  - new `src/composables/useDocumentMode.ts`
  - modify `src/App.vue`
  - new `tests/share-approval.test.ts`
- **Steps:**
  1. Modes `edit`, `suggest` (turns on C03) and `readOnly` (`EditorState.readOnly` in a compartment). Commands `view.modeEdit`, `view.modeSuggest`, `view.modeReadOnly`.
  2. Front matter `approval: { status, approver, date, sha256 }`; `sha256` covers the document without its front matter. `approvalState(doc): "none"|"approved"|"stale"`, shown as `Approved` or `Stale approval`.
  3. Command `review.approve` writes the block, with the dialog line `This is a record, not a digital signature.`
  4. `check_document_approval` keeps its current meaning (status `approved`, `signed` or `locked`); such a document opens in `readOnly`.
- **Tests:** `tests/share-approval.test.ts`: editing the body makes it stale; editing front matter does not
- **Accept:** `pnpm run test:unit` and `pnpm run check` pass

## S05 Publish confirmation and workspace trust

### S05.1 Require a one-time confirmation for publishing
- **Milestone:** M6
- **Depends:** C02, C03
- **Files:**
  - new `src-tauri/src/publish_gate.rs`
  - modify `src-tauri/src/webhooks.rs`
  - modify `src-tauri/src/export_commands.rs`
  - modify `src-tauri/src/lib.rs`
- **Steps:**
  1. `publish_preview(request: { destinationUrl, text, filePath, artifacts: [String] }) -> { token, host, artifacts, blockers: [{ kind, message, line }] }`.
  2. Blockers: open blocker threads, pending suggestions, `{{todo`, missing citations, broken images and includes (the last three from compile diagnostics).
  3. Tokens live in managed state, are single use, expire after 5 minutes, and are bound to `sha256_hex` of destination URL plus document text. No token is issued while blockers exist unless the request sets `overrideBlockers: true`.
  4. `fire_webhook` and `prepare_google_docs_live_import` require `confirmation_token` and `text`; a missing, used or mismatched token fails with `publish.unconfirmed` before any network call.
  5. CLI `publish` is unchanged: typing the command is the confirmation.
- **Tests:** `#[cfg(test)]` in `publish_gate.rs`: reuse, expiry, other destination, changed text; webhook against a local server receives nothing without a token
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes

### S05.2 Add the publish dialog
- **Milestone:** M6
- **Depends:** S05.1
- **Files:**
  - new `src/components/share/PublishDialog.vue`
  - new `src/composables/usePublish.ts`
  - modify `src/App.vue`
  - new `e2e/publish.spec.ts`
- **Steps:**
  1. Props: `preview`. Emits: `confirm(override: boolean)`, `close()`. Copy: title `Publish to <host>?`, artifact list, blockers, checkbox `Publish anyway`, button `Publish`.
  2. Route the Google Docs live import through it.
- **Tests:** `e2e/publish.spec.ts`: blockers disable `Publish` until the checkbox; cancel sends nothing
- **Accept:** `pnpm run test:e2e` passes

### S05.3 Enforce workspace trust in Rust
- **Milestone:** M6
- **Depends:** R04
- **Files:**
  - modify `src-tauri/src/transforms/trust_store.rs`
  - modify `src-tauri/src/transforms/external.rs`
  - modify `src-tauri/src/compiler.rs`
  - modify `src-tauri/src/data_exchange.rs`
  - modify `src-tauri/src/webhooks.rs`
  - modify `src-tauri/src/local_agents.rs`
  - modify `src-tauri/src/lib.rs`
  - modify `src-tauri/src/tests/trust_store_tests.rs`
- **Steps:**
  1. Add `#[serde(default)] roots: HashMap<String, u64>` to `TrustStoreFile`. Methods `trust_root`, `revoke_root`, `is_path_trusted(&Path)` (true when a trusted canonical root is an ancestor). Commands `trust_workspace`, `revoke_workspace_trust`, `is_workspace_trusted`.
  2. A folder is untrusted until the user trusts it, including folders reached by deep link or import. Existing installs start with no trusted roots.
  3. Untrusted blocks, with error `workspace.untrusted`: `run_external_transform`; `fetch_rest_source` (add `workspace_root`); `fire_webhook` (from `document_path`); `prepare_local_agent_handoff` (from `workspace_path`); setting `remoteAllowed` through R04. `revoke_workspace_trust` also clears `remoteAllowed`.
  4. Compile path: in `compile_inner`, when the file path is untrusted, treat every external and SQL transform as untrusted (`options.trusted(..)` false), so `run_external_transform_compile_path` is never reached.
  5. A document with no path is untrusted.
- **Tests:** `src-tauri/src/tests/trust_store_tests.rs`: each blocked entry point; sibling folder of a trusted root stays untrusted; old store file without `roots` loads
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked trust` passes

### S05.4 Ask for workspace trust
- **Milestone:** M6
- **Depends:** S05.3, F06
- **Files:**
  - new `src/components/share/TrustBanner.vue`
  - new `src/composables/useWorkspaceTrust.ts`
  - modify `src/App.vue`
  - new `e2e/workspace-trust.spec.ts`
- **Steps:**
  1. Banner for an untrusted folder: `This folder is not trusted. Transforms, local agents, webhooks, data sources and remote AI are off.` Buttons `Trust this folder`, `Keep restricted`.
  2. Command `workspace.revokeTrust`, title `Stop trusting this folder`.
- **Tests:** `e2e/workspace-trust.spec.ts`: banner shown, trusting hides it, `Keep restricted` hides it for the session only
- **Accept:** `pnpm run test:e2e` passes

## Q02 Eval harness

Suites and minimum case counts: `edit` 30, `continue` 15, `respond` 10, `grounded` 20, `retrieval` 100 query to relevant-chunk pairs over a 200-file synthetic workspace (built and run by G04.4), `injection` 20 (Q01.2), `rfp` 5, `export-ready` 5. Together they cover the seven scenarios in spec 13.3. Image tracing has its own suite in V05.

Metrics: deterministic check pass rate; retrieval recall@8 and MRR; citation precision (verified over emitted); latency and tokens. Judge scores are reported and never the sole gate.

A change to `PROMPT_VERSION`, chunking or ranking includes before and after results; no suite may drop by more than 2 points. Numbers marked **[tunable]** change only with such results.

### Q02.1 Define the case format and deterministic checks
- **Milestone:** M3
- **Depends:** F02
- **Files:**
  - new `src/lib/eval/checks.ts`
  - new `tests/eval-checks.test.ts`
- **Steps:**
  1. Case line:

     ```json
     {"id": "tighten-001", "suite": "edit", "doc": "docs/exec-summary.md", "target": {"quote": "..."}, "intent": "tighten", "instruction": "", "checks": [{"type": "lengthRatio", "max": 0.9}, {"type": "keepNumbers"}, {"type": "keepCitations"}, {"type": "noPreamble"}], "rubric": "Every claim in the original survives.", "scripted": "..."}
     ```

     `target.quote` must occur exactly once in `doc`; `continue` cases use `target.after`, the cursor sitting after that quote. `scripted` is the output the scripted provider returns.
  2. `parseCase(line)` rejects unknown keys and check types. `runCheck(check, { original, output })` for `lengthRatio` (`min`, `max`, by words), `keepNumbers`, `keepCitations`, `noPreamble` (output does not start with `Here`, `Sure`, `Certainly`, `Below` or an outer fence), `contains` and `notContains` (`value`).
- **Tests:** `tests/eval-checks.test.ts`: pass and fail case per check; unknown key rejected
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-11

### Q02.2 Add the ned ai-generate command
- **Milestone:** M3
- **Depends:** R01, R02, R04, L10
- **Files:**
  - new `src-tauri/src/ai/cli.rs`
  - modify `src-tauri/src/ai/mod.rs`
  - modify `src-tauri/src/cli.rs`
- **Steps:**
  1. `ned ai-generate [--allow-remote]` reads one `GenerateRequest` JSON from stdin and writes each `StreamEvent` as one JSON line. It uses the same adapters as `ai_generate`; the key comes from `NEDITOR_AI_KEY` and is never printed.
  2. A remote destination without `--allow-remote` exits non-zero with `ai.remoteBlocked`. Errors print the `IpcError` JSON and exit 1.
- **Tests:** `#[cfg(test)]` in `ai/cli.rs` against a local `tiny_http` server: events emitted; remote blocked; key absent from output
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-11

### Q02.3 Add the runner with the edit and continue suites
- **Milestone:** M3
- **Depends:** Q02.1, Q02.2, I02.2, I03.2, F02
- **Files:**
  - new `evals/run.mjs`
  - new `evals/edit/cases.jsonl`
  - new `evals/continue/cases.jsonl`
  - new `evals/docs/README.md`
  - new `evals/README.md`
  - modify `package.json`
  - modify `.github/workflows/gate.yml`
  - modify `.gitignore`
- **Steps:**
  1. Script `"eval": "node scripts/tsc-large-stack.mjs -p tsconfig.test.json && node evals/run.mjs"`. The runner imports `buildContext`, `buildPrompt`, `validateOutput` and the checks from `.tmp-tests/src/lib/`, so evals exercise the shipped code.
  2. Without `--provider` it uses each case's `scripted` output. With `--provider <p> --model <m> [--suite <s>] [--allow-remote]` it pipes requests to `cargo run --manifest-path src-tauri/Cargo.toml --locked -q --bin ned -- ai-generate`.
  3. Write `evals/results/<date>-<model>.json`: `{ promptVersion, model, suites: { name: { cases, passed, passRate, p50FirstTokenMs, p50TotalMs, inputTokens, outputTokens } }, cases: [...] }`. Ignore `evals/results/` in git; results go in pull request descriptions.
  4. `--baseline <file>` exits 1 when a suite's pass rate drops more than 2 points.
  5. Write 30 `edit` and 15 `continue` cases over original, licence-free documents under `evals/docs/`.
  6. CI runs `pnpm run eval` (scripted): it proves cases parse, targets resolve and the pipeline runs.
- **Tests:** the runner exits 1 on an unresolved quote and on a failing scripted check (record both in the pull request)
- **Accept:** `pnpm run eval` reports 45 of 45 passing
- **Done:** 2026-12-11

Verified: `45 of 45 passing`; an unresolved quote prints `edit-001: target.quote not found` and exits 1; a failing scripted output reports `29 of 30 passing` and exits 1.

### Q02.4 Add judge scoring and measure its agreement
- **Milestone:** M3
- **Depends:** Q02.3
- **Files:**
  - new `evals/judge.mjs`
  - new `evals/judge.config.json`
  - new `evals/human-scores.jsonl`
  - modify `evals/run.mjs`
  - modify `evals/README.md`
- **Steps:**
  1. `judge.config.json`: `{ "provider": "anthropic", "model": "claude-sonnet-5-5" }`, pinned; contributors may point it elsewhere and the result file records which.
  2. `--judge` sends rubric, original and output in nonce data tags with `json_schema` `{ "score": 1..5, "reason": "string" }`. Report mean score per suite; it never changes the exit code.
  3. A person scores 20 cases once into `human-scores.jsonl`; the runner reports exact and within-one agreement.
- **Tests:** the scripted run with `--judge` skips judging and says so
- **Accept:** `pnpm run eval -- --provider anthropic --model claude-sonnet-5-5 --allow-remote --judge` prints judge means and agreement (needs the contributor's own key)
- **Done:** 2026-12-11

Verified the scripted path: `node evals/run.mjs --judge` prints `Judging is skipped for scripted outputs.` and `45 of 45 passing`. The provider-backed judge run needs a contributor key.

### Q02.5 Show local AI usage metrics
- **Milestone:** M3
- **Depends:** I06.2
- **Files:**
  - new `src/lib/ai/usage.ts`
  - new `src/components/ai/AiUsage.vue`
  - modify `src/components/SettingsPanel.vue`
  - modify `src/components/ai/ContextDrawer.vue`
  - new `tests/ai-usage.test.ts`
- **Steps:**
  1. `summarise(records: RunRecord[])` returns accept rate, partial rate, undone-within-60 s rate, conflict rate, p50 time to first token, truncation frequency and thumbs counts (spec 13.1, 13.2).
  2. `AiUsage.vue` loads `ai_list_runs(2000)`; title `AI usage`; line `Computed on this device. Nothing is sent anywhere.`
  3. Add `Helpful` and `Not helpful` buttons for a finished run in the drawer; they append the record with `feedback`.
- **Tests:** `tests/ai-usage.test.ts`: each rate on a fixture; empty list gives dashes, not `NaN`
- **Accept:** `pnpm run test:unit` and `pnpm run check` pass
- **Done:** 2026-12-11

### Q02.6 Add the respond suite
- **Milestone:** M4
- **Depends:** Q02.3, C06
- **Files:**
  - new `evals/respond/cases.jsonl`
  - modify `evals/run.mjs`
- **Steps:**
  1. At least 10 cases with `thread` text; the runner passes it as `ContextInput.thread` and uses the respond prompt of C06.
- **Tests:** scripted run passes; a case whose scripted output ignores the comment fails its `contains` check
- **Accept:** `pnpm run eval -- --suite respond` reports at least 10 cases

### Q02.7 Choose the embedding default from retrieval results
- **Milestone:** M5
- **Depends:** G04.4, L06.1
- **Files:**
  - modify `src/lib/ai/modelRoles.ts`
  - modify `evals/README.md`
- **Steps:**
  1. Run the G04.4 retrieval test once per embedding row of L06 with `NEDITOR_EVAL_EMBED_URL` set. Record model, dimensions, recall@8, MRR and indexing time in a table in `evals/README.md`.
  2. Make the row with the highest recall@8 the `embedding` role default; break a tie within 0.01 by the smaller model.
- **Tests:** existing role tests updated to the chosen default
- **Accept:** the table is in `evals/README.md` and `pnpm run test:unit` passes

### Q02.8 Add the grounded and RFP suites
- **Milestone:** M5
- **Depends:** Q02.3, G06, I02.4
- **Files:**
  - new `evals/grounded/cases.jsonl`
  - new `evals/rfp/cases.jsonl`
  - modify `evals/run.mjs`
  - modify `src/lib/eval/checks.ts`
  - modify `tests/eval-checks.test.ts`
- **Steps:**
  1. At least 20 `grounded` cases (adding citations from supplied sources, including unanswerable ones) and 5 `rfp` cases (a response drafted from requirements).
  2. New checks: `citationsVerified` (uses the G06 verifier; reports verified over emitted as citation precision) and `coversRequirements` (every listed requirement id appears).
- **Tests:** `tests/eval-checks.test.ts`: forged citation fails; missing requirement fails
- **Accept:** `pnpm run eval -- --suite grounded` prints citation precision

### Q02.9 Add the export-ready suite and summary cases
- **Milestone:** M6
- **Depends:** Q02.3, S03.1
- **Files:**
  - new `evals/export-ready/cases.jsonl`
  - new `evals/summary/cases.jsonl`
  - modify `evals/run.mjs`
- **Steps:**
  1. Five `export-ready` cases: apply the output, run `ned quality` on the result, require no broken reference, image or include.
  2. Five `summary` cases over `ChangeFacts`; require every kept bullet to start with a known section.
- **Tests:** scripted run passes; a scripted output with a broken include fails
- **Accept:** `pnpm run eval` runs all suites and exits 0

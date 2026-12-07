# C: Comments, review, memory (M4)

## C01 Anchors

`src/lib/review/anchors.ts`, pure. Selectors follow the W3C Web Annotation model.

```ts
export interface Anchor {
  exact: string;      // TextQuoteSelector, max 1000 chars (longer: first 500 + last 500, see below)
  prefix: string;     // 32 chars
  suffix: string;     // 32 chars
  start: number;      // TextPositionSelector, a hint only
  end: number;
  headingPath: string;// Section.id at creation
}
export type Resolution =
  | { status: "exact" | "recovered"; from: number; to: number; score: number }
  | { status: "ambiguous"; candidates: { from: number; to: number; score: number }[] }
  | { status: "orphaned" };
export function resolveAnchor(a: Anchor, doc: string, sections: Section[]): Resolution;
```

**Two regimes.** While the document is open, anchors move with edits through tracked ranges (F04): no searching. `resolveAnchor` runs only on load and after an external change.

**Algorithm** (ported from the Hypothesis client's `match-quote.ts`, BSD-2-Clause; keep the notice):

1. Candidates: all exact occurrences of `exact`. If none, `search(doc, exact, maxErrors)` from `approx-string-match` (Myers bit-parallel), `maxErrors = min(256, floor(exact.length / 2))`.
2. Score each: `(50*quote + 20*prefix + 20*suffix + 2*position) / 92`, where `quote = 1 - errors/exact.length`; `prefix` and `suffix` are the same similarity measure against the adjacent text (1 when the stored context is empty); `position = 1 - min(1, |from - start| / doc.length)`.
3. The heading path adds no score. Use it only to break an exact tie: prefer the candidate inside `headingPath`'s section.
4. Unless step 3 broke a tie, accept the best when `score >= 0.80` and it leads the second by at least `0.02` **[tunable, both]**; status `exact` when errors are 0 and prefix and suffix match, else `recovered`. Score at least 0.5 without those conditions: `ambiguous`. Else `orphaned`.
5. Quotes over 1000 characters: resolve the first 500 and last 500 separately and require them in order.

Orphaned and ambiguous anchors keep their stored values and are never rewritten or dropped. Comments on quotes under 8 characters store 64 characters of context.

**Corpus test** `tests/fixtures/anchors/`: at least 60 labelled cases (insert above, delete above, reflow, duplicate quote, one-word edit, heading rename, move to another section, deletion of the quote, CJK, emoji). Requirement: zero cases resolve confidently to a wrong place. Missing a recoverable case is allowed and counted.

## C02 Storage

**Marker** in Markdown, placed on its own line directly **after the block** containing the quote (not at end of file):

```text
<!-- comment: unresolved | id: <uuid7> | author: local | at: <iso> | body of the first message -->
```

Change `parse_review_comment` in `review.rs` and `reviewMarkers.ts` to read `id:`, and to take the state only from a whole `resolved` or `unresolved` field (today `content.contains("resolved")` also matches body text). Sanitise `|` and `-->` out of bodies. Markers without an id are legacy: they get one the first time the thread is edited, and anchor to the preceding block.

**Sidecar** `<workspace>/.neditor/review/<sha256(relative doc path)[..16]>.json`:

```ts
interface ReviewFile { version: 1; docPath: string; threads: Thread[]; }
interface Thread {
  id: string; anchor: Anchor; status: "open" | "inProgress" | "resolved" | "deferred";
  assignee?: string; tags: string[]; createdAt: string; updatedAt: string;
  messages: { id: string; author: { kind: "human" | "ai" | "system"; name: string }; at: string; body: string; kind: "comment" | "suggestion" | "resolution" | "system" }[];
}
```

`stale` is not a stored status; it is the live `Resolution`. Reconcile on load: the marker wins for existence, state resolved/unresolved and first body; the sidecar wins for everything else; a sidecar thread whose marker is gone is shown as `orphaned`. Write atomically. Rename and Save As move the sidecar. Rust command pair `review_load`, `review_save` with workspace path containment (reuse the check in `block_refs.rs`).

## C03 Suggestions (track changes)

One review model for AI and human edits:

- AI proposals are ephemeral and local (I04).
- `Keep as suggestion` turns a hunk into the existing `<!--suggest-delete:...-->` and `<!--suggest-insert:...-->` markers from `track_changes.rs`, so it survives save and travels with the file. Extend the marker header with `at:<iso>`.
- **Suggest mode** (a document-level toggle): a `transactionFilter` rewrites user input into those markers. Coalesce typing into the open insert marker.
- Accept and reject go through `EditorSession` as TypeScript range edits with tests that match the Rust functions on shared fixtures. Scope: one, section, all.
- Exports apply "reject all pending" by default, with an option to show redlines; a pending suggestion produces a readiness blocker.

## C04 Threads UI

`components/review/CommentThread.vue`, gutter markers, preview markers by `data-source-line`. Create with `Mod-Alt-m` on a selection. Reply, resolve (optional required reason, setting), reopen, defer, assign (free-text label), next and previous. Filters: open, mine, unresolved, needs re-anchor, resolved. `Needs re-anchor` offers the candidates and `Attach to current selection`.

## C05 Review queue

```ts
interface ReviewItem {
  id: string; source: "comment" | "proposal" | "suggestion" | "diagnostic" | "citation" | "todo" | "readiness" | "aiPass";
  severity: "blocker" | "warning" | "info"; title: string; sectionId: string | null;
  from?: number; to?: number; status: "open" | "done" | "dismissed";
  actions: ("jump" | "accept" | "reject" | "reply" | "fix" | "resolve" | "dismiss")[];
}
```

A pure `collectReviewItems(inputs)` merges the sources, deduplicates by `(source, from, to, title)`, sorts by severity then position. The panel virtualises over 200 items. `Accept and next` advances the cursor. Document approval (`check_document_approval`, front matter) is a human action; no AI code path writes `status: approved` (test: prompts that ask for approval produce no front matter change).

## C06 Respond and review passes

**Respond with AI.** Context: thread, anchored block, section, changes applied since the comment's `at`. Structured output:

```json
{"reply": "string", "edit": {"find": "string", "replace": "string"} , "unaddressed": ["string"]}
```

`edit` is nullable. `find` must match exactly once inside the anchored section, else show the reply alone with a notice. The user edits the reply, then chooses `Post reply`, `Apply edit`, or `Apply and resolve` (resolution message records the hunk summary). Nothing is automatic.

**Review passes:** `clarity`, `structure`, `evidence`, `compliance`, `readiness`, `accessibility`. `readiness` and `accessibility` are deterministic (diagnostics, missing alt text, heading jumps, broken links, TODOs) and call no model. The others run once per section, concurrency 3, returning:

```json
{"findings": [{"quote": "string", "severity": "blocker|warning|info", "problem": "string", "fix": "string|null", "risk": "string"}]}
```

Drop any finding whose `quote` does not resolve in that section with C01. This removes hallucinated locations by construction. Results enter the queue as `aiPass`. Dismissals are remembered by `sha256(pass + quote + problem)`. `compliance` reads requirements from the existing RFP import and outputs a matrix: requirement, covering section, evidence quote, gap.

## C07 Memory

```ts
interface MemoryEntry {
  id: string; scope: "global" | "workspace" | "document";
  kind: "term" | "style" | "decision" | "constraint" | "claim" | "preference";
  text: string; source: "manual" | "aiSuggested" | "acceptedEdit" | "comment";
  createdAt: string; enabled: boolean; reviewed: boolean; terms: string[];
}
```

Storage: global in app data, workspace in `.neditor/memory.json`, document in the review sidecar. Selection for a run: all enabled and reviewed `constraint` and `style` entries, then others whose `terms` occur in the target or section, document before workspace before global, until the rules budget (I02) is full; show omitted entries in the drawer. Conflict warning: two enabled entries of kind `term` or `preference` sharing a term with different text. AI may only create `reviewed: false` entries, which are never sent until the user confirms.

**M4 demo:** comment, edit above it, close, edit the file externally, reopen; respond; apply and resolve; run the evidence pass; export with a pending suggestion and see the blocker.

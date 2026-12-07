# NEditor AI-Native World-Class Specification

## Status

- **Type:** Product + technical specification
- **Version:** 2 (reviewed, critiqued, extended)
- **Date:** 2026-12-07
- **Scope:** What “world-class, AI-native” means for NEditor across the full document lifecycle
- **Audience:** Product, design, frontend, Rust/Tauri, AI/runtime, QA, release, documentation

This document is intentionally detailed. It explains the target behavior, the rationale, the system design, edge cases, and acceptance criteria. It should be usable as an implementation guide, not just a vision statement.

---

## 1. Review and critique of v1

The first version of this spec was directionally correct but incomplete for a world-class product. The main gaps:

### What v1 got right

- Correctly identified the core gap: AI is modal/packet-driven, not native to the writing loop.
- Correctly prioritized inline editing, context bundles, patch/diff review, provenance, and tool-calling.
- Correctly insisted on local-first, user control, and reviewable changes.
- Correctly mapped next steps to the existing codebase (Agent Workspace, Docs Live, `useAi.ts`, `documents.ts`, Tauri commands).

### What v1 missed or under-specified

1. **Document lifecycle was too narrow.** It focused on drafting/augmenting, but did not fully specify create, save, autosave, versioning, iterate, share, read, review, comment, respond, handoff, publish, and archive.
2. **“Context” was technical, not human.** It listed context fields but did not define the user’s mental model: what the AI knows, why it knows it, what it must not assume, and how the user corrects it.
3. **Collaboration model was vague.** NEditor is local-first; “share” cannot mean vague cloud collaboration. The spec must define concrete sharing modes: file, export package, review packet, comment response, handoff, publish.
4. **Comments/review were underdeveloped.** There was no full model for comment threads, mentions, assignments, statuses, AI-suggested responses, resolution, and audit.
5. **Reading experience was secondary.** A world-class document tool must be excellent for reading, not just editing. Reading mode, navigation, trust signals, citations, and review state matter.
6. **Iteration loops were not explicit.** Real writing is draft -> feedback -> revision -> review -> approval -> publish -> revise. The spec needed state transitions and UI for each loop.
7. **Save/conflict semantics were missing.** Local-first apps need crisp rules for autosave, snapshots, external edits, conflicts, recovery, and AI-applied changes.
8. **Permissions and safety were too abstract.** The spec needed concrete permission tiers for local reads, local writes, provider calls, network fetches, exports, and publish actions.
9. **Evaluation lacked lifecycle tasks.** Evals should cover comment response, revision from feedback, source-grounded edits, and export readiness, not only drafting.
10. **No “why this is better” for normal users.** The spec needed plain-language outcomes: less prompt fiddling, fewer lost edits, faster reviews, safer publishing.

### Design conclusion

The spec must treat AI as a document collaborator with constrained capabilities. The core object is not a chat. The core object is a **document with intent, context, history, comments, evidence, and deliverables**.

---

## 2. Product thesis

NEditor should make serious documents easier to create, trust, improve, and deliver.

The user should be able to:

- start from a blank page, template, import, RFP, or notes;
- save and recover work without anxiety;
- iterate with AI and humans without losing control;
- read a clean, finished document view;
- review with comments, suggestions, evidence, and status;
- respond to feedback quickly;
- share the right artifact (source, preview, export, packet, or publish package);
- prove what changed, why, and based on which sources.

### What “AI-native” means in NEditor

AI-native does **not** mean:
- a chat sidebar bolted onto an editor;
- generating whole documents from vague prompts;
- hidden rewrites;
- cloud dependency for basic editing.

AI-native **does** mean:
- the editor understands document structure (sections, tables, citations, tasks, comments, sources);
- AI can act on explicit scope (selection, section, document, workspace);
- context is assembled automatically and visibly;
- AI proposes patches, not silent replacements;
- comments/reviews/exports can be AI-assisted but human-approved;
- provenance and evidence are first-class.

---

## 3. Core object model

NEditor should treat a document as more than Markdown text.

### 3.1 Document bundle

A document workspace conceptually contains:

```text
DocumentBundle
  DocumentSource        # Markdown source (canonical)
  DocumentMetadata      # front matter + derived metadata
  DocumentStructure     # headings/sections/blocks/anchors
  ContextProfile        # audience, tone, goal, constraints
  SourceAttachments     # citations, files, URLs, research packets, RFP inputs
  Memory                # document/workspace reusable instructions and decisions
  Comments              # threads, anchors, statuses, assignees
  Suggestions           # AI/human proposed patches
  RevisionHistory       # saves, snapshots, git commits, AI runs, imports
  ReviewState           # readiness, approvals, unresolved items
  DeliveryArtifacts     # export settings, manifests, publish packages, share packets
```

### 3.2 Canonical source

- **Markdown is canonical.**
- Exports (HTML/PDF/DOCX/PPTX/EPUB/etc.) are derived artifacts.
- AI edits must map back to Markdown source ranges/blocks.
- Comments/suggestions anchor to source ranges and semantic block IDs where possible.

### 3.3 Derived views

The same document has multiple views:
- Source (editable Markdown)
- Split (source + preview)
- Reading (rendered primary)
- Outline (structure)
- Review (comments, suggestions, readiness)
- Export (delivery/readiness)

AI actions must specify which view they target and what source range they affect.

### 3.4 Identity

Every important object gets an ID:
- document ID
- block/section ID (stable where possible)
- comment thread ID
- suggestion/patch ID
- AI run ID
- snapshot/version ID
- share packet ID

IDs enable audit, undo, review, and conflict handling.

---

## 4. Full document lifecycle

This is the primary design lens. Every feature should support one or more lifecycle stages.

## 4.1 Create

### Entry points

Users can create a document by:
- blank Markdown document;
- template (proposal, RFP response, report, memo, SOP, etc.);
- import (DOCX/PDF/RFP/source file where supported);
- AI-assisted create (Docs Live / guided wizard);
- continue from existing notes/research;
- duplicate an existing document.

### Create flow

1. User chooses “New”.
2. NEditor asks for minimum useful intent (optional but encouraged):
   - document type
   - audience
   - goal
   - desired length/detail
   - tone
   - source materials
3. User can skip and start blank.
4. NEditor creates source with sensible front matter/template.
5. AI may propose an outline; user approves before bulk drafting.

### AI-native create behavior

- AI should ask for missing context only when needed.
- For thin prompts, generate a questionnaire or outline first, not a full hallucinated draft.
- For RFP/proposal workflows, extract requirements and build a response/compliance scaffold.
- For source-grounded docs, require or clearly mark missing sources.

### Acceptance criteria

- A new document can be created in one click.
- A guided AI create flow can produce an approved outline before full drafting.
- Templates and AI create both produce editable Markdown with metadata.

## 4.2 Save

### Save model

NEditor must support:
- manual save/save as;
- autosave (configurable);
- local snapshots/recovery;
- version markers (snapshot/git commit where available);
- safe handling of external file changes.

### Save states

Visible states:
- `Unsaved` (new, never saved)
- `Dirty` (changes since last save)
- `Saving`
- `Saved`
- `Autosaved`
- `Save failed`
- `External change detected`
- `Conflict`

### Rules

- Manual save always wins over ambiguous background state.
- AI-applied patches mark document dirty immediately.
- Autosave must not overwrite unresolved external conflicts.
- Recovery snapshot is created before risky operations (large AI apply, import replace, major transform).
- Save metadata includes timestamp, file path, version/hash.

### UX

- Status bar shows save state and last saved time.
- “Revert to last saved” is explicit and confirm-guarded.
- “Snapshot now” is available for milestones.
- Crash/restart recovery restores unsaved buffers where possible.

### Acceptance criteria

- No silent data loss during normal editing.
- User can tell whether latest AI edit is saved.
- External edits produce a clear conflict flow.

## 4.3 Iterate

Iteration is the default loop: draft -> inspect -> revise -> tighten -> repeat.

### Iteration modes

- **Micro-iteration:** selection rewrite, continue paragraph, fix tone.
- **Section iteration:** restructure or expand a section.
- **Document iteration:** full pass for clarity, consistency, readiness.
- **Evidence iteration:** improve claims, citations, support.
- **Delivery iteration:** adapt for export/publish audience.

### AI-native iteration behavior

- AI should prefer smallest useful scope.
- Every iteration creates a reviewable suggestion/patch set.
- User can compare before/after.
- AI should carry forward decisions from memory (“use plain language”, “never mention X”, “US spelling”).

### Versioning during iteration

- Manual snapshots at milestones.
- Optional auto-snapshots before major AI apply.
- Named versions for key states: `draft`, `review`, `final`, `sent`, `published`.
- Ability to restore or compare versions.

### Acceptance criteria

- User can iterate on a selection without touching the whole document.
- User can restore a prior version/snapshot.
- Iteration history shows human and AI actions.

## 4.4 Read

Reading is a first-class mode, not a preview afterthought.

### Reading experience

- Clean typography and comfortable line length.
- Table of contents / heading navigation.
- Reading mode (rendered primary) and split mode.
- Source anchors for comments/citations/diagnostics.
- Clear metadata (title, status, author, date, version) when relevant.

### AI-native reading aids

- Summarize document/section.
- Explain selected passage.
- “What changed since last version?”
- “What needs review?”
- “What claims lack evidence?”
- Glossary/term hover for defined terms.

### Trust in reading

- Show citation/source markers.
- Show AI-generated/unreviewed markers when appropriate.
- Show unresolved comments/todos optionally.

### Acceptance criteria

- Reading mode feels like a finished document.
- User can navigate from rendered content to source location.
- User can get a trustworthy summary with links to sections/sources.

## 4.5 Review

Review combines human judgment, AI checks, and document readiness.

### Review types

- **Editorial review:** clarity, structure, tone, grammar.
- **Factual review:** claims, numbers, citations, evidence.
- **Compliance review:** RFP requirements, required sections, policy checks.
- **Delivery review:** export/readiness, layout, metadata, broken references.
- **Approval review:** owner sign-off.

### Review artifacts

- comments
- suggestions/patches
- checklists
- diagnostics
- readiness report
- audit trail

### AI-native review behavior

- AI can run a review pass and produce issues with severity.
- AI may propose fixes, but cannot mark approval by itself.
- AI can group issues by section and impact.
- AI can draft responses to comments (user sends/accepts).

### Acceptance criteria

- Review findings are actionable and anchored to document locations.
- AI cannot silently approve a document.
- Review state is visible in one place.

## 4.6 Comment

Comments are structured conversation anchored to content.

### Comment model

```ts
type CommentThread = {
  id: string;
  documentId: string;
  anchor: { blockId?: string; from: number; to: number; quote: string };
  status: "open" | "resolved" | "deferred";
  createdBy: { kind: "human" | "ai" | "system"; name: string };
  createdAt: string;
  assignee?: string;
  tags?: string[];
  messages: Array<{
    id: string;
    author: { kind: "human" | "ai" | "system"; name: string };
    at: string;
    body: string;
    kind: "comment" | "suggestion" | "resolution" | "system";
  }>;
};
```

### Comment capabilities

- Add comment on selection/block.
- Reply in thread.
- Resolve/reopen/defer.
- Assign owner (local label; future sync possible).
- Filter by open/resolved/assignee/tag.
- Jump from comment to source/rendered location.

### AI assistance with comments

- Summarize open feedback.
- Draft response to a comment.
- Convert comment into suggested patch.
- Group related comments.
- Detect stale comments (anchor no longer matches).

### Comment rules

- Comments anchor to source ranges and quote snapshots.
- If text changes, attempt re-anchor; otherwise mark as “needs re-anchor”.
- Resolving a comment requires a reason when configured (optional).
- AI-suggested resolutions are drafts, not final.

### Acceptance criteria

- User can add, reply, resolve, and revisit comments.
- Comments survive edits where anchors can be remapped.
- AI can propose a response but user controls sending/applying.

## 4.7 Respond

“Respond” means responding to feedback, a reviewer, a question, or an RFP requirement.

### Response workflows

- Reply to a comment thread.
- Revise text in response to feedback.
- Produce a change summary (“what I changed”).
- Answer RFP/compliance items with evidence.
- Draft email/handoff note summarizing updates.

### AI-native response behavior

- AI can draft a response using the selected comment + current document state.
- AI can propose: “reply only”, “reply + patch”, or “patch only”.
- AI should include what changed and what was not changed.
- For RFP responses, AI should map answer to requirement and evidence.

### Acceptance criteria

- User can go from comment -> suggested fix -> reply in one flow.
- Response drafts are editable before sending/exporting.
- Change summaries reference actual document changes.

## 4.8 Share

Sharing must fit local-first reality.

### Share modes

- **Share source:** Markdown file/project.
- **Share reading copy:** HTML/PDF/EPUB export.
- **Share review packet:** document + comments + change summary + open questions.
- **Share publish package:** blog/Substack/CMS/Google Docs package.
- **Share handoff:** agent packet / local-agent handoff / support packet.

### Share rules

- User chooses artifact type and scope.
- Sensitive metadata/secrets are stripped by default.
- Share preview shows exactly what will be included.
- Public-share actions (publish/send) require explicit confirmation.

### AI-native share behavior

- AI can draft cover note, changelog, release note, or reviewer summary.
- AI can select recommended artifact based on audience (reviewer, client, publisher).
- AI cannot publish/send without confirmation.

### Acceptance criteria

- Every share action has a preview and confirmation.
- User can share a review packet without exposing secrets.
- Shared artifact matches selected scope.

---

## 5. AI-native interaction model

## 5.1 User intent model

AI should infer as little as possible and ask when risk is high.

Intent dimensions:
- **Action:** create, continue, rewrite, summarize, review, respond, export, etc.
- **Scope:** selection, block, section, document, workspace.
- **Audience:** executive, client, technical, public, internal.
- **Constraints:** tone, length, format, must include/avoid.
- **Grounding:** free, source-preferred, strict grounded.
- **Risk:** low (suggest), medium (patch), high (external/publish).

## 5.2 Scope ladder

Default scope ladder (smallest first):
1. selection
2. current paragraph/block
3. current section
4. whole document
5. related workspace files

AI must show scope before applying changes.

## 5.3 Response modes

- **Suggest:** text shown, no document mutation.
- **Patch:** proposed edit with diff.
- **Apply:** user accepted patch.
- **Run:** multi-step task with tools and progress.

## 5.4 Explainability

For any non-trivial AI action, show:
- what was asked
- scope used
- context used
- sources used (if any)
- model/provider (if run)
- result (suggestion/patch/run)

## 5.5 Failure behavior

- If context is insufficient: ask targeted questions or produce an outline/TODOs.
- If provider fails: preserve draft prompt/context and offer retry/local handoff.
- If patch cannot anchor: show conflict and request re-target.
- If grounded sources are missing: say so explicitly.

---

## 6. Context engine (deepened)

## 6.1 Context bundle v2

```ts
type AiContextBundleV2 = {
  runId: string;
  intent: {
    action: string;
    scope: "selection" | "block" | "section" | "document" | "workspace";
    audience?: string;
    tone?: string;
    grounding: "free" | "source_preferred" | "strict_grounded";
  };
  document: {
    id: string;
    title: string;
    path?: string;
    status?: string;
    version?: string;
    wordCount: number;
  };
  selection?: { text: string; from: number; to: number; markdown?: string };
  cursor?: { line: number; column?: number; currentHeading?: string; before: string; after: string };
  section?: { id?: string; heading: string; level: number; text: string; startLine: number; endLine: number };
  outline?: Array<{ id?: string; level: number; text: string; line: number }>;
  frontMatter?: Record<string, unknown>;
  memory: {
    global: string[];
    workspace: string[];
    document: string[];
    decisions: string[];
    constraints: string[];
  };
  sources: Array<{
    id: string;
    kind: "citation" | "workspace" | "file" | "url" | "note" | "rfp";
    title: string;
    locator?: string;
    snippet: string;
    hash?: string;
  }>;
  comments?: Array<{ id: string; status: string; quote: string; latest: string }>;
  diagnostics?: Array<{ severity: string; message: string; line?: number }>;
  history?: {
    lastSavedAt?: string;
    recentPatches?: Array<{ id: string; summary: string }>;
  };
  budget: { maxChars: number; usedChars: number; truncated: boolean };
  redactions?: string[];
};
```

## 6.2 Context selection policy

### Default include
- selection or current section
- local cursor neighborhood
- title/front matter
- relevant memory
- active comments on scope
- relevant diagnostics

### Include on demand
- whole document
- related workspace files
- citation/source snippets
- RFP requirements
- export/readiness state

### Never include without explicit opt-in
- secrets/API keys/tokens
- unrelated personal files
- full workspace when not needed
- remote content fetches beyond approved sources

## 6.3 Token/size budgeting

Large docs must be handled predictably:
- prioritize selection/section over whole doc;
- include outline summary for distant sections;
- retrieve top N relevant chunks;
- show truncation warnings;
- allow “include more context”.

## 6.4 Memory model

Memory layers:
- **Global:** user writing preferences.
- **Workspace:** project/company terminology and rules.
- **Document:** audience, decisions, constraints, approved claims.

Memory entry:

```ts
type MemoryEntry = {
  id: string;
  scope: "global" | "workspace" | "document";
  kind: "term" | "style" | "decision" | "constraint" | "claim" | "preference";
  text: string;
  source: "manual" | "ai_suggested" | "accepted_edit" | "comment";
  createdAt: string;
  reviewed: boolean;
};
```

Rules:
- AI can suggest memory entries; user confirms.
- Memory is editable and removable.
- Conflicting memory entries are surfaced.

## 6.5 Context acceptance criteria

- Every AI run stores a context summary.
- User can open “What context was used?”
- User can toggle memory/sources/context items.
- Strict grounded mode fails closed when required sources are absent.

---

## 7. Patches, diffs, and iteration

## 7.1 Patch lifecycle

```text
proposed -> previewed -> accepted/rejected/partial -> applied -> verified -> saved
```

Patch record:

```ts
type PatchRecord = {
  id: string;
  runId: string;
  documentId: string;
  scope: "selection" | "section" | "document";
  ops: Array<{
    from: number;
    to: number;
    before: string;
    after: string;
  }>;
  rationale?: string;
  evidence?: Array<{ sourceId: string; locator?: string }>;
  status: "proposed" | "accepted" | "rejected" | "applied" | "conflicted";
  createdAt: string;
};
```

## 7.2 Diff UX

- Inline diff for selection/small edits.
- Side-by-side diff for section/document rewrites.
- Per-hunk accept/reject.
- “Apply and next” for review queues.
- Undo applies to one patch or patch set.

## 7.3 Iteration workflows

### Selection iteration
- User selects text.
- Runs action.
- Reviews patch.
- Accepts or refines.

### Section iteration
- User selects heading/section.
- AI proposes restructure/rewrite.
- Outline and anchors update safely.

### Document iteration
- AI produces an issue list first for high-risk passes.
- User approves fix categories.
- AI applies in batches.

## 7.4 Conflict handling

Conflicts occur when source changes after patch creation.

Rules:
- re-anchor by range + quote + block ID;
- if confidence low, mark conflicted;
- never apply a conflicted patch silently;
- offer “recompute patch on latest text”.

## 7.5 Acceptance criteria

- Patch applies only to intended scope.
- Conflicted patches are visible and non-destructive.
- User can review multiple AI suggestions in order.

---

## 8. Comments, review, and response system

## 8.1 Comment anchors

Anchors should store:
- source range (`from`, `to`)
- selected quote
- nearest heading/block ID
- context hash (small before/after fingerprint)

Re-anchor strategy:
1. exact range match
2. quote match near old range
3. block/heading scoped quote match
4. mark stale if ambiguous

## 8.2 Comment workflow

States:
- open
- in progress
- resolved
- deferred
- stale

Actions:
- create
- reply
- assign
- change status
- convert to patch
- resolve with summary

## 8.3 Review queue

The Review pane should unify:
- comments
- AI suggestions
- diagnostics
- citation/evidence issues
- export readiness blockers

Each item has:
- severity/priority
- location
- owner
- suggested action
- status

## 8.4 Responding to comments

When user clicks “Respond” on a comment:
- AI drafts a reply using comment + current section + recent changes.
- Options:
  - Reply only
  - Suggest patch
  - Reply + suggest patch
- User edits reply before posting/resolving.

When user clicks “Resolve”:
- optionally require resolution note;
- optionally generate summary from applied patch.

## 8.5 AI review passes

Built-in passes:
- clarity/style
- structure
- evidence/citations
- RFP/compliance
- export readiness
- accessibility/readability

Each pass outputs:
- findings
- evidence
- suggested fix
- risk if ignored

## 8.6 Acceptance criteria

- Comments are navigable from source and reading views.
- Stale anchors are detectable.
- “Respond to comment” can produce both a reply draft and a patch draft.
- Approval requires human action.

---

## 9. Sharing, export, and publishing

## 9.1 Share matrix

| Need | Best artifact | Includes | Confirmation |
|---|---|---|---|
| Edit with another person | Source Markdown/project files | source, assets, optional profile | no (local file action) |
| Read-only review | PDF/HTML | rendered content | no |
| Structured review | Review packet | source/export + comments + change summary + open items | yes (shows contents) |
| Publish | Blog/Substack/CMS/Google Docs package | publish-ready content/assets/manifest | yes |
| Agent handoff | Agent packet/handoff | prompt/context/sources/instructions | yes (shows contents) |
| Support | Support bundle | logs/config diagnostics (redacted) | yes |

## 9.2 Share packet contents

A review packet may include:
- document title/version/hash
- selected export (HTML/PDF/DOCX)
- Markdown source (optional)
- comment summary
- unresolved items
- change summary
- AI provenance summary (optional)
- source/citation list

It must not include by default:
- API keys/tokens
- unrelated workspace files
- private memory outside scope
- hidden local paths unless needed

## 9.3 Publish safety

Before publish/export:
- run readiness checks;
- show unresolved comments/todos if configured;
- show missing citations/images/includes;
- show target-specific warnings;
- confirm destination.

## 9.4 AI in sharing

AI may:
- draft cover email/message;
- summarize changes for reviewers;
- choose recommended share artifact;
- generate “what to review” checklist.

AI may not:
- publish automatically;
- send messages automatically;
- widen share scope without confirmation.

## 9.5 Acceptance criteria

- Share dialog previews exact artifact contents.
- Publish requires confirmation.
- Review packet is reproducible from a document version.

---

## 10. UX blueprint

## 10.1 Primary layout

Default (Writing):
- **Top bar:** file/title, save state, primary mode, share/export.
- **Left rail:** Files / Outline / Search (one active).
- **Main editor:** Markdown source, selection AI affordance.
- **Right rail (contextual):** AI, Comments, Issues, Sources, Export (one at a time).
- **Bottom bar (minimal):** words, save/sync state, diagnostics count, AI status.

Optional:
- Split preview
- Reading mode
- Focus/Zen

## 10.2 AI affordances

### Selection affordance
When text is selected, show a small toolbar:
- Augment
- Rewrite
- Continue
- Cite
- Comment
- Copy as prompt

### Cursor affordance
At paragraph boundary:
- “Continue writing”
- “Add section”
- “Summarize above”

### Empty state
For new/empty docs:
- Start from template
- Start with AI
- Import source
- Open recent

## 10.3 Reading mode

Reading mode should support:
- clean rendered document
- TOC
- comment markers
- citation links
- “Edit this section” action (jumps to source)
- “Ask AI about this section”

## 10.4 Review mode

Review mode should show:
- unresolved comments
- suggested patches
- readiness blockers
- change summary
- approval status

## 10.5 Accessibility

- Full keyboard path for create/save/comment/review/accept patch/share.
- ARIA labels/live regions for AI progress and patch outcomes.
- Focus management in modals/panels.
- Reduced motion option.
- High-contrast support.

## 10.6 UX acceptance criteria

- New user can create and save a document without opening settings.
- Common AI edit is possible from selection in 2 clicks.
- Reading mode is legible and printable.
- Review state is discoverable without hunting through many panels.

---

## 11. Technical architecture

## 11.1 Frontend decomposition

Current risk: `src/App.vue` is too large; AI and document workflows are coupled.

Target modules:

```text
src/
  components/
    editor/
    preview/
    review/
    ai/
    share/
  composables/
    useAiRun.ts
    useAiContext.ts
    usePatches.ts
    useComments.ts
    useShare.ts
  lib/
    ai/
      contextBundle.ts
      providers.ts
      prompts.ts
      patches.ts
      provenance.ts
      retrieval.ts
    review/
      comments.ts
      anchors.ts
    share/
      packet.ts
  stores/
    documents.ts
    ai.ts
    review.ts
```

Migration strategy:
- keep existing Agent Workspace/Docs Live working;
- extract logic behind composables/stores first;
- add inline AI as a new surface using same services.

## 11.2 Backend/Tauri commands

Add commands/services for:
- `build_ai_context_bundle`
- `search_workspace_sources`
- `run_ai_provider` (streaming events)
- `save_ai_run_log` (redacted)
- `create_share_packet`
- `reanchor_comment`

Prefer typed request/response models in Rust and TS.

## 11.3 Event model

Use Tauri events for long-running work:
- `ai:run:started`
- `ai:run:token`
- `ai:run:patch`
- `ai:run:completed`
- `ai:run:failed`
- `ai:run:cancelled`

UI must handle cancel and partial output.

## 11.4 Storage

- Document source: filesystem.
- Workspace state: existing store + workspace metadata.
- AI run logs: app data (redacted).
- Snapshots: existing snapshot system.
- Comments/suggestions: sidecar metadata (JSON) or embedded markers, with migration path.

Recommendation:
- start with sidecar metadata for rich threads/patches;
- keep Markdown-compatible markers for portability where possible.

## 11.5 Performance

- Incremental compile/index.
- Section-scoped context assembly.
- Background indexing.
- Streamed AI responses.
- Avoid blocking UI on large export/research tasks.

## 11.6 Reliability

- Make `vue-tsc` green.
- Add tests for patch apply/re-anchor/save/conflict/share.
- Add golden AI evals.
- Feature-flag new inline AI path.

---

## 12. Security, privacy, and permissions

## 12.1 Permission tiers

| Tier | Examples | Default |
|---|---|---|
| Local read | read doc/section, local workspace search | allowed |
| Local write | insert patch, save file, snapshot | allowed with undo/confirmation where needed |
| Local external tool | run local agent/transform | explicit trust |
| Network/provider | call AI provider, fetch remote source | explicit opt-in per config/action |
| Publish/share external | Google Docs upload, webhook, publish | explicit confirmation |

## 12.2 Data handling

- Never send API keys in prompts.
- Redact configured secrets.
- Show destination/provider before remote calls.
- Allow local-only mode.
- Log minimal metadata for debugging.

## 12.3 Content safety/trust

- Mark AI-generated content.
- Require review for high-stakes docs.
- Grounded mode for source-based claims.
- Keep human approval for publish/send.

---

## 13. Metrics and evaluation

## 13.1 Product metrics

- time from open to first saved draft
- time to first AI-assisted improvement
- suggestion accept rate
- undo-after-accept rate
- comment resolution time
- export success/readiness pass rate
- crash/recovery success rate

## 13.2 AI metrics

- first token latency
- completion latency
- context truncation frequency
- grounded citation coverage
- patch conflict rate
- user-rated helpfulness

## 13.3 Golden eval scenarios

- Continue writing in same tone.
- Improve selected executive summary.
- Revise section from reviewer comment.
- Draft RFP response from requirements.
- Add citations from provided sources.
- Summarize changes for reviewer.
- Produce export-ready document with no broken references.

Each eval should record:
- input document
- instruction
- context bundle
- output
- human score
- pass/fail notes

---

## 14. Phased implementation roadmap

### Phase 1 — Inline AI and safe edits

- Inline selection/cursor AI actions
- streaming
- patch preview/accept/reject/undo
- context bundle v1
- “Continue / Augment” as inline flow (keep Agent Workspace advanced)

### Phase 2 — Context and memory

- context panel
- memory model/UI
- source pack integration
- section-aware context and truncation

### Phase 3 — Review and comments

- rich comment threads
- respond-to-comment flow
- review queue
- AI review passes

### Phase 4 — Grounding and retrieval

- workspace index
- source retrieval
- grounded/strict grounded modes
- citation support

### Phase 5 — Sharing and delivery

- review packet
- change summary
- publish/share confirmations
- audit/provenance summaries

### Phase 6 — Consolidation

- decompose App.vue
- green typecheck/tests
- eval harness in CI
- performance hardening

---

## 15. Definition of done

NEditor is world-class and AI-native when:

- creating, saving, iterating, reading, reviewing, commenting, responding, and sharing are coherent workflows;
- AI is available at point of need with visible context and scope;
- edits are patch-based, reviewable, and undoable;
- comments and feedback loops are first-class;
- sharing/publishing is explicit and safe;
- provenance and grounding make outputs trustworthy;
- the UI is calm, fast, and accessible;
- quality is measured and the codebase is maintainable.

## 16. Immediate next implementation (recommended)

1. Build **inline Continue/Augment** with diff preview and accept/reject (replace modal jump for default path).
2. Add **Context Used** drawer (selection, section, before/after, front matter, memory/sources toggles).
3. Add **patch ledger** (applied/undone/conflicted) with undo.
4. Add **comment -> suggest patch -> draft reply** flow.
5. Add **review packet share** with scope preview and redaction.

This sequence delivers visible user value while laying the foundation for tool-calling agents and grounded writing.

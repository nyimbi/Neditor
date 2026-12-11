# NEditor

NEditor is a local-first Markdown workbench for serious business documents:
proposals, RFP/RFQ/tender responses, board papers, consulting reports, research
briefs, technical docs, books, scripts, and publishable export packages.

It keeps source in readable, portable Markdown, then adds the document-workbench
features Markdown usually lacks: structured editing, includes, tables,
calculations, citations, AI-assisted drafting, review and approval controls,
reusable business content, brand-aware exports, publishing packages, CLI
automation, and release evidence.

![NEditor workbench showing Markdown source, live preview, outline, diagnostics, and status](docs/screenshots/workbench.png)

## Core capabilities

### Writing workspace

- **Local-first Markdown documents**: open/save/save-as/rename/duplicate/revert
  `.md`, `.markdown`, `.mdown`, and `.txt` files; untitled documents are
  supported.
- **Tabs and workspace restore**: multiple open documents, tab groups/pinning,
  recent files/folders, recently closed documents, and persisted workspace
  state.
- **Writing modes**: Source, Split, Preview, Focus, Outline, Export, Review,
  Presentation, Graph, and Canvas modes.
- **UI modes**: Writer (calm/minimal), Pilot, and Workbench; zen mode and
  “maximize writing space” layout toggle.
- **Sidebar panels**: Files, Outline, Diagnostics, Layout, Tables, Templates,
  References, Export, Versioning, Review, Backlinks, Tasks, Daily Notes, Help,
  and Settings (all accessible from the sidebar More menu or View controls).
- **Command surfaces**: app menu, toolbar rows, command palette, keyboard
  shortcuts, and context-aware editor actions.
- **Editor**: CodeMirror 6 Markdown editor with line numbers, word wrap, code
  folding, configurable font/size/line height, default/Emacs keymap modes,
  find/replace, next/previous match, multi-cursor add/select-all-occurrences,
  split selection into line cursors, and optional dual source panes.
- **Preview**: live rendered preview with theme selection, source/preview
  controls, document map/navigation, and print-preview checks.
- **Navigation**: outline/document map, heading navigation, backlinks, workspace
  file browsing, wiki-link/graph view, and task aggregation across workspace
  files.
- **Accessibility and comfort**: high-contrast mode, reduced-motion support,
  toolbar density/display controls, status/diagnostic regions, and screen-reader
  QA helpers.

### Markdown and document features

- **Front matter / metadata**: YAML/TOML-style document metadata used by compile,
  export, layout, variables, data sources, citations, and publishing.
- **Includes and composition**: include other Markdown files; include graph and
  source mapping are tracked for diagnostics/navigation.
- **Variables and interpolation**: document/project variables and calculated
  values can be interpolated into content.
- **Generated sections**: table of contents, figure list, table list, index,
  glossary, and bibliography markers/sections.
- **Cross references**: labels, references, footnotes, figures, equations, and
  index markers.
- **Rich blocks**: callouts/admonitions, figures, equations, layout directives,
  and fenced transform blocks.
- **Tables**: Markdown table editing workflows, table formulas/calculations, and
  spreadsheet import/export helpers.
- **Diagnostics**: compile/validation diagnostics with source locations, export
  readiness checks, and preview compile status.

### AI-assisted drafting and review

- **Docs Live / drafting workflows**: AI-assisted drafting and section-by-section
  document development flows.
- **AI cleanup and humanization**: cleanup pasted AI text and apply humanize
  prompts/workflows.
- **Agent workflows**: agentic review packets, local-agent handoff preparation,
  and import of local agent responses.
- **Provider/runtime setup**: AI provider defaults/packages, Ollama model
  discovery/selection/pull/delete/info helpers, AI runtime/readiness checks.
- **Provenance**: AI-assisted markers/sections and AI source review metadata can
  be inserted, reviewed, and preserved in document workflows.

### Business-document workflows

- **Templates**: built-in document templates for common business, academic,
  technical, and creative documents (see “Templates” below).
- **Reusable content**: business profiles, snippets/parts, versioned clauses,
  outline templates, and export profiles.
- **RFP workflows**: import RFP/RFQ sources, generate RFP response drafts,
  compliance matrices, proposal outlines, and coverage artifacts.
- **Mail merge**: generate merged outputs from document content and structured
  data.
- **Brand/export setup**: brand kits, logos, layout presets, export metadata,
  and delivery profiles.

### Research, citations, and sources

- **Bibliography management**: bibliography collection, citation references,
  CSL style selection/installed styles, and citation rendering.
- **Citation discovery**: DOI lookup, citation source search/list/download, and
  source library workflows.
- **Research workflows**: source/document audit helpers, deep-research dossier
  generation, and workspace source management.
- **Document comparison**: compare documents and inspect changes.

### Data, charts, and transforms

- **Data import/export**: CSV/TSV/XLSX table import/export and Markdown table
  workflows.
- **Calculations**: document calculations/formula graph support.
- **Database/REST sources**: database profiles, SQL transform insertion, and REST
  source fetching.
- **Charts/diagrams/transforms**: fenced transform blocks for chart/diagram/data
  rendering (including external engines where configured).
- **External transform engines**: list/probe/install/trust/revoke external
  transform handlers; transform trust prompts and execution options are managed
  explicitly.
- **Data refresh**: refresh data-backed document content where configured.

### Export and publishing

- **Export targets**: `html`, `pdf`, `docx`, `pptx`, `markdown-bundle`, `blog`,
  `substack`, `latex`, `google-docs`, and `epub`.
- **Export readiness**: pre-export checks, manifest/metadata, progress reporting,
  and target-specific options.
- **Export profiles**: save/apply reusable export profiles (target, layout,
  brand, delivery options).
- **Publishing packages**: blog/Substack/Markdown bundle outputs, Google Docs
  handoff packages, and Google Docs live-import preparation.
- **Clipboard export**: copy export output as HTML or rich text.
- **Visual/print QA**: print preview and export QA helpers.

### Review, governance, and versioning

- **Review tools**: comments, change notes, review packets, QA/quality checks,
  and accessibility QA reports.
- **Track changes**: suggestions for insert/delete, list/accept/reject/accept-all/
  reject-all suggestion workflows.
- **Approval gate**: document approval checks for controlled workflows.
- **Snapshots**: create/list/restore snapshots (app-data or configured storage).
- **Git integration**: repository status, diff, history, restore revision, commit
  selected document changes, and tag releases.
- **Audit trail**: audit log entries for relevant actions.

### Integrations and utilities

- **CLI (`ned`)**: command-line interface for opening/creating/inspecting,
  validating, converting, exporting, publishing, research/RFP, quality checks,
  read-aloud, support/evidence workflows, and configuration.
- **Read aloud / TTS**: inspect native TTS, download/configure models, read
  selection/document aloud, stop playback.
- **File watching/conflict handling**: watch files for external changes and
  resolve reload/keep-local/accept-external conflicts.
- **Desktop integrations**: Tauri desktop app, deep links, file associations/open
  queue, macOS menu/tray/helper, AppleScript/services integration, continuity
  camera insertion (macOS), and native file dialogs/reveal.
- **Webhooks**: fire configured webhooks for automation flows.
- **Security controls**: transform trust store, explicit external-engine install/
  trust decisions, and local-first file handling.

## Templates

`ned new --template ...` (and the in-app template flows) support built-in
templates including:

- `blank`, `proposal`, `rfp`, `rfp-response`, `rfq`, `tender`, `sow`
- `capability-statement`, `case-study`, `report`
- `tutorial`, `lesson-plan`, `lesson-content`, `textbook`, `technical-textbook`
- `novel`, `podcast-script`, `movie-script`
- `business-case`, `executive-brief`, `board-decision-memo`, `policy-brief`
- `research-report`, `grant-application`, `standard-operating-procedure`
- `product-requirements-document`, `project-charter`, `quarterly-business-review`
- `due-diligence-memo`, `contract-review-brief`, `implementation-playbook`
- `incident-postmortem`, `meeting-decision-pack`, `market-research-report`

## Screenshots

| Workbench | Export Readiness |
| --- | --- |
| ![Split editor and preview with outline and diagnostics](docs/screenshots/workbench.png) | ![Export readiness panel with target options and manifest preview](docs/screenshots/export-readiness.png) |

| Review Governance | Tables And Transforms |
| --- | --- |
| ![Review panel with release status and AI provenance](docs/screenshots/review-governance.png) | ![Business table editor and transform-aware preview](docs/screenshots/tables-transforms.png) |

## Install / run

For a packaged release, install the artifact for your operating system:

- **macOS**: `.dmg`, `.zip`, `NEditor.app`, or a signed Homebrew cask.
- **Windows**: `.msi` or `.exe`.
- **Linux**: `.AppImage`, `.deb`, or `.rpm`.

This repository is the source tree. Build or run locally with the developer
commands below.

## Developer quick start

Prerequisites:

- Node.js and pnpm
- Rust stable
- Tauri 2 prerequisites for your operating system

Install and run:

```sh
pnpm install
pnpm run dev
```

Build the frontend:

```sh
pnpm run build
```

Build the desktop app and CLI:

```sh
pnpm run prepare:sidecars
pnpm tauri build
```

`prepare:sidecars` builds the `ned` CLI and downloads the Typst sidecar
(0.15.1) plus the vendored `mitex` package. On an aarch64 macOS machine the
Typst binary is about 43 MB (45,029,488 bytes), and the committed `mitex`
resources add about 380 KB. Typst is Apache-2.0; `mitex` is Apache-2.0 and
ships its own `LICENSE` under
`src-tauri/resources/typst-packages/preview/mitex/0.2.7/`.

Run the most useful local checks:

```sh
pnpm run test:unit
pnpm run check:docs
pnpm run check:release-readiness
```

Run a local release-candidate pass:

```sh
pnpm run release:local
pnpm run check:release-candidate
```

## CLI (`ned`)

Packaged builds include `ned`, the command-line helper for opening, creating,
inspecting, validating, converting, exporting, publishing, research, QA,
read-aloud, and support/evidence workflows.

Common examples:

```sh
# Documents
ned open proposal.md
ned new response.md --template rfp-response --title "RFP Response"
ned inspect board-paper.md
ned validate board-paper.md
ned quality board-paper.md --markdown --output quality-review.md

# Business/profile workflows
ned profile --workspace . --set companyName=Acme --set companyLegalName="Acme LLC" --set taxIdentifier=VAT-999 --set credentialsSummary="Approved supplier"
ned rfp-response buyer-rfp.pdf --output response.md --matrix-output compliance.md --outline-output proposal-outline.md --coverage-output coverage.md

# Research and citations
ned sources --document research-report.md --query "market evidence" --provider duckduckgo
ned sources --document research-report.md --audit --output source-audit.md
ned deep-research --topic "market evidence" --provider duckduckgo --pages 10 --output research-dossier.md

# Export and publishing
ned export-profiles --workspace . --save client-html --target html --layout-preset business --brand name=Client --json
ned export-profiles --workspace . --apply client-html --document board-paper.md --output-dir exports
ned convert board-paper.md --to pdf,docx,html --output-dir exports

# Read aloud / TTS
ned read-aloud board-paper.md --engine macos-say --dry-run --json
ned read-aloud board-paper.md --engine supertonic-cli --acknowledge-model-download --model-storage ~/.cache/supertonic/models

# Support and release evidence
ned readiness --json
ned support-bundle --workspace . --output support.json
ned evidence-packet --output release-evidence-return-packet.md
ned improvements --output improvement-coverage.md
```

CLI command groups include (non-exhaustive):

- **Document lifecycle**: `init`, `new`, `open`, `inspect`, `validate`, `check`, `convert`
- **Export/publish**: `export`, `publish`, `export-profiles`, `delivery-profiles`, `targets`
- **Quality/review**: `quality`/`qa`, `review`, `readiness`, `support`/`support-bundle`
- **Templates/content**: `templates`, `outlines`, `latex-templates`/`tex-templates`, `snippets`/`parts`, `transform-templates`/`xforms`, `profile`/`business-profile`
- **Research/RFP**: `sources`/`source-library`/`citations`/`citation-sources`, `deep-research`/`research`/`research-report`, `rfp`/`rfp-response`/`analyze-rfp`
- **Transforms/setup**: `handlers`/`transform-handlers`, `setup`/`config`/`configure`/`configurator`
- **Voice/accessibility**: `read-aloud`/`tts`/`speak`, `voice`/`voice-command`/`dictate`, `accessibility`/`a11y`/`screen-reader-qa`
- **Release/evidence ops**: `release-dashboard`/`release-evidence-dashboard`, `ai-runtime`, `ai-providers`, `google-docs-import`/`google-docs-handoff`, `homebrew-release`/`homebrew`, `evidence`/`evidence-status`/`evidence-packet`/`evidence-return-packet`, `release-candidate`/`candidate`, `improvements`/`improvement-audit`/`roadmap`
- **Utilities**: `completions`

Use `ned --help` and `ned <command> --help` for the exact flags supported by your
build.

Inside the app, use **File -> Deploy CLI Globally** to make `ned` available
from normal terminal windows.

## Example documents

The repository includes showcase/example documents:

- [NEditor capability showcase](examples/showcase/neditor-capability-showcase.md)
- [Board paper](examples/board-paper.md)
- [Consulting report](examples/consulting-report.md)
- [Technical architecture](examples/technical-architecture.md)
- [Research report](examples/research-report.md)
- [Proposal budget](examples/proposal-budget.md)
- [AI-assisted draft](examples/ai-assisted-draft.md)

In the app, choose **Help -> Open Capability Showcase** and then
**Help -> Guided Demo** to walk the showcase.

## Release status

NEditor has substantial local implementation and verification coverage, but
release readiness is evidence-driven. Some gates require external credentials,
human sign-off, or Windows/Linux release hosts.

Useful commands:

```sh
pnpm run check:release-readiness
pnpm run collect:evidence-kit
pnpm run check:evidence-kit
ned evidence-packet --output release-evidence-return-packet.md
NEDITOR_GOOGLE_ACCESS_TOKEN=<session-token> pnpm run collect:google-docs-live -- --keep-document
pnpm run check:platform-packaging
pnpm run check:release-signing
pnpm run check:homebrew
pnpm run release:homebrew -- --artifact /path/to/NEditor-0.2.0-macos.zip --output /path/to/homebrew-neditor/Casks/neditor.rb
```

Do not treat an unsigned local build as a public release. Signing,
notarization, Homebrew publication, live Google Docs readback, live AI-provider
proof, and cross-platform package execution need their own evidence.

## Documentation

- [User guide](docs/user-guide.md)
- [Markdown extensions](docs/markdown-extensions.md)
- [Compiling and releasing](docs/compiling-and-releasing.md)
- [Homebrew distribution](docs/homebrew-distribution.md)
- [External transforms](docs/external-transforms.md)
- [Security threat model](docs/security-threat-model.md)
- [Architecture diagram](docs/architecture.svg)
- [Specification](docs/specification.md)
- [Spec completion matrix](docs/spec-completion-matrix.md)
- [100 high-impact improvements](docs/100-improve.md)

## Project status

NEditor is under active development. The product already covers a broad
document-workbench surface, but the standard for this project is stricter than
"builds locally": every release claim should have current, inspectable evidence.

## License

MIT. See [LICENSE](LICENSE).

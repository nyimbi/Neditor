# Dependency Admission Record

This record satisfies the dependency admission gate in `docs/specification.md`.

`pnpm run check:deps` verifies that every dependency declared in `package.json`
and `src-tauri/Cargo.toml` appears in this record, that each recorded license
expectation is permissive, and that the repository package metadata still
declares MIT licensing. Add or update a row here before adding a manifest
dependency.

## JavaScript Runtime Dependencies

| Package | Version | License expectation | Purpose | Packaging | Simpler in-house alternative | Export/security impact |
| --- | --- | --- | --- | --- | --- | --- |
| `vue` | `^3.5.13` | MIT | UI framework required by the specification | Bundled frontend | Not appropriate; framework is required | Runs in Tauri WebView |
| `pinia` | `^3.0.4` | MIT | Application state stores required by the specification | Bundled frontend | Hand-rolled reactive store would add risk | No direct export/security impact |
| `@tauri-apps/api` | `^2` | MIT/Apache-2.0 | Frontend IPC bridge to Rust commands | Bundled frontend | Required for Tauri IPC | Security follows Tauri command allowlist |
| `@tauri-apps/plugin-dialog` | `^2.7.1` | MIT/Apache-2.0 | Native open/save dialogs | Bundled frontend/Rust plugin | Handwritten dialogs are not native | File paths only from explicit user action |
| `@tauri-apps/plugin-fs` | `^2.5.1` | MIT/Apache-2.0 | Scoped frontend file support | Bundled frontend/Rust plugin | Rust-only file commands cover complex flows | Must keep scopes explicit |
| `@tauri-apps/plugin-shell` | `^2.3.5` | MIT/Apache-2.0 | Future scoped transform engine execution | Bundled frontend/Rust plugin | Rust `Command` is used for backend paths | Requires command allowlists |
| `@tauri-apps/plugin-store` | `^2.4.3` | MIT/Apache-2.0 | Preferences and UI state persistence | Bundled frontend/Rust plugin | JSON sidecar store possible but less integrated | Local app data only |
| `@tauri-apps/plugin-window-state` | `^2.4.1` | MIT/Apache-2.0 | Native window state persistence | Bundled frontend/Rust plugin | Custom Rust state service possible | Local app data only |
| `@tauri-apps/plugin-opener` | `^2` | MIT/Apache-2.0 | Open/reveal generated artifacts | Bundled frontend/Rust plugin | Platform-specific shell calls | User-triggered only |
| `@tauri-apps/plugin-updater` | `^2` | MIT/Apache-2.0 | In-app software update check and install | Bundled frontend/Rust plugin | Manual update instructions possible | Fetches version manifest from configured update server; no credentials stored |
| `@codemirror/state` | `^6.6.0` | MIT | Editor state engine | Bundled frontend | Building an editor is out of scope | Local document text only |
| `@codemirror/view` | `^6.43.0` | MIT | Editor rendering | Bundled frontend | Building an editor is out of scope | Local document text only |
| `@codemirror/commands` | `^6.10.3` | MIT | Editing commands/history | Bundled frontend | In-house command engine would add risk | Local document text only |
| `@codemirror/language` | `^6.12.3` | MIT | Language extension support | Bundled frontend | Required for Markdown tooling | Local document text only |
| `@codemirror/lang-markdown` | `^6.5.0` | MIT | Markdown syntax support | Bundled frontend | Required by CodeMirror Markdown use | Local document text only |
| `@lezer/markdown` | `1.6.3` | MIT | Markdown lezer grammar and dialect extensions | Bundled frontend | The grammar CodeMirror Markdown is built on | Parses local document text only |
| `mermaid` | `^12.4.1` | MIT | Render Mermaid diagrams in the preview | Lazily bundled frontend | Diagram rendering is a large specialised task | Renders local diagram source with strict security; no network |
| `@codemirror/search` | `^6.7.0` | MIT | Find/search keymaps | Bundled frontend | In-house search possible but lower quality | Local document text only |
| `@codemirror/merge` | `^6.13.0` | MIT | `presentableDiff` for computing AI proposal hunks | Bundled frontend | Hand-rolled diff alignment is error prone | Local document text only |
| `katex` | `^0.17.0` | MIT | Math rendering in preview | Bundled frontend | Writing a TeX layout engine is out of scope | Renders local document math only |
| `@types/katex` | `^0.16.8` | MIT | Type declarations for KaTeX | Types only, no runtime code | Hand-written declarations drift | None |
| `@codemirror/autocomplete` | `^6.20.2` | MIT | Future snippets/completions | Bundled frontend | Could defer; useful for commands/snippets | Local document text only |
| `@codemirror/lint` | `^6.9.6` | MIT | Future diagnostics gutter integration | Bundled frontend | Could render diagnostics manually | Local document text only |
| `@codemirror/lang-python` | `^6` | MIT | Python syntax highlighting in code fences | Bundled frontend | Language server or regex highlight not practical | Local document text only |
| `@codemirror/lang-rust` | `^6` | MIT | Rust syntax highlighting in code fences | Bundled frontend | Language server or regex highlight not practical | Local document text only |
| `@codemirror/lang-cpp` | `^6` | MIT | C/C++ syntax highlighting in code fences | Bundled frontend | Legacy mode covers C but typed package is cleaner | Local document text only |
| `@codemirror/lang-java` | `^6` | MIT | Java syntax highlighting in code fences | Bundled frontend | Legacy mode alternative; typed package preferred | Local document text only |
| `@codemirror/lang-sql` | `^6` | MIT | SQL syntax highlighting in code fences | Bundled frontend | Legacy mode alternative; typed package preferred | Local document text only |
| `@codemirror/lang-xml` | `^6` | MIT | XML/HTML syntax highlighting in code fences | Bundled frontend | Legacy mode alternative; typed package preferred | Local document text only |
| `@codemirror/lang-yaml` | `^6` | MIT | YAML syntax highlighting in code fences | Bundled frontend | Legacy mode alternative; typed package preferred | Local document text only |
| `@codemirror/lang-php` | `^6` | MIT | PHP syntax highlighting in code fences | Bundled frontend | Legacy mode alternative; typed package preferred | Local document text only |
| `@codemirror/legacy-modes` | `^6` | MIT | Legacy StreamLanguage modes for 20+ additional languages (go, ruby, swift, shell, etc.) | Bundled frontend | Per-language typed packages not available for all targets | Local document text only |

## JavaScript Development Dependencies

| Package | Version | License expectation | Purpose | Packaging | Simpler in-house alternative | Export/security impact |
| --- | --- | --- | --- | --- | --- | --- |
| `@tauri-apps/cli` | `^2` | MIT/Apache-2.0 | Tauri development/build CLI | Dev-only | Required by Tauri | Build-time only |
| `@playwright/test` | `^1.60.0` | Apache-2.0 | Browser workflow testing for the Vite-rendered workbench | Dev-only | Manual browser QA or DOM-only tests would miss interaction regressions | Test-only; the runner prefers local Playwright Chromium and falls back to an installed Chrome-compatible browser when needed |
| `@vitejs/plugin-vue` | `^5.2.1` | MIT | Vue SFC compilation | Dev-only | Required for Vue/Vite | Build-time only |
| `typescript` | `~5.6.2` | Apache-2.0 | Type checking | Dev-only | Not appropriate | Build-time only |
| `vite` | `^6.0.3` | MIT | Frontend build server/bundler | Dev-only | Required by scaffold | Build-time only |
| `vue-tsc` | `^2.1.10` | MIT | Vue type checking | Dev-only | Not appropriate | Build-time only |
| `@vue/test-utils` | `^2.4.11` | MIT | Vue component mounting for DOM snapshot tests | Dev-only | node:test lacks component mount primitives | Test-only; no runtime distribution |
| `happy-dom` | `^20.11.2` | MIT | Lightweight DOM environment for node --test (faster than jsdom) | Dev-only | jsdom is heavier; headless Playwright overkill for unit tests | Test-only; no runtime distribution |
| `dompurify` | `^3.5.1` | Apache-2.0 or MPL-2.0 | Sanitise compiled preview HTML before `v-html` | Bundled library | Hand-written HTML sanitising is unsafe | Removes scripts, handlers and dangerous URIs from untrusted document HTML |
| `approx-string-match` | `^2.0.3` | MIT | Myers approximate string matching for review anchor recovery | Bundled library | Hand-written bit-parallel search is error prone | Searches local document text only |

## Rust Dependencies

| Package | Version | License expectation | Purpose | Packaging | Simpler in-house alternative | Export/security impact |
| --- | --- | --- | --- | --- | --- | --- |
| `tauri` | `2` | MIT/Apache-2.0 | Native desktop runtime | Linked application core | Required by specification | Main IPC/security boundary |
| `tauri-build` | `2` | MIT/Apache-2.0 | Tauri build integration | Build dependency | Required by Tauri | Build-time only |
| `tauri-plugin-dialog` | `2` | MIT/Apache-2.0 | Native dialogs | Linked plugin | Required for native dialogs | User-triggered file paths |
| `tauri-plugin-fs` | `2` | MIT/Apache-2.0 | Scoped filesystem support and native file watching for root/include refresh | Linked plugin | Rust commands cover complex flows; polling is less responsive for watch workflows | Scope carefully; watcher events stay local |
| `tauri-plugin-opener` | `2` | MIT/Apache-2.0 | Open/reveal artifacts | Linked plugin | Platform-specific code possible | User-triggered only |
| `tauri-plugin-updater` | `2` | MIT/Apache-2.0 | Signed in-app updates | Linked library | Manual download instructions | Fetches the update manifest from the configured server |
| `tauri-plugin-deep-link` | `2` | MIT/Apache-2.0 | Open NEditor from its URL scheme | Linked library | Platform-specific registration code | Incoming URLs are untrusted input |
| `arboard` | `3` | MIT/Apache-2.0 | Rich clipboard export | Linked library | Per-platform clipboard code | Writes the clipboard on user action |
| `image` | `0.25` | MIT/Apache-2.0 | Validate and re-encode generated images (PNG/JPEG/WebP) | Linked library | Hand-rolled decoders are unsafe and incomplete | Drops metadata; refuses non-image bytes |
| `dirs` | `5` | MIT/Apache-2.0 | Platform config and data directories | Linked library | Hand-written per-OS paths | Chooses local storage locations |
| `tempfile` | `3` | MIT/Apache-2.0 | Safe temporary files for transforms and imports | Linked library | Manual naming risks collisions | Files are removed on drop |
| `tiny_http` | `0.12` | MIT/Apache-2.0 | Small local HTTP server for the CLI | Linked library | Hand-written HTTP parsing is unsafe | Binds 127.0.0.1 only |
| `toml` | `0.8` | MIT/Apache-2.0 | Parse TOML in structured transforms | Linked library | Hand-written parser | Parses local document blocks |
| `which` | `6` | MIT | Locate external tools on PATH | Linked library | Manual PATH search differs per OS | Finds executables; running them stays trust-gated |
| `tauri-plugin-shell` | `2` | MIT/Apache-2.0 | Scoped external engine support | Linked plugin | Rust `Command` possible | Requires no shell interpolation |
| `tauri-plugin-store` | `2` | MIT/Apache-2.0 | Preferences storage | Linked plugin | JSON store possible | Local app data only |
| `tauri-plugin-window-state` | `2` | MIT/Apache-2.0 | Window state persistence | Linked plugin | Small custom store possible | Local app data only |
| `serde` | `1` | MIT/Apache-2.0 | Typed IPC serialization | Linked library | Manual JSON is error-prone | IPC schema correctness |
| `reqwest` | `0.13` | MIT/Apache-2.0 | Provider HTTP traffic with streaming responses | Linked library | Hand-written HTTP and TLS is not acceptable | Network egress limited to providers; redirects disabled |
| `tokio` | `1` | MIT | Async runtime for provider streaming and cancellation | Linked library | Required by Tauri and reqwest | No direct egress |
| `tokio-util` | `0.7` | MIT | Cancellation tokens for AI runs | Linked library | A hand-rolled flag and notifier is error prone | No direct egress |
| `futures-util` | `0.3` | MIT/Apache-2.0 | Stream adapters for response chunks | Linked library | Manual poll implementations | No direct egress |
| `keyring` | `4` | MIT/Apache-2.0 | OS credential store for remembered API keys | Linked library | The OS keychain is the only secure store | Holds provider keys; never logged |
| `serde_json` | `1` | MIT/Apache-2.0 | JSON values/manifests | Linked library | Manual JSON is error-prone | Export manifest correctness |
| `serde_yaml` | `0.9` | MIT/Apache-2.0 | YAML front matter parsing | Linked library | In-house YAML parser is not practical | Local document metadata only |
| `base64` | `0.22` | MIT/Apache-2.0 | Base64-encode embedded probe PNGs for Ollama vision and embedding health probes | Linked library | Hand-rolled encoding is error prone | Encodes only the bundled probe images |
| `sysinfo` | `0.32` | MIT/Apache-2.0 | Report total physical memory for local-model size warnings | Linked library | Hand-rolled per-OS syscalls are error prone | Reads only aggregate memory size; no process or user data leaves the machine |
| `async-trait` | `0.1` | MIT/Apache-2.0 | Async trait definitions for the LocalRuntime contract | Linked library | Hand-rolled future types for every trait method are error prone | No direct export/security impact |
| `chrono` | `0.4` | MIT/Apache-2.0 | Export/snapshot timestamps | Linked library | SystemTime formatting manually possible | Metadata only |
| `pulldown-cmark` | `0.13` | MIT | Markdown-to-HTML preview/export | Linked library | In-house Markdown parser is not practical | HTML output must escape safely |
| `sha2` | `0.10` | MIT/Apache-2.0 | Source/include/export hashes | Linked library | In-house SHA-256 is inappropriate | Manifest integrity |
| `getrandom` | `0.2` | MIT/Apache-2.0 | OS-backed OAuth state and PKCE verifier entropy | Linked library | Timestamp/counter-derived tokens are predictable; platform-specific `/dev/urandom` code would weaken Windows support | Prevents predictable OAuth callback state and verifier material |
| `zip` | `2.4` | MIT | Minimal DOCX/PPTX package writing | Linked library | Handwriting ZIP is inappropriate | Export artifact integrity |
| `rusqlite` | `0.32` | MIT | Embedded index database (bundled SQLite) | Linked library | Hand-rolled storage is inappropriate | Local index only |
| `hayagriva` | `0.10` | MIT/Apache-2.0 | CSL citation rendering | Linked library | A hand-written CSL engine is not practical | Formats local bibliography metadata only; bundled CSL styles are CC-BY-SA 3.0 and attributed in `docs/third-party-notices.md` |
| `roxmltree` | `0.20` | MIT/Apache-2.0 | Read-only XML tree for MathML to OMML conversion | Linked library | Hand-written XML parsing is unsafe | Parses MathML already sanitised before export |
| `trash` | `5.4` | MIT | Move unused assets to the OS trash | Linked library | The OS trash API is platform specific | Deletes only files the user confirms under an assets directory |
| `notify` | `8.2.0` | CC0-1.0 | Rust watcher backend for root/include refresh when the `native-watch` feature is enabled | Optional linked library, disabled by default | Tauri fs watcher remains the default UI path; Rust watcher gives the backend an event source for packaged/native workflows | Local filesystem events only; verify with `cargo check --locked --features native-watch` |

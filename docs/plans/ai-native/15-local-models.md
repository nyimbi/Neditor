# L: Local models and runtimes (M2, M5, M7)

NEditor is open source and runs on macOS, Windows and Linux on unknown hardware. Every runtime is optional, nothing is bundled or auto-installed, no feature assumes a GPU or a particular model, and the editor works fully with none present.

L01 to L07 cover Ollama; L08 to L12 add other runtimes behind the same contract. Ollama behaviour is verified against 0.40.18. Minimum supported Ollama: 0.40.4 (multimodal embeddings); older servers get text features only.

Rust lives in `src-tauri/src/ai/local/`. New crates beyond `async-trait`: `sysinfo` (memory and free disk) and `base64` (image payloads), each with a row in `docs/dependency-admission.md`.

## L01 What counts as local

A loopback address does **not** mean the text stays on the machine. Ollama serves `*:cloud` models on `127.0.0.1` and forwards the request to `ollama.com`. A model is local only if the endpoint is loopback and neither `/api/tags` nor `/api/show` gives `remote_host` or `remote_model`. A remote model needs `remoteAllowed`, is redacted like any remote provider, and the picker labels it `Cloud, sends text to <remote_host>`. Embedding and ghost roles accept local models only.

### L01.1 Classify locality for address and Ollama facts
- **Milestone:** M2
- **Depends:** R01.1
- **Files:**
  - new `src-tauri/src/ai/local/mod.rs`
  - new `src-tauri/src/ai/local/locality.rs`
  - modify `src-tauri/src/ai/mod.rs`
- **Steps:**
  1. In `locality.rs`:

```rust
pub enum RuntimeKind { Ollama, Omlx, Unsloth, Strata, LlamaCpp, Vllm, LmStudio, Generic }
pub struct ModelFacts { pub shown: bool, pub remote_host: Option<String>, pub remote_model: Option<String>, pub distributed: bool }
pub enum Locality { Local, Remote { host: String } }
pub fn is_loopback(url: &reqwest::Url) -> bool;
pub fn classify_locality(url: &reqwest::Url, kind: RuntimeKind, facts: &ModelFacts, user_trusts_url: bool) -> Locality;
```

  2. Order: non-loopback (including a LAN host) is remote; `remote_host` or `remote_model` present is remote; Ollama with `shown == false` is remote; Ollama otherwise local; every other kind returns remote until L10.1.
  3. `is_loopback` accepts `127.0.0.0/8`, `::1` and the literal `localhost`; no DNS lookup.
- **Tests:** `#[cfg(test)]` in `locality.rs`: loopback cloud model is remote; unshowable is remote; LAN is remote; `localhost.example.com` is not loopback
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### L01.2 Fetch and cache Ollama model facts
- **Milestone:** M2
- **Depends:** L01.1
- **Files:**
  - new `src-tauri/src/ai/local/client.rs`
  - modify `src-tauri/src/ai/local/mod.rs`
- **Steps:**
  1. `pub async fn ollama_facts(base: &reqwest::Url, model: &str) -> ModelFacts`: `GET /api/tags` for the digest and remote fields, `POST /api/show` `{"model": name}`; 5 s timeout. Any error gives `shown: false`.
  2. Cache for 60 s keyed by base, name and digest.
  3. Never read or edit `~/.ollama/server.json`.
- **Tests:** `#[cfg(test)]` in `client.rs` with `tiny_http`: remote fields parsed; second call inside 60 s sends no `/api/show`; changed digest refetches
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

## L02 Registry and health

**Installed is not healthy.** Observed during planning: an installed `embeddinggemma` that reports the `embedding` capability and fails to load after a server upgrade (`wrong number of tensors; expected 316, got 314`). So a model is selectable for a role only after a probe.

### L02.1 List Ollama models
- **Milestone:** M2
- **Depends:** L01.2, R04.3
- **Files:**
  - new `src-tauri/src/ai/local/registry.rs`
  - modify `src-tauri/src/ai/local/mod.rs`
  - modify `src-tauri/src/lib.rs`
  - new `src/lib/ipc/localModels.ts`
  - new `tests/fixtures/ipc/local-models.json`
  - new `tests/ipc-local-models.test.ts`
- **Steps:**
  1. `ai_local_models(endpoint: Option<String>) -> Result<Vec<LocalModel>, IpcError>` joins `/api/tags`, `/api/show` and `/api/ps`:

```ts
export interface LocalModel {
  runtimeId: string; name: string; digest: string; sizeBytes: number;
  capabilities: ("completion" | "vision" | "embedding" | "tools" | "thinking" | "insert")[];
  contextLength: number | null; embeddingLength: number | null;
  remoteHost: string | null; loaded: boolean; vramBytes: number;
  health: "untested" | "ok" | { error: string };
}
```

  2. `contextLength` and `embeddingLength` come from `model_info` keys ending `.context_length` and `.embedding_length`. `runtimeId` is the base URL. Feature gating uses `capabilities`, never name patterns.
- **Tests:** `tests/ipc-local-models.test.ts`: fixture matches the type. `#[cfg(test)]` in `registry.rs`: three responses join into the fixture
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

### L02.2 Probe model health
- **Milestone:** M2
- **Depends:** L02.1
- **Files:**
  - new `src-tauri/src/ai/local/health.rs`
  - modify `src-tauri/src/ai/local/mod.rs`
  - modify `src-tauri/src/lib.rs`
  - modify `src-tauri/Cargo.toml`
  - modify `docs/dependency-admission.md`
  - new `src-tauri/resources/probe/square-8.png`
  - new `src-tauri/resources/probe/red-circle-64.png`
- **Steps:**
  1. `pub enum Role { Writing, Fast, Ghost, Agent, Vision, Embedding, AssetEmbedding, Tracer }`; `pub struct Health { pub ok: bool, pub error: Option<String>, pub output: Option<String> }`.
  2. `ai_probe_model(endpoint, model, role) -> Health`. Completion roles: generate 1 token. Embedding: embed `"probe"`, require `embeddingLength` finite values. Asset embedding: also embed the 8 px image. Vision: describe the 8 px image. Tracer: send the circle with prompt ` SVG:` (leading space), temperature 0, 2,000 tokens, `raw: true` on Ollama, and return the text in `output`; the caller parses it (L03.2). Timeout 120 s.
  3. Cache by digest and role in memory. `error` is the server's message.
  4. Embed the two PNGs with `include_bytes!` and encode them with the `base64` crate, added here.
- **Tests:** `#[cfg(test)]` in `health.rs`: load error surfaces verbatim; NaN vector fails; cache hit sends nothing
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### L02.3 Show the local models panel
- **Milestone:** M2
- **Depends:** L02.2
- **Files:**
  - new `src/components/ai/LocalModels.vue`
  - new `src/composables/useLocalModels.ts`
  - modify `src/components/SettingsPanel.vue`
  - new `e2e/ai-local-models.spec.ts`
- **Steps:**
  1. Table: name, size, context length, loaded, locality label, health, `Probe` button. A failed probe shows the message and `Pull again` (wired in L05.1).
  2. Add static help for turning Ollama cloud features off: `OLLAMA_NO_CLOUD=1`, or `disable_ollama_cloud` in `~/.ollama/server.json`. The app does not write either.
  3. No server: one line stating that local models are optional, with a link to `docs/local-ai.md` (written in L12.3).
- **Tests:** `e2e/ai-local-models.spec.ts`: cloud model shows its host; failed probe shows the error; empty state
- **Accept:** `pnpm run test:e2e` passes
- **Done:** 2026-12-10

## L03 Roles

Users configure roles, not one global model.

| Role | Needs | Used by | Default selection |
| --- | --- | --- | --- |
| `writing` | completion | I05, C06 | user picks; no silent default |
| `fast` | completion | classification, claim checks | falls back to `writing` |
| `ghost` | completion | I08 | none |
| `agent` | completion, tools | I09 | none |
| `vision` | completion, vision | alt text, image understanding | none |
| `embedding` | embedding | G03 | `embeddinggemma-2:270m` if healthy |
| `assetEmbedding` | embedding with image input | L06.2 | `embeddinggemma-2:440m` if healthy |
| `tracer` | vision, SVG probe | V02 | none |

`embedding`, `assetEmbedding` and `ghost` must be local. The other roles may use any provider.

### L03.1 Define roles and resolution
- **Milestone:** M2
- **Depends:** L02.1
- **Files:**
  - new `src/lib/ai/modelRoles.ts`
  - modify `src/lib/workspacePersistence.ts`
  - new `tests/ai-model-roles.test.ts`
- **Steps:**
  1. Signatures:

```ts
export type Role = "writing" | "fast" | "ghost" | "agent" | "vision" | "embedding" | "assetEmbedding" | "tracer";
export interface RoleChoice { provider: ProviderKind; endpoint: string | null; model: string }
export interface TracerChoice extends RoleChoice { profile: "llamacppPatched" | "llamacppStock" | "ollama" | "vllm" }
export type ModelRoles = Partial<Record<Exclude<Role, "tracer">, RoleChoice>> & { tracer?: TracerChoice };
export function resolveRole(roles: ModelRoles, role: Role, models: LocalModel[]): RoleChoice | null;
export function eligible(model: LocalModel, role: Role): { ok: true } | { ok: false; reason: string };
export function normalizeModelRoles(value: unknown): ModelRoles;
```

  2. `eligible` applies the table: capabilities, health `ok`, and `remoteHost === null` for the local-only roles. `resolveRole` applies the two named defaults and the `fast` fallback only.
  3. Persist as `PersistedWorkspace.modelRoles`.
- **Tests:** `tests/ai-model-roles.test.ts`: fast falls back; cloud model refused for embedding; unhealthy refused with reason; tracer keeps its profile
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-10

### L03.2 Add the role picker
- **Milestone:** M2
- **Depends:** L03.1, L02.3, L02.2
- **Files:**
  - modify `src/components/ai/LocalModels.vue`
  - modify `src/composables/useLocalModels.ts`
  - modify `src-tauri/src/ai/local/health.rs`
  - modify `src-tauri/src/lib.rs`
  - modify `src-tauri/Cargo.toml`
  - modify `docs/dependency-admission.md`
  - modify `e2e/ai-local-models.spec.ts`
- **Steps:**
  1. One select per role; ineligible models are disabled with the reason. Choosing a model probes it.
  2. Show size, context length, loaded state, and p50 tokens per second over the last 20 runs on this machine (kept in app persistence from `Usage` events; `not measured` until 3 runs).
  3. `ai_system_memory() -> u64` (add the `sysinfo` crate); a model larger than 70% of physical memory shows a warning.
  4. A tracer is accepted only if `DOMParser` parses the probe output from the first `<svg` to the last `</svg>` without a `parsererror`. The profile is a required select.
- **Tests:** `e2e/ai-local-models.spec.ts`: disabled option shows a reason; memory warning; tracer with non-SVG output is refused
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

## L04 Request discipline

### L04.1 Apply context, keep-alive and thinking rules
- **Milestone:** M2
- **Depends:** L02.2, R02.4, L03.1
- **Files:**
  - new `src-tauri/src/ai/local/request.rs`
  - modify `src-tauri/src/ai/local/mod.rs`
  - modify `src-tauri/src/ai/types.rs`
  - modify `src-tauri/src/ai/providers/ollama.rs`
  - modify `src-tauri/src/ai/gateway.rs`
  - modify `src/lib/ipc/ai.ts`
  - modify `tests/fixtures/ipc/ai.json`
- **Steps:**
  1. Add `role: Option<Role>` to `GenerateRequest`.
  2. `num_ctx` is always sent, because Ollama's default depends on VRAM (4k under 24 GiB) and truncates silently. Use `num_ctx_bucket`; keep one value per `(host, role)` for the session, growing only, since a change reloads the model.
  3. `keep_alive`: `10m` for writing and agent, `30s` after an embedding batch job, `5m` otherwise. `ai_unload_all(endpoint)` sends `keep_alive: 0` for every loaded model.
  4. Writing (inline edit) and ghost roles send `think: false` when the model lists `thinking`.
  5. When `prompt_eval_count` is under 70% of the estimate, emit a new event `StreamEvent::Notice { code: "context.truncated" }`.
  6. `pub fn local_budget(context_length: u32, user_cap: u32, max_output: u32) -> u32` = `min(context_length, user_cap) - max_output - 1000`, saturating; `user_cap` default 16384 **[tunable]**. I02 uses it.
- **Tests:** `#[cfg(test)]` in `request.rs`: context only grows; keep-alive per role; notice threshold
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

### L04.2 Queue requests per host and repair structured output
- **Milestone:** M2
- **Depends:** L04.1, R03.2
- **Files:**
  - new `src-tauri/src/ai/local/jobs.rs`
  - modify `src-tauri/src/ai/local/mod.rs`
  - modify `src-tauri/src/ai/gateway.rs`
  - new `src/lib/ai/structured.ts`
  - new `tests/ai-structured.test.ts`
- **Steps:**
  1. `pub struct HostQueue`; `pub async fn acquire(&self, host: &str, priority: Priority) -> Permit` with `Priority { Interactive, Background }`. Default limit 1 generation per host (user setting 1 to 4). Interactive waiters go first; background work releases the permit between embedding batches. Cancel removes a waiter.
  2. Structured output: pass the schema as `format`, also describe it in the prompt, then `export function parseStructured<T>(text: string, validate: (v: unknown) => T): T`, which strips one code fence. On failure the caller sends one repair turn with the validator message, then fails. Cloud models are not assumed to honour `format`.
  3. `tools` are sent only to models with the `tools` capability, else `ai.request`.
- **Tests:** `#[cfg(test)]` in `jobs.rs`: interactive overtakes queued background; limit holds. `tests/ai-structured.test.ts`: fenced JSON; invalid throws
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

## L05 Model management

### L05.1 Pull and delete over HTTP
- **Milestone:** M2
- **Depends:** L02.3, L07.1
- **Files:**
  - new `src-tauri/src/ai/local/manage.rs`
  - modify `src-tauri/src/ai/local/mod.rs`
  - modify `src-tauri/src/lib.rs`
  - modify `src/components/ai/LocalModels.vue`
  - modify `src/composables/useLocalModels.ts`
- **Steps:**
  1. `ai_pull_model(endpoint, model, run_id, on_event: Channel<PullEvent>)`, `PullEvent { status: String, total: Option<u64>, completed: Option<u64> }`, from `POST /api/pull`; cancel through `ai_cancel`.
  2. `ai_delete_model(endpoint, model)` calls `DELETE /api/delete`. The UI confirms, naming the size.
  3. Free space on the volume holding `OLLAMA_MODELS` (default `~/.ollama`) must exceed the first reported `total` plus 2 GB; otherwise cancel with `ai.disk`. A non-loopback server skips the check and says so.
- **Tests:** `#[cfg(test)]` in `manage.rs`: progress parsed; cancel closes the connection; low space refused
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### L05.2 Ship a recommended list
- **Milestone:** M2
- **Depends:** L05.1
- **Files:**
  - new `src-tauri/resources/recommended-models.json`
  - modify `src-tauri/tauri.conf.json`
  - modify `src-tauri/src/ai/local/manage.rs`
  - modify `src/components/ai/LocalModels.vue`
- **Steps:**
  1. Entries `{ "name", "role", "sizeBytes", "licence", "checkedOn" }`; only licences that allow commercial use; re-verified each release.
  2. `ai_recommended_models()` returns them. Nothing downloads without a click.
- **Tests:** `#[cfg(test)]` in `manage.rs`: the file parses, every role name is a `Role`, every `checkedOn` is an ISO date
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

### L05.3 Delete the old Ollama code
- **Milestone:** M2
- **Depends:** L05.2, L03.2, R04.7
- **Files:**
  - delete `src-tauri/src/ollama_models.rs`
  - delete `src/lib/ollamaModels.ts`
  - modify `src-tauri/src/lib.rs`
  - modify `src/components/SettingsPanel.vue`
  - modify `src/App.vue`
  - modify `src/lib/aiProviderPackages.ts`
  - modify `scripts/app-size.limit`
  - modify `tests/frontend-unit.test.ts`
- **Steps:**
  1. Remove the five `*_ollama_*` commands (`list_ollama_models`, `check_ollama_health`, `pull_ollama_model`, `delete_ollama_model`, `show_ollama_model_info`) and the fixed model card list; callers use the L02 and L05 commands.
  2. Remove tests of the deleted functions.
- **Tests:** `pnpm run gate`
- **Accept:** `rg "ollama_model|ollamaModels|OLLAMA_MODEL_CATALOG" src src-tauri/src` prints nothing
- **Done:** 2026-12-10

## L06 Embeddings

| Model | Document input | Query input | Stored dimensions |
| --- | --- | --- | --- |
| `embeddinggemma-2:*` | `title: {title} \| text: {chunk}` | `task: search result \| query: {q}` | 512 of 768 |
| `qwen3-embedding:*` | `{chunk}` | `Instruct: Given a writing task, retrieve passages that support it\nQuery:{q}` | 512 |
| `bge-m3` | `{chunk}` | `{q}` | 1024 (full; it has no truncation training) |

A model absent from the table gets raw text, full dimensions and a notice. `{title}` is the heading path, or `none`. Claim checking (G06) uses `task: fact checking | query: {claim}` with EmbeddingGemma 2. The default `embeddinggemma-2:270m` (Apache-2.0, 304 to 378 MB, 8k tokens, truncatable) is provisional: Q02 runs the retrieval suite over the three rows, and the winner on recall@8 becomes the default, ties to the smaller model.

### L06.1 Embed text with per-model templates
- **Milestone:** M5
- **Depends:** L08.2, L04.2
- **Files:**
  - new `src-tauri/src/ai/local/embed.rs`
  - modify `src-tauri/src/ai/local/mod.rs`
- **Steps:**
  1. Signatures:

```rust
pub enum EmbedInput<'a> { Document { title: &'a str, text: &'a str }, Query(&'a str), Claim(&'a str), Image(&'a [u8]) }
pub struct VectorKey { pub chunk_hash: String, pub model_digest: String, pub template_version: u32, pub dim: u32 }
pub fn render_input(model: &str, input: &EmbedInput) -> serde_json::Value;
pub fn stored_dim(model: &str, full: u32) -> u32;
pub async fn embed_all(runtime: &dyn LocalRuntime, model: &str, inputs: &[EmbedInput<'_>], token: &CancellationToken) -> Result<Vec<Vec<f32>>, IpcError>;
```

  2. `TEMPLATE_VERSION = 1`. Send `dimensions` only for rows that truncate. L2-normalise every result; a zero or non-finite vector is an error.
  3. Batch 32; on error halve the batch down to 1, then fail naming the input index. Send `truncate: false` so an oversize chunk is an error, not a silent cut.
  4. Re-embedding on a key change is G03's job: it builds the new set in the background and searches the old one until complete.
- **Tests:** `#[cfg(test)]` in `embed.rs`: each row's strings; normalisation; halving finds the bad input
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### L06.2 Search images by text
- **Milestone:** M5
- **Depends:** L06.1, G01, G03, F06.4
- **Files:**
  - new `src-tauri/src/ai/local/assets.rs`
  - modify `src-tauri/src/ai/local/mod.rs`
  - modify `src-tauri/src/lib.rs`
  - new `src/components/ai/FigureSearch.vue`
  - modify `src/composables/useAppCommands.ts`
  - new `e2e/ai-figure-search.spec.ts`
- **Steps:**
  1. With an `assetEmbedding` model, embed each workspace PNG, JPEG and WebP up to 20 MB as `{"image": "<base64>"}`, and captions as text, into the `asset_vectors` table that G01 creates, keyed by file hash and model digest; chunk cleanup never touches it.
  2. `ai_search_figures(workspace_root, query, limit) -> Vec<{ path, caption, score }>`; command `insert.figureSearch` inserts a relative image link.
  3. Flag pairs with cosine over 0.97 **[tunable]** as near-duplicates. Audio and video are out of scope.
- **Tests:** `#[cfg(test)]` in `assets.rs` with a fake runtime: unchanged file not re-embedded; duplicate pair flagged. `e2e/ai-figure-search.spec.ts`: result inserts a relative link
- **Accept:** `pnpm run gate` exits 0

## L07 Offline guarantee

A workspace setting `Local only` forces: no remote provider, no cloud model, no web fetch, no model pull. Rust enforces it.

### L07.1 Enforce Local only in Rust
- **Milestone:** M2
- **Depends:** R04.3, R04.7
- **Files:**
  - modify `src-tauri/src/ai/policy.rs`
  - modify `src-tauri/src/ai/gateway.rs`
  - modify `src-tauri/src/publish_send.rs`
  - modify `src/components/SettingsPanel.vue`
  - new `src-tauri/src/tests/ai_local_only_tests.rs`
  - modify `src-tauri/src/lib.rs`
- **Steps:**
  1. `pub fn require_network(workspace_root: Option<&str>, locality: &Locality) -> Result<(), IpcError>`: with `localOnly`, any `Remote` gives `ai.localOnly`, whatever `remoteAllowed` says. Every AI command that opens a connection calls it, and so does each later pull and fetch task.
  2. Settings gets the `Local only` switch (`ai_set_local_only`).
- **Tests:** `src-tauri/src/tests/ai_local_only_tests.rs`: remote provider, loopback cloud model and publishing each fail with zero connections; a local fake succeeds
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### L07.2 Run the inline demo with Local only
- **Milestone:** M3
- **Depends:** L07.1, I07
- **Files:**
  - new `e2e/ai-local-only.spec.ts`
- **Steps:**
  1. With `Local only` on and a mocked local provider, drive the I07 demo script. Record every webview request with `page.on("request")` and every `ai_generate` payload.
- **Tests:** `e2e/ai-local-only.spec.ts`: no request leaves loopback; every payload targets a loopback endpoint; no model with a remote host is selectable
- **Accept:** `pnpm run test:e2e` passes

## L08 Runtime contract and detection

Detection is by fingerprint, never by port: oMLX and Unsloth can both use 8000.

| Runtime | Fingerprint (first match wins) |
| --- | --- |
| Ollama | `GET /api/version` returns `version` |
| Strata | `GET /health` has `"service": "strata"` |
| Unsloth Studio | `GET /api/health` has `"service": "Unsloth UI Backend"` |
| oMLX | `GET /v1/models` entries have `owned_by: "omlx"` |
| llama.cpp | `owned_by: "llamacpp"` |
| vLLM | `owned_by: "vllm"` |
| LM Studio, others | `Generic` (the user may relabel) |

A fingerprint identifies, it does not authenticate: another local process can imitate it. So a key is sent only to a runtime the user has enabled, at the exact base URL it was entered for. Detection requests carry no key.

### L08.1 Define LocalRuntime and wrap Ollama
- **Milestone:** M2
- **Depends:** L02.2, L04.1, R02.4
- **Files:**
  - new `src-tauri/src/ai/local/runtime.rs`
  - new `src-tauri/src/ai/local/ollama_runtime.rs`
  - modify `src-tauri/src/ai/local/mod.rs`
  - modify `src-tauri/Cargo.toml`
  - modify `docs/dependency-admission.md`
- **Steps:**
  1. `ProviderAdapter` is the R02.1 trait, unchanged.

```rust
pub struct Runtime { pub id: String, pub kind: RuntimeKind, pub base: reqwest::Url, pub version: Option<String>, pub features: Features }
pub struct Features { pub chat: bool, pub completion: bool, pub embed: bool, pub rerank: bool, pub image_gen: bool, pub vision: bool, pub json_schema: bool, pub load_control: bool }
#[async_trait::async_trait]
pub trait LocalRuntime: Send + Sync {
    fn info(&self) -> &Runtime;
    async fn models(&self) -> Result<Vec<LocalModel>, IpcError>;
    async fn probe(&self, model: &str, role: Role) -> Health;
    fn adapter(&self, role: Role) -> Box<dyn ProviderAdapter>;
    async fn embed(&self, model: &str, inputs: &[serde_json::Value], dimensions: Option<u32>) -> Result<Vec<Vec<f32>>, IpcError>;
    async fn rerank(&self, model: &str, query: &str, documents: &[String]) -> Result<Vec<f32>, IpcError>;
    async fn unload(&self, model: &str) -> Result<(), IpcError>;
}
```

  2. A method for an absent feature returns `ai.unsupported`.
  3. `OllamaRuntime` delegates to the L02 and L04 functions; embeddings use `POST /api/embed`.
- **Tests:** `#[cfg(test)]` in `ollama_runtime.rs`: models and embed against a fake; rerank is `ai.unsupported`
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### L08.2 Detect runtimes
- **Milestone:** M2
- **Depends:** L08.1, L12.1
- **Files:**
  - new `src-tauri/src/ai/local/detect.rs`
  - modify `src-tauri/src/ai/local/mod.rs`
  - modify `src-tauri/src/lib.rs`
  - modify `src/components/ai/LocalModels.vue`
  - modify `src/composables/useLocalModels.ts`
- **Steps:**
  1. `ai_detect_runtimes(user_urls: Vec<String>) -> Vec<RuntimeInfo>`: probe `127.0.0.1` on 11434, 8000, 8080, 8888, 1234, and each user URL, in parallel, 500 ms per request, in the table's order.
  2. Runs when the models panel opens and on `Rescan`; never on a timer, never beyond loopback unless the user added the URL (which then follows R04 egress rules).
  3. Each runtime has an `Enable` switch; only enabled ones receive keys or requests beyond detection.
- **Tests:** `#[cfg(test)]` in `detect.rs`: each fingerprint fixture is classified; no `Authorization` header is sent
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

## L09 Adapters

All use the OpenAI chat completions adapter (R02.1) plus these deltas. Send `temperature: 0.2` for edits.

| Runtime | Models and capabilities | Embeddings | Extra | Never send or call |
| --- | --- | --- | --- | --- |
| oMLX (verified, 0.7.0) | `GET /v1/models/status`: `model_type` (`llm`, `vlm`, `audio_*`), `loaded`, `estimated_size`, `max_context_window` | `/v1/embeddings` with `dimensions` | `/v1/rerank`; `load` and `unload` per model | `/v1/web/*`, `/v1/mcp/*` |
| Unsloth Studio (docs and installed source) | `GET /v1/models` with `loaded`; key `sk-unsloth-…` required | `/v1/embeddings` | `/v1/images/generations` | `provider_id`, `provider_type` (they route to external services), `enable_tools` |
| Strata (source) | `GET /v1/models`; one model, the request's name is ignored | none | `response_format` JSON schema | `strata_mcp` |
| llama.cpp | `/props`, `/v1/models` | `/v1/embeddings` when started for it | `/reranking`, `/infill` | server tools |
| vLLM, LM Studio, Generic | `/v1/models` | `/v1/embeddings` if the probe succeeds | none assumed | any non-standard field |

Capability comes from this table and the probe, never from a model's name. Unsupported roles are greyed out with the reason. Context length unknown: assume 8192 until the user sets it. Auth failures are `ai.auth` with a link to where that runtime creates keys.

### L09.1 Add the OpenAI-style runtime
- **Milestone:** M2
- **Depends:** L08.2, L10.1
- **Files:**
  - new `src-tauri/src/ai/local/openai_runtime.rs`
  - modify `src-tauri/src/ai/local/mod.rs`
  - modify `src-tauri/src/ai/gateway.rs`
- **Steps:**
  1. `OpenAiRuntime` implements `LocalRuntime` for llama.cpp, vLLM, LM Studio and Generic per the table.
  2. `json_schema` support is probed once per model with a two-field schema; without it, validate client-side as in L04.2.
  3. The gateway takes the runtime kind for an `OpenAiCompatible` endpoint from the detected runtimes (default `Generic`) and passes it to `classify_locality`.
- **Tests:** `#[cfg(test)]` in `openai_runtime.rs` against fixtures: list, stream, error, 401; no non-standard field in the body
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### L09.2 Add the oMLX runtime
- **Milestone:** M2
- **Depends:** L09.1
- **Files:**
  - new `src-tauri/src/ai/local/omlx_runtime.rs`
  - modify `src-tauri/src/ai/local/mod.rs`
- **Steps:**
  1. Implement the oMLX row; set `ModelFacts.distributed` when the status has `distributed: true` or a `cluster`.
- **Tests:** `#[cfg(test)]` in `omlx_runtime.rs`: status mapping; rerank order; distributed model is remote; forbidden paths never requested
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### L09.3 Add the Unsloth and Strata runtimes
- **Milestone:** M2
- **Depends:** L09.1
- **Files:**
  - new `src-tauri/src/ai/local/unsloth_runtime.rs`
  - new `src-tauri/src/ai/local/strata_runtime.rs`
  - modify `src-tauri/src/ai/local/mod.rs`
- **Steps:**
  1. Implement both rows. Strata adds `response_format` when a schema is set and offers no embeddings.
- **Tests:** `#[cfg(test)]` in each file: the recorded body contains none of the forbidden fields; 401 is `ai.auth`
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

## L10 Locality for every runtime

| Case | Classified |
| --- | --- |
| non-loopback URL | remote |
| Ollama model with `remote_host` or `remote_model` | remote |
| oMLX model with `distributed: true` or a `cluster` | remote |
| Ollama, oMLX, llama.cpp, vLLM, Strata, Unsloth otherwise | local |
| Generic or LM Studio | remote until the user ticks `This server keeps data on this device`, stored per URL |

A generic loopback endpoint can be a proxy to a cloud service, so its address proves nothing.

### L10.1 Complete the classification table
- **Milestone:** M2
- **Depends:** L01.1
- **Files:**
  - modify `src-tauri/src/ai/local/locality.rs`
- **Steps:**
  1. Replace the L01.1 fallback with the table. `user_trusts_url` affects only `Generic` and `LmStudio`, and never a non-loopback URL.
- **Tests:** `#[cfg(test)]` in `locality.rs`: one case per row; trust does not make a LAN URL local
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### L10.2 Add the trust tick
- **Milestone:** M2
- **Depends:** L10.1, R04.2, L08.2
- **Files:**
  - modify `src/components/ai/LocalModels.vue`
  - modify `src/composables/useLocalModels.ts`
  - modify `e2e/ai-local-models.spec.ts`
- **Steps:**
  1. Generic and LM Studio runtimes show the checkbox, calling `ai_set_url_trust` (which confirms natively). The gateway reads `trustedLocalUrls` for the exact base URL.
- **Tests:** `e2e/ai-local-models.spec.ts`: unticked shows remote; ticked shows local; absent for Ollama
- **Accept:** `pnpm run test:e2e` passes
- **Done:** 2026-12-10

## L11 Image generation providers

| Provider | Request | Cancel |
| --- | --- | --- |
| stable-diffusion.cpp `sd-server` | `POST /sdcpp/v1/img_gen`, poll `GET /sdcpp/v1/jobs/{id}` | `POST /sdcpp/v1/jobs/{id}/cancel` |
| Unsloth Studio | `POST /v1/images/generations`, `response_format: "b64_json"` | drop the connection |
| Remote OpenAI-compatible | same shape, remote consent applies | drop the connection |

Ollama is not an image provider: its experimental image generation is reported removed, and the 0.40.18 API types have no image output field. Re-check each release.

### L11.1 Validate and write generated images
- **Milestone:** M7
- **Depends:** R01.3
- **Files:**
  - new `src-tauri/src/ai/image_output.rs`
  - modify `src-tauri/src/ai/mod.rs`
  - modify `src-tauri/Cargo.toml`
  - modify `docs/dependency-admission.md`
- **Steps:**
  1. `pub fn sanitize_image(bytes: &[u8]) -> Result<Vec<u8>, IpcError>`: accept PNG, JPEG or WebP by magic bytes, at most 20 MB and 4096 px per side (check dimensions before full decode); re-encode as PNG, which drops metadata. Failures are `ai.badResponse`.
  2. Add `image` with the `png`, `jpeg`, `webp` features only, unless an earlier task already did.
- **Tests:** `#[cfg(test)]` in `image_output.rs`: SVG and GIF refused; oversize dimensions refused; EXIF absent from output
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### L11.2 Generate images
- **Milestone:** M7
- **Depends:** L11.1, L08.2, L07.1
- **Files:**
  - new `src-tauri/src/ai/image_gen.rs`
  - modify `src-tauri/src/ai/mod.rs`
  - modify `src-tauri/src/lib.rs`
  - new `src/lib/ipc/imageGen.ts`
  - new `tests/fixtures/ipc/image-gen.json`
  - new `tests/ipc-image-gen.test.ts`
- **Steps:**
  1. `ai_generate_image(request: ImageRequest, on_event: Channel<ImageEvent>) -> Result<Vec<String>, IpcError>` with `ImageRequest { run_id, runtime_url, workspace_root, prompt, width, height, seed: Option<u64>, count: u8 (1..=4), out_dir }`. It returns workspace-relative paths of files Rust wrote; the webview never receives a URL to fetch. `ImageEvent { index, progress: f32 }`.
  2. `out_dir` goes through `resolve_within_workspace`. Poll `sd-server` jobs every 500 ms; `ai_cancel` calls its cancel endpoint.
  3. Apply `classify_locality` and `require_network` first.
- **Tests:** `tests/ipc-image-gen.test.ts`: fixture matches. `#[cfg(test)]` in `image_gen.rs` against fakes: both request shapes; cancel hits the endpoint; path escape refused
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

## L12 Testing without the runtimes

CI has none of these installed. Each adapter is tested against a fake HTTP server replaying fixtures in `tests/fixtures/runtimes/<kind>/<version>/`.

### L12.1 Add the fake runtime server
- **Milestone:** M2
- **Depends:** R01.3
- **Files:**
  - new `src-tauri/src/tests/fake_runtime.rs`
  - modify `src-tauri/src/lib.rs`
  - new `tests/fixtures/runtimes/README.md`
- **Steps:**
  1. `pub fn serve(fixture_dir: &str) -> FakeRuntime { base: String, requests: Arc<Mutex<Vec<Recorded>>> }` on `tiny_http`, test builds only.
  2. A fixture directory holds `routes.json`: `[{ "method", "path", "status", "bodyFile", "chunked" }]`. Each kind provides fingerprint, model list, stream, error and 401.
  3. Hand-write minimal first fixtures from the L09 table and mark the version directory `handwritten`.
- **Tests:** `#[cfg(test)]` in `fake_runtime.rs`: serves a route; records headers and body
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### L12.2 Record fixtures from real servers
- **Milestone:** M2
- **Depends:** L12.1
- **Files:**
  - new `scripts/record-runtime-fixtures.mjs`
- **Steps:**
  1. `node scripts/record-runtime-fixtures.mjs <kind> <baseUrl>`; the key is read from `RUNTIME_KEY`.
  2. Before writing, strip `Authorization`, any occurrence of the key, absolute file paths, and model list entries beyond two.
- **Tests:** the script's `--self-test` flag runs the redaction over an inline sample and exits 1 if a key or path survives
- **Accept:** `node scripts/record-runtime-fixtures.mjs --self-test` exits 0

### L12.3 Document local setup
- **Milestone:** M2
- **Depends:** L09, L05.3
- **Files:**
  - new `docs/local-ai.md`
- **Steps:**
  1. Setup per runtime and operating system, stating that none is required. How locality is decided and what `Local only` blocks.
  2. A release checklist: live smoke test per runtime the maintainer has; an untested one is labelled `community tested` here and in the panel.
  3. No machine-specific paths.
- **Tests:** none (documentation only); the reviewer follows every link and command
- **Accept:** every runtime in the L08 table has a section
- **Done:** 2026-12-10

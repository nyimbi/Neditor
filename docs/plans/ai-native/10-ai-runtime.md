# R: AI runtime (M2)

All provider traffic runs in Rust under `src-tauri/src/ai/`. New crates: `reqwest` 0.13 (`rustls`, `stream`, `json`), `tokio` (`macros`, `time`, `sync`), `tokio-util`, `futures-util`, `keyring` 4. Each gets a row in `docs/dependency-admission.md` in the task that adds it. Locality classification (L01, L10) is built before consent enforcement (R04.3).

## R01 Types, streaming, cancellation

### R01.1 Define the request, event and HTTP types
- **Milestone:** M2
- **Depends:** F02.4
- **Files:**
  - new `src-tauri/src/ai/mod.rs`
  - new `src-tauri/src/ai/types.rs`
  - new `src-tauri/src/ai/http.rs`
  - modify `src-tauri/src/lib.rs`
  - modify `src-tauri/Cargo.toml`
  - modify `docs/dependency-admission.md`
  - new `src/lib/ipc/ai.ts`
  - new `tests/fixtures/ipc/ai.json`
  - new `tests/ipc-ai.test.ts`
- **Steps:**
  1. `types.rs`. Requests derive `Deserialize` with `rename_all = "camelCase", deny_unknown_fields`:

```rust
pub enum ProviderKind { Anthropic, OpenAi, OpenAiCompatible, Gemini, Ollama }
pub enum Effort { Low, Medium, High }
pub struct GenerateRequest {
    pub run_id: String,
    pub provider: ProviderKind,
    pub endpoint: Option<String>,        // base URL override
    pub workspace_root: Option<String>,  // selects the egress policy
    pub model: String,
    pub system: String,                  // stable across runs, so cacheable
    pub user: Vec<UserBlock>,
    pub history: Vec<Turn>,              // empty except in agent runs (I09)
    pub max_output_tokens: u32,
    pub context_tokens: Option<u32>,     // local runtimes only
    pub effort: Effort,
    pub temperature: Option<f32>,        // sent only to Ollama and OpenAI-compatible
    pub raw: bool,                       // Ollama /api/generate without a chat template
    pub json_schema: Option<serde_json::Value>,
    pub tools: Vec<ToolSpec>,
    pub timeout_idle_secs: u32,          // from aiTimeoutSeconds, clamped 10..=600
}
#[serde(tag = "type", rename_all = "camelCase")]
pub enum UserBlock { Text { text: String }, Source { id: String, title: String, text: String }, Image { media_type: String, data_base64: String } }
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Turn { Assistant { text: String, tool_calls: Vec<ToolCallRecord> }, ToolResult { id: String, content: String, is_error: bool } }
pub struct ToolSpec { pub name: String, pub description: String, pub input_schema: serde_json::Value }
pub struct ToolCallRecord { pub id: String, pub name: String, pub input: serde_json::Value }
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum StreamEvent {
    Started { model: String },
    Text { delta: String },
    Citation { source_id: String, cited_text: String },
    ToolCall { id: String, name: String, input: serde_json::Value },
    Usage { input_tokens: u64, output_tokens: u64, cache_read_tokens: u64 },
    Done { stop: StopKind },
}
#[serde(rename_all = "camelCase")]
pub enum StopKind { End, MaxTokens, Refusal, ToolUse }
pub struct ApiKey(String);               // Debug prints ***; no Serialize
```

  Field-carrying enum variants also use `rename_all_fields = "camelCase"`. Unit enums use camelCase wire names, with `openai` and `openaiCompatible` set by `rename`.
  2. `http.rs`: `pub fn client() -> reqwest::Client` with `redirect::Policy::none()`, connect timeout 10 s, no total timeout, one instance in a `OnceLock`.
  3. `pub fn estimate_tokens(text: &str) -> u32` is `ceil(utf8 bytes / 3)`, the same rule as I02.
  4. `src/lib/ipc/ai.ts` holds the TypeScript twins. The fixture holds one request using every `UserBlock` and `Turn` variant, and one of each `StreamEvent`.
- **Tests:** `tests/ipc-ai.test.ts`: fixture satisfies the TypeScript types and event discriminants. `#[cfg(test)]` in `types.rs`: fixture round-trips; unknown request field is rejected; `ApiKey` debug is `***`
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

### R01.2 Decode SSE and NDJSON
- **Milestone:** M2
- **Depends:** R01.1
- **Files:**
  - new `src-tauri/src/ai/sse.rs`
  - modify `src-tauri/src/ai/mod.rs`
- **Steps:**
  1. `pub struct Frame { pub event: Option<String>, pub data: String }`; `pub enum Framing { Sse, Ndjson }`; `pub struct Decoder`, with `new(Framing)`, `push(&mut self, bytes: &[u8]) -> Result<Vec<Frame>, IpcError>` and `end(&mut self) -> Result<Vec<Frame>, IpcError>`.
  2. SSE: buffer bytes until a blank line (`\n\n` or `\r\n\r\n`); join several `data:` lines with `\n`; strip one leading space; ignore comment lines. NDJSON: split on `\n`, skip empty lines.
  3. Decode UTF-8 only on a complete frame, so a character split across chunks survives. Invalid UTF-8, or a buffer over 4 MiB, is `ai.badResponse`.
- **Tests:** `#[cfg(test)]` in `sse.rs`: fed one byte at a time with CJK and emoji; CRLF; multi-line data; comment; oversize buffer
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### R01.3 Run and cancel streams
- **Milestone:** M2
- **Depends:** R01.2, R02.1
- **Files:**
  - new `src-tauri/src/ai/gateway.rs`
  - modify `src-tauri/src/ai/mod.rs`
  - modify `src-tauri/src/lib.rs`
  - new `src/composables/useAiStream.ts`
  - new `src-tauri/src/tests/ai_gateway_tests.rs`
- **Steps:**
  1. Commands:

```rust
#[tauri::command]
async fn ai_generate(request: GenerateRequest, on_event: Channel<StreamEvent>, state: State<'_, AiState>) -> Result<(), IpcError>;
#[tauri::command]
fn ai_cancel(run_id: String, state: State<'_, AiState>);
```

  2. `AiState { runs: Mutex<HashMap<String, CancellationToken>> }`. A duplicate `run_id` is `ai.request`. A drop guard removes the entry on every exit path.
  3. The core is `pub async fn run(request, key, sink: impl FnMut(StreamEvent), token)` so tests need no Tauri. Loop: `tokio::select!` over the token, an idle timer of `timeout_idle_secs` reset on each chunk, and the next chunk. Cancel drops the response, closing the connection, and returns `ai.cancelled`. Idle expiry returns `ai.timeout`, retriable.
  4. Egress is closed until R04.3: allow only `Ollama` and `OpenAiCompatible` with a loopback host (`127.0.0.0/8`, `::1`, `localhost`), else `ai.remoteBlocked` before any connection.
  5. `useAiStream.ts`: `export function aiStream(request: GenerateRequest, onEvent: (e: StreamEvent) => void): { done: Promise<void>; cancel(): Promise<void> }` using `Channel` from `@tauri-apps/api/core`; rejects with `toIpcError`.
- **Tests:** `src-tauri/src/tests/ai_gateway_tests.rs` against a `tiny_http` server: full stream; cancel mid-stall; idle timeout; no map entry remains; remote host blocked with zero requests received
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

## R02 Provider adapters

One trait for every provider and every local runtime (L08). Until V02.5, every adapter rejects `UserBlock::Image` with `ai.request`. Record one real response per provider as a fixture under `tests/fixtures/providers/`, with keys removed. **An unrecognised response shape is `ai.badResponse`. It is never returned as text.**

### R02.1 Define ProviderAdapter and the OpenAI-compatible adapter
- **Milestone:** M2
- **Depends:** R01.2
- **Files:**
  - new `src-tauri/src/ai/providers/mod.rs`
  - new `src-tauri/src/ai/providers/openai_compat.rs`
  - modify `src-tauri/src/ai/mod.rs`
  - new `tests/fixtures/providers/openai_compat.sse`
- **Steps:**
  1. In `providers/mod.rs`:

```rust
pub trait ProviderAdapter: Send {
    fn framing(&self) -> Framing;
    fn build(&self, client: &reqwest::Client, base: &reqwest::Url, request: &GenerateRequest, key: Option<&ApiKey>)
        -> Result<reqwest::RequestBuilder, IpcError>;
    fn parse(&mut self, frame: &Frame) -> Result<Vec<StreamEvent>, IpcError>;
    fn finish(&mut self) -> Result<Vec<StreamEvent>, IpcError>; // body ended; ai.badResponse if no Done was produced
}
pub fn adapter_for(kind: ProviderKind) -> Result<Box<dyn ProviderAdapter>, IpcError>;
pub fn default_base(kind: ProviderKind) -> Option<&'static str>;
```

  2. OpenAI-compatible: `POST {base}/v1/chat/completions` for LM Studio, vLLM, LiteLLM, llama.cpp. Body: `model`, `messages` (system, user, history), `max_tokens`, `stream: true`, `stream_options.include_usage: true`, `temperature` when set, `tools` when non-empty. Sources become text blocks headed `[source <id>] <title>`; images become `image_url` data URLs placed before the text.
  3. Parse `choices[0].delta.content` and `delta.tool_calls` (accumulate arguments until the finish), `finish_reason` (`stop`, `length`, `tool_calls`, `content_filter` map to `End`, `MaxTokens`, `ToolUse`, `Refusal`), `usage`, and the terminal `data: [DONE]`.
  4. No JSON schema in the base adapter; the caller validates the text.
- **Tests:** `#[cfg(test)]` in `openai_compat.rs`: replay fixture; request body equality; unknown shape is `ai.badResponse`; truncated stream fails in `finish`
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### R02.2 Add the Anthropic adapter
- **Milestone:** M2
- **Depends:** R02.1
- **Files:**
  - new `src-tauri/src/ai/providers/anthropic.rs`
  - modify `src-tauri/src/ai/providers/mod.rs`
  - new `tests/fixtures/providers/anthropic.sse`
- **Steps:**
  1. `POST {base}/v1/messages`, base `https://api.anthropic.com`. Headers: `Authorization: Bearer <key>`, `anthropic-version: 2026-10-21`, `content-type: application/json`.
  2. Body:

```json
{
  "model": "claude-sonnet-5-5",
  "max_tokens": 4096,
  "stream": true,
  "system": [{"type": "text", "text": "...", "cache_control": {"type": "ephemeral"}}],
  "output_config": {"effort": "low"},
  "messages": [{"role": "user", "content": [
    {"type": "search_result", "source": "ne:<sourceId>", "title": "...",
     "content": [{"type": "text", "text": "..."}], "citations": {"enabled": true}},
    {"type": "text", "text": "..."}
  ]}]
}
```

  3. Never send `temperature`, `top_p` or `top_k` (400 on this version). `output_config.format` (`{"type":"json_schema","schema":...}`) cannot be combined with citations (400): when `json_schema` is set, send sources as text blocks.
  4. Parse `content_block_delta` (`text_delta`; `citations_delta` with `search_result_location.source`, stripping `ne:`; `input_json_delta` for tool use), ignore thinking deltas, read `stop_reason` from `message_delta`. `refusal` is `Done { stop: Refusal }`; the caller discards partial text. An `error` event ends the run.
- **Tests:** `#[cfg(test)]` in `anthropic.rs`: replay with citations; schema request carries no citations; body has no sampling keys; refusal
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### R02.3 Add the OpenAI Responses and Gemini adapters
- **Milestone:** M2
- **Depends:** R02.1
- **Files:**
  - new `src-tauri/src/ai/providers/openai.rs`
  - new `src-tauri/src/ai/providers/gemini.rs`
  - modify `src-tauri/src/ai/providers/mod.rs`
  - new `tests/fixtures/providers/openai.sse`
  - new `tests/fixtures/providers/gemini.sse`
- **Steps:**
  1. OpenAI: `POST {base}/v1/responses` with `{model, instructions: system, input, max_output_tokens, stream: true, store: false}`; schema in `text.format`; effort in `reasoning.effort` only when the model list marks the model as reasoning, otherwise omitted. Parse `response.output_text.delta`, `response.completed`; `response.incomplete` maps to `MaxTokens`.
  2. Gemini: `POST {base}/v1beta/models/{model}:streamGenerateContent?alt=sse`, header `x-goog-api-key`; `systemInstruction`, `contents`, `generationConfig.maxOutputTokens`, `generationConfig.responseMimeType` and `responseSchema` when a schema is set. Parse `candidates[0].content.parts[].text` and `finishReason`.
- **Tests:** `#[cfg(test)]` in each file: replay fixture; request body equality; unknown shape is `ai.badResponse`
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### R02.4 Add the Ollama adapter
- **Milestone:** M2
- **Depends:** R02.1
- **Files:**
  - new `src-tauri/src/ai/providers/ollama.rs`
  - modify `src-tauri/src/ai/providers/mod.rs`
  - new `tests/fixtures/providers/ollama.ndjson`
- **Steps:**
  1. `POST {base}/api/chat`, base `http://127.0.0.1:11434`, NDJSON. With `raw: true`, `POST /api/generate` with `raw: true`, `prompt` and `images` instead.
  2. `pub fn num_ctx_bucket(needed: u32, context_length: Option<u32>) -> u32`: the smallest of 4096, 8192, 16384, 32768, 65536, 131072 that holds `needed`, capped by `context_length`. Send `options.num_ctx` = `context_tokens` when set, else the bucket for estimated input plus `max_output_tokens`. Also `options.num_predict`.
  3. A schema goes in `format`. `done_reason: "length"` maps to `MaxTokens`. Discard `message.thinking`. Strip `<think>...</think>` from content with a stateful filter that works across chunk boundaries.
- **Tests:** `#[cfg(test)]` in `ollama.rs`: replay fixture; think tag split across three frames; bucket edges
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### R02.5 List models and drop hardcoded ids
- **Milestone:** M2
- **Depends:** R02.2, R02.3, R04.3
- **Files:**
  - modify `src-tauri/src/ai/gateway.rs`
  - modify `src/lib/aiProviderPackages.ts`
  - modify `src/lib/workspacePersistence.ts`
  - modify `src/components/SettingsPanel.vue`
  - new `tests/ai-model-defaults.test.ts`
- **Steps:**
  1. `ai_list_models(provider: ProviderKind, endpoint: Option<String>, workspace_root: Option<String>) -> Result<Vec<String>, IpcError>`, under the same egress check as a run. Endpoints: Anthropic and OpenAI `/v1/models`, Gemini `/v1beta/models`, Ollama `/api/tags`.
  2. Never hardcode OpenAI or Gemini ids. Remove the `gpt-4.1`, `claude-sonnet` and `gemini-pro` defaults from `aiProviderProfiles`. Anthropic defaults to `claude-sonnet-5-5`; its fast tier is `claude-haiku-5-5`.
  3. `normalizeAiProviderDefaults` maps a saved value equal to a removed default to `""`, shown as `Choose a model`.
- **Tests:** `tests/ai-model-defaults.test.ts`: each removed id migrates to empty; a user's own id is kept
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

## R03 Errors and retry

| Condition | code | retriable | UI action |
| --- | --- | --- | --- |
| 401, 403 | `ai.auth` | no | open Settings |
| 404 model | `ai.model` | no | pick model |
| 400 | `ai.request` | no | show provider message |
| 429 | `ai.rate` | yes | honour `retry-after` |
| 5xx, 529 | `ai.overloaded` | yes | retry |
| connect failure | `ai.network` | yes | retry or local handoff |
| idle timeout | `ai.timeout` | yes | retry |
| context too long | `ai.tooLong` | no | rebuild with half the budget once |
| refusal | `ai.refusal` | no | show, keep prompt |
| user cancel | `ai.cancelled` | no | none |
| unknown shape | `ai.badResponse` | no | show message |

### R03.1 Classify errors
- **Milestone:** M2
- **Depends:** R01.3
- **Files:**
  - new `src-tauri/src/ai/errors.rs`
  - modify `src-tauri/src/ai/gateway.rs`
  - modify `src-tauri/src/ai/mod.rs`
- **Steps:**
  1. `pub fn classify(status: u16, body: &str) -> IpcError` per the table. `ai.tooLong` when status is 400 or 413 and the body matches, case-insensitively, one of `context_length_exceeded`, `prompt is too long`, `maximum context length`, `context window`.
  2. The message is the provider's error string, cut to 500 characters, with any substring equal to the key replaced by `***`.
- **Tests:** `#[cfg(test)]` in `errors.rs`: one case per table row; key echoed by a server is masked
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### R03.2 Retry only before output starts
- **Milestone:** M2
- **Depends:** R03.1
- **Files:**
  - modify `src-tauri/src/ai/gateway.rs`
  - modify `src-tauri/src/tests/ai_gateway_tests.rs`
- **Steps:**
  1. Retry retriable errors at most 2 times and only while no `Text` or `ToolCall` event has been sent. Delay `min(8 s, 1 s * 2^n)` plus up to 250 ms jitter, or `retry-after` when larger (capped at 60 s). Cancel interrupts the delay.
  2. After output has arrived, return the error. The UI offers `Continue` (a new user turn quoting the partial output) or `Retry`; prompt and context are kept on every failure (spec 5.5).
- **Tests:** `ai_gateway_tests.rs`: 529 then success; 3 failures give up; no retry after first text; cancel during backoff
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

## R04 Keys, consent, egress

### R04.1 Store keys per host
- **Milestone:** M2
- **Depends:** R01.3
- **Files:**
  - new `src-tauri/src/ai/keys.rs`
  - modify `src-tauri/src/ai/gateway.rs`
  - modify `src-tauri/src/ai/mod.rs`
  - modify `src-tauri/src/lib.rs`
  - modify `src-tauri/Cargo.toml`
  - modify `docs/dependency-admission.md`
- **Steps:**
  1. Commands: `ai_set_key(provider, endpoint: Option<String>, key: String, remember: bool)`, `ai_delete_key(provider, endpoint)`, `ai_has_key(provider, endpoint) -> bool`. No command returns a key.
  2. Default is session only, held in `AiState`. `remember` writes to `keyring`, service `neditor.ai`, account `<provider>:<host[:port]>`.
  3. The gateway looks the key up by that account from the resolved base URL, so a key reaches only the host it was saved for; a changed endpoint needs re-entry.
  4. A keyring failure keeps the key for the session and returns `ai.keyring` with the platform message. Never log headers or bodies.
- **Tests:** `#[cfg(test)]` in `keys.rs` with the keyring mock store: account format; key for host A is absent for host B and for another port
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### R04.2 Add the egress policy and AiSettings
- **Milestone:** M2
- **Depends:** R04.1
- **Files:**
  - new `src-tauri/src/ai/policy.rs`
  - modify `src-tauri/src/ai/mod.rs`
  - modify `src-tauri/src/lib.rs`
  - new `src/lib/ai/settings.ts`
  - modify `src/lib/workspacePersistence.ts`
  - modify `src/stores/documents.ts`
  - new `tests/ai-settings.test.ts`
- **Steps:**
  1. Rust owns consent, in app data `ai/policy.json`: `{ "workspaces": { "<canonical root, or empty>": { "remoteAllowed": false, "localOnly": false } }, "trustedLocalUrls": [] }`, written atomically; unreadable or invalid means all false.
  2. Commands: `ai_get_policy(workspace_root)`, `ai_request_remote_consent(workspace_root, host) -> bool` (shows a native dialog from Rust with `tauri-plugin-dialog` naming the host and that the instruction, selected text and listed context are sent; only its confirm button sets `remoteAllowed`), `ai_revoke_remote(workspace_root)`, `ai_set_local_only(workspace_root, value)`, `ai_set_url_trust(url, trusted)` (setting `true` also asks through a native dialog).
  3. `settings.ts`:

```ts
export interface AiSettings {
  inline: boolean; remoteAllowed: boolean; grounding: "free" | "prefer" | "strict";
  ghostText: boolean; agentRuns: boolean; keepRunHistory: boolean;
}
export const defaultAiSettings: AiSettings; // false, false, "free", false, false, true
export function normalizeAiSettings(value: unknown): AiSettings;
```

  4. Persist under `PersistedWorkspace.ai`. `remoteAllowed` there is a display copy refreshed from `ai_get_policy` on workspace open; Rust never reads it.
- **Tests:** `tests/ai-settings.test.ts`: defaults; invalid values fall back; unknown keys dropped. `#[cfg(test)]` in `policy.rs`: corrupt file denies
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

### R04.3 Enforce locality and consent in the gateway
- **Milestone:** M2
- **Depends:** R04.2, L01.2, L10.1
- **Files:**
  - modify `src-tauri/src/ai/gateway.rs`
  - modify `src-tauri/src/tests/ai_gateway_tests.rs`
- **Steps:**
  1. Replace the R01.3 rule. Before every request: `Anthropic`, `OpenAi` and `Gemini` are remote; `Ollama` and `OpenAiCompatible` go through `classify_locality` (L01, L10), with Ollama model facts from L01.2.
  2. Remote without `remoteAllowed` is `ai.remoteBlocked`, returned before a socket to the target is opened (the loopback `/api/show` call is the one exception).
  3. Non-loopback endpoints must be `https`; validate with `net_guard::validate_http_url`, then check the scheme.
- **Tests:** `ai_gateway_tests.rs`: blocked remote run makes zero connections; `http` LAN host rejected; a localhost test provider receives only its own host's key
- **Accept:** `cargo test --manifest-path src-tauri/Cargo.toml --locked` passes
- **Done:** 2026-12-10

### R04.4 Move Agent Workspace to the gateway
- **Milestone:** M2
- **Depends:** R04.3, R03.2, R02.4
- **Files:**
  - new `src/composables/useAiProvider.ts`
  - modify `src/App.vue`
  - modify `src/panels/AgentWorkspace.vue`
  - modify `scripts/app-size.limit`
  - new `e2e/ai-provider.spec.ts`
- **Steps:**
  1. `generateText(input: { system: string; prompt: string; maxOutputTokens: number }, onDelta?): Promise<{ text: string; stop: StopKind }>` builds a `GenerateRequest` from `aiProviderDefaults` and calls `aiStream`. On `ai.remoteBlocked` it calls `ai_request_remote_consent` once and retries once on approval.
  2. `runAgentProviderRequest` and the inline variations call (which uses `executeStreamingOllamaPrompt`) use it. The session key field calls `ai_set_key` and is then cleared.
  3. `refusal` shows the refusal and discards partial text.
- **Tests:** `e2e/ai-provider.spec.ts`: mocked stream renders; blocked remote shows consent once
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

### R04.5 Move deep research and Docs Live to the gateway
- **Milestone:** M2
- **Depends:** R04.4
- **Files:**
  - modify `src/App.vue`
  - modify `scripts/app-size.limit`
  - modify `e2e/ai-provider.spec.ts`
- **Steps:**
  1. Replace each `executeDirectAiProviderPrompt` call in `runDeepResearchDocumentCreation`, and any Docs Live provider call, with `generateText`.
  2. Cancel stops the whole sequence.
- **Tests:** `e2e/ai-provider.spec.ts`: the sequence runs on mocked responses; cancel stops later calls
- **Accept:** `rg "executeDirectAiProviderPrompt" src/App.vue` prints nothing
- **Done:** 2026-12-10

### R04.6 Delete the webview provider path
- **Milestone:** M2
- **Depends:** R04.5
- **Files:**
  - modify `src/lib/aiProviderPackages.ts`
  - delete `src/lib/providerRuntime.ts`
  - modify `src/App.vue`
  - modify `scripts/app-size.limit`
  - modify `tests/frontend-unit.test.ts`
- **Steps:**
  1. Remove `executeAiProviderRequestPackage`, `executeDirectAiProviderPrompt`, `executeOllamaWithStreaming`, `extractProviderMarkdown`, their private helpers and `providerRuntime.ts`. Keep the request package builder only for the copy and handoff UI.
  2. Remove the tests of deleted functions; their behaviour is covered in Rust.
- **Tests:** `pnpm run test:unit`
- **Accept:** `rg "providerFetch|executeDirectAiProviderPrompt" src` prints nothing
- **Done:** 2026-12-10

### R04.7 Move publishing to Rust and narrow the CSP
- **Milestone:** M2
- **Depends:** R04.6
- **Files:**
  - new `src-tauri/src/publish_send.rs`
  - modify `src-tauri/src/lib.rs`
  - modify `src/App.vue`
  - modify `scripts/app-size.limit`
  - modify `src-tauri/tauri.conf.json`
- **Steps:**
  1. `publish_send(url, method, headers: Vec<(String, String)>, body) -> Result<u16, IpcError>`: `https` only (loopback may use `http`), `POST` or `PUT` only, no redirects, body at most 10 MB, refused when the workspace is `localOnly`. `sendPublishingPayload` calls it.
  2. In `connect-src` replace `https:` with `https://oauth2.googleapis.com https://www.googleapis.com` (the existing Google sign-in and Drive calls). Leave the loopback entries.
  3. `rg "fetch\(" src` shows only those Google calls and loopback calls in `src/lib/ollamaModels.ts`, which L05.3 removes.
- **Tests:** `#[cfg(test)]` in `publish_send.rs`: `http` remote refused; redirect not followed
- **Accept:** `pnpm run gate` exits 0
- **Done:** 2026-12-10

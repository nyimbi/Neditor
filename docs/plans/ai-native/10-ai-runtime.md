# R: AI runtime (M2)

Layout: `src-tauri/src/ai/{mod,types,gateway,sse,keys,errors}.rs` and `ai/providers/{anthropic,openai,openai_compat,gemini,ollama}.rs`.

## R01 Types, streaming, cancellation

```rust
pub enum ProviderKind { Anthropic, OpenAi, OpenAiCompatible, Gemini, Ollama }

pub struct GenerateRequest {
    pub run_id: String,
    pub provider: ProviderKind,
    pub endpoint: Option<String>,       // base URL override
    pub model: String,
    pub system: String,                 // stable across runs: cacheable
    pub user: Vec<UserBlock>,
    pub max_output_tokens: u32,
    pub effort: Effort,                 // Low | Medium | High
    pub json_schema: Option<serde_json::Value>,
    pub tools: Vec<ToolSpec>,           // empty except in agent runs (I09)
    pub timeout_idle_secs: u32,         // from the existing aiTimeoutSeconds
}
pub enum UserBlock { Text(String), Source { id: String, title: String, text: String } }

#[serde(tag = "type", rename_all = "camelCase")]
pub enum StreamEvent {
    Started { model: String },
    Text { delta: String },
    Citation { source_id: String, cited_text: String },
    ToolCall { id: String, name: String, input: serde_json::Value },
    Usage { input_tokens: u64, output_tokens: u64, cache_read_tokens: u64 },
    Done { stop: StopKind },            // End | MaxTokens | Refusal | ToolUse
}

#[tauri::command]
async fn ai_generate(request: GenerateRequest, on_event: Channel<StreamEvent>, state: State<'_, AiState>) -> Result<(), IpcError>;
#[tauri::command]
fn ai_cancel(run_id: String, state: State<'_, AiState>);
```

`AiState` holds `Mutex<HashMap<String, CancellationToken>>`. The stream loop is `tokio::select!` over the token, an idle timer reset on every received chunk, and the next chunk. Cancel drops the response, which closes the connection. The map entry is removed on every exit path (use a drop guard).

`sse.rs`: a decoder fed byte chunks. Buffer until a blank line; join multiple `data:` lines with `\n`; ignore comment lines; decode UTF-8 only on complete events so multibyte characters split across chunks survive. NDJSON (Ollama) is a second decoder splitting on `\n`.

**Tests:** decoder fed one byte at a time; cancel mid-stream against a local `tiny_http` server that stalls; idle timeout; no map entry left behind.

## R02 Provider adapters

Each adapter implements `fn build(&self, r: &GenerateRequest, key: Option<&str>) -> reqwest::RequestBuilder` and `fn parse(&mut self, event) -> Vec<StreamEvent>`. Record one real response per provider as a fixture; tests replay fixtures. **An unrecognised response shape is an error (`ai.badResponse`). It is never returned as text.**

### Anthropic (`POST {base}/v1/messages`, base `https://api.anthropic.com`)

Headers: `Authorization: Bearer <key>`, `anthropic-version: 2026-10-21`, `content-type: application/json`.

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

Rules: never send `temperature`, `top_p` or `top_k` (400 on this API version). `output_config.format` (`{"type":"json_schema","schema":...}`) and citations cannot be combined (400): when `json_schema` is set, send sources as text blocks. Parse `content_block_delta` with `text_delta` and `citations_delta` (`search_result_location.source`), ignore thinking deltas, read `stop_reason` from `message_delta`. `refusal` is `Done { stop: Refusal }`; discard partial text. `error` events end the run.

Default model `claude-sonnet-5-5`; the fast tier (ghost text, classification) is `claude-haiku-5-5`.

### OpenAI (`POST {base}/v1/responses`)

`{"model","instructions": system,"input": [...],"max_output_tokens","stream": true,"store": false}`. Parse `response.output_text.delta` and `response.completed`; `response.incomplete` maps to `MaxTokens`. JSON schema goes in `text.format`.

### OpenAI-compatible (`POST {base}/v1/chat/completions`)

For LM Studio, vLLM, LiteLLM and llama.cpp. `messages` with `system` and `user`, `max_tokens`, `stream: true`. Parse `choices[0].delta.content`, `finish_reason`, terminal `data: [DONE]`. No JSON schema: validate the text client-side.

### Gemini (`POST {base}/v1beta/models/{model}:streamGenerateContent?alt=sse`)

Header `x-goog-api-key`. `systemInstruction`, `contents`, `generationConfig.maxOutputTokens`. Parse `candidates[0].content.parts[].text` and `finishReason`.

### Ollama (`POST {base}/api/chat`, base `http://127.0.0.1:11434`)

NDJSON. `options.num_ctx` = the smaller of the model's context length (from `/api/show`) and the estimated prompt tokens plus `max_output_tokens`, rounded up to 4096. Strip `<think>...</think>` with a stateful filter that works across chunk boundaries.

### Model ids

Do not hardcode OpenAI or Gemini ids. `ai_list_models(provider)` calls the provider's list endpoint; the user picks in Settings. Remove the `gpt-4.1`, `claude-sonnet` and `gemini-pro` defaults from `aiProviderProfiles` and migrate saved settings that still hold them to "choose a model".

## R03 Errors and failure behaviour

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

Automatic retry only before the first `Text` event: at most 2 retries, delay `min(8s, 1s * 2^n)` plus up to 250 ms jitter, or `retry-after` if larger. After text has arrived, never retry silently; offer `Continue` (a new user turn quoting the partial output) or `Retry`. Prompt and context are kept on every failure (spec 5.5).

## R04 Keys, consent, egress

1. Default stays "session only, never saved". Opt-in `Remember key on this device` stores it via `keyring` under service `neditor.ai`, account `<provider>:<endpoint host>`. Commands: `ai_set_key`, `ai_delete_key`, `ai_has_key`. There is no command that returns a key.
2. A key is attached only to the host it was saved for. Changing the endpoint requires re-entry.
3. Remote is decided by L10, not by the address alone. A remote run requires `remoteAllowed` for the workspace, else `ai.remoteBlocked`. The consent dialog names the host and what is sent. This is enforced in Rust, not in the UI.
4. Non-loopback endpoints must be `https`. Reuse `net_guard::validate_http_url`. Disable redirects on the AI client.
5. Never log headers or bodies. `Debug` for the key type prints `***`.
6. Migrate Agent Workspace, Docs Live and `providerRuntime.ts` callers to `ai_generate`, then delete the webview fetch path. Then remove `https:` from `connect-src` in `tauri.conf.json`, after `rg "fetch\("` shows no remaining remote fetch in `src/`.

**Accept:** a test provider on localhost receives the key only for its own host; with `remoteAllowed=false` a remote request fails before any socket opens.

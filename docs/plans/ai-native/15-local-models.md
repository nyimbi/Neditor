# L: Local models and runtimes (M2, M5)

NEditor is open source and runs on macOS, Windows and Linux on unknown hardware. Every runtime is optional, nothing is bundled or auto-installed, no feature assumes a GPU or a particular model, and the editor works fully with none present.

L01 to L07 cover Ollama; L08 to L12 add other runtimes behind the same contract. Ollama behaviour is verified against 0.40.18. Minimum supported Ollama: 0.40.4 (multimodal embeddings); older servers get text features only.

Files: `src-tauri/src/ai/local/{client,registry,health,jobs}.rs`, `src/lib/ai/modelRoles.ts`, `src/components/ai/LocalModels.vue`. These replace `src-tauri/src/ollama_models.rs` (shells out to `curl`) and the fixed card list in `src/lib/ollamaModels.ts` (its ids go stale); delete both when L05 passes.

## L01 What counts as local (fixes R04)

A loopback address does **not** mean the text stays on the machine. Ollama serves `*:cloud` models on `127.0.0.1` and forwards the request to `ollama.com`.

A model is **local** only if all hold: endpoint host is loopback, and `/api/tags` and `/api/show` give no `remote_host` and no `remote_model`. Otherwise it is **remote**: it needs `remoteAllowed`, it is redacted like any remote provider, and the picker labels it `Cloud, sends text to <remote_host>`. Embedding and ghost text roles accept local models only.

Rules: evaluate in Rust immediately before each request (cache `/api/show` for 60 s, keyed by name and digest); a model that cannot be shown is treated as remote; a LAN Ollama host is remote. Settings shows how to turn cloud features off (`OLLAMA_NO_CLOUD=1`, or `disable_ollama_cloud` in `~/.ollama/server.json`) and never edits that file.

**Tests:** a fake server reporting `remote_host` is blocked with `remoteAllowed=false` and receives no `/api/chat` call.

## L02 Registry and health

`ai_local_models()` joins `/api/tags`, `/api/show` and `/api/ps`:

```ts
interface LocalModel {
  name: string; digest: string; sizeBytes: number;
  capabilities: ("completion"|"vision"|"embedding"|"tools"|"thinking"|"insert")[];
  contextLength: number | null; embeddingLength: number | null;
  remoteHost: string | null; loaded: boolean; vramBytes: number;
  health: "untested" | "ok" | { error: string };
}
```

Feature gating uses `capabilities`, never name patterns.

**Installed is not healthy.** Observed during planning: an installed `embeddinggemma` that reports the `embedding` capability and fails to load after a server upgrade (`wrong number of tensors; expected 316, got 314`). So a model is selectable for a role only after a probe: completion, 1-token generate; embedding, embed `"probe"` and check vector length and finiteness; vision, describe an 8 by 8 image. Cache by digest. On failure show the server's message and a `Pull again` button.

## L03 Roles

Users configure roles, not one global model.

| Role | Needs | Used by | Default selection |
| --- | --- | --- | --- |
| writing | completion | I05, C06 | user picks; no silent default |
| fast | completion | classification, claim checks | falls back to writing |
| ghost | completion | I08 | none |
| agent | completion, tools | I09 | none |
| vision | completion, vision | alt text, image understanding | none |
| embedding | embedding | G03 | `embeddinggemma-2:270m` if healthy |
| assetEmbedding | embedding with image input | L06 | `embeddinggemma-2:440m` if healthy |

Each role may point at any provider except `embedding`, `assetEmbedding` and `ghost`, which are local. The picker shows size, context length, loaded state and the p50 tokens per second measured on this machine. A model larger than 70% of physical memory shows a warning.

## L04 Request discipline

- `num_ctx`: always send it. Ollama's own default depends on VRAM (4k under 24 GiB), so a long prompt is silently truncated otherwise. Value: smallest of 4096, 8192, 16384, 32768, 65536, 131072 that holds estimated input plus `max_output_tokens`, capped by `contextLength`. Keep one value per role for a session, growing only: changing it reloads the model.
- Context budget (I02) for local runs is `min(contextLength, userCap) - maxOutput - 1000`, `userCap` default 16384 **[tunable]**.
- After the response, if `prompt_eval_count` is under 70% of the estimate, flag `context may have been truncated`.
- `keep_alive`: `10m` writing and agent, `30s` embedding after a batch job, `5m` otherwise. `Unload all` sends `keep_alive: 0`.
- `think`: `false` for inline edit and ghost roles when the model lists `thinking`; discard `message.thinking`.
- Structured output: pass the JSON schema as `format`, also describe it in the prompt, validate the result, one repair retry. Cloud models are not assumed to honour `format`.
- Tools (I09): use `tools` only for models with the capability.
- One queue per Ollama host: interactive requests (inline, ghost) preempt background ones (embedding batches pause between batches). Never run two generation requests on the same host concurrently unless the user raises the limit.
- `done_reason: "length"` maps to `MaxTokens`.

## L05 Model management

Pull and delete move to `reqwest`; pull streams `status`, `total`, `completed` through a Channel with cancel. Before a pull, check free disk space against the size and refuse under 2 GB headroom. Delete needs confirmation naming the size. `Recommended` list is a JSON file shipped with the app (`resources/recommended-models.json`: name, role, size, licence, date checked), re-verified each release; nothing downloads without a click.

## L06 Embeddings (replaces the embedding bullets in G03)

A table in `registry.rs`; a model absent from it is used with raw text, full dimensions, and a notice.

| Model | Document input | Query input | Stored dimensions |
| --- | --- | --- | --- |
| `embeddinggemma-2:*` | `title: {title} \| text: {chunk}` | `task: search result \| query: {q}` | 512 of 768 |
| `qwen3-embedding:*` | `{chunk}` | `Instruct: Given a writing task, retrieve passages that support it\nQuery:{q}` | 512 |
| `bge-m3` | `{chunk}` | `{q}` | 1024 (full; it has no truncation training) |

`{title}` is the heading path, or `none`. Claim checking (G06) uses `task: fact checking | query: {claim}` with EmbeddingGemma 2.

Send `dimensions` only for rows that truncate, and L2-normalise whatever comes back. The `vectors` key is `(chunk_hash, model digest, template version, dim)`; changing any re-embeds in the background while search keeps using the old set until the new one is complete. Batch 32 inputs, halve on error, set `truncate: false` so an oversize chunk is an error instead of a silent cut.

**Default:** `embeddinggemma-2:270m` (Apache-2.0, 304 to 378 MB, 8k tokens, truncatable). It is provisional: task Q02 runs the retrieval suite over the three rows and the winner on recall@8 becomes the default, with ties to the smaller model.

**Image and asset search** (new): with an `assetEmbedding` model, embed each workspace image as `{"image": "<base64>"}` and captions as text into a separate vector set. Text queries then find figures (`insert.figureSearch`), and the asset panel flags near-duplicates (cosine over 0.97 **[tunable]**). Audio and video are out of scope.

## L07 Offline guarantee

A workspace setting `Local only` forces: no remote provider, no cloud model, no web fetch, no model pull. Enforced in Rust. **Test:** run the M3 demo with the setting on against a local fake and assert that no non-loopback connection is opened and no `remote_host` model is called.

## L08 Runtime contract and detection

```rust
pub struct Runtime { pub id: String, pub kind: RuntimeKind, pub base: Url, pub version: Option<String>, pub features: Features }
pub enum RuntimeKind { Ollama, Omlx, Unsloth, Strata, LlamaCpp, Vllm, LmStudio, Generic }
pub struct Features { chat: bool, completion: bool, embed: bool, rerank: bool, image_gen: bool, vision: bool, json_schema: bool, load_control: bool }
#[async_trait] pub trait LocalRuntime { async fn models(&self) -> Result<Vec<LocalModel>>; async fn probe(&self, m: &str, role: Role) -> Health; fn adapter(&self, role: Role) -> Box<dyn ProviderAdapter>; async fn unload(&self, m: &str) -> Result<()>; }
```

Detection is by fingerprint, never by port: oMLX and Unsloth can both use 8000. Probe `127.0.0.1` on 11434, 8000, 8080, 8888, 1234 and every user-added URL, 500 ms timeout, in parallel, on opening the models panel and on `Rescan` (never on a timer, never beyond loopback).

| Runtime | Fingerprint (first match wins) |
| --- | --- |
| Ollama | `GET /api/version` returns `version` |
| Strata | `GET /health` has `"service": "strata"` |
| Unsloth Studio | `GET /api/health` has `"service": "Unsloth UI Backend"` |
| oMLX | `GET /v1/models` entries have `owned_by: "omlx"` |
| llama.cpp | `owned_by: "llamacpp"` |
| vLLM | `owned_by: "vllm"` |
| LM Studio, others | `Generic` (the user may relabel) |

A fingerprint identifies, it does not authenticate: another local process can imitate it. So a key is sent only to a runtime the user has enabled and to the exact base URL it was entered for. Detection requests carry no key.

## L09 Adapters

All use the OpenAI chat completions adapter (R02) plus the deltas below. Sampling parameters allowed by the runtime may be sent; send `temperature: 0.2` for edits.

| Runtime | Models and capabilities | Embeddings | Extra | Never send or call |
| --- | --- | --- | --- | --- |
| oMLX (verified, 0.7.0) | `GET /v1/models/status`: `model_type` (`llm`, `vlm`, `audio_*`), `loaded`, `estimated_size`, `max_context_window` | `/v1/embeddings` with `dimensions` | `/v1/rerank`; `load` and `unload` per model | `/v1/web/*`, `/v1/mcp/*` |
| Unsloth Studio (docs and installed source) | `GET /v1/models` with `loaded`; key `sk-unsloth-…` required | `/v1/embeddings` | `/v1/images/generations` | request fields `provider_id`, `provider_type` (they route to external services), `enable_tools` |
| Strata (source) | `GET /v1/models`; one model, the name in the request is ignored | none | `response_format` JSON schema | `strata_mcp` |
| llama.cpp | `/props`, `/v1/models` | `/v1/embeddings` when started for it | `/reranking`, `/infill` | server tools |
| vLLM, LM Studio, Generic | `/v1/models` | `/v1/embeddings` if the probe succeeds | none assumed | any non-standard field |

`json_schema` support is probed once per model (a two-field schema); without it, validate client-side as in L04. Context length unknown: assume 8192 until the user sets it. Auth failures map to `ai.auth` with a link to where that runtime creates keys.

Capability comes from the table and the probe, never from a model's name. Unsupported roles are greyed out with the reason.

## L10 Locality for every runtime (extends L01)

| Case | Classified |
| --- | --- |
| non-loopback URL | remote |
| Ollama model with `remote_host` or `remote_model` | remote |
| oMLX model with `distributed: true` or a `cluster` | remote |
| Ollama, oMLX, llama.cpp, vLLM, Strata, Unsloth otherwise | local |
| Generic or LM Studio | remote until the user ticks `This server keeps data on this device`, stored per URL |

A generic loopback endpoint can be a proxy to a cloud service, so its address proves nothing.

## L11 Image generation providers

Interface, separate from text: `ai_generate_image({prompt, width, height, seed, count}, channel)` with cancel, returning PNG bytes that Rust writes (the webview never receives a URL to fetch).

| Provider | Request | Cancel |
| --- | --- | --- |
| stable-diffusion.cpp `sd-server` | `POST /sdcpp/v1/img_gen`, poll `GET /sdcpp/v1/jobs/{id}` | `POST /sdcpp/v1/jobs/{id}/cancel` |
| Unsloth Studio | `POST /v1/images/generations`, `response_format: "b64_json"` | drop the connection |
| Remote OpenAI-compatible | same shape, remote consent applies | drop the connection |

Ollama is not an image provider: its experimental image generation is reported removed, and the 0.40.18 API types have no image output field. Re-check each release and add an adapter if it returns. Accept only PNG, JPEG or WebP by magic bytes, at most 20 MB and 4096 px, re-encode to strip metadata.

## L12 Testing without the runtimes

CI has none of these installed. Each adapter is tested against a fake HTTP server replaying recorded fixtures in `tests/fixtures/runtimes/<kind>/<version>/`, including its fingerprint, model list, a stream, an error and a 401. A contributor script `scripts/record-runtime-fixtures.mjs` records them from a real server and strips keys, absolute paths and model lists beyond two entries. The release checklist runs a live smoke per runtime on whatever the maintainer has; an untested one is labelled `community tested` in the UI and docs.

**Documentation:** `docs/local-ai.md` gives setup per runtime and OS, with no requirement to use any of them.

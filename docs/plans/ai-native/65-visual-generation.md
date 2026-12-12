# V: Diagrams, tracing and images (M7)

Format and rules: `01-task-format.md`. Three different jobs, three engines. Do not substitute one for another.

| Starting point | Wanted | Engine |
| --- | --- | --- |
| text or a selection | diagram | a language model writing Mermaid (V01) |
| an existing picture (screenshot, whiteboard photo, chart, old raster diagram) | editable SVG | Unlimited-SVG (V02) |
| a description | illustration or photo-like image | a diffusion model (V04) |

Unlimited-SVG **only traces**. Given a text description with no image it emits repeated digits and no drawing (measured; see `docs/research/ai-native/README.md`).

`src/lib/visual/` is pure string and number code. Anything that needs `DOMParser`, DOMPurify, canvas or Mermaid lives in `src/composables/` and is tested in Playwright, in a real browser.

## V01 Diagrams from text

### V01.1 Render Mermaid in the preview
- **Milestone:** M7
- **Depends:** P02.3
- **Files:**
  - new `src/composables/useMermaid.ts`
  - modify `src/components/PreviewPane.vue`
  - modify `src-tauri/src/transforms/diagram.rs`
  - modify `src-tauri/src/tests/transform_tests.rs`
  - modify `package.json`
  - new `e2e/mermaid.spec.ts`
- **Steps:**
  1. Add `mermaid` 12 (MIT), loaded only by `await import("mermaid")`.
  2. `initialize({ startOnLoad: false, securityLevel: "strict", htmlLabels: false, suppressErrorRendering: true, deterministicIds: true, maxTextSize: 50000, maxEdges: 500 })`.
  3. When the Rust flowchart renderer rejects a fence, it emits `<section class="transform transform-mermaid" data-mermaid-hash="H">` holding the escaped source in `<pre>`, with no warning. Accepted flowcharts render as today.
  4. `renderMermaid(source, hash): Promise<{svg} | {error}>` uses `mermaid.render("m" + hash.slice(-12), source)`, caches by hash, and the preview replaces the section content. On error show the source and the message.
- **Tests:** `e2e/mermaid.spec.ts`: sequence diagram renders; a `click` directive with `javascript:` produces no link; syntax error shows the source. `src-tauri/src/tests/transform_tests.rs`: sequence fence yields the placeholder
- **Accept:** `pnpm run test:e2e` passes; the Mermaid chunk is not loaded for a document without such a fence
- **Done:** 2026-12-11

### V01.2 Include Mermaid diagrams in exports
- **Milestone:** M7
- **Depends:** V01.1, P08.4
- **Files:**
  - modify `src/lib/export/renderedAssets.ts`
  - new `src/composables/useDiagramAssets.ts`
  - modify `src/stores/documents.ts`
  - modify `src-tauri/src/export/rendered_assets.rs`
  - modify `src-tauri/src/export/html.rs`
  - modify `src-tauri/src/export/epub.rs`
  - modify `src-tauri/src/export/docx.rs`
  - modify `src-tauri/src/export/pptx.rs`
  - modify `src-tauri/src/export/typst.rs`
  - modify `src-tauri/src/tests/media_export_tests.rs`
- **Steps:**
  1. Before export, render every `mermaid` artifact and rasterise each SVG on a canvas at twice its viewBox size, longest edge at most 4096 px, into `diagrams[source_hash] = {svg, pngBase64}`.
  2. HTML, EPUB and Typst embed the SVG; DOCX and PPTX embed the PNG with the Mermaid source as description.
  3. Without an asset (CLI export), non-flowchart fences export as a code block with warning `export.mermaidNotRendered`.
- **Tests:** `src-tauri/src/tests/media_export_tests.rs`: DOCX holds the PNG; CLI path warns once per diagram
- **Accept:** cargo tests pass

### V01.3 Define visual generation output and its checks
- **Milestone:** M7
- **Depends:** R01
- **Files:**
  - new `src/lib/visual/spec.ts`
  - new `tests/visual-spec.test.ts`
- **Steps:**
  1. JSON schema and parser for `{"kind": "flowchart"|"sequence"|"state"|"timeline"|"gantt"|"class"|"er"|"mindmap"|"table"|"chart"|"none", "reason": string, "code": string, "alt": string, "caption": string}`, all required, no extra keys.
  2. `table` code is a Markdown table. `chart` code is the YAML of the existing chart transform: `type`, `title`, `x`, `y`, `data: [{label, value}]`. `none` has empty `code`.
  3. `unsupportedNumbers(spec, source)`: every number in `data` must occur in the source after removing thousands separators; for `chart` any miss rejects the result.
  4. `unsupportedLabels(spec, source)`: node and participant labels whose case-folded words do not all occur in the source; returned as a warning list.
  5. `visualPrompt(selection, section, forcedKind?)` returns `system` (output the schema only; choose `none` when nothing is diagrammable; use only names and numbers from the source) and one user text block.
- **Tests:** `tests/visual-spec.test.ts`: extra key rejected; `1,200` matches `1200`; invented number rejects a chart; invented label is listed
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-11

### V01.4 Add the Insert visual command
- **Milestone:** M7
- **Depends:** V01.1, V01.3, I04, F06, R02
- **Files:**
  - new `src/composables/useInsertVisual.ts`
  - new `src/components/ai/InsertVisual.vue`
  - modify `src/App.vue`
  - new `e2e/insert-visual.spec.ts`
- **Steps:**
  1. Command `insert.visual`: send the selection (or current section) to the writing role with `json_schema` set; the user may force a kind first.
  2. Validate Mermaid with `mermaid.parse(code, { suppressErrors: false })`. On failure send one repair turn quoting the parser message; on a second failure open the code in an editable box with live preview.
  3. Show preview, alt, caption and the unsupported label warnings. Accept creates an I04 proposal inserting a fenced block after the selection: `mermaid` or `chart` with a caption line, or the table. The Mermaid source stays in the document.
- **Tests:** `e2e/insert-visual.spec.ts`: scripted provider inserts a diagram through review; invalid then valid triggers one repair; `none` shows the reason and inserts nothing
- **Accept:** `pnpm run test:e2e` passes

## V02 Trace an image into SVG

Runtimes are not bundled. The user points NEditor at one.

| Profile id | Runtime | Quality | Limitation shown in the UI |
| --- | --- | --- | --- |
| `llamacpp-2048` | llama.cpp with ggml-org PRs 33436 and 33456 (both open on 2026-12-07) | best | `Needs a build from source` |
| `llamacpp-stock` | stock llama.cpp with the `deepseek-ocr` style conversion | good on clean diagrams | `Weaker on sketches` |
| `ollama` | Ollama, importing the two GGUF files with `TEMPLATE {{ .Prompt }}` | as stock | `Sketches may not finish` |
| `vllm` | vLLM on Linux with an NVIDIA GPU | upstream reference | `Not tested by NEditor` |

When both PRs are in a llama.cpp release, a follow-up requires that release and removes `llamacpp-stock`.

### V02.1 Write the pure SVG stream and cleanup functions
- **Milestone:** M7
- **Depends:** none
- **Files:**
  - new `src/lib/visual/svg.ts`
  - new `tests/visual-svg.test.ts`
- **Steps:**
  1. `extractSvg(text): string | null`: from the first `<svg` to the last `</svg>`.
  2. `dedupeAttributes(svg)`: tokenise each start tag respecting quotes; keep the first of a repeated attribute name (a repeated `stroke-linecap` made one measured output invalid XML).
  3. `closeOpenTags(partial)`: drop a trailing incomplete tag, then append closing tags for the open element stack.
  4. `createLoopDetector(limit = 8)` **[tunable]**: `push(delta): boolean` is true once the same complete non-empty line has occurred `limit` times in a row.
  5. `cropViewBox(w, h)`: `s = 1024 / max(w, h)`, returns `` `${(1024-w*s)/2} ${(1024-h*s)/2} ${w*s} ${h*s}` ``, because the model draws on a 1024 square that still contains the padding.
  6. `LIMITS = { bytes: 2_000_000, elements: 20_000 }`.
- **Tests:** `tests/visual-svg.test.ts`: prose around the SVG; duplicate attribute; `>` inside a quoted value; truncated output closes to well-formed text; loop at the 8th repeat and not the 7th; tall and wide crop
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-11

### V02.2 Prepare the input image and save assets in Rust
- **Milestone:** M7
- **Depends:** P02.4
- **Files:**
  - new `src-tauri/src/visual.rs`
  - modify `src-tauri/src/lib.rs`
  - modify `src-tauri/Cargo.toml`
  - new `src-tauri/src/tests/visual_tests.rs`
- **Steps:**
  1. Add `image = { version = "0.25", default-features = false, features = ["png", "jpeg", "webp"] }`.
  2. `visual_prepare_trace_image(bytes) -> {png: Vec<u8>, width, height}`: reject over 20 MB or over 8192 px per side; apply EXIF orientation from the decoder; composite alpha on white; resize the long edge to 2048 with `FilterType::CatmullRom`; centre on a 2048 square filled `(127,127,127)`. `width` and `height` are the oriented source size.
  3. `visual_save_asset(document_path, folder: "diagrams"|"ai", slug, extension: "svg"|"png"|"json", bytes) -> relative_path`: file `assets/<folder>/<slug>-<first 8 hex of sha256>.<ext>` beside the document; slug reduced to `[a-z0-9-]`, 40 characters; never overwrite different content.
  4. For SVG, parse with `roxmltree` and refuse `script`, `foreignObject`, attributes starting `on`, any `href` not starting `#`, or more than the limits.
- **Tests:** `src-tauri/src/tests/visual_tests.rs`: a rotated EXIF JPEG gives swapped dimensions; padding pixels are grey; each refused SVG construct; traversal in slug
- **Accept:** cargo tests pass
- **Done:** 2026-12-11

The tests live in `#[cfg(test)]` inside `src-tauri/src/visual.rs` (8 tests) rather than a separate `tests/visual_tests.rs` module.

### V02.3 Stream a trace from a runtime
- **Milestone:** M7
- **Depends:** R01, R02, L10, V02.2
- **Files:**
  - new `src-tauri/src/ai/trace.rs`
  - modify `src-tauri/src/ai/mod.rs`
  - modify `src-tauri/src/lib.rs`
  - new `src-tauri/src/tests/trace_tests.rs`
  - new `tests/fixtures/ipc/trace-stream.json`
- **Steps:**
  1. `ai_trace_image(TraceRequest { run_id, endpoint, model, profile, png, temperature, max_output_tokens }, on_event: Channel<StreamEvent>)`, using R01's cancel map, idle timeout and decoders.
  2. Prompt is exactly `" SVG:"` with the leading space and no system message. Defaults: temperature 0, at most 30,000 output tokens, context 32,768.
  3. `ollama`: `POST /api/generate` `{model, prompt, images: [b64], stream: true, options: {temperature, num_ctx: 32768, num_predict}}`, NDJSON `response` and `done_reason`.
  4. Other profiles: `POST /v1/chat/completions` with content `[{type: "image_url", image_url: {url: "data:image/png;base64,..."}}, {type: "text", text: " SVG:"}]`, `max_tokens`, `stream: true`. The llama.cpp server must run with `--jinja`.
  5. Classify locality with L's function; a remote tracer needs `remoteAllowed` before any connection (R04).
- **Tests:** `src-tauri/src/tests/trace_tests.rs` against a local `tiny_http` server: both request bodies byte checked; stream replay from the fixture; remote without consent opens no socket
- **Accept:** cargo tests pass

### V02.4 Register the tracer role, its probe and the setup recipes
- **Milestone:** M7
- **Depends:** L03, L12, V02.1, V02.3
- **Files:**
  - modify `src/lib/ai/modelRoles.ts`
  - new `src/composables/useTracerProbe.ts`
  - new `assets/probe/red-circle.png`
  - modify `docs/local-ai.md`
- **Steps:**
  1. L03.1 already defines the role `tracer` and `TracerChoice`. Add validation that `profile` is one of the ids above; there is no default and a model is never chosen automatically.
  2. Probe: trace the bundled 64 px red circle; pass when `extractSvg` plus XML parsing succeed within 60 s.
  3. `docs/local-ai.md` gains one recipe per profile and the SHA-256 of each weight file, taken from the model repository's file listing on the day of writing. Weights are MIT; community GGUF conversions are third party and say so. NEditor does not download them.
- **Tests:** `tests/visual-svg.test.ts`: role parsing rejects an unknown profile
- **Accept:** `pnpm run test:unit` passes; the probe reports pass or the runtime error in Local Models

### V02.5 Send image blocks to every provider
- **Milestone:** M7
- **Depends:** R01, R02, L03
- **Files:**
  - modify `src-tauri/src/ai/providers/anthropic.rs`
  - modify `src-tauri/src/ai/providers/openai.rs`
  - modify `src-tauri/src/ai/providers/openai_compat.rs`
  - modify `src-tauri/src/ai/providers/gemini.rs`
  - modify `src-tauri/src/ai/providers/ollama.rs`
  - new `src-tauri/src/tests/ai_image_input_tests.rs`
  - modify `src-tauri/src/lib.rs`
- **Steps:**
  1. R01.1 defines `UserBlock::Image`. Accept `image/png` or `image/jpeg`, at most 5 MB decoded.
  2. Map: Anthropic `{"type":"image","source":{"type":"base64","media_type","data"}}`; OpenAI `{"type":"input_image","image_url":"data:..."}`; compatible `{"type":"image_url","image_url":{"url":"data:..."}}`; Gemini `{"inlineData":{"mimeType","data"}}`; Ollama message field `images: [data]`.
  3. A model without the vision capability returns `ai.request` before sending.
- **Tests:** `src-tauri/src/tests/ai_image_input_tests.rs`: one body assertion per provider; oversize rejected
- **Accept:** cargo tests pass
- **Done:** 2026-12-11

### V02.6 Build the review dialog and sanitiser
- **Milestone:** M7
- **Depends:** V02.1, V02.2, V02.3, V02.4, V02.5, I04
- **Files:**
  - new `src/composables/useTrace.ts`
  - new `src/components/ai/TraceReview.vue`
  - modify `package.json`
  - new `e2e/visual-trace.spec.ts`
- **Steps:**
  1. While streaming, render `closeOpenTags` output as an `<img>` data URL at most every 500 ms. Stop with state `looping` on the loop detector or `MaxTokens`; offer `Retry at 0.3`; never save automatically.
  2. After completion, in order: `extractSvg`, `dedupeAttributes`, `DOMParser` as `image/svg+xml` (a `parsererror` shows the source with Retry), DOMPurify with `USE_PROFILES: {svg: true, svgFilters: true}`, `FORBID_TAGS: ["script","foreignObject"]` and an `uponSanitizeAttribute` hook dropping `on*` and any `href` not starting `#`, then set `viewBox` from `cropViewBox` and `width`, `height`, then check `LIMITS`.
  3. Dialog: original and trace side by side, an opacity overlay slider, every text string in the SVG as a list, and the banner `Check labels and numbers`. Temperature may be raised to 0.3 for diagrams, 0.5 to 0.8 for photos.
  4. Alt text is requested from the vision role when one is set, editable, and required to accept.
  5. Accept saves the SVG and the source image with `visual_save_asset` into `diagrams` and inserts a Markdown image link (alt text, relative path) as an I04 proposal.
- **Tests:** `e2e/visual-trace.spec.ts` with a mocked stream: script, event handler and external `href` never reach the saved bytes; loop stops the run; Accept is disabled without alt text; nothing is saved on cancel
- **Accept:** `pnpm run test:e2e` passes

### V02.7 Add the entry points
- **Milestone:** M7
- **Depends:** V02.6, F06
- **Files:**
  - modify `src/App.vue`
  - modify `src/components/PreviewPane.vue`
  - modify `e2e/visual-trace.spec.ts`
- **Steps:**
  1. Pasting or dropping an image offers `Convert to editable diagram` beside the normal insert; the normal insert stays the default.
  2. The preview image context menu has the same action. Command `insert.traceImage` opens a file picker.
  3. With no tracer role the action opens Local Models with the setup link.
- **Tests:** `e2e/visual-trace.spec.ts`: paste offers the action; missing role routes to setup
- **Accept:** `pnpm run test:e2e` passes

## V03 Editing a traced diagram

### V03.1 Edit one label in place
- **Milestone:** M7
- **Depends:** V02.7
- **Files:**
  - new `src/lib/visual/svgText.ts`
  - new `src/composables/useSvgLabelEdit.ts`
  - modify `src/components/PreviewPane.vue`
  - new `tests/visual-svg-text.test.ts`
- **Steps:**
  1. `textNodes(svg): {index, start, end, text}[]` locates the character data of each `<text>` and `<tspan>`; `replaceText(svg, index, value)` splices the XML-escaped value and changes no other byte.
  2. For images under `assets/diagrams/`, `Edit labels` shows the sanitised SVG inline; clicking a label opens a text field. Saving overwrites that file atomically.
  3. The previous bytes go on an in-memory undo stack per file; `Undo label edit` restores them.
- **Tests:** `tests/visual-svg-text.test.ts`: only the target bytes change; `<` and `&` are escaped; nested `tspan`
- **Accept:** `pnpm run test:unit` passes

### V03.2 Retrace and convert to Mermaid
- **Milestone:** M7
- **Depends:** V03.1, V01.4, V02.5
- **Files:**
  - modify `src/composables/useTrace.ts`
  - modify `src/composables/useInsertVisual.ts`
  - modify `e2e/visual-trace.spec.ts`
- **Steps:**
  1. `Retrace` runs V02.6 on the stored source image; the old file and link stay until the new one is accepted, which rewrites only the link path.
  2. `Convert to Mermaid` sends the source image to the vision role with the V01.3 schema. It is an interpretation, so it goes through the same review and proposal, with the unsupported label check run against the SVG's text strings.
- **Tests:** `e2e/visual-trace.spec.ts`: rejected retrace leaves the link; conversion lists a label absent from the trace
- **Accept:** `pnpm run test:e2e` passes

## V04 Raster images

Recommend only models whose licence allows commercial use (Z-Image-Turbo and FLUX.2 klein 4B, Apache-2.0; re-check before each release). An illustration may then be traced with V02. That is not a route to diagrams: text in generated rasters is unreliable and tracing preserves the errors.

### V04.1 Compose the prompt and route label requests
- **Milestone:** M7
- **Depends:** V01.3
- **Files:**
  - new `src/lib/visual/imagePrompt.ts`
  - new `tests/visual-image-prompt.test.ts`
- **Steps:**
  1. `composeImagePrompt(selection, brand): string`: the first 600 characters of the selection with Markdown removed, then `Illustration, no text, no lettering.`, then `Palette: <primary>, <accent>` when set.
  2. `needsLabels(request): boolean`: true when the request contains `diagram`, `flowchart`, `chart`, `graph`, `table`, `org chart`, `timeline`, `labelled`, `labeled` or a quoted string. The UI then offers V01 and does not offer raster generation for that request.
- **Tests:** `tests/visual-image-prompt.test.ts`: Markdown removed; label words route to diagrams; no brand omits the palette line
- **Accept:** `pnpm run test:unit` passes
- **Done:** 2026-12-11

### V04.2 Add the Generate image dialog
- **Milestone:** M7
- **Depends:** V04.1, V02.2, L11, I04, F06
- **Files:**
  - new `src/components/ai/GenerateImage.vue`
  - new `src/composables/useGenerateImage.ts`
  - modify `src/App.vue`
  - new `e2e/generate-image.spec.ts`
- **Steps:**
  1. Command `insert.generateImage`. The composed prompt is shown and editable before anything is sent. Size choices 1024x1024, 1216x832, 832x1216; count 1 to 4; seed optional.
  2. Generate with L11's `ai_generate_image`, with cancel.
  3. Accept saves the PNG to `assets/ai/` and a sidecar JSON `{prompt, model, seed, createdAt}` with `visual_save_asset`, requires alt text, and inserts the link as an I04 proposal.
- **Tests:** `e2e/generate-image.spec.ts`: edited prompt is what is sent; cancel saves nothing; alt text required
- **Accept:** `pnpm run test:e2e` passes

## V05 Trace evaluation

CI runs no model; adapters are tested with recorded streams.

### V05.1 Add the trace evaluation suite
- **Milestone:** M7
- **Depends:** Q02.3, V02.3, V02.1
- **Files:**
  - new `evals/trace/cases.jsonl`
  - new `evals/trace/README.md`
  - new `evals/trace/score.mjs`
  - modify `evals/run.mjs`
  - new `tests/visual-trace-score.test.ts`
- **Steps:**
  1. At least 30 images under `evals/trace/images/`, made for this repository or CC0: flowcharts, charts, architecture diagrams, tables, hand sketches, whiteboard photos and CJK. Each case lists `{image, category, strings[]}`.
  2. Metrics per runtime profile: valid XML rate after cleanup, label recall (expected strings found exactly in `<text>` content after whitespace folding), invented strings (found but not expected), seconds per image.
  3. `pnpm run eval -- --suite trace --provider <profile> --model <m>` writes a dated result file.
- **Tests:** `tests/visual-trace-score.test.ts`: recall and invented counts on a fixed SVG
- **Accept:** on clean rendered diagrams the best profile reaches 100% valid XML and label recall at least 0.95 **[tunable]**

Starting baseline (one machine, three clean images, one synthetic sketch, Q5_K_M weights): `llamacpp-2048` found 35 of 35 labels on clean images in 7 to 16 s each and 5 of 5 on the sketch after repair; stock llama.cpp 35 of 35 and 4 of 5. Four images is a smoke test, not an evaluation.

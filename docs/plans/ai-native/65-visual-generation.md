# V: Diagrams, tracing and images (M7)

Three different jobs, three engines. Do not substitute one for another.

| Starting point | Wanted | Engine |
| --- | --- | --- |
| text or a selection | diagram | a language model writing Mermaid (V01) |
| an existing picture (screenshot, whiteboard photo, chart, old raster diagram) | editable SVG | Unlimited-SVG (V02) |
| a description | illustration or photo-like image | a diffusion model (V04) |

Unlimited-SVG **only traces**. Given a text description with no image it emits repeated digits and no drawing (measured; see `docs/research/ai-native/README.md`).

## V01 Diagrams from text

1. Add `mermaid` as a lazily imported chunk, `securityLevel: "strict"`, `htmlLabels: false`. It renders the fences the Rust flowchart renderer rejects. For export the frontend renders SVG and passes it to the export command keyed by source hash; CLI export stays flowchart-only and warns.
2. `Insert visual` asks the writing role for structured output. The model chooses the kind; no keyword matching.

```json
{"kind": "flowchart|sequence|state|timeline|gantt|class|er|mindmap|table|chart|none", "reason": "string", "code": "string", "alt": "string", "caption": "string"}
```

`table` is Markdown. `chart` uses the existing chart transform (`transforms/chart.rs`), with every number checked to occur in the source text. `none` says why. The user may force a kind.
3. Validate with `mermaid.parse`; on failure send the parser message back once; then show editable code.
4. Every label must come from the selection or its section; list any that do not as a warning.
5. Insert through the proposal flow (I04). The Mermaid source stays in the document.

## V02 Trace an image into SVG

**Entry points:** paste or drop an image and choose `Convert to editable diagram`; the same action on an image in the preview; command `insert.traceImage`.

**Runtimes.** Not bundled. The user points NEditor at one; `docs/local-ai.md` gives the recipes.

| Runtime | Quality | Notes |
| --- | --- | --- |
| llama.cpp with the 2048 single-view change (ggml-org PRs 33436, 33456, both open on 2026-12-07) | best | requires building from source today |
| stock llama.cpp with a `deepseek-ocr` style conversion | good on clean rendered diagrams, weaker on sketches | no patch needed |
| Ollama, by importing the same two GGUF files with `TEMPLATE {{ .Prompt }}` | as stock llama.cpp | a sketch ran to the token cap without finishing |
| vLLM on Linux with an NVIDIA GPU | upstream's reference route | from Baidu's model card, not tested here |

Pick the profile at setup and show its limitation in the UI. When both PRs merge, require that release and delete the lower tier. The weights are MIT; community GGUF conversions are third-party, so `docs/local-ai.md` lists file SHA-256 values and the app verifies a download when it knows the hash.

A role `tracer` in L03 holds `{runtime, model, profile}`. Detection is by successful probe: trace a bundled 64 px red circle and require parseable SVG.

**Preprocess** (Rust, `image` crate): apply EXIF orientation; composite alpha on white; scale the long edge to 2048 (bicubic) and pad to 2048 by 2048 with grey `(127,127,127)`.

**Request:** the image plus the exact prompt ` SVG:` (leading space), no system message, temperature 0 (user may raise to 0.3 for diagrams, 0.5 to 0.8 for photos), at most 30,000 output tokens, context 32,768. Ollama: `/api/generate` with `images`, `num_ctx`, `num_predict`. llama.cpp: `/v1/chat/completions` with the image then the text, server started with `--jinja`.

**While streaming:** render a preview about twice a second by closing open tags on a copy. Stop the run as `looping` when the same complete element line occurs 8 times in a row **[tunable]**, or the token cap is reached. A stopped run offers `Retry at 0.3` and never saves automatically.

**Postprocess**, in this order (`src/lib/visual/svg.ts`, pure):

1. Take the first `<svg` to the last `</svg>`; none means failure.
2. Remove duplicate attributes within a tag, keeping the first (a duplicated `stroke-linecap` made one measured output invalid XML).
3. Parse as XML; on failure show the source and offer retry.
4. Sanitise with DOMPurify's SVG profile; forbid `script`, `foreignObject`, event attributes, and any `href` that is not a same-document `#id`.
5. Crop to the picture. The output is on a 1024 square that still contains the padding: with source size `w` by `h`, `s = 1024 / max(w, h)`, set `viewBox="(1024-w*s)/2 (1024-h*s)/2 w*s h*s"`, `width="w"`, `height="h"`.
6. Limit: 2 MB and 20,000 elements.

**Review before insert:** original and trace side by side with an opacity slider, and the list of every text string in the SVG, because a wrong digit in a traced chart looks as convincing as a right one. The banner reads `Check labels and numbers`.

**Save:** `assets/diagrams/<slug>-<hash8>.svg`, the source image beside it, a relative image link with alt text (from the vision role, or typed).

**Remote use:** a tracer on a non-local runtime follows L10 consent; the image is the data sent.

## V03 Editing a traced diagram

- Click a label in the preview to edit its text; writes the one `<text>` node in the SVG file, with undo.
- `Retrace` keeps the previous file until accepted.
- `Convert to Mermaid` sends the image to the vision role with the V01 schema, for users who prefer a diagram as text. It is an interpretation, so it goes through review.

## V04 Raster images

Providers from L11. The prompt is composed from the selection and brand colours and shown for editing before generation. Save to `assets/ai/<slug>-<hash8>.png` with a sidecar `{prompt, model, seed, createdAt}`; alt text required. Recommend only models whose licence allows commercial use (for example Z-Image-Turbo and FLUX.2 klein 4B, Apache-2.0; re-check before each release). Never offer a raster image for a request that needs readable labels; route it to V01.

An illustration may then be vectorised with V02. This is not a route to diagrams: generated text in rasters is unreliable and tracing preserves the errors.

## V05 Tests and acceptance

- Unit: postprocess on fixtures (duplicate attribute, truncated output, script injection, external `href`, tall and wide crop), loop detector, preprocess dimensions.
- Adapter tests use recorded streams (L12); CI runs no model.
- `evals/trace/`: at least 30 images with known strings (flowcharts, charts, architecture, tables, hand sketches, photos of whiteboards, CJK). Report valid-XML rate, label recall, invented strings, seconds, per runtime profile.
- Accept: on clean rendered diagrams, valid XML 100% after postprocess and label recall at least 0.95 on the best profile; no sanitiser bypass; no auto-insert without review.
- Starting baseline (one machine, three clean images, one synthetic sketch, Q5_K_M): best profile 35 of 35 labels on clean images in 7 to 16 s each, 5 of 5 on the sketch after repair; stock llama.cpp 35 of 35 clean and 4 of 5 on the sketch. Four images is a smoke test, not an evaluation.

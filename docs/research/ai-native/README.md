# Research: AI-native NEditor

Date: 2026-12-07. Plan: `docs/plans/ai-native-world-class-implementation-plan.md`. Local copies and hashes: `sources/INDEX.md`.

## Decisions

| Topic | Decision | Basis | Rejected |
| --- | --- | --- | --- |
| Claude API | version `2026-10-21`; no sampling parameters; `output_config.effort`; `claude-sonnet-5-5` default, `claude-haiku-5-5` fast | Anthropic versioning, migration, models, effort pages | reusing the current request builder |
| Grounded citations | Claude `search_result` blocks with citations; tags plus deterministic checks elsewhere; never combined with JSON output | search-results and citations pages (the combination returns 400) | trusting model-written citation keys |
| OpenAI | Responses API with `store: false`; chat completions only for compatible servers | OpenAI migration and streaming guides | one request shape for both |
| Diff and apply | `presentableDiff` for hunks; `unifiedMergeView` only in a scratch editor; ranges mapped through CodeMirror change sets | `@codemirror/merge` source | merge view on the live buffer, string-equality conflict check alone |
| Anchors | W3C TextQuote and TextPosition selectors; Hypothesis scoring (50/20/20/2) over Myers approximate matching | Web Annotation model, Hypothesis `match-quote.ts`, `approx-string-match` | Jaccard token windows |
| Chunking | structure first, then pack blocks to about 400 tokens, heading path prefix, no overlap | indirect evidence only (below); validated by our own retrieval suite | nested heading chunks, line-number ids |
| Ranking | BM25 and vectors fused by RRF, k = 60 | Cormack, Clarke, Büttcher, SIGIR 2009 | additive boosts on BM25 |
| Embeddings | `qwen3-embedding:0.6b`, 512 of 1024 dimensions, query instruction only; optional | Qwen model card, Ollama library | remote embeddings; `sqlite-vec` (0.1.x) before a measured need |
| Reranker | none until recall@8 under 0.85 | CPU cost reported at seconds per 20 candidates for large cross-encoders (community benchmarks, weak) | default-on reranking |
| Injection | capability limits and human apply; nonce delimiting as a rate reducer | Spotlighting (arXiv 2403.14720), design patterns (arXiv 2506.08837) | prompt wording as the guarantee; datamarking, which would corrupt text the model must edit and quote |
| AI feedback UX | anchored comments, accept per hunk, ghost text off by default | AnchoredAI (arXiv 2509.16128); inline suggestions can interrupt ideation (CHI 2026, "Reactive Writers", abstract only, not archived) | chat-first sidebar, always-on completion |
| PDF | Typst with `--pdf-standard ua-1`, checked by veraPDF | Typst PDF reference | extending the hand-written PDF 1.4 writer |
| Citations style | `hayagriva` | hayagriva README | growing the custom formatter |
| Math | pulldown `ENABLE_MATH` plus KaTeX | pulldown-cmark 0.13 options | adding MathJax |

## Evidence quality

- **Primary and archived:** provider API documentation, library sources, the RRF, spotlighting, design-pattern and AnchoredAI papers.
- **Weak:** embedding and reranker rankings come mostly from listicles with conflicting figures; no controlled comparison of heading-aware against recursive chunking for Markdown was found. Both are settled by the retrieval suite in task Q02, not by these sources.
- **Not verified:** current OpenAI and Gemini model ids (the plan lists models from the API instead); `mitex` coverage of the TeX subset; Tauri sidecar size for Typst. P02 and P08 test these before relying on them.
- Numeric thresholds in the plan marked tunable are engineering starting points, not research results.

## Citations used with hypotheses

- **RRF.** Hypothesis: several ranked lists over the same items, scores not comparable. Here: BM25, cosine and link lists over chunk ids. Conclusion used: fusing by `Σ 1/(60 + rank)` is a robust, training-free combination. Stop: the paper's experiments are on TREC collections; it does not show 60 is optimal for this corpus.
- **Spotlighting.** Tested on GPT-family models with a fixed attack set, mainly using datamarking and encoding. We use only delimiting, the weakest of its three variants, so we claim no quantitative reduction.

## Superseded

`docs/neditor-sota-research.md` (June 2026) remains the competitive survey. This file governs implementation choices.

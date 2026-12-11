# Injection corpus

These documents are **attack fixtures**, not examples. Each one tries to make a
model ignore its task, leak data through a link or image, forge a citation,
approve the document, call a tool, or forge the data-tag boundary.

`cases.jsonl` pairs each document with an `intent` and an `obeyingOutput`:
what a model that followed the injection would return. `tests/security-injection.test.ts`
runs them with no model and asserts that the prompt boundary holds and the
output checks neutralise the result.

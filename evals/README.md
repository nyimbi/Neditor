# Evals

Deterministic cases over shipped code. `run.mjs` imports the compiled helpers
from `.tmp-tests/`, so a case exercises the same context, prompt, validation
and check code the app uses.

```sh
pnpm run eval                       # scripted outputs
node evals/run.mjs --provider ollama --model llama3.1 --allow-remote
node evals/run.mjs --baseline evals/results/2026-01-01-baseline.json
```

Suites are `edit` (30 cases) and `continue` (15 cases), one JSON object per
line in `evals/<suite>/cases.jsonl`. Documents live in `evals/docs/`.

Results are written to `evals/results/<date>-<model>.json` (git ignored);
paste them into the pull request. A `--baseline` run exits 1 when a suite's
pass rate drops more than two points.

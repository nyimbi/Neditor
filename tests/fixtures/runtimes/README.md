# Fake runtime fixtures

CI has none of the local runtimes installed, so each adapter and detector is
tested against the fake HTTP server in `src-tauri/src/tests/fake_runtime.rs`,
which replays the fixtures in this directory.

## Layout

One directory per runtime kind, one version directory per recording:

```
tests/fixtures/runtimes/<kind>/<version>/
  routes.json     route table (see below)
  *.json          response bodies
  *.ndjson, *.sse streamed bodies
```

The first version directory for every kind is `handwritten`: minimal
hand-written fixtures based on the L09 adapter table. Real recordings land in
new version directories named after the server version (see L12.2 for the
recording and redaction script).

| Kind | Fingerprint route | Model list route |
| --- | --- | --- |
| `ollama` | `GET /api/version` returns `version` | `GET /api/tags` |
| `strata` | `GET /health` has `"service": "strata"` | `GET /v1/models` |
| `unsloth` | `GET /api/health` has `"service": "Unsloth UI Backend"` | `GET /v1/models` |
| `omlx` | `GET /v1/models` entries have `owned_by: "omlx"` | `GET /v1/models` |
| `llamacpp` | `GET /v1/models` entries have `owned_by: "llamacpp"` | `GET /v1/models` |
| `vllm` | `GET /v1/models` entries have `owned_by: "vllm"` | `GET /v1/models` |
| `lmstudio` | `GET /v1/models` entries have `owned_by: "lmstudio"` | `GET /v1/models` |

Every kind provides a fingerprint route, a model list, a streamed chat
response, an error route (HTTP 500), and an unauthorized route (HTTP 401).

## routes.json

```json
[
  { "method": "GET", "path": "/api/version", "status": 200, "bodyFile": "version.json", "chunked": false },
  { "method": "POST", "path": "/api/chat", "status": 200, "bodyFile": "stream.ndjson", "chunked": true }
]
```

- `method` and `path` match the request line exactly (query strings are ignored).
- `status` is the HTTP status to return.
- `bodyFile` names a file in the same directory whose bytes are the response body.
- `chunked: true` sends the body with chunked transfer encoding, for stream
  fixtures; otherwise a `Content-Length` is sent.

Unmatched requests get a 404 JSON body. Every request is recorded in
`FakeRuntime.requests` with its method, path, headers, and body, so tests can
assert what the client sent (including that detection sent no key).

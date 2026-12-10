# Local AI setup

NEditor works fully without any local AI runtime. Local models are optional:
they appear in Settings under AI agents and voice in the Local models panel
once a server is detected on this machine, and nothing installs or downloads
without an explicit click in that panel.

This guide covers every runtime the detector knows (the L08 table): Ollama,
Strata, Unsloth Studio, oMLX, llama.cpp, vLLM, and LM Studio or other
OpenAI-compatible servers (Generic).

## Ollama

Ollama serves models on `http://127.0.0.1:11434` by default.

- macOS and Windows: install the desktop app from `https://ollama.com/download`,
  then pull a model, for example `ollama pull llama3.1:8b`.
- Linux: install with the official script from the Ollama downloads page, or
  your package manager, then pull a model the same way.
- Verify: `curl http://127.0.0.1:11434/api/version` returns a `version` field.
- Turn cloud models off: start the server with `OLLAMA_NO_CLOUD=1`, or set
  `disable_ollama_cloud` in `~/.ollama/server.json`. NEditor never writes
  either setting for you.

## llama.cpp

llama.cpp serves a GGUF model through `llama-server` (the OpenAI-compatible
endpoint is on by default today).

- macOS and Linux: build from the `ggml-org/llama.cpp` repository, or install
  a release binary, then run:
  `llama-server -m path-to-model.gguf --port 8080`
- Windows: use a release binary (`llama-server.exe`) or build with CMake.
- Verify: `curl http://127.0.0.1:8080/props` returns server properties, and
  `curl http://127.0.0.1:8080/v1/models` lists the model.
- Embeddings and reranking are only available when the server is started for
  them; NEditor probes instead of assuming.

## vLLM

vLLM serves OpenAI-compatible models on port 8000 by default.

- Linux, or Windows through WSL2 (there is no native Windows build):
  `pip install vllm`, then `vllm serve <model-id-or-path> --port 8000`.
- Verify: `curl http://127.0.0.1:8000/v1/models` lists the served model.

## LM Studio

- macOS, Windows, and Linux: install the LM Studio desktop app from
  `https://www.lmstudio.ai`, download a model in the app, and start the local
  server (default port 1234).
- Verify: `curl http://127.0.0.1:1234/v1/models` lists the loaded model.
- LM Studio is classified like Generic below: ticking "This server keeps data
  on this device" in the NEditor panel marks its exact URL as local.

## oMLX

oMLX is a macOS runtime for Apple silicon machines, served from the official
oMLX distribution.

- Install oMLX for macOS, download a model, and start its server
  (conventionally port 8000).
- Verify: `curl http://127.0.0.1:8000/v1/models` lists models with
  `owned_by: "omlx"`, and `curl http://127.0.0.1:8000/v1/models/status`
  reports load state and context windows.
- A model whose status says `distributed: true` or carries a `cluster` runs
  partly on other machines and is treated as remote (see Locality).

## Unsloth Studio

- Install Unsloth Studio from its official distribution for your OS, load a
  model, and start the local server.
- Verify: `curl http://127.0.0.1:8888/api/health` returns
  `"service": "Unsloth UI Backend"` (or the port you configured; detection
  also tries the other standard ports).
- The studio API key (form `sk-unsloth-...`) is required by the server:
  create one in the studio settings and enter it in NEditor Settings as the
  session API key for the matching host. Detection never sends a key.

## Strata

- Build and run Strata from its source repository following its own
  instructions, then verify: `curl http://127.0.0.1:8000/health` returns
  `"service": "strata"` (or the port you configured).
- Strata serves one model; the model name you pick in NEditor is ignored by
  the server. Embeddings are not offered.

## Any other OpenAI-compatible server (Generic)

Any server speaking `/v1/models` and `/v1/chat/completions` on a URL you add
in Settings works as Generic. Because a loopback address proves nothing
about where such a server forwards text, Generic and LM Studio models are
remote until you tick "This server keeps data on this device" for that exact
URL in the panel. The tick is stored per URL and sent to the gateway.

## How locality is decided

| Case | Classified |
| --- | --- |
| Non-loopback URL | Remote |
| Ollama model with `remote_host` or `remote_model` | Remote |
| oMLX model with `distributed: true` or a `cluster` | Remote |
| Ollama, oMLX, llama.cpp, vLLM, Strata, Unsloth on loopback otherwise | Local |
| Generic or LM Studio | Remote until the user ticks "This server keeps data on this device" for the exact URL |

Models are selectable for a role only after a successful probe (health `ok`)
and a capability match. Cloud models behind a loopback Ollama or oMLX server
are labeled with the host they send text to.

## What Local only blocks

Settings has a "Local only" switch (AI section). While it is on, Rust refuses,
before any connection:

- remote AI providers and remote model endpoints;
- cloud models served through a loopback Ollama or oMLX server;
- publishing sends to webhooks or CMS endpoints;
- model pulls and registry listing against non-loopback servers.

Local loopback models keep working, including probes, embeddings, and
generation. Turning the switch off restores the consent-based remote rules.

## Release checklist: live smoke tests

CI runs every runtime against recorded and handwritten fixtures, but no CI
job runs a real server. Before a release, the maintainer smoke-tests each
runtime they have installed (detect, list models, probe, one generation) and
records the result here. A runtime without a recorded maintainer smoke test
is labeled **community tested**, in this file and in the models panel.

| Runtime | Maintainer live smoke | CI coverage |
| --- | --- | --- |
| Ollama | Reference path (registry, probes, pull, delete) | Fixtures plus live-server tests where available |
| Strata | Not recorded: community tested | Handwritten fixtures |
| Unsloth Studio | Not recorded: community tested | Handwritten fixtures |
| oMLX | Not recorded: community tested | Handwritten fixtures |
| llama.cpp | Not recorded: community tested | Handwritten fixtures |
| vLLM | Not recorded: community tested | Handwritten fixtures |
| LM Studio | Not recorded: community tested | Handwritten fixtures |

Record a smoke result by replacing "Not recorded" with the version, date,
and operating system tested. Never record a machine-specific path.

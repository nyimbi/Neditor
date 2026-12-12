# Plugin design

Status: design only. No plugin code runs until a security review signs off.

A NEditor plugin extends the app in one of two ways: a panel that shows UI beside a document, or a transform that turns input Markdown into output. Neither can read or write the workspace on its own. Everything goes through the host.

## Manifest

A plugin is a folder with `plugin.json`:

```json
{
  "name": "example.citations",
  "version": "1.0.0",
  "apiVersion": 1,
  "permissions": ["readDocument", "proposeEdit"],
  "commands": [{ "id": "citations.check", "title": "Check citations" }],
  "panels": [{ "id": "citations.panel", "title": "Citations", "entry": "panel.html" }],
  "transforms": [{ "id": "citations.normalise", "module": "normalise.wasm" }]
}
```

The host rejects unknown keys, and `apiVersion` must equal the host's supported version.

### Permissions

The user grants each permission at install, with this prompt text.

| Permission | Prompt at install |
| --- | --- |
| `readDocument` | This plugin can read the open document's text and metadata while it runs. |
| `proposeEdit` | This plugin can propose changes. Nothing is written until you accept a proposal. |
| `readWorkspace` | This plugin can list and read files in this workspace. |
| `network:<host>` | This plugin can connect to `<host>`. Data it sends leaves this device. |
| `exec` | This plugin can run programs on this device. Not grantable in version 1. |

Grants are per workspace. Revoking one applies to the plugin's next run, and an untrusted workspace grants none.

## Execution

### Panels

A panel runs in an iframe with `sandbox="allow-scripts"` and no `allow-same-origin`, so it has an opaque origin and cannot reach the host DOM, cookies or storage. It talks to the host through `postMessage`:

- host to panel: `{ type: "document", text, path, metadata }`, `{ type: "selection", from, to }`, `{ type: "theme", name }`
- panel to host: `{ type: "ready" }`, `{ type: "proposal", proposal }`, `{ type: "status", message }`

Before the host acts on a message it validates the message against a schema and checks the permission that message needs.

### Transforms

A transform is a WebAssembly module with no host imports beyond two byte buffers, `input` and `output`. It cannot open files, make network calls or read the clock. Instantiation sets a memory limit, an instruction budget and a wall clock limit; exceeding any of them ends the transform with an error.

## Edits are proposals

A plugin never edits the document. When it wants a change, it returns a `Proposal`, the same object inline AI produces: hunks with `before` and `after` text for the author to review. Accepting is the author's action, and the usual conflict checks apply.

## Untrusted workspaces

In a workspace the user has not trusted, no plugin loads, neither its panel nor its transform. The workspace settings panel describes the trust model.

## Relationship to MCP

MCP is the tool interface for AI agents. It is not the panel API. A plugin cannot expose MCP tools, and an MCP server cannot render a panel. Agent tools come from the MCP servers the user configures, under the agent's own approval flow.

## Threat model

| Threat | Example | Control |
| --- | --- | --- |
| Data exfiltration | A panel sends document text to a server | Sandboxed opaque origin; `network:<host>` is explicit and shown at install; no fetch without it; a CSP inside the iframe |
| Prompt injection | Retrieved text tells the plugin or agent to leak data | Plugin output is data, never instructions; proposals are reviewed; agent tools are closed and permissioned |
| Supply chain | A tampered plugin bundle | Version pinning in the manifest, a signature check at install, no auto-update, permissions re-confirmed on change |
| UI spoofing | A panel draws a fake "Approve" button | The panel stays inside its iframe; the host chrome (approval, trust, save) is never rendered by a plugin |

## Open questions

- Signing keys, and how a team distributes a private plugin.
- Whether `readWorkspace` can be narrowed to a subfolder.
- Which wasm runtime to use, and how it accounts instructions.

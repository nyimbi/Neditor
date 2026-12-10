export type ProviderKind = "anthropic" | "openai" | "openaiCompatible" | "gemini" | "ollama";

export type Effort = "low" | "medium" | "high";

export type Role =
  | "writing"
  | "fast"
  | "ghost"
  | "agent"
  | "vision"
  | "embedding"
  | "assetEmbedding"
  | "tracer";

export interface ToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ToolCallRecord {
  id: string;
  name: string;
  input: unknown;
}

export type UserBlock =
  | { type: "text"; text: string }
  | { type: "source"; id: string; title: string; text: string }
  | { type: "image"; mediaType: string; dataBase64: string };

export type Turn =
  | { type: "assistant"; text: string; toolCalls: ToolCallRecord[] }
  | { type: "toolResult"; id: string; content: string; isError: boolean };

export type StopKind = "end" | "maxTokens" | "refusal" | "toolUse";

export type StreamEvent =
  | { type: "started"; model: string }
  | { type: "text"; delta: string }
  | { type: "citation"; sourceId: string; citedText: string }
  | { type: "toolCall"; id: string; name: string; input: unknown }
  | { type: "usage"; inputTokens: number; outputTokens: number; cacheReadTokens: number }
  | { type: "notice"; code: string }
  | { type: "done"; stop: StopKind };

export interface GenerateRequest {
  runId: string;
  provider: ProviderKind;
  endpoint: string | null;
  workspaceRoot: string | null;
  model: string;
  system: string;
  user: UserBlock[];
  history: Turn[];
  maxOutputTokens: number;
  contextTokens: number | null;
  effort: Effort;
  temperature: number | null;
  raw: boolean;
  jsonSchema: unknown | null;
  tools: ToolSpec[];
  timeoutIdleSecs: number;
  role: Role | null;
}

export interface AiFixture {
  request: GenerateRequest;
  events: StreamEvent[];
}
